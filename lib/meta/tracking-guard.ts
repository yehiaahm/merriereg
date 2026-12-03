import { NO_TRACK_COOKIE } from '@/lib/test-orders';

// Server-side twin of the browser check in lib/meta/pixel-client.ts: nothing
// is reported to Meta for an admin, or for a browser carrying the
// mr_notrack cookie (set for admins at sign-in, or by visiting ?notrack=1).
export function isTrackingBlocked(
  cookieStore: { get(name: string): { value: string } | undefined },
  customer: { isAdmin: boolean } | null | undefined
): boolean {
  return Boolean(customer?.isAdmin) || cookieStore.get(NO_TRACK_COOKIE)?.value === '1';
}
