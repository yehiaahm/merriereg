import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma';

// InitiateCheckout used to fire on every render of /checkout — each refresh,
// each return from "sign in", each back-navigation — so Ads Manager showed
// more checkouts started than add-to-carts. Now it's reported once per cart
// contents: the cart remembers a fingerprint of the items it was reported for
// (Cart.initiateCheckoutKey) and the claim below is atomic, so even two tabs
// opening checkout at the same moment report it once. Adding or changing an
// item makes a new fingerprint (a genuinely new checkout).

export function cartFingerprint(items: { variantId: string; quantity: number }[]): string {
  const canonical = items
    .map((i) => `${i.variantId}:${i.quantity}`)
    .sort()
    .join('|');
  return createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

/**
 * Claims the right to report InitiateCheckout for this cart's current items.
 * Returns the event id to use (shared by Pixel and CAPI) when this call won
 * the claim, or null when it was already reported for these items.
 */
export async function claimInitiateCheckout(
  cartId: string,
  items: { variantId: string; quantity: number }[]
): Promise<string | null> {
  const key = cartFingerprint(items);
  const claimed = await prisma.cart.updateMany({
    where: { id: cartId, OR: [{ initiateCheckoutKey: null }, { initiateCheckoutKey: { not: key } }] },
    data: { initiateCheckoutKey: key },
  });
  return claimed.count === 1 ? `ic_${cartId}_${key.slice(0, 12)}` : null;
}
