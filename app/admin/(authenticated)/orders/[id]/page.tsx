import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentCustomer } from '@/lib/customer-auth';
import { formatEGP } from '@/lib/money';
import { OrderStatusUpdater } from '@/components/admin/OrderStatusUpdater';
import { DeliveryLocationMap } from '@/components/admin/DeliveryLocationMap';
import { formatTypedAddress } from '@/lib/address';
import { OrderTestToggle } from '@/components/admin/OrderTestToggle';

export const metadata = { title: 'Admin — Order Detail' };
export const dynamic = 'force-dynamic';

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // Authorization is enforced here on the server, in addition to proxy.ts:
  // order details are never rendered for anyone without a live admin session,
  // no matter how they reached this URL (notification tap, bookmark, shared
  // link). Unauthenticated visitors go through sign-in and come straight back.
  const admin = await getCurrentCustomer();
  if (!admin?.isAdmin) {
    redirect(`/account/login?next=${encodeURIComponent(`/admin/orders/${id}`)}`);
  }

  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true, payments: { orderBy: { createdAt: 'desc' } } },
  });

  if (!order) notFound();

  return (
    <div style={{ maxWidth: 900 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h1 style={{ fontSize: 26 }}>Order {order.orderNumber}</h1>
        <span className="badge badge-status">{order.status}</span>
      </div>
      <p style={{ color: 'var(--ink-soft)', marginBottom: 24, fontSize: 13 }}>
        Placed {order.createdAt.toLocaleString('en-EG')}
      </p>

      <div style={{ marginBottom: 24 }}>
        <OrderStatusUpdater orderId={order.id} status={order.status} />
      </div>

      <OrderTestToggle
        orderId={order.id}
        isTest={order.isTest}
        purchaseSentAt={order.metaPurchaseSentAt ? order.metaPurchaseSentAt.toISOString() : null}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 28 }}>
        <div style={{ border: '1px solid var(--line)', padding: 16 }}>
          <span className="eyebrow">Customer</span>
          <p style={{ margin: '6px 0 2px' }}>{order.customerName}</p>
          <p style={{ margin: '2px 0', fontSize: 13, color: 'var(--ink-soft)' }}>{order.customerPhone}</p>
          <p style={{ margin: '2px 0', fontSize: 13, color: 'var(--ink-soft)' }}>{order.customerEmail || '—'}</p>
        </div>
        <div style={{ border: '1px solid var(--line)', padding: 16 }}>
          <span className="eyebrow">Delivery Area</span>
          <p style={{ margin: '6px 0', fontSize: 14 }}>{order.shippingGovernorate}</p>
          {order.shippingStreet ? (
            <p style={{ margin: '6px 0', fontSize: 14 }}>{formatTypedAddress(order)}</p>
          ) : order.deliveryAddress ? (
            <p style={{ margin: '6px 0', fontSize: 14 }}>{order.deliveryAddress}</p>
          ) : null}
          {order.shippingNotes && <p style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Notes: {order.shippingNotes}</p>}
        </div>
      </div>

      {order.deliveryLat !== null && order.deliveryLng !== null && (
        <div style={{ border: '1px solid var(--line)', padding: 16, marginBottom: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 10 }}>
            <span className="eyebrow">Delivery Location</span>
            <a
              href={`https://www.google.com/maps?q=${order.deliveryLat},${order.deliveryLng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ minHeight: 36, padding: '0 16px' }}
            >
              Open in Google Maps
            </a>
          </div>
          <DeliveryLocationMap lat={order.deliveryLat} lng={order.deliveryLng} />
          {order.deliveryAddress && <p style={{ margin: '10px 0 4px', fontSize: 14 }}>{order.deliveryAddress}</p>}
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--ink-soft)' }}>
            {order.deliveryLat.toFixed(6)}, {order.deliveryLng.toFixed(6)}
          </p>
        </div>
      )}

      <div style={{ border: '1px solid var(--line)', padding: 16, marginBottom: 28 }}>
        <span className="eyebrow">Source</span>
        {order.utmSource || order.fbclid ? (
          <>
            <p style={{ margin: '6px 0' }}>
              <strong>{order.utmSource ?? (order.fbclid ? 'meta (click id only)' : '—')}</strong>
              {order.utmMedium ? ` / ${order.utmMedium}` : ''}
            </p>
            <p style={{ margin: '2px 0', fontSize: 13, color: 'var(--ink-soft)' }}>
              Campaign: {order.utmCampaign || '—'} · Ad: {order.utmContent || '—'}
              {order.utmTerm ? ` · Term: ${order.utmTerm}` : ''}
            </p>
            {order.fbclid && (
              <p style={{ margin: '2px 0', fontSize: 12, color: 'var(--ink-soft)' }}>Came from a Meta ad click (fbclid present).</p>
            )}
          </>
        ) : (
          <p style={{ margin: '6px 0', fontSize: 14, color: 'var(--ink-soft)' }}>Direct / organic (no ad tags).</p>
        )}
      </div>

      <div style={{ border: '1px solid var(--line)', padding: 16, marginBottom: 28 }}>
        <span className="eyebrow">Payment</span>
        <p style={{ margin: '6px 0' }}>
          Method: <strong>{order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online Payment'}</strong> — Status:{' '}
          <strong>{order.paymentStatus}</strong>
        </p>
        {order.payments.map((p) => (
          <div key={p.id} style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
            {p.createdAt.toLocaleString('en-EG')} — {p.status} {p.reference ? `(ref: ${p.reference})` : ''}
          </div>
        ))}
      </div>

      <h2 style={{ fontSize: 18, marginBottom: 12 }}>Items</h2>
      <div className="admin-table-scroll" style={{ marginBottom: 24 }}>
      <table className="admin-table">
        <thead>
          <tr>
            <th>Product</th>
            <th>Variant</th>
            <th>SKU</th>
            <th>Qty</th>
            <th>Unit Price</th>
            <th>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td>{item.productName}</td>
              <td>
                {item.variantColor} / {item.variantSize}
              </td>
              <td>{item.sku}</td>
              <td>{item.quantity}</td>
              <td>{formatEGP(item.unitPrice)}</td>
              <td>{formatEGP(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
        <div>Subtotal: {formatEGP(order.subtotal)}</div>
        <div>Shipping: {formatEGP(order.shippingCost)}</div>
        {order.discount > 0 && (
          <div>
            Discount: -{formatEGP(order.discount)}
            {order.couponCode && ` (code: ${order.couponCode})`}
          </div>
        )}
        <div style={{ fontWeight: 700, fontSize: 18 }}>Total: {formatEGP(order.total)}</div>
      </div>
    </div>
  );
}
