import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from 'src/prisma/prisma.service';
import { NATS_SERVICE } from 'src/config/services';
import { Prisma } from 'src/generated/prisma/client';
import {
  ChangeOrderStatusDto,
  CreateOrderDto,
  FindOrderDto,
  OrderItemDto,
  OrderPaginationDto,
  PaidOrderDto,
} from './dto';
import { OrderWithEvents } from './interfaces/order-with-events.interface';
import { PaymentSession } from './interfaces/payment-session.interface';
import { EventSummary } from './interfaces/event.interface';

const ORDER_INCLUDE = {
  orderItems: {
    select: {
      eventId: true,
      eventTitle: true,
      eventDate: true,
      quantity: true,
      price: true,
    },
  },
  orderReceipts: { select: { receiptUrl: true } },
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger('OrdersService');

  constructor(
    private prisma: PrismaService,
    @Inject(NATS_SERVICE) private readonly client: ClientProxy,
  ) {}

  /** Pide a events-ms que valide existencia, fecha y cupo de los eventos */
  private async validateEvents(items: OrderItemDto[]) {
    const events = await firstValueFrom(
      this.client.send<EventSummary[]>(
        { cmd: 'validateEvents' },
        {
          items: items.map(({ eventId, quantity }) => ({ eventId, quantity })),
        },
      ),
    );
    return new Map(events.map((event) => [event.id, event] as const));
  }

  private toRpcError(error: unknown): never {
    this.logger.error(error);
    if (error instanceof RpcException) throw error;
    if (typeof error === 'object' && error !== null) {
      throw new RpcException(error);
    }
    throw new RpcException({
      status: HttpStatus.BAD_REQUEST,
      message: 'Check logs',
    });
  }

  async create(createOrderDto: CreateOrderDto) {
    const { items, user, notes } = createOrderDto;
    try {
      const eventsById = await this.validateEvents(items);

      const getEvent = (eventId: number): EventSummary => {
        const event = eventsById.get(eventId);
        if (!event) {
          throw new RpcException({
            status: HttpStatus.BAD_REQUEST,
            message: `Event ${eventId} not found`,
          });
        }
        return event;
      };

      const totalAmount = items.reduce(
        (acc, item) => acc + getEvent(item.eventId).price * item.quantity,
        0,
      );
      const totalItems = items.reduce((acc, item) => acc + item.quantity, 0);

      return await this.prisma.order.create({
        data: {
          totalAmount,
          totalItems,
          userId: user.id,
          customerName: user.name,
          customerEmail: user.email,
          notes,
          orderItems: {
            createMany: {
              data: items.map((item) => {
                const event = getEvent(item.eventId);
                return {
                  eventId: item.eventId,
                  eventTitle: event.title,
                  eventDate: new Date(event.date),
                  price: event.price,
                  quantity: item.quantity,
                };
              }),
            },
          },
        },
        include: ORDER_INCLUDE,
      });
    } catch (error) {
      this.toRpcError(error);
    }
  }

  /**
   * Crea la orden y la sesión de pago. Si payments-ms falla, la orden
   * queda PENDING y el cliente puede reintentar con `payOrder`.
   */
  async createWithPayment(createOrderDto: CreateOrderDto) {
    const order = await this.create(createOrderDto);
    const paymentSession = await this.tryCreatePaymentSession(order);

    this.client.emit('order.created', {
      ...order,
      paymentUrl: paymentSession?.url ?? null,
    });

    return { order, paymentSession };
  }

  async findAll(orderPaginationDto: OrderPaginationDto) {
    const { page, limit, status, userId } = orderPaginationDto;
    const where: Prisma.OrderWhereInput = { status, userId };

    const total = await this.prisma.order.count({ where });

    return {
      data: await this.prisma.order.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: ORDER_INCLUDE,
      }),
      meta: {
        total,
        page,
        lastPage: Math.ceil(total / limit),
      },
    };
  }

  async findOne({ id, userId }: FindOrderDto) {
    const order = await this.prisma.order.findFirst({
      where: { id },
      include: ORDER_INCLUDE,
    });

    // Si la orden es de otro usuario respondemos 404 (no revelamos que existe)
    if (!order || (userId && order.userId !== userId)) {
      throw new RpcException({
        status: HttpStatus.NOT_FOUND,
        message: `Order with id ${id} not found`,
      });
    }

    return order;
  }

  async changeStatus(changeOrderStatusDto: ChangeOrderStatusDto) {
    const { id, status } = changeOrderStatusDto;

    const order = await this.findOne({ id });
    if (order.status === status) {
      return order;
    }

    if (status === 'PAID') {
      throw new RpcException({
        status: HttpStatus.BAD_REQUEST,
        message: 'An order can only be marked as PAID by the payment provider',
      });
    }
    if (order.status === 'CANCELLED') {
      throw new RpcException({
        status: HttpStatus.BAD_REQUEST,
        message: 'A cancelled order cannot change its status',
      });
    }
    if ((status === 'PROCESSING' || status === 'DELIVERED') && !order.paid) {
      throw new RpcException({
        status: HttpStatus.BAD_REQUEST,
        message: `Order must be paid before moving to ${status}`,
      });
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        status,
        cancelledAt: status === 'CANCELLED' ? new Date() : undefined,
      },
      include: ORDER_INCLUDE,
    });

    this.client.emit('order.status.changed', {
      ...updated,
      previousStatus: order.status,
    });

    return updated;
  }

  /** El dueño cancela una orden que aún no paga */
  async cancel(findOrderDto: FindOrderDto) {
    const order = await this.findOne(findOrderDto);
    if (order.status !== 'PENDING') {
      throw new RpcException({
        status: HttpStatus.BAD_REQUEST,
        message: `Only PENDING orders can be cancelled (current: ${order.status})`,
      });
    }

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
      include: ORDER_INCLUDE,
    });

    this.client.emit('order.status.changed', {
      ...updated,
      previousStatus: order.status,
    });
    return updated;
  }

  /** Genera de nuevo el link de Stripe para una orden PENDING */
  async pay(findOrderDto: FindOrderDto) {
    const order = await this.findOne(findOrderDto);
    if (order.status !== 'PENDING') {
      throw new RpcException({
        status: HttpStatus.BAD_REQUEST,
        message: `Only PENDING orders can be paid (current: ${order.status})`,
      });
    }

    // Revalidamos que los eventos sigan vigentes y con cupo
    try {
      await this.validateEvents(order.orderItems);
    } catch (error) {
      this.toRpcError(error);
    }

    const paymentSession = await this.createPaymentSession(order);
    return { order, paymentSession };
  }

  async createPaymentSession(order: OrderWithEvents): Promise<PaymentSession> {
    try {
      return await firstValueFrom(
        this.client.send<PaymentSession>('create.payment.session', {
          orderId: order.id,
          currency: order.currency,
          customerEmail: order.customerEmail,
          items: order.orderItems.map((item) => ({
            name: `Boleto: ${item.eventTitle}`,
            price: item.price,
            quantity: item.quantity,
          })),
        }),
      );
    } catch (error) {
      this.toRpcError(error);
    }
  }

  private async tryCreatePaymentSession(order: OrderWithEvents) {
    try {
      return await this.createPaymentSession(order);
    } catch {
      this.logger.warn(
        `Payment session could not be created for order ${order.id}`,
      );
      return null;
    }
  }

  async paidOrder(paidOrderDto: PaidOrderDto) {
    const current = await this.prisma.order.findUnique({
      where: { id: paidOrderDto.orderId },
    });
    if (!current) {
      this.logger.error(`Paid order ${paidOrderDto.orderId} not found`);
      return;
    }
    // Stripe puede reenviar el webhook: evitamos procesarlo dos veces
    if (current.paid) {
      this.logger.warn(`Order ${current.id} was already paid`);
      return;
    }

    const order = await this.prisma.order.update({
      where: { id: paidOrderDto.orderId },
      data: {
        status: 'PAID',
        paid: true,
        paidAt: new Date(),
        stripeChargeId: paidOrderDto.stripePaymentId,
        //La relacion 1:1
        orderReceipts: {
          create: {
            receiptUrl: paidOrderDto.receiptUrl,
          },
        },
      },
      include: ORDER_INCLUDE,
    });

    // events-ms suma boletos vendidos y mail-ms manda la confirmación
    this.client.emit('order.paid', {
      ...order,
      orderId: order.id,
      receiptUrl: paidOrderDto.receiptUrl,
      items: order.orderItems,
    });

    this.logger.log(`Order ${order.id} paid`);
  }
}
