import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { decodeImageDataUrl } from '@/lib/images';

// Serves an Admin-uploaded product photo (stored as a data: URL) as a normal,
// long-cached image, so pages link to it instead of inlining the base64 and
// next/image can resize it and convert it to WebP. See lib/images.ts.
//
// Image ids change whenever a product's photos are re-saved, so a given URL
// always means the same bytes — safe to cache "forever".

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return new NextResponse(null, { status: 404 });

  const image = await prisma.productImage.findUnique({
    where: { id },
    select: { url: true, product: { select: { status: true } } },
  });
  // Photos of products hidden from the storefront stay private.
  if (!image || image.product.status === 'DRAFT' || image.product.status === 'ARCHIVED') {
    return new NextResponse(null, { status: 404 });
  }
  const decoded = decodeImageDataUrl(image.url);
  if (!decoded) return new NextResponse(null, { status: 404 });

  return new NextResponse(new Uint8Array(decoded.bytes), {
    headers: {
      'Content-Type': decoded.contentType,
      'Content-Length': String(decoded.bytes.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
