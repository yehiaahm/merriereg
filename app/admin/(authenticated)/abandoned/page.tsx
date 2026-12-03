import { requireAdmin } from '@/lib/require-admin';
import { prisma } from '@/lib/prisma';
import { formatEGP } from '@/lib/money';
import { LOCATION_LABELS_AR } from '@/lib/shipping';
import { whatsappLink } from '@/lib/store-policy';
import { normalizeEgyptPhone } from '@/lib/meta/capi';
import { LeadContactedButton } from '@/components/admin/LeadContactedButton';

export const metadata = { title: 'Admin — Abandoned Checkouts' };
export const dynamic = 'force-dynamic';

// People who typed a valid phone number at checkout but didn't place the
// order (saved by app/api/checkout/lead). Leads touched in the last few
// minutes are hidden — they may still be typing. Anyone who later ordered with
// the same phone (even from another device) is left out.
const MIN_AGE_MS = 15 * 60 * 1000;
const WINDOW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

type LeadItem = { name: string; size: string; color: string; quantity: number; unitPrice: number };

function ago(date: Date, now: number): string {
  const mins = Math.max(0, Math.round((now - date.getTime()) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

async function loadOpenLeads(includeContacted: boolean) {
  const now = Date.now();
  const since = new Date(now - WINDOW_DAYS * DAY_MS);

  const leads = await prisma.checkoutLead.findMany({
    where: {
      convertedAt: null,
      updatedAt: { lt: new Date(now - MIN_AGE_MS), gt: since },
      ...(includeContacted ? {} : { contactedAt: null }),
    },
    orderBy: { updatedAt: 'desc' },
    take: 200,
  });

  // Drop anyone who placed an order with the same phone after starting checkout.
  const phones = Array.from(new Set(leads.map((l) => l.phone)));
  const orders = phones.length
    ? await prisma.order.findMany({
        where: { customerPhone: { in: phones }, createdAt: { gt: since } },
        select: { customerPhone: true, createdAt: true },
      })
    : [];
  const open = leads.filter((l) => !orders.some((o) => o.customerPhone === l.phone && o.createdAt >= l.createdAt));
  return { open, now };
}

export default async function AbandonedCheckoutsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireAdmin();
  const { show } = await searchParams;
  const includeContacted = show === 'all';
  const { open, now } = await loadOpenLeads(includeContacted);

  return (
    <div style={{ maxWidth: 1100 }}>
      <h1 style={{ fontSize: 26, marginBottom: 6 }}>Abandoned Checkouts</h1>
      <p style={{ color: 'var(--ink-soft)', fontSize: 13, marginBottom: 18 }}>
        Shoppers who typed their phone at checkout in the last {WINDOW_DAYS} days but didn&apos;t order. Message them on
        WhatsApp, then mark them contacted.{' '}
        <a href={includeContacted ? '/admin/abandoned' : '/admin/abandoned?show=all'} style={{ textDecoration: 'underline' }}>
          {includeContacted ? 'Hide contacted' : 'Show contacted too'}
        </a>
      </p>

      {open.length === 0 ? (
        <p style={{ border: '1px solid var(--line)', padding: 20 }}>Nothing to follow up right now.</p>
      ) : (
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Customer</th>
                <th>Cart</th>
                <th>Subtotal</th>
                <th>Follow up</th>
              </tr>
            </thead>
            <tbody>
              {open.map((lead) => {
                const items = (Array.isArray(lead.items) ? lead.items : []) as LeadItem[];
                const first = lead.name?.trim().split(/\s+/)[0] ?? '';
                const wa = whatsappLink(
                  `أهلاً ${first} 👋 معاك MERRIER. لاحظنا إنك كنت بتطلب ${items[0]?.name ?? 'من عندنا'} ومكمّلتش — محتاج مساعدة في المقاس أو الطلب؟ نقدر نأكدلك الأوردر من هنا.`,
                  normalizeEgyptPhone(lead.phone) ?? ''
                );
                const area = lead.governorate
                  ? (LOCATION_LABELS_AR[lead.governorate as keyof typeof LOCATION_LABELS_AR] ?? lead.governorate)
                  : '';
                return (
                  <tr key={lead.id} style={lead.contactedAt ? { opacity: 0.55 } : undefined}>
                    <td style={{ whiteSpace: 'nowrap' }}>{ago(lead.updatedAt, now)}</td>
                    <td>
                      <div style={{ fontWeight: 700 }} dir="auto">
                        {lead.name || '—'}
                      </div>
                      <div dir="ltr" style={{ fontSize: 12 }}>
                        <a href={`tel:${lead.phone}`}>{lead.phone}</a>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-soft)' }} dir="auto">
                        {area}
                        {lead.address ? ` — ${lead.address}` : ''}
                      </div>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {items.map((i, idx) => (
                        <div key={idx}>
                          {i.name} ({i.color}/{i.size}) × {i.quantity}
                        </div>
                      ))}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatEGP(lead.subtotal)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {wa && (
                          <a
                            href={wa}
                            target="_blank"
                            rel="noopener"
                            className="btn btn-primary"
                            style={{ padding: '4px 10px', minHeight: 30, fontSize: 11 }}
                          >
                            WhatsApp
                          </a>
                        )}
                        <LeadContactedButton leadId={lead.id} contacted={!!lead.contactedAt} />
                      </div>
                      {lead.contactedAt && (
                        <div style={{ fontSize: 11, color: 'var(--ink-soft)', marginTop: 4 }}>
                          Contacted {ago(lead.contactedAt, now)}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
