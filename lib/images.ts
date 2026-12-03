// Product photos uploaded in Admin are stored as base64 data: URLs in the
// database (see components/admin/ProductForm.tsx). Sent to the browser as-is
// they bloat every page's HTML by megabytes and can't be resized, cached or
// converted to WebP. Storefront code therefore links them through
// /img/<imageId> (app/img/[id]/route.ts), a normal cacheable image URL that
// next/image then resizes for phones and serves as WebP.
//
// Admin keeps working with the raw value — only storefront queries map it.

type StoredImage = { id: string; url: string };

export function publicImageUrl(image: StoredImage): string {
  return image.url.startsWith('data:') ? `/img/${image.id}` : image.url;
}

/** Returns a copy of `images` with storefront-safe URLs. */
export function withPublicImageUrls<T extends StoredImage>(images: T[]): T[] {
  return images.map((img) => (img.url.startsWith('data:') ? { ...img, url: `/img/${img.id}` } : img));
}

const DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp|gif|avif));base64,(.+)$/s;

/** Decodes a stored data: URL. Only real image types are accepted. */
export function decodeImageDataUrl(url: string): { contentType: string; bytes: Buffer } | null {
  const m = DATA_URL_RE.exec(url);
  if (!m) return null;
  return { contentType: m[1], bytes: Buffer.from(m[2], 'base64') };
}
