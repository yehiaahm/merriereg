-- AlterTable
ALTER TABLE "Product" ADD COLUMN "modelInfo" TEXT;

-- AlterTable
ALTER TABLE "Cart" ADD COLUMN "initiateCheckoutKey" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "metaPurchaseSentAt" TIMESTAMP(3);

-- Orders placed before this release already had their Purchase reported
-- (the old flow sent it at checkout), so never report them again.
UPDATE "Order" SET "metaPurchaseSentAt" = "createdAt";

-- CreateTable
CREATE TABLE "CheckoutLead" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "governorate" TEXT,
    "address" TEXT,
    "items" JSONB NOT NULL DEFAULT '[]',
    "subtotal" INTEGER NOT NULL DEFAULT 0,
    "orderId" TEXT,
    "convertedAt" TIMESTAMP(3),
    "contactedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckoutLead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutLead_cartId_key" ON "CheckoutLead"("cartId");

-- CreateIndex
CREATE INDEX "CheckoutLead_convertedAt_updatedAt_idx" ON "CheckoutLead"("convertedAt", "updatedAt");

-- CreateIndex
CREATE INDEX "CheckoutLead_phone_idx" ON "CheckoutLead"("phone");
