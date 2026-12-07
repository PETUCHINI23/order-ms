# Orders MicroService

Órdenes de boletos. Transporte NATS, base de datos PostgreSQL (Prisma 7).

## Cambios en el modelo

- `Order`: `userId`, `customerName`, `customerEmail`, `currency`, `notes`, `cancelledAt`
  (+ índices por `userId` y `status`).
- `OrderItem`: `productId` pasa a `eventId`; nuevas `eventTitle` y `eventDate`
  (copia del evento al momento de comprar).
- Migración: `prisma/migrations/20261207120000_users_and_events` (no rompe órdenes existentes).

## Development pasos

1. Clonar el proyecto y `npm install`
2. Crear un archivo `.env` basado en el archivo `.env.template`
3. Levantar la base de datos con `docker compose up -d`
4. Levantar el servidor de NATS
```
docker run -d --name nats-server -p 4222:4222 -p 8222:8222 nats
```
5. Aplicar migraciones: `npx prisma migrate deploy && npx prisma generate`
6. Levantar el proyecto con `npm run start:dev`

> El archivo de configuración de Prisma se renombró de `prisma7.config.ts` a
> `prisma.config.ts` para que el CLI lo encuentre sin `--config`.

## Mensajes

| Patrón | Descripción |
|---|---|
| `createOrder` | `{ items:[{eventId, quantity}], user:{id,name,email}, notes? }`; regresa `{ order, paymentSession }` |
| `findAllOrders` | `{ page, limit, status?, userId? }` (con `userId` = "mis órdenes") |
| `findOneOrder` | `{ id, userId? }` (si viene `userId`, valida que sea el dueño) |
| `changeOrderStatus` | `{ id, status }` (PAID solo lo pone Stripe; PROCESSING/DELIVERED requieren pago) |
| `cancelOrder` / `payOrder` | `{ id, userId }`: cancelar o generar nuevo link de pago de una orden PENDING |
| `payment.succeeded` (evento) | marca la orden como pagada (idempotente) |

Emite: `order.created`, `order.paid`, `order.status.changed` (los usan events-ms y mail-ms).
