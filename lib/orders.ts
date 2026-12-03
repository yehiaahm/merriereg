import { randomInt } from 'crypto';
import { prisma } from '@/lib/prisma';
import { calculateShippingCost } from '@/lib/shipping';
import { calculateCartDiscount, type DiscountRule } from '@/lib/promotions';
import { checkDiscountCode, minSubtotalMessage, redeemDiscountCode } from '@/lib/discount-codes';
import type { CartWithItems } from '@/lib/cart';
import { publicImageUrl } from '@/lib/images';
import type { z } from 'zod';
import type { checkoutSchema } from '@/lib/validation';

export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CheckoutError';
  }
}

export const ORDER_STATUS_STEPS = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as const;

export function generateOrderNumber(): string {
  const date = new Date();
  const y = date.getFullYear().toString().slice(-2);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  // Cryptographically random, 8 digits (previously 4 digits from Math.random).
  // The order number is a lookup key, never a secret on its own.
  const random = randomInt(10_000_000, 100_000_000);
  return `MR${y}${m}${d}-${random}`;
}

type CheckoutInput = z.infer<typeof checkoutSchema>;

/** Ad-source fields saved on the order (see lib/meta/attribution.ts). All optional. */
export type OrderAttribution = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  fbclid?: string;
  metaFbp?: string;
  metaFbc?: string;
  metaUserAgent?: string;
  /** Never reported to Meta — see Order.isTest and lib/test-orders.ts. */
  isTest?: boolean;
};

/**
 * Creates a real order from a cart, inside a single transaction:
 *  - re-reads every variant fresh from the DB (never trusts cart snapshot
 *    prices, since they may be stale)
 *  - re-validates stock for every line, atomically decrementing it
 *  - computes subtotal/shipping/total on the server
 *  - empties the cart only after the order is safely created
 *
 * Throws CheckoutError with a user-facing message on any validation failure
 * (empty cart, unavailable variant, insufficient stock). The transaction
 * guarantees no partial state — either the whole order + stock decrement
 * succeeds, or nothing changes.
 */
export async function createOrderFromCart(
  cart: CartWithItems,
  input: CheckoutInput,
  customerId?: string | null,
  attribution: OrderAttribution = {}
) {
  if (cart.items.length === 0) {
    throw new CheckoutError('Your cart is empty.');
  }

  return prisma.$transaction(async (tx) => {
    let subtotal = 0;
    const orderItemsData: {
      variantId: string;
      productName: string;
      variantSize: string;
      variantColor: string;
      sku: string;
      imageUrl: string | null;
      unitPrice: number;
      quantity: number;
      subtotal: number;
    }[] = [];
    const discountLines: { price: number; quantity: number; categorySlug: string | null }[] = [];

    for (const item of cart.items) {
      const variant = await tx.productVariant.findUnique({
        where: { id: item.variantId },
        include: {
          product: {
            include: { images: { orderBy: { position: 'asc' }, take: 1, select: { id: true, url: true } }, category: true },
          },
        },
      });

      if (!variant || !variant.active || variant.product.status !== 'ACTIVE') {
        throw new CheckoutError(`"${variant?.product.name ?? 'An item'}" is no longer available.`);
      }
      if (variant.stock < item.quantity) {
        throw new CheckoutError(
          `Only ${variant.stock} left of "${variant.product.name}" (${variant.size} / ${variant.color}). Please update your cart.`
        );
      }

      const decremented = await tx.productVariant.updateMany({
        where: { id: variant.id, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (decremented.count === 0) {
        // Someone else bought the remaining stock between our read and this
        // write — fail the whole checkout rather than oversell.
        throw new CheckoutError(`"${variant.product.name}" just sold out. Please update your cart.`);
      }

      const lineSubtotal = variant.price * item.quantity;
      subtotal += lineSubtotal;
      discountLines.push({ price: variant.price, quantity: item.quantity, categorySlug: variant.product.category?.slug ?? null });
      orderItemsData.push({
        variantId: variant.id,
        productName: variant.product.name,
        variantSize: variant.size,
        variantColor: variant.color,
        sku: variant.sku,
        // A short /img/<id> link, never the inline data: URL of an uploaded photo.
        imageUrl: variant.product.images[0] ? publicImageUrl(variant.product.images[0]) : null,
        unitPrice: variant.price,
        quantity: item.quantity,
        subtotal: lineSubtotal,
      });
    }

    // Re-validate the promo code against the database inside the transaction —
    // the browser's estimate is never trusted. If anything below throws, the
    // whole order (including the stock decrements above) rolls back.
    let rule: DiscountRule | null = null;
    let redeemedCode: string | null = null;
    if (input.couponCode) {
      const check = await checkDiscountCode(tx, input.couponCode);
      if (!check.ok) throw new CheckoutError(check.message);
      rule = check.rule;

      const preview = calculateCartDiscount(discountLines, rule);
      if (!preview.couponApplied) throw new CheckoutError(minSubtotalMessage(rule));

      const redeemed = await redeemDiscountCode(tx, check.row, {
        customerId: customerId ?? null,
        phone: input.customerPhone,
      });
      if (!redeemed.ok) throw new CheckoutError(redeemed.message);
      redeemedCode = check.row.code;
    }

    const promo = calculateCartDiscount(discountLines, rule);
    const discount = promo.totalDiscount;
    const couponCode = redeemedCode;

    const shippingCost = calculateShippingCost(input.shippingGovernorate);
    const total = subtotal + shippingCost - discount;

    let orderNumber = generateOrderNumber();
    // Extremely unlikely collision guard.
    for (let attempt = 0; attempt < 5; attempt++) {
      const exists = await tx.order.findUnique({ where: { orderNumber } });
      if (!exists) break;
      orderNumber = generateOrderNumber();
    }

    const order = await tx.order.create({
      data: {
        orderNumber,
        status: 'PENDING',
        customerId: customerId ?? null,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        customerEmail: input.customerEmail || null,
        shippingGovernorate: input.shippingGovernorate,
        // The City field was dropped from Checkout — derive it from the
        // chosen Delivery Area instead of asking for it twice.
        shippingCity: input.shippingGovernorate,
        // One-step checkout collects the whole address in one line.
        shippingStreet: input.shippingAddress,
        subtotal,
        shippingCost,
        discount,
        couponCode,
        total,
        paymentMethod: input.paymentMethod,
        paymentStatus: 'PENDING',
        utmSource: attribution.utmSource ?? null,
        utmMedium: attribution.utmMedium ?? null,
        utmCampaign: attribution.utmCampaign ?? null,
        utmContent: attribution.utmContent ?? null,
        utmTerm: attribution.utmTerm ?? null,
        fbclid: attribution.fbclid ?? null,
        metaFbp: attribution.metaFbp ?? null,
        metaFbc: attribution.metaFbc ?? null,
        metaUserAgent: attribution.metaUserAgent ?? null,
        isTest: attribution.isTest ?? false,
        items: { create: orderItemsData },
        payments: {
          create: {
            provider: input.paymentMethod,
            status: 'PENDING',
            amount: total,
          },
        },
      },
      include: { items: true, payments: true },
    });

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    // The abandoned-checkout lead for this cart (if any) became an order.
    await tx.checkoutLead.updateMany({
      where: { cartId: cart.id, convertedAt: null },
      data: { orderId: order.id, convertedAt: new Date() },
    });
    // The next things put in this cart get their own InitiateCheckout.
    await tx.cart.update({ where: { id: cart.id }, data: { initiateCheckoutKey: null } });

    return order;
  });
}
