'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { formatEGP, formatEgpAr, piastresToEgp } from '@/lib/money';
import { useToast } from '@/components/AddToCartError';
import { flyToCart } from '@/lib/fly-to-cart';
import { SizeFinder } from '@/components/SizeFinder';
import { ProductGallery } from '@/components/ProductGallery';
import type { SizeChartData } from '@/lib/sizing/measurements';
import posthog from 'posthog-js';
import { trackMeta } from '@/lib/meta/pixel-client';
import { SHIPPING_ZONES } from '@/lib/shipping';
import { COD_TEXT_AR, DELIVERY_TEXT_AR, EXCHANGE_TEXT_AR, POLICY_PATH } from '@/lib/store-policy';
import { SIZE_GUIDE_ID } from '@/components/SizeGuide';

// Delivery facts shown next to Buy Now, derived from the real shipping table
// (lib/shipping.ts) so they can never drift from what checkout charges.
const LOCAL_SHIPPING = SHIPPING_ZONES[0];
const OTHER_RATES = SHIPPING_ZONES.slice(1).map((z) => z.rate);
const MIN_OTHER_RATE = Math.min(...OTHER_RATES);
const MAX_OTHER_RATE = Math.max(...OTHER_RATES);

type Variant = {
  id: string;
  size: string;
  color: string;
  colorHex: string | null;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  active: boolean;
  sku: string;
};

// Shoppers expect sizes smallest → largest; the database returns variants in
// insertion order (which showed "S · L · M · XL"). Unknown labels keep their
// relative order after the known ones.
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL'];
function sizeRank(size: string): number {
  const i = SIZE_ORDER.indexOf(size.trim().toUpperCase());
  return i === -1 ? SIZE_ORDER.length : i;
}

type ProductImage = { url: string; altText: string | null; colorValue: string | null };

export function VariantSelector({
  productName,
  variants,
  images,
  sizeChart = null,
  modelInfo = null,
  sizeGuide = null,
}: {
  productName: string;
  variants: Variant[];
  images: ProductImage[];
  // Verified size chart for this product, or null when there isn't one.
  sizeChart?: SizeChartData | null;
  // "الموديل طوله 180 ولابس L", shown next to the sizes.
  modelInfo?: string | null;
  // The size table (components/SizeGuide.tsx), rendered under the buttons.
  sizeGuide?: ReactNode;
}) {
  const router = useRouter();
  const { show, Toast } = useToast();
  const galleryRef = useRef<HTMLDivElement>(null);

  const colors = useMemo(() => Array.from(new Set(variants.map((v) => v.color))), [variants]);
  const [selectedColor, setSelectedColor] = useState(colors[0] ?? '');

  const sizesForColor = useMemo(
    () =>
      variants
        .filter((v) => v.color === selectedColor)
        .sort((a, b) => sizeRank(a.size) - sizeRank(b.size)),
    [variants, selectedColor]
  );
  // No size is pre-selected: a default "S" was silently shipped to shoppers
  // who never chose it, which turns into a wrong-size refusal at the door.
  const [selectedSize, setSelectedSize] = useState('');
  const [sizeError, setSizeError] = useState(false);
  const sizeGroupRef = useRef<HTMLDivElement>(null);

  const selectedVariant = useMemo(
    () => variants.find((v) => v.color === selectedColor && v.size === selectedSize) ?? null,
    [variants, selectedColor, selectedSize]
  );

  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [buying, setBuying] = useState(false);

  const galleryImages = useMemo(() => {
    const colorMatch = images.filter((img) => img.colorValue === selectedColor);
    return colorMatch.length > 0 ? colorMatch : images;
  }, [images, selectedColor]);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Auto-advance the gallery every 4s; any user interaction with it stops
  // autoplay for good — a still image the visitor is actively looking at
  // shouldn't jump out from under them.
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const stopAutoplay = () => setIsAutoPlaying(false);

  useEffect(() => {
    if (!isAutoPlaying || galleryImages.length <= 1) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => {
      setActiveImageIndex((i) => (i + 1) % galleryImages.length);
    }, 4000);
    return () => clearInterval(id);
  }, [isAutoPlaying, galleryImages.length]);

  function handleColorChange(color: string) {
    setSelectedColor(color);
    setActiveImageIndex(0);
    setIsAutoPlaying(true);
    const stillValid = variants.find((v) => v.color === color && v.size === selectedSize);
    if (!stillValid) setSelectedSize('');
  }

  function chooseSize(size: string) {
    setSelectedSize(size);
    setSizeError(false);
  }

  // Applies a size chosen in Find My Size to the real selector. Only sizes
  // that are purchasable in the current color can be selected, exactly like
  // clicking the size button.
  function applyRecommendedSize(size: string) {
    const variant = variants.find((v) => v.color === selectedColor && v.size === size);
    if (!variant || !variant.active || variant.stock <= 0) {
      show(`مقاس ${size} مش متاح في اللون ده.`, 'error');
      return;
    }
    chooseSize(variant.size);
    show(`اخترنالك مقاس ${variant.size}.`);
    // The dialog closes and returns focus to its trigger; move it to the size instead.
    setTimeout(() => document.getElementById(`size-btn-${variant.id}`)?.focus(), 0);
  }

  function selectImage(i: number) {
    stopAutoplay();
    setActiveImageIndex(i);
  }

  // Price shown before a size is picked: the color's first purchasable variant.
  const displayVariant =
    selectedVariant ?? sizesForColor.find((v) => v.active && v.stock > 0) ?? sizesForColor[0] ?? null;
  const colorSoldOut = !sizesForColor.some((v) => v.active && v.stock > 0);
  const isOutOfStock = selectedVariant ? !selectedVariant.active || selectedVariant.stock <= 0 : colorSoldOut;
  const isLowStock = selectedVariant && selectedVariant.stock > 0 && selectedVariant.stock <= 3;

  async function handleAddToCart(shouldRedirect = false) {
    if (adding || buying) return;
    if (!selectedVariant) {
      setSizeError(true);
      show('اختار المقاس الأول.', 'error');
      sizeGroupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (isOutOfStock) return;
    if (shouldRedirect) setBuying(true);
    else setAdding(true);

    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Buy Now checks out exactly this item and quantity: it sets the line
        // instead of adding to whatever is already in the cart (pressing Add to
        // Cart then Buy Now used to land on checkout with quantity 2).
        body: JSON.stringify({ variantId: selectedVariant.id, quantity, mode: shouldRedirect ? 'set' : 'add' }),
      });
      const data = await res.json();
      if (!res.ok) {
        show(data.error ?? 'معرفناش نضيف القطعة للسلة، جرب تاني.', 'error');
        return;
      }
      trackMeta('AddToCart', {
        content_type: 'product',
        content_ids: [selectedVariant.sku],
        content_name: productName,
        contents: [{ id: selectedVariant.sku, quantity, item_price: piastresToEgp(selectedVariant.price) }],
        value: piastresToEgp(selectedVariant.price * quantity),
        currency: 'EGP',
      });
      posthog.capture('product_added_to_cart', {
        source: shouldRedirect ? 'buy_now' : 'product_detail',
        quantity,
        variant_size: selectedVariant.size,
        variant_color: selectedVariant.color,
        unit_price: selectedVariant.price,
      });
      if (shouldRedirect) {
        router.push('/checkout');
      } else {
        show(`اتضافت للسلة: ${productName} (${selectedVariant.size}).`);
        // The cart counts refresh as the product lands in the cart icon.
        flyToCart(galleryRef.current).then(() => router.refresh());
      }
    } catch {
      show('في مشكلة في الاتصال، جرب تاني.', 'error');
    } finally {
      setAdding(false);
      setBuying(false);
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 48 }} className="product-detail-grid">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <ProductGallery
          images={galleryImages}
          activeIndex={activeImageIndex}
          productName={productName}
          frameRef={galleryRef}
          onSelect={setActiveImageIndex}
          onInteract={stopAutoplay}
        />
        {galleryImages.length > 1 && (
          // One scrollable row, so on phones the price, sizes and Buy Now
          // aren't pushed below a second row of thumbnails.
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none' }} className="thumb-row">
            {galleryImages.map((img, i) => (
              <button
                key={img.url + i}
                onClick={() => selectImage(i)}
                style={{
                  width: 56,
                  height: 70,
                  flexShrink: 0,
                  position: 'relative',
                  border: i === activeImageIndex ? '2px solid var(--accent)' : '1px solid var(--line)',
                  padding: 0,
                  cursor: 'pointer',
                  // Placeholder colour while a thumbnail loads, so it never shows as an empty white box.
                  background: 'var(--cream-2)',
                }}
                aria-label={`صورة ${i + 1}`}
              >
                {/* Eager: thumbnails are tiny, and lazy-loading them inside the scrolling row
                    left some blank on phones until the row was scrolled or the page settled. */}
                <Image src={img.url} alt="" fill sizes="56px" loading="eager" style={{ objectFit: 'cover' }} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <h1 style={{ fontSize: 'clamp(28px, 4vw, 44px)' }}>{productName}</h1>
          {displayVariant && (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 8 }}>
              <span style={{ fontSize: 22, fontWeight: 700 }}>{formatEGP(displayVariant.price)}</span>
              {displayVariant.compareAtPrice && displayVariant.compareAtPrice > displayVariant.price && (
                <span style={{ fontSize: 16, color: 'var(--ink-soft)', textDecoration: 'line-through' }}>
                  {formatEGP(displayVariant.compareAtPrice)}
                </span>
              )}
            </div>
          )}
          {/* Shipping cost and delivery time right under the price — no need to ask. */}
          <p dir="rtl" lang="ar" className="pd-ship">
            🚚 الشحن {formatEgpAr(LOCAL_SHIPPING.rate)} للقاهرة والجيزة، ومن {formatEgpAr(MIN_OTHER_RATE)} لـ{' '}
            {formatEgpAr(MAX_OTHER_RATE)} لباقي المحافظات
            <br />
            {DELIVERY_TEXT_AR} · {COD_TEXT_AR}
          </p>
        </div>

        <div>
          <span className="eyebrow" dir="rtl" lang="ar">
            اللون: <bdi>{selectedColor}</bdi>
          </span>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            {colors.map((color) => {
              const swatch = variants.find((v) => v.color === color);
              return (
                <button
                  key={color}
                  onClick={() => handleColorChange(color)}
                  title={color}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: swatch?.colorHex || '#ccc',
                    border:
                      color === selectedColor ? '2px solid var(--accent)' : '1px solid var(--line)',
                    outline: color === selectedColor ? '2px solid var(--accent)' : 'none',
                    outlineOffset: 2,
                    cursor: 'pointer',
                  }}
                  aria-label={`اللون ${color}`}
                  aria-pressed={color === selectedColor}
                />
              );
            })}
          </div>
        </div>

        <div ref={sizeGroupRef}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="eyebrow" id="size-label" dir="rtl" lang="ar">
              المقاس{selectedSize ? ': ' : ''}
              {selectedSize && <bdi>{selectedSize}</bdi>}
            </span>
            <SizeFinder
              productName={productName}
              chart={sizeChart}
              variants={variants}
              selectedColor={selectedColor}
              onApply={applyRecommendedSize}
            />
          </div>
          <div
            role="group"
            aria-labelledby="size-label"
            style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}
          >
            {sizesForColor.map((v) => {
              const disabled = !v.active || v.stock <= 0;
              return (
                <button
                  key={v.id}
                  id={`size-btn-${v.id}`}
                  onClick={() => !disabled && chooseSize(v.size)}
                  disabled={disabled}
                  style={{
                    minWidth: 48,
                    minHeight: 44,
                    padding: '0 12px',
                    border:
                      v.size === selectedSize
                        ? '2px solid var(--accent)'
                        : sizeError
                          ? '1px solid var(--danger)'
                          : '1px solid var(--line)',
                    background: disabled ? 'var(--cream-2)' : '#fff',
                    color: disabled ? 'var(--ink-soft)' : 'var(--ink)',
                    textDecoration: disabled ? 'line-through' : 'none',
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                  aria-pressed={v.size === selectedSize}
                >
                  {v.size}
                </button>
              );
            })}
          </div>
          {sizeError && (
            <p role="alert" dir="rtl" lang="ar" style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 700, margin: '8px 0 0' }}>
              اختار المقاس الأول
            </p>
          )}
          <p dir="rtl" lang="ar" className="pd-size-help">
            {modelInfo && <span>{modelInfo} · </span>}
            <a href={`#${SIZE_GUIDE_ID}`} className="pd-link">
              دليل المقاسات بالسنتيمتر
            </a>
          </p>
        </div>

        <div dir="rtl" lang="ar" style={{ fontSize: 13, fontWeight: 700 }}>
          {!selectedVariant && !colorSoldOut ? null : isOutOfStock ? (
            <span style={{ color: 'var(--danger)' }}>خلصت</span>
          ) : isLowStock ? (
            <span style={{ color: 'var(--accent)' }}>فاضل {selectedVariant!.stock} بس</span>
          ) : (
            <span style={{ color: 'var(--success)' }}>متاح</span>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', border: '1px solid var(--line)' }}>
              <button
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                style={{ width: 44, height: 44, background: 'none', border: 'none', cursor: 'pointer', fontSize: 18 }}
                aria-label="قلل الكمية"
              >
                −
              </button>
              <span style={{ width: 32, textAlign: 'center', fontWeight: 700 }}>{quantity}</span>
              <button
                onClick={() => setQuantity((q) => Math.min(selectedVariant?.stock ?? 20, q + 1))}
                style={{ width: 44, height: 44, background: 'none', border: 'none', cursor: 'pointer', fontSize: 18 }}
                aria-label="زود الكمية"
              >
                +
              </button>
            </div>
            {isOutOfStock && (
              <span dir="rtl" lang="ar" style={{ flex: 1, fontWeight: 700, color: 'var(--danger)' }}>
                {selectedVariant ? 'المقاس ده خلص' : 'اللون ده خلص'}
              </span>
            )}
          </div>

          {!isOutOfStock && (
            // "Order now" goes straight to the one-step checkout; "Add to cart"
            // keeps shopping. Side by side, order now first (right in RTL).
            <div dir="rtl" className="pd-buy-row">
              <button
                className="btn btn-primary pd-buy-now"
                disabled={buying || adding}
                onClick={() => handleAddToCart(true)}
              >
                {buying ? 'لحظة…' : 'اطلب دلوقتي'}
              </button>
              <button className="btn btn-outline pd-add" disabled={adding || buying} onClick={() => handleAddToCart(false)}>
                {adding ? 'بنضيف…' : 'أضف للسلة'}
              </button>
            </div>
          )}
        </div>

        <ul
          aria-label="الشحن والدفع"
          dir="rtl"
          lang="ar"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: '14px 16px',
            border: '1px solid var(--line)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 13,
          }}
        >
          <li>
            <strong>{COD_TEXT_AR}</strong> — بتدفع لما الأوردر يوصلك
          </li>
          <li>
            <strong>{DELIVERY_TEXT_AR}</strong> لكل المحافظات
          </li>
          <li>
            <strong>{EXCHANGE_TEXT_AR}</strong> —{' '}
            <Link href={POLICY_PATH} className="pd-link">
              سياسة الاستبدال والاسترجاع
            </Link>
          </li>
        </ul>

        {sizeGuide}

        {selectedVariant && (
          <p dir="rtl" lang="ar" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
            كود المنتج: <bdi>{selectedVariant.sku}</bdi>
          </p>
        )}
      </div>
      {Toast}
    </div>
  );
}
