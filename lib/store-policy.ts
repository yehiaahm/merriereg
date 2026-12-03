// Store promises shown on the product page, checkout and /policy. One place
// to change them, so the three pages can never disagree.
//
// ⚠️ Check these numbers before going live — they are promises to customers.
// Override per environment with the NEXT_PUBLIC_* variables below (no code
// change needed); the defaults are only placeholders.

function intFromEnv(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Delivery time, in working days, e.g. 2–4. */
export const DELIVERY_DAYS_MIN = intFromEnv(process.env.NEXT_PUBLIC_DELIVERY_DAYS_MIN, 2);
export const DELIVERY_DAYS_MAX = intFromEnv(process.env.NEXT_PUBLIC_DELIVERY_DAYS_MAX, 4);
/** Days after delivery during which an item can be exchanged / returned. */
export const EXCHANGE_DAYS = intFromEnv(process.env.NEXT_PUBLIC_EXCHANGE_DAYS, 14);

/** "2–4" or "3" when min = max. */
export const DELIVERY_DAYS_TEXT =
  DELIVERY_DAYS_MIN === DELIVERY_DAYS_MAX ? `${DELIVERY_DAYS_MIN}` : `${DELIVERY_DAYS_MIN}–${DELIVERY_DAYS_MAX}`;

/** Arabic plural for a number of days: يوم / يومين / أيام / يوم. */
export function arDays(n: number): string {
  if (n === 1) return 'يوم';
  if (n === 2) return 'يومين';
  if (n >= 3 && n <= 10) return 'أيام';
  return 'يوم';
}

export const DELIVERY_TEXT_AR = `التوصيل خلال ${DELIVERY_DAYS_TEXT} ${arDays(DELIVERY_DAYS_MAX)} عمل`;
export const EXCHANGE_TEXT_AR = `استبدال خلال ${EXCHANGE_DAYS} ${arDays(EXCHANGE_DAYS)}`;
export const COD_TEXT_AR = 'الدفع عند الاستلام';

export const POLICY_PATH = '/policy';

// --- WhatsApp ---------------------------------------------------------------
// International format without "+" or spaces, e.g. 201012345678. When unset,
// the WhatsApp button is simply not shown.
const RAW_WHATSAPP = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '').replace(/\D/g, '');
export const WHATSAPP_NUMBER = /^\d{10,15}$/.test(RAW_WHATSAPP)
  ? RAW_WHATSAPP.startsWith('01')
    ? `2${RAW_WHATSAPP}`
    : RAW_WHATSAPP
  : '';

export function whatsappLink(message: string, to: string = WHATSAPP_NUMBER): string | null {
  if (!to) return null;
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}
