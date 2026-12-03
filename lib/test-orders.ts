import { normalizePhoneInput } from '@/lib/validation';

// Test orders must never reach Meta (they'd teach the ad algorithm that the
// store owner is a buyer and inflate ROAS). An order is a test order when:
//   - it's placed while signed in as an admin, or
//   - its phone / email is listed in TEST_ORDER_PHONES / TEST_ORDER_EMAILS
//     (comma-separated, server env), or
//   - the browser carries the mr_notrack cookie (visit any page with
//     ?notrack=1 once on your phone to set it; ?notrack=0 removes it).
// Admin → Orders can also flag / unflag an order by hand.

export const NO_TRACK_COOKIE = 'mr_notrack';

function list(env: string | undefined): string[] {
  return (env ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

export function isTestContact(phone: string | null | undefined, email: string | null | undefined): boolean {
  const phones = list(process.env.TEST_ORDER_PHONES).map(normalizePhoneInput);
  const emails = list(process.env.TEST_ORDER_EMAILS).map((e) => e.toLowerCase());
  if (phone && phones.includes(normalizePhoneInput(phone))) return true;
  if (email && emails.includes(email.trim().toLowerCase())) return true;
  return false;
}
