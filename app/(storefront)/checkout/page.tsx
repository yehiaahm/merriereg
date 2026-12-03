import { after } from 'next/server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getCurrentCart, cartTotals } from '@/lib/cart';
import { getCurrentCustomer } from '@/lib/customer-auth';
import { isPaymobConfigured } from '@/lib/payment/paymob';
import { CheckoutForm } from '@/components/CheckoutForm';
import { listCheckoutOffers } from '@/lib/discount-codes';
import { MetaEvent } from '@/components/MetaEvent';
import { piastresToEgp } from '@/lib/money';
import { ATTRIBUTION_COOKIE, parseAttribution } from '@/lib/meta/attribution';
import { isMetaCapiConfigured, sendMetaInitiateCheckout, siteOrigin } from '@/lib/meta/capi';
import { claimInitiateCheckout } from '@/lib/meta/checkout-once';
import { isTrackingBlocked } from '@/lib/meta/tracking-guard';
import { clientIpFromHeaders } from '@/lib/rate-limit';

export const metadata = { title: 'إتمام الطلب — Checkout' };
export const dynamic = 'force-dynamic';

export default async function CheckoutPage() {
  const [cart, customer, offers, cookieStore] = await Promise.all([
    getCurrentCart(),
    getCurrentCustomer(),
    listCheckoutOffers(),
    cookies(),
  ]);
  const items = cart?.items ?? [];

  if (!cart || items.length === 0) {
    redirect('/cart');
  }

  const { subtotal, itemCount } = cartTotals({ items });

  // InitiateCheckout is reported once per cart contents — not on every
  // refresh or revisit (lib/meta/checkout-once.ts). The same event id goes to
  // the browser Pixel below and to the Conversions API, so Meta keeps one.
  const initiateCheckoutId = isTrackingBlocked(cookieStore, customer)
    ? null
    : await claimInitiateCheckout(
        cart.id,
        items.map((i) => ({ variantId: i.variantId, quantity: i.quantity }))
      );

  if (initiateCheckoutId && isMetaCapiConfigured()) {
    const h = await headers();
    const attr = parseAttribution(cookieStore.get(ATTRIBUTION_COOKIE)?.value);
    const siteUrl = siteOrigin(h);
    const ctx = {
      clientIp: clientIpFromHeaders(h),
      userAgent: h.get('user-agent')?.slice(0, 500) || undefined,
      fbp: cookieStore.get('_fbp')?.value,
      fbc: cookieStore.get('_fbc')?.value,
      fbclid: attr?.fbclid,
      fbclidTs: attr?.ts,
      eventSourceUrl: siteUrl ? `${siteUrl}/checkout` : undefined,
    };
    const checkout = {
      eventId: initiateCheckoutId,
      items: items.map((i) => ({ sku: i.variant.sku, quantity: i.quantity, unitPrice: i.variant.price })),
      subtotal,
      customerEmail: customer?.email,
      customerPhone: customer?.phone,
    };
    // After the response: tracking never slows or breaks the checkout page.
    after(() => sendMetaInitiateCheckout(checkout, ctx));
  }

  return (
    <main className="container" style={{ padding: '28px 16px 100px' }}>
      {initiateCheckoutId && (
        <MetaEvent
          event="InitiateCheckout"
          eventId={initiateCheckoutId}
          params={{
            content_type: 'product',
            content_ids: items.map((i) => i.variant.sku),
            contents: items.map((i) => ({ id: i.variant.sku, quantity: i.quantity, item_price: piastresToEgp(i.variant.price) })),
            num_items: itemCount,
            value: piastresToEgp(subtotal),
            currency: 'EGP',
          }}
        />
      )}
      <h1 dir="rtl" style={{ fontSize: 'clamp(26px, 5vw, 40px)', margin: '0 auto 18px', maxWidth: 600, textAlign: 'right' }}>
        إتمام الطلب
      </h1>
      <CheckoutForm
        items={items}
        subtotal={subtotal}
        paymobEnabled={isPaymobConfigured()}
        offers={offers}
        customer={customer ? { name: customer.name, email: customer.email, phone: customer.phone } : null}
      />
    </main>
  );
}
