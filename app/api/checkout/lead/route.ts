import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentCart, cartTotals } from '@/lib/cart';
import { checkoutLeadSchema } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { isKnownLocation } from '@/lib/shipping';

export const dynamic = 'force-dynamic';

// Saves the phone number (plus whatever else is typed so far) the moment a
// shopper types a valid number at checkout, so people who start checkout and
// stop can be called / messaged on WhatsApp (Admin → Abandoned checkouts).
// One row per cart, updated as they keep typing; marked converted when the
// order is placed (lib/orders.ts). Always answers 204 — the checkout form
// never waits on it or shows its errors.
export async function POST(req: NextRequest) {
  if (!rateLimit(req, 'checkout-lead', 30, 10 * 60 * 1000)) {
    return new NextResponse(null, { status: 204 });
  }
  const parsed = checkoutLeadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 204 });

  const cart = await getCurrentCart();
  if (!cart || cart.items.length === 0) return new NextResponse(null, { status: 204 });

  const input = parsed.data;
  const governorate = input.shippingGovernorate && isKnownLocation(input.shippingGovernorate) ? input.shippingGovernorate : null;
  const items = cart.items.map((i) => ({
    name: i.variant.product.name,
    size: i.variant.size,
    color: i.variant.color,
    quantity: i.quantity,
    unitPrice: i.variant.price,
  }));
  const { subtotal } = cartTotals(cart);
  const data = {
    phone: input.customerPhone,
    name: input.customerName || null,
    governorate,
    address: input.shippingAddress || null,
    items,
    subtotal,
  };

  try {
    const existing = await prisma.checkoutLead.findUnique({ where: { cartId: cart.id }, select: { convertedAt: true } });
    // A cart that already became an order and is being reused starts a fresh lead.
    const reset = existing?.convertedAt ? { orderId: null, convertedAt: null, contactedAt: null, createdAt: new Date() } : {};
    await prisma.checkoutLead.upsert({
      where: { cartId: cart.id },
      update: { ...data, ...reset },
      create: { cartId: cart.id, ...data },
    });
  } catch (err) {
    console.error('[checkout-lead] save failed:', err instanceof Error ? err.message : err);
  }
  return new NextResponse(null, { status: 204 });
}
