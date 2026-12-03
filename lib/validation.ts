import { z } from 'zod';
import { GOVERNORATES } from '@/lib/shipping';

export const addToCartSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().min(1).max(20),
  // 'add' (Add to Cart) adds to the line; 'set' (Buy Now) makes the line
  // exactly `quantity`, so Buy Now never checks out a doubled quantity.
  mode: z.enum(['add', 'set']).default('add'),
});

export const updateCartItemSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.number().int().min(1).max(20),
});

export const removeCartItemSchema = z.object({
  itemId: z.string().min(1),
});

export const wishlistToggleSchema = z.object({
  productId: z.string().min(1),
});

/**
 * Normalises a typed Egyptian mobile number to 01xxxxxxxxx: strips spaces,
 * dashes and brackets, converts Arabic-Indic / Persian digits (٠١٢ / ۰۱۲ —
 * common on Arabic phone keyboards) and drops a +20 / 0020 / +2 prefix.
 * Shared by the checkout form (client) and the server schema.
 */
export function normalizePhoneInput(raw: string): string {
  let v = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '');
  if (v.startsWith('+')) v = v.slice(1);
  if (v.startsWith('00')) v = v.slice(2);
  // Country code 20, with or without the national 0: 2010… / 20010… → 010…
  if (/^20\d{10,11}$/.test(v)) v = v.slice(2);
  // National number typed without its leading 0 (e.g. after +20): 10… → 010…
  if (/^1[0125]\d{8}$/.test(v)) v = `0${v}`;
  return v;
}

export const EG_MOBILE_RE = /^01[0125][0-9]{8}$/;

// One-step checkout: name, phone, area, one address line. Email is optional
// (required only for online card payment, which Paymob needs).
export const checkoutSchema = z.object({
  customerName: z.string().trim().min(2, 'اكتب اسمك').max(120),
  customerPhone: z.preprocess(
    (val) => (typeof val === 'string' ? normalizePhoneInput(val) : val),
    z.string().regex(EG_MOBILE_RE, 'اكتب رقم موبايل مصري صحيح، مثلاً 01012345678')
  ),
  customerEmail: z.string().trim().toLowerCase().email('الإيميل مش صحيح').optional().or(z.literal('')),
  shippingGovernorate: z.enum(GOVERNORATES as unknown as [string, ...string[]], {
    errorMap: () => ({ message: 'اختار المنطقة' }),
  }),
  // Everything else about the address in one line (street, building, floor,
  // landmark). Stored in Order.shippingStreet; lib/orders.ts derives the city
  // from shippingGovernorate.
  shippingAddress: z.string().trim().min(5, 'اكتب العنوان بالتفصيل').max(300),
  paymentMethod: z.enum(['COD', 'PAYMOB_CARD']),
  couponCode: z.string().trim().max(40).optional().or(z.literal('')),
}).superRefine((data, ctx) => {
  // Paymob's billing_data requires an email; Cash on Delivery does not.
  if (data.paymentMethod === 'PAYMOB_CARD' && !data.customerEmail) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'الإيميل مطلوب للدفع أونلاين',
      path: ['customerEmail'],
    });
  }
});

// Saved as soon as a valid phone is typed at checkout (abandoned-checkout
// follow-up). Everything but the phone is optional and best-effort.
export const checkoutLeadSchema = z.object({
  customerPhone: z.preprocess(
    (val) => (typeof val === 'string' ? normalizePhoneInput(val) : val),
    z.string().regex(EG_MOBILE_RE)
  ),
  customerName: z.string().trim().max(120).optional().or(z.literal('')),
  shippingGovernorate: z.string().trim().max(60).optional().or(z.literal('')),
  shippingAddress: z.string().trim().max(300).optional().or(z.literal('')),
});

export const customerSignupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
  phone: z.preprocess((val) => {
    if (typeof val !== 'string' || val.trim() === '') return undefined;
    return normalizePhoneInput(val);
  }, z.string().regex(EG_MOBILE_RE, 'Enter a valid Egyptian phone number (e.g. 010xxxxxxxx or +2010xxxxxxxx)').optional()),
});

export const customerLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const trackOrderSchema = z.object({
  // Optional: when provided, tracking uses the original order-number+phone
  // lookup (a specific, exact order). When omitted, tracking falls back to
  // phone-only lookup — see app/api/track-order/route.ts for how each path
  // bounds what it exposes.
  orderNumber: z.string().trim().min(3).max(40).optional().or(z.literal('')),
  phone: z.preprocess((val) => {
    if (typeof val !== 'string') return val;
    return normalizePhoneInput(val);
  }, z.string().regex(EG_MOBILE_RE, 'Enter a valid Egyptian phone number (e.g. 010xxxxxxxx or +2010xxxxxxxx)')),
});

export const variantInputSchema = z.object({
  id: z.string().optional(),
  size: z.string().trim().min(1).max(20),
  color: z.string().trim().min(1).max(40),
  colorHex: z.string().trim().max(20).optional().or(z.literal('')),
  sku: z.string().trim().min(1).max(60),
  priceEGP: z.number().positive(),
  compareAtPriceEGP: z.number().positive().optional().nullable(),
  stock: z.number().int().min(0),
  lowStockThreshold: z.number().int().min(0).optional(),
  active: z.boolean().optional(),
});

export const productInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(160)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase letters, numbers and hyphens'),
  description: z.string().trim().min(1),
  status: z.enum(['ACTIVE', 'DRAFT', 'ARCHIVED', 'POS_ONLY']),
  categoryId: z.string().optional().nullable(),
  // Size chart for this product; overrides its category's chart. null/'' = inherit.
  sizeChartId: z.string().optional().nullable(),
  // "الموديل طوله 180 ولابس L" — shown under the size guide. Optional.
  modelInfo: z.string().trim().max(160).optional().nullable(),
  newCategoryName: z.string().trim().max(80).optional(),
  images: z
    .array(
      z.object({
        // Absolute URLs, data: URLs (admin uploads), or site-relative paths
        // like /products/x.jpg (seeded images) — z.string().url() rejects the last.
        url: z
          .string()
          .trim()
          .min(1)
          .refine((v) => v.startsWith('/') || /^(https?|data):/i.test(v), 'Image must be a URL, uploaded file, or /path'),
        altText: z.string().optional(),
        colorValue: z.string().optional(),
      })
    )
    .default([]),
  variants: z.array(variantInputSchema).min(1, 'At least one variant is required'),
});

export const posSaleSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(999),
      })
    )
    .min(1, 'Add at least one item to the sale.'),
  discountEGP: z.number().min(0).optional(),
  customerName: z.string().trim().max(120).optional().or(z.literal('')),
  customerPhone: z.string().trim().max(30).optional().or(z.literal('')),
  customerEmail: z.string().trim().toLowerCase().email().optional().or(z.literal('')),
  paymentMethod: z.enum(['POS_CASH', 'POS_CARD']),
});

export const orderStatusUpdateSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']),
});
