'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { formatEGP, formatEgpAr } from '@/lib/money';
import { SHIPPING_ZONES, LOCATION_LABELS_AR, ZONE_LABELS_AR, calculateShippingCost } from '@/lib/shipping';
import { calculateCartDiscount, describeDiscountRule, type DiscountRule } from '@/lib/promotions';
import { EG_MOBILE_RE, normalizePhoneInput } from '@/lib/validation';
import { COD_TEXT_AR, DELIVERY_TEXT_AR, EXCHANGE_TEXT_AR, POLICY_PATH } from '@/lib/store-policy';
import posthog from 'posthog-js';

type CartItem = {
  id: string;
  quantity: number;
  variant: {
    price: number;
    size: string;
    color: string;
    product: { name: string; images: { url: string }[]; category: { slug: string } | null };
  };
};

export type CheckoutOffer = { rule: DiscountRule; label: string };

type FieldName = 'customerName' | 'customerPhone' | 'shippingGovernorate' | 'shippingAddress' | 'customerEmail';

const FIELD_ORDER: FieldName[] = ['customerName', 'customerPhone', 'shippingGovernorate', 'shippingAddress', 'customerEmail'];

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="field-error" role="alert" style={{ margin: '4px 0 0' }}>
      {message}
    </p>
  );
}

/**
 * One-step checkout: name, WhatsApp number, area (from a list) and one
 * address line. Email is optional (shown on request, required only for card
 * payment). Shipping and the total update the moment an area is picked.
 * The phone number is saved as soon as it's valid (abandoned-checkout
 * follow-up — app/api/checkout/lead).
 */
export function CheckoutForm({
  items,
  subtotal,
  paymobEnabled,
  offers,
  customer,
}: {
  items: CartItem[];
  subtotal: number;
  paymobEnabled: boolean;
  offers: CheckoutOffer[];
  customer: { name: string; email: string; phone: string | null } | null;
}) {
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [governorate, setGovernorate] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState(customer?.email ?? '');
  const [showEmail, setShowEmail] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'PAYMOB_CARD'>('COD');

  const [showPromo, setShowPromo] = useState(false);
  const [appliedRule, setAppliedRule] = useState<DiscountRule | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const shipping = governorate ? calculateShippingCost(governorate) : null;
  const discount = useMemo(
    () =>
      calculateCartDiscount(
        items.map((item) => ({
          price: item.variant.price,
          quantity: item.quantity,
          categorySlug: item.variant.product.category?.slug ?? null,
        })),
        appliedRule
      ),
    [items, appliedRule]
  );
  const total = discount.total + (shipping ?? 0);
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);
  const emailVisible = showEmail || paymentMethod === 'PAYMOB_CARD' || !!customer?.email;

  // --- Abandoned-checkout capture -----------------------------------------
  // Sends what's typed so far once the phone number is valid, and again
  // (debounced) as the rest is filled in. Fire-and-forget; never blocks.
  const lastSentRef = useRef('');
  const phoneValid = EG_MOBILE_RE.test(normalizePhoneInput(phone));
  useEffect(() => {
    if (!phoneValid) return;
    const payload = JSON.stringify({
      customerPhone: phone,
      customerName: name,
      shippingGovernorate: governorate,
      shippingAddress: address,
    });
    if (payload === lastSentRef.current) return;
    const t = setTimeout(() => {
      lastSentRef.current = payload;
      fetch('/api/checkout/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }, 700);
    return () => clearTimeout(t);
  }, [phoneValid, phone, name, governorate, address]);

  function clearError(field: FieldName) {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validate(): Partial<Record<FieldName, string>> {
    const e: Partial<Record<FieldName, string>> = {};
    if (name.trim().length < 2) e.customerName = 'اكتب اسمك';
    if (!phoneValid) e.customerPhone = 'اكتب رقم موبايل مصري صحيح، مثلاً 01012345678';
    if (!governorate) e.shippingGovernorate = 'اختار المنطقة';
    if (address.trim().length < 5) e.shippingAddress = 'اكتب العنوان بالتفصيل (الشارع، رقم العمارة، الدور)';
    if (paymentMethod === 'PAYMOB_CARD' && !email.trim()) e.customerEmail = 'الإيميل مطلوب للدفع أونلاين';
    return e;
  }

  function focusFirst(form: HTMLFormElement, errs: Partial<Record<FieldName, string>>) {
    const first = FIELD_ORDER.find((f) => errs[f]);
    if (!first) return;
    const el = form.querySelector<HTMLElement>(`#${first}`);
    el?.focus();
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function applyTypedCode() {
    const code = codeInput.trim();
    if (!code || checkingCode) return;
    setCheckingCode(true);
    setCodeError(null);
    try {
      const res = await fetch('/api/discount-codes/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.valid && data.rule) {
        const rule = data.rule as DiscountRule;
        posthog.capture('discount_applied', { source: 'typed_code', discount_type: rule.type });
        setAppliedRule(rule);
        setCodeInput('');
      } else {
        setCodeError(data.message ?? 'الكود ده مش شغال');
      }
    } catch {
      setCodeError('مشكلة في الاتصال — جرّب تاني');
    } finally {
      setCheckingCode(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    setFormError(null);

    const clientErrors = validate();
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      focusFirst(form, clientErrors);
      return;
    }
    setErrors({});
    setSubmitting(true);

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: name,
          customerPhone: phone,
          customerEmail: emailVisible ? email : '',
          shippingGovernorate: governorate,
          shippingAddress: address,
          paymentMethod,
          couponCode: discount.couponApplied && appliedRule ? appliedRule.code : '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error ?? 'معرفناش نسجّل الطلب — جرّب تاني';
        setFormError(message);
        if (typeof data.field === 'string' && FIELD_ORDER.includes(data.field as FieldName)) {
          const errs = { [data.field as FieldName]: message };
          setErrors(errs);
          focusFirst(form, errs);
        }
        setSubmitting(false);
        return;
      }
      posthog.capture('checkout_submitted', {
        payment_method: paymentMethod,
        item_count: itemCount,
        subtotal,
        total,
        has_discount: discount.couponApplied || discount.bundleAmount > 0,
      });
      window.location.href = data.redirectUrl;
    } catch {
      setFormError('مشكلة في الاتصال — جرّب تاني');
      setSubmitting(false);
    }
  }

  const bundleMessage = discount.bundleGroups.length > 0 ? discount.bundleGroups.map((g) => g.label).join(' + ') : null;

  return (
    <form onSubmit={handleSubmit} noValidate dir="rtl" lang="ar" className="co-form">
      {/* Order summary first, short: what they're buying and for how much. */}
      <section className="co-card" aria-label="طلبك">
        <h2 className="co-h2">
          طلبك <span className="co-muted">({itemCount} {itemCount === 1 ? 'قطعة' : 'قطع'})</span>
        </h2>
        {items.map((item) => (
          <div key={item.id} className="co-row co-item">
            <span dir="auto">
              {item.variant.product.name}
              <span className="co-muted">
                {' '}
                · {item.variant.color} / {item.variant.size} × {item.quantity}
              </span>
            </span>
            <span dir="ltr">{formatEGP(item.variant.price * item.quantity)}</span>
          </div>
        ))}
        {bundleMessage && <div className="co-bundle">🎉 {bundleMessage}</div>}
      </section>

      <section className="co-card" aria-label="بيانات التوصيل">
        <h2 className="co-h2">بيانات التوصيل</h2>

        <div className="field">
          <label htmlFor="customerName">
            الاسم <span className="co-en">Name</span>
          </label>
          <input
            id="customerName"
            name="customerName"
            autoComplete="name"
            placeholder="الاسم بالكامل"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clearError('customerName');
            }}
            aria-invalid={!!errors.customerName}
            aria-describedby={errors.customerName ? 'customerName-error' : undefined}
          />
          <FieldError id="customerName-error" message={errors.customerName} />
        </div>

        <div className="field">
          <label htmlFor="customerPhone">
            رقم الموبايل (واتساب) <span className="co-en">Mobile / WhatsApp</span>
          </label>
          <input
            id="customerPhone"
            name="customerPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            placeholder="01xxxxxxxxx"
            maxLength={18}
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              clearError('customerPhone');
            }}
            onBlur={() => {
              if (phone && !phoneValid) setErrors((p) => ({ ...p, customerPhone: 'الرقم ناقص أو غلط — مثال: 01012345678' }));
            }}
            aria-invalid={!!errors.customerPhone}
            aria-describedby={errors.customerPhone ? 'customerPhone-error' : 'customerPhone-hint'}
          />
          {errors.customerPhone ? (
            <FieldError id="customerPhone-error" message={errors.customerPhone} />
          ) : (
            <p id="customerPhone-hint" className="co-hint">
              هنكلمك أو نبعتلك واتساب على الرقم ده لتأكيد الطلب
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="shippingGovernorate">
            المنطقة <span className="co-en">Area</span>
          </label>
          <select
            id="shippingGovernorate"
            name="shippingGovernorate"
            value={governorate}
            onChange={(e) => {
              setGovernorate(e.target.value);
              clearError('shippingGovernorate');
            }}
            aria-invalid={!!errors.shippingGovernorate}
            aria-describedby={errors.shippingGovernorate ? 'shippingGovernorate-error' : undefined}
          >
            <option value="" disabled>
              اختار المحافظة / المنطقة
            </option>
            {SHIPPING_ZONES.map((zone) => (
              <optgroup key={zone.id} label={`${ZONE_LABELS_AR[zone.id]} — شحن ${formatEgpAr(zone.rate)}`}>
                {zone.locations.map((location) => (
                  <option key={location} value={location}>
                    {LOCATION_LABELS_AR[location]} — {location}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <FieldError id="shippingGovernorate-error" message={errors.shippingGovernorate} />
        </div>

        <div className="field">
          <label htmlFor="shippingAddress">
            العنوان <span className="co-en">Address</span>
          </label>
          <input
            id="shippingAddress"
            name="shippingAddress"
            autoComplete="street-address"
            placeholder="الحي، الشارع، رقم العمارة، الدور، علامة مميزة"
            maxLength={300}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              clearError('shippingAddress');
            }}
            aria-invalid={!!errors.shippingAddress}
            aria-describedby={errors.shippingAddress ? 'shippingAddress-error' : undefined}
          />
          <FieldError id="shippingAddress-error" message={errors.shippingAddress} />
        </div>

        {emailVisible ? (
          <div className="field">
            <label htmlFor="customerEmail">
              الإيميل {paymentMethod === 'PAYMOB_CARD' ? '' : '(اختياري)'} <span className="co-en">Email</span>
            </label>
            <input
              id="customerEmail"
              name="customerEmail"
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearError('customerEmail');
              }}
              aria-invalid={!!errors.customerEmail}
              aria-describedby={errors.customerEmail ? 'customerEmail-error' : undefined}
            />
            <FieldError id="customerEmail-error" message={errors.customerEmail} />
          </div>
        ) : (
          <button type="button" className="co-link" onClick={() => setShowEmail(true)}>
            + إضافة إيميل (اختياري)
          </button>
        )}

        {paymobEnabled && (
          <fieldset className="co-pay">
            <legend className="co-label">طريقة الدفع</legend>
            <label className="co-radio">
              <input type="radio" name="paymentMethod" checked={paymentMethod === 'COD'} onChange={() => setPaymentMethod('COD')} />
              الدفع عند الاستلام (كاش)
            </label>
            <label className="co-radio">
              <input
                type="radio"
                name="paymentMethod"
                checked={paymentMethod === 'PAYMOB_CARD'}
                onChange={() => setPaymentMethod('PAYMOB_CARD')}
              />
              ادفع أونلاين (كارت / Apple Pay)
            </label>
          </fieldset>
        )}
      </section>

      <section className="co-card" aria-label="الحساب">
        {/* Promo code: one tap away, so it never distracts from the 4 fields. */}
        {!showPromo && !appliedRule ? (
          <button type="button" className="co-link" onClick={() => setShowPromo(true)} style={{ marginBottom: 10 }}>
            عندك كود خصم؟
          </button>
        ) : (
          <div style={{ marginBottom: 12 }}>
            {offers.length > 0 && !appliedRule && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                {offers.map(({ rule, label }) => {
                  const belowMinimum = discount.subtotal - discount.bundleAmount < rule.minSubtotal;
                  return (
                    <button
                      key={rule.code}
                      type="button"
                      className="co-offer"
                      disabled={belowMinimum}
                      onClick={() => {
                        posthog.capture('discount_applied', { source: 'checkout_offer', discount_type: rule.type });
                        setAppliedRule(rule);
                        setCodeError(null);
                      }}
                    >
                      <strong dir="ltr">{rule.code}</strong> — {label} · {describeDiscountRule(rule)}
                      {rule.minSubtotal > 0 && ` · min. ${formatEGP(rule.minSubtotal)}`}
                    </button>
                  );
                })}
              </div>
            )}
            {!appliedRule && (
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="couponCode"
                  aria-label="كود الخصم"
                  className="co-input"
                  placeholder="اكتب الكود"
                  dir="ltr"
                  value={codeInput}
                  autoComplete="off"
                  onChange={(e) => {
                    setCodeInput(e.target.value);
                    setCodeError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyTypedCode();
                    }
                  }}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={checkingCode || codeInput.trim().length === 0}
                  onClick={applyTypedCode}
                >
                  {checkingCode ? '…' : 'تطبيق'}
                </button>
              </div>
            )}
            {codeError && (
              <p className="field-error" role="alert" style={{ margin: '4px 0 0' }}>
                {codeError}
              </p>
            )}
            {appliedRule && (
              <p style={{ fontSize: 13, margin: 0, color: discount.couponApplied ? 'var(--success)' : 'var(--danger)' }}>
                {discount.couponApplied
                  ? `تم تطبيق كود ${appliedRule.code} — ${describeDiscountRule(appliedRule)}`
                  : `الكود ${appliedRule.code} محتاج طلب بـ ${formatEGP(appliedRule.minSubtotal)} على الأقل`}{' '}
                <button type="button" className="co-link" onClick={() => setAppliedRule(null)}>
                  إلغاء
                </button>
              </p>
            )}
          </div>
        )}

        <div className="co-row">
          <span>المنتجات</span>
          <span dir="ltr">{formatEGP(subtotal)}</span>
        </div>
        {discount.bundleGroups.map((g) => (
          <div key={g.categorySlug} className="co-row co-discount">
            <span>{g.label}</span>
            <span dir="ltr">-{formatEGP(g.amount)}</span>
          </div>
        ))}
        {discount.couponApplied && (
          <div className="co-row co-discount">
            <span>خصم ({appliedRule?.code})</span>
            <span dir="ltr">-{formatEGP(discount.couponAmount)}</span>
          </div>
        )}
        <div className="co-row" aria-live="polite">
          <span>الشحن{governorate ? ` (${LOCATION_LABELS_AR[governorate as keyof typeof LOCATION_LABELS_AR] ?? governorate})` : ''}</span>
          {shipping === null ? <span className="co-muted">اختار المنطقة</span> : <span dir="ltr">{formatEGP(shipping)}</span>}
        </div>
        <div className="co-row co-total" aria-live="polite">
          <span>الإجمالي</span>
          <span dir="ltr">{formatEGP(total)}</span>
        </div>

        {/* The three promises, right above the button. */}
        <p className="co-trust">
          {paymentMethod === 'COD' ? COD_TEXT_AR : 'دفع أونلاين آمن'} · {DELIVERY_TEXT_AR} · {EXCHANGE_TEXT_AR}
          <br />
          <Link href={POLICY_PATH} target="_blank" className="co-policy-link">
            سياسة الاستبدال والاسترجاع
          </Link>
        </p>

        {formError && (
          <p className="field-error" role="alert" style={{ margin: '0 0 10px', fontSize: 14 }}>
            {formError}
          </p>
        )}

        <button type="submit" className="btn btn-primary co-submit" disabled={submitting}>
          {submitting ? 'جاري تسجيل الطلب…' : `تأكيد الطلب · ${formatEGP(total)}`}
        </button>
      </section>
    </form>
  );
}
