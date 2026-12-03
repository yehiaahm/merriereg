import { prisma } from '@/lib/prisma';

// The Purchase is reported to Meta exactly once per order, from the order
// confirmation page: the browser Pixel event and the Conversions API event go
// out together, both with event_id = order number, so Events Manager shows one
// Purchase received from "Browser + Server", de-duplicated.
//
// "Once" is enforced in the database, not the browser: the first view of the
// confirmation page atomically claims Order.metaPurchaseSentAt; any later view
// (refresh, back button, reopening the link) finds it set and sends nothing.

// Only report when the page is seen soon after checkout — never for an old
// order someone reopens weeks later.
const PURCHASE_EVENT_WINDOW_MS = 24 * 60 * 60 * 1000;

type ReportableOrder = {
  id: string;
  paymentMethod: string;
  paymentStatus: string;
  createdAt: Date;
  isTest: boolean;
  metaPurchaseSentAt: Date | null;
};

/** COD counts once placed; a card order once Paymob has marked it PAID. Test orders never count. */
export function purchaseIsReportable(order: ReportableOrder, now: number = Date.now()): boolean {
  if (order.isTest || order.metaPurchaseSentAt) return false;
  const counts = order.paymentMethod === 'COD' || order.paymentStatus === 'PAID';
  return counts && now - order.createdAt.getTime() < PURCHASE_EVENT_WINDOW_MS;
}

/** Atomically claims the one-time Purchase report. True only for the caller that won. */
export async function claimPurchaseReport(orderId: string): Promise<boolean> {
  const claimed = await prisma.order.updateMany({
    where: { id: orderId, metaPurchaseSentAt: null, isTest: false },
    data: { metaPurchaseSentAt: new Date() },
  });
  return claimed.count === 1;
}
