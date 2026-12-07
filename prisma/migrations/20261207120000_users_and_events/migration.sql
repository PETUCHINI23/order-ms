-- Columnas nuevas en "Order": dueño de la orden y datos extra.
-- Se usan DEFAULT temporales para no romper órdenes que ya existan.
ALTER TABLE "Order" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'legacy',
ADD COLUMN     "customerName" TEXT NOT NULL DEFAULT 'Cliente',
ADD COLUMN     "customerEmail" TEXT NOT NULL DEFAULT 'sin-correo@ares.local',
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'mxn',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3);

ALTER TABLE "Order" ALTER COLUMN "userId" DROP DEFAULT,
ALTER COLUMN "customerName" DROP DEFAULT,
ALTER COLUMN "customerEmail" DROP DEFAULT;

-- "OrderItem": productId -> eventId, y copia del título/fecha del evento
ALTER TABLE "OrderItem" RENAME COLUMN "productId" TO "eventId";
ALTER TABLE "OrderItem" ADD COLUMN     "eventTitle" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "eventDate" TIMESTAMP(3);
ALTER TABLE "OrderItem" ALTER COLUMN "eventTitle" DROP DEFAULT;

-- Índices
CREATE INDEX "Order_userId_idx" ON "Order"("userId");
CREATE INDEX "Order_status_idx" ON "Order"("status");
