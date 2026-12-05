import { notFound } from 'next/navigation';
import { getProductBySlug } from '@/lib/products';
import { getSizeChartForProduct } from '@/lib/sizing/charts';
import { chartForOfferedSizes } from '@/lib/sizing/measurements';
import { getCurrentWishlist, wishlistedProductIds } from '@/lib/wishlist';
import { VariantSelector } from '@/components/VariantSelector';
import { WishlistButton } from '@/components/WishlistButton';
import { MetaEvent } from '@/components/MetaEvent';
import { piastresToEgp } from '@/lib/money';
import { SizeGuide } from '@/components/SizeGuide';
import { WhatsAppButton } from '@/components/WhatsAppButton';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return {};
  return { title: product.name, description: product.description.slice(0, 160) };
}

export const dynamic = 'force-dynamic';

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product || product.status !== 'ACTIVE') {
    notFound();
  }

  const [wishlist, fullChart] = await Promise.all([getCurrentWishlist(), getSizeChartForProduct(product.id)]);
  // Only the sizes this product is made in (e.g. no XS row when there's no XS).
  const sizeChart = fullChart && chartForOfferedSizes(fullChart, product.variants.map((v) => v.size));
  const isWishlisted = wishlistedProductIds(wishlist).has(product.id);
  const leadVariant = product.variants.find((v) => v.active && v.stock > 0) ?? product.variants[0];

  return (
    <main className="container" style={{ padding: '40px 24px 100px' }}>
      {leadVariant && (
        <MetaEvent
          event="ViewContent"
          params={{
            content_type: 'product',
            content_ids: [leadVariant.sku],
            content_name: product.name,
            value: piastresToEgp(leadVariant.price),
            currency: 'EGP',
          }}
        />
      )}
      {/* key: switching to another product always starts the size finder fresh. */}
      <VariantSelector
        key={product.id}
        productName={product.name}
        variants={product.variants}
        images={product.images}
        sizeChart={sizeChart}
        modelInfo={product.modelInfo}
        sizeGuide={<SizeGuide chart={sizeChart} modelInfo={product.modelInfo} productName={product.name} />}
      />

      <div style={{ marginTop: 20 }}>
        <WishlistButton productId={product.id} isWishlisted={isWishlisted} />
      </div>

      <section style={{ marginTop: 64, maxWidth: 800 }}>
        <h2 dir="rtl" lang="ar" style={{ fontSize: 22, marginBottom: 12 }}>
          تفاصيل المنتج
        </h2>
        <p dir="auto" style={{ color: 'var(--ink-soft)', lineHeight: 1.7, whiteSpace: 'pre-line' }}>
          {product.description}
        </p>
      </section>

      {/* Fixed WhatsApp button for size questions. */}
      <WhatsAppButton message={`مساء الخير، عندي سؤال عن مقاس ${product.name}`} label="سؤال عن المقاس؟" />
    </main>
  );
}
