import { notFound } from 'next/navigation';
import Link from 'next/link';
import { after } from 'next/server';
import { cookies, headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { formatEGP, piastresToEgp } from '@/lib/money';
import { getCurrentCustomer } from '@/lib/customer-auth';
import { OrderStatusTimeline } from '@/components/OrderStatusTimeline';
import { MetaEvent } from '@/components/MetaEvent';
import { purchaseEventId, purchaseValueEgp, sendMetaPurchase, siteOrigin } from '@/lib/meta/capi';
import { claimPurchaseReport, purchaseIsReportable } from '@/lib/meta/purchase';
import { isTrackingBlocked } from '@/lib/meta/tracking-guard';
import { clientIpFromHeaders } from '@/lib/rate-limit';
import { formatTypedAddress } from '@/lib/address';
import { COD_TEXT_AR, DELIVERY_TEXT_AR, EXCHANGE_TEXT_AR, POLICY_PATH } from '@/lib/store-policy';

export const metadata = { title: 'Order Confirmation' };
export const dynamic = 'force-dynamic';

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paymentError?: string }>;
}) {
  const { id } = await params;
  const { paymentError } = await searchParams;

  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true },
  });

  if (!order) notFound();

  // Orders placed while signed in (or later linked to an account) belong to
  // that customer — only they may view the page, even via a direct link.
  // Guest orders (customerId null) have no account to check against, so the
  // unguessable order id remains the access control there, same as before.
  const [viewer, cookieStore, h] = await Promise.all([getCurrentCustomer(), cookies(), headers()]);
  if (order.customerId) {
    if (!viewer || viewer.id !== order.customerId) {
      notFound();
    }
  }

  const typedAddress = formatTypedAddress(order);

  // Purchase → Meta, once per order (see lib/meta/purchase.ts). An admin (or a
  // mr_notrack browser) opening a customer's confirmation link never claims it.
  let reportPurchase = false;
  if (purchaseIsReportable(order) && !isTrackingBlocked(cookieStore, viewer)) {
    reportPurchase = await claimPurchaseReport(order.id);
    if (reportPurchase) {
      const siteUrl = siteOrigin(h);
      const ctx = {
        clientIp: clientIpFromHeaders(h),
        userAgent: h.get('user-agent')?.slice(0, 500) || order.metaUserAgent || undefined,
        fbp: cookieStore.get('_fbp')?.value ?? order.metaFbp,
        fbc: cookieStore.get('_fbc')?.value ?? order.metaFbc,
        eventSourceUrl: siteUrl ? `${siteUrl}/order/${order.id}` : undefined,
      };
      const placed = order;
      // After the response: never slows the page.
      after(() => sendMetaPurchase(placed, ctx));
    }
  }
  const hasDeliveryLocation = order.deliveryLat !== null && order.deliveryLng !== null;

  return (
    <main className="container" style={{ padding: '48px 24px 100px', maxWidth: 780, margin: '0 auto' }}>
      {reportPurchase && (
        <MetaEvent
          event="Purchase"
          // Same id as the server-side Conversions API event → Meta counts it once.
          eventId={purchaseEventId(order)}
          onceKey={`purchase_${order.id}`}
          params={{
            content_type: 'product',
            content_ids: order.items.map((i) => i.sku),
            contents: order.items.map((i) => ({ id: i.sku, quantity: i.quantity, item_price: piastresToEgp(i.unitPrice) })),
            num_items: order.items.reduce((n, i) => n + i.quantity, 0),
            // Products after discount, no shipping — same value the server-side event sends.
            value: purchaseValueEgp(order),
            currency: 'EGP',
            order_id: order.orderNumber,
          }}
        />
      )}
      {paymentError && (
        <div style={{ background: '#fdecea', border: '1px solid var(--danger)', padding: 14, marginBottom: 24, fontSize: 14 }}>
          Your order was created, but we couldn&apos;t start the online payment. Please contact us or try again — your items
          are held for this order.
        </div>
      )}

      <span className="eyebrow" style={{ color: 'var(--accent)' }}>Order Confirmed</span>
      <h1 style={{ fontSize: 'clamp(28px, 5vw, 44px)', margin: '8px 0 4px' }}>Thank you, {order.customerName.split(' ')[0]}.</h1>
      <p style={{ color: 'var(--ink-soft)', marginBottom: 12 }}>Order #{order.orderNumber}</p>
      {order.paymentMethod === 'COD' && (
        <p style={{ border: '1px solid var(--accent)', padding: '12px 14px', marginBottom: 32, fontSize: 14 }}>
          <strong>We&apos;ll call you on {order.customerPhone} to confirm your order</strong> before it ships. Keep your
          phone nearby — you pay in cash when it arrives.
        </p>
      )}

      <OrderStatusTimeline status={order.status} />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 32 }}>
        <div style={{ border: '1px solid var(--line)', padding: 18 }}>
          <span className="eyebrow">Payment</span>
          <p style={{ marginTop: 6 }}>
            {order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online Payment'} —{' '}
            <strong>{order.paymentStatus}</strong>
          </p>
        </div>
        <div style={{ border: '1px solid var(--line)', padding: 18 }}>
          <span className="eyebrow">Delivery Location</span>
          <p style={{ marginTop: 6, fontSize: 14 }}>
            {order.shippingGovernorate}
            <br />
            {typedAddress ? (
              typedAddress
            ) : order.deliveryAddress ? (
              order.deliveryAddress
            ) : hasDeliveryLocation ? (
              'Pinned on the map at checkout.'
            ) : (
              '—'
            )}
          </p>
        </div>
      </div>

      <h2 style={{ fontSize: 18, marginBottom: 12 }}>Items</h2>
      {order.items.map((item) => (
        <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--line)', fontSize: 14 }}>
          <span>
            {item.productName} ({item.variantColor}/{item.variantSize}) &times; {item.quantity}
          </span>
          <span>{formatEGP(item.subtotal)}</span>
        </div>
      ))}

      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
        <div>Subtotal: {formatEGP(order.subtotal)}</div>
        <div>Shipping: {formatEGP(order.shippingCost)}</div>
        <div style={{ fontWeight: 700, fontSize: 18 }}>Total: {formatEGP(order.total)}</div>
      </div>

      <p dir="rtl" style={{ marginTop: 28, fontSize: 13, color: 'var(--ink-soft)', textAlign: 'right' }}>
        {COD_TEXT_AR} · {DELIVERY_TEXT_AR} · {EXCHANGE_TEXT_AR} —{' '}
        <Link href={POLICY_PATH} style={{ color: 'var(--ink)', textDecoration: 'underline' }}>
          سياسة الاستبدال والاسترجاع
        </Link>
      </p>

      <div style={{ marginTop: 40 }}>
        <Link href="/products" className="btn btn-outline">
          Continue Shopping
        </Link>
      </div>
    </main>
  );
}
