import { OrderStatus } from 'src/generated/prisma/enums';

export interface OrderWithEvents {
  orderItems: {
    eventId: number;
    eventTitle: string;
    eventDate: Date | null;
    quantity: number;
    price: number;
  }[];
  id: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  currency: string;
  totalAmount: number;
  totalItems: number;
  status: OrderStatus;
  paid: boolean;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
