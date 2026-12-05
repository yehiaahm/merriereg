'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  recommendSize,
  inputFieldsForChart,
  type CustomerMeasurements,
  type Confidence,
  type SizeRecommendation,
} from '@/lib/sizing/engine';
import { validateMeasurements, type MeasurementErrors, type MeasurementFormValues } from '@/lib/sizing/input';
import {
  CUSTOMER_LIMITS,
  MEASUREMENT_LABELS_AR,
  unitAr,
  chartColumns,
  formatRange,
  measurementUnit,
  type CustomerMeasurementKey,
  type FitPreference,
  type SizeChartData,
} from '@/lib/sizing/measurements';
import posthog from 'posthog-js';

type Variant = { size: string; color: string; stock: number; active: boolean };

const FIT_OPTIONS: { value: FitPreference; label: string; hint: string }[] = [
  { value: 'SLIM', label: 'ضيق', hint: 'قريب من الجسم' },
  { value: 'REGULAR', label: 'عادي', hint: 'المقاس الطبيعي' },
  { value: 'OVERSIZED', label: 'واسع', hint: 'أوسع شوية' },
];

// Arabic tips for the shopper-facing form (the English MEASURING_TIPS are
// shared with the admin side).
const TIPS_AR: Record<CustomerMeasurementKey, string> = {
  HEIGHT: 'وانت واقف مفرود ومن غير جزمة.',
  WEIGHT: 'وزنك دلوقتي.',
  CHEST: 'حوالين أعرض حتة في صدرك، تحت الباط، والشريط مستوي.',
  WAIST: 'حوالين وسطك، مكان ما بتلبس البنطلون عادة.',
  HIPS: 'حوالين أعرض حتة في الأرداف، ورجليك جنب بعض.',
  INSEAM: 'من بين الرجلين لحد الأرض من جوه الرجل، من غير جزمة.',
};


const CONFIDENCE_COPY: Record<Confidence, { label: string; level: number; text: string }> = {
  high: {
    label: 'متأكدين جدًا',
    level: 3,
    text: 'مقاساتك جوه رينج المقاس ده في الجدول بشكل مريح.',
  },
  medium: {
    label: 'متأكدين لحد كبير',
    level: 2,
    text: 'مناسب، بس فيه شوية احتمال — شوف الملاحظات تحت.',
  },
  low: {
    label: 'تقريبي',
    level: 1,
    text: 'خده كترشيح تقريبي وقارنه بجدول المقاسات تحت.',
  },
};

export function SizeFinder({
  productName,
  chart,
  variants,
  selectedColor,
  onApply,
}: {
  productName: string;
  chart: SizeChartData | null;
  variants: Variant[];
  selectedColor: string;
  // Called with the variant's own size label; the parent selects it.
  onApply: (size: string) => void;
}) {
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);

  const fields = useMemo(() => (chart ? inputFieldsForChart(chart) : { required: [], optional: [] }), [chart]);
  const [values, setValues] = useState<MeasurementFormValues>({});
  const [errors, setErrors] = useState<MeasurementErrors>({});
  const [fit, setFit] = useState<FitPreference>('REGULAR');
  // The validated measurements behind the result currently shown. Kept in
  // memory only — nothing is sent anywhere or written to storage.
  const [submitted, setSubmitted] = useState<CustomerMeasurements | null>(null);
  const [submittedFit, setSubmittedFit] = useState<FitPreference>('REGULAR');

  // The result is derived, not stored: if the shopper changes colour while the
  // dialog is open (or after), availability is re-checked against that colour.
  const recommendation: SizeRecommendation | null = useMemo(() => {
    if (!chart || !submitted) return null;
    return recommendSize(
      chart,
      { measurements: submitted, preferredFit: submittedFit === 'REGULAR' ? null : submittedFit },
      variants,
      selectedColor
    );
  }, [chart, submitted, submittedFit, variants, selectedColor]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start on the first field rather than the close button (unless a result is showing).
      if (!submitted) dialog.querySelector<HTMLInputElement>('.sf-grid input')?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!recommendation) return;
    if (recommendation.status === 'needs_more_measurements' || recommendation.status === 'insufficient_data') {
      // The form is showing again: put the cursor on the measurement we're asking for.
      const next = recommendation.suggestedMeasurements[0];
      if (next) document.getElementById(`${uid}-${next}`)?.focus();
    } else {
      resultRef.current?.focus();
    }
  }, [submitted, recommendation?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!chart) {
    // Nothing to recommend between when the product comes in a single size
    // (a cap, a bag...), so don't show a note about missing recommendations.
    if (new Set(variants.map((v) => v.size)).size <= 1) return null;
    return (
      <p style={{ fontSize: 12, color: 'var(--ink-soft)', margin: 0 }}>
        ترشيح المقاس لسه مش متاح للقطعة دي.
      </p>
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!chart) return;
    const result = validateMeasurements(values, fields);
    setErrors(result.errors);
    if (!result.valid) {
      const firstBad = [...fields.required, ...fields.optional].find((k) => result.errors[k]);
      if (firstBad) document.getElementById(`${uid}-${firstBad}`)?.focus();
      return;
    }
    const nextRecommendation = recommendSize(
      chart,
      { measurements: result.measurements, preferredFit: fit === 'REGULAR' ? null : fit },
      variants,
      selectedColor
    );
    posthog.capture('size_recommendation_generated', {
      recommendation_status: nextRecommendation.status,
      recommendation_confidence: nextRecommendation.confidence ?? null,
      preferred_fit: fit,
    });
    setSubmitted(result.measurements);
    setSubmittedFit(fit);
  }

  function apply(size: string) {
    posthog.capture('size_recommendation_applied', { selected_size: size });
    onApply(size);
    setOpen(false);
  }

  function field(key: CustomerMeasurementKey, required: boolean) {
    const id = `${uid}-${key}`;
    const { min, max } = CUSTOMER_LIMITS[key];
    const err = errors[key];
    return (
      <div className="field" key={key}>
        <label htmlFor={id}>
          {MEASUREMENT_LABELS_AR[key]} <span className="sf-req">{required ? '(مطلوب)' : '(اختياري)'}</span>
        </label>
        <div className="sf-input">
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            placeholder={`${min}–${max}`}
            value={values[key] ?? ''}
            aria-required={required}
            aria-invalid={err ? true : undefined}
            aria-describedby={`${id}-help${err ? ` ${id}-err` : ''}`}
            onChange={(e) => {
              setValues((v) => ({ ...v, [key]: e.target.value }));
              if (err) setErrors((prev) => ({ ...prev, [key]: undefined }));
            }}
          />
          <span aria-hidden="true">{unitAr(key)}</span>
        </div>
        <span id={`${id}-help`} className="sf-help">
          {TIPS_AR[key]}
        </span>
        {err && (
          <span id={`${id}-err`} className="field-error" role="alert">
            {err}
          </span>
        )}
      </div>
    );
  }

  const columns = chartColumns(chart);
  const rec = recommendation;
  const canApply = rec?.status === 'recommended' && rec.recommendedSize;

  return (
    <>
      <button type="button" className="sf-trigger" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 17 17 3l4 4L7 21z" />
          <path d="m7 13 2 2M10 10l2 2M13 7l2 2" />
        </svg>
        اعرف مقاسك
      </button>

      <dialog
        ref={dialogRef}
        className="sf-dialog"
        dir="rtl"
        lang="ar"
        aria-labelledby={`${uid}-title`}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          // Click on the backdrop (the dialog element itself) closes it.
          if (e.target === dialogRef.current) setOpen(false);
        }}
      >
        <div className="sf-head">
          <div>
            <h2 id={`${uid}-title`}>اعرف مقاسك</h2>
            <p className="sf-sub" dir="auto">
              {productName}
            </p>
          </div>
          <button type="button" className="sf-close" onClick={() => setOpen(false)} aria-label="اقفل">
            ×
          </button>
        </div>

        <div className="sf-body">
          {!rec || rec.status === 'needs_more_measurements' || rec.status === 'insufficient_data' ? (
            <form onSubmit={handleSubmit} noValidate>
              <p className="sf-privacy">
                مقاساتك بتتقارن بجدول مقاسات القطعة دي على موبايلك بس، ومش بتتبعتلنا ولا بتتحفظ.
              </p>

              {rec?.status === 'needs_more_measurements' && (
                <div className="sf-note sf-note-info" role="status">
                  <strong>{rec.summary}</strong>
                  {rec.reasons.map((r) => (
                    <div key={r}>{r}</div>
                  ))}
                </div>
              )}
              {rec?.status === 'insufficient_data' && (
                <div className="sf-note sf-note-warn" role="status">
                  <strong>{rec.summary}</strong>
                  {rec.warnings.map((w) => (
                    <div key={w}>{w}</div>
                  ))}
                </div>
              )}

              {fields.required.length === 0 ? (
                <div className="sf-note sf-note-warn" role="status">
                  <strong>مش هنقدر نرشحلك مقاس للقطعة دي.</strong>
                  <div>جدول المقاسات بتاعها مفيهوش مقاسات نقدر نقارنها بمقاساتك. استخدم جدول المقاسات تحت.</div>
                </div>
              ) : (
                <>
                  <div className="sf-grid">{fields.required.map((k) => field(k, true))}</div>
                  {fields.optional.length > 0 && (
                    <>
                      <p className="sf-section">
                        {fields.required.some((k) => k === 'HEIGHT' || k === 'WEIGHT')
                          ? 'ضيف مقاسات جسمك عشان النتيجة تبقى أدق'
                          : 'مقاسات تانية (اختياري)'}
                      </p>
                      <div className="sf-grid">{fields.optional.map((k) => field(k, false))}</div>
                    </>
                  )}

                  <fieldset className="sf-fit">
                    <legend>بتحب اللبس يبقى</legend>
                    <div className="sf-fit-options">
                      {FIT_OPTIONS.map((o) => (
                        <label key={o.value} className="sf-fit-option" data-checked={fit === o.value}>
                          <input type="radio" name={`${uid}-fit`} value={o.value} checked={fit === o.value} onChange={() => setFit(o.value)} />
                          <span>{o.label}</span>
                          <small>{o.hint}</small>
                        </label>
                      ))}
                    </div>
                    <span className="sf-help">بيفرق بس لو انت بين مقاسين.</span>
                  </fieldset>

                  <button type="submit" className="btn btn-primary sf-submit">
                    {rec ? 'حدّث الترشيح' : 'اعرف مقاسي'}
                  </button>
                </>
              )}
            </form>
          ) : (
            <ResultView
              rec={rec}
              selectedColor={selectedColor}
              resultRef={resultRef}
              canApply={!!canApply}
              onApply={apply}
              onEdit={() => setSubmitted(null)}
            />
          )}

          <details className="sf-chart">
            <summary>جدول المقاسات</summary>
            <p className="sf-help" style={{ marginTop: 8 }}>
              {chart.basis === 'BODY'
                ? 'مقاسات الجسم (سم / كجم): الجسم اللي كل مقاس معمول له.'
                : `مقاسات القطعة نفسها (سم)${chart.garmentFlat ? '، وهي مفرودة — الصدر والوسط والأرداف نص المحيط' : ''}، مش مقاسات جسمك.`}
            </p>
            <div className="sf-table-wrap">
              <table className="sf-table">
                <thead>
                  <tr>
                    <th scope="col">المقاس</th>
                    {columns.map((k) => (
                      <th scope="col" key={k}>
                        {MEASUREMENT_LABELS_AR[k]} ({unitAr(k)})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {chart.sizes.map((row) => (
                    <tr key={row.size} data-recommended={rec?.recommendedSize === row.size || undefined}>
                      <th scope="row">{row.size}</th>
                      {columns.map((k) => (
                        <td key={k} dir="ltr">
                          {row.measurements[k] ? formatRange(row.measurements[k]!, '').trim() : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {chart.notes && (
              <p className="sf-help" dir="auto">
                {chart.notes}
              </p>
            )}
          </details>
        </div>
      </dialog>
    </>
  );
}

function ResultView({
  rec,
  selectedColor,
  resultRef,
  canApply,
  onApply,
  onEdit,
}: {
  rec: SizeRecommendation;
  selectedColor: string;
  resultRef: React.RefObject<HTMLHeadingElement | null>;
  canApply: boolean;
  onApply: (size: string) => void;
  onEdit: () => void;
}) {
  const conf = rec.confidence ? CONFIDENCE_COPY[rec.confidence] : null;
  return (
    <div className="sf-result" aria-live="polite">
      {rec.status === 'recommended' && rec.recommendedSize ? (
        <>
          <p className="sf-label">المقاس المناسب ليك</p>
          <div className="sf-rec-row">
            <h3 ref={resultRef} tabIndex={-1} className="sf-size">
              {rec.recommendedSize}
            </h3>
            {conf && (
              <div className="sf-conf" data-level={rec.confidence}>
                <div className="sf-meter" aria-hidden="true">
                  {[1, 2, 3].map((i) => (
                    <span key={i} data-on={i <= conf.level} />
                  ))}
                </div>
                <strong>{conf.label}</strong>
              </div>
            )}
          </div>
          <p className="sf-summary">{rec.summary}</p>
          {conf && <p className="sf-help">{conf.text}</p>}
        </>
      ) : (
        <>
          <p className="sf-label">{rec.status === 'unavailable' ? 'أنسب مقاس مش متاح' : 'مفيش ترشيح'}</p>
          <h3 ref={resultRef} tabIndex={-1} className="sf-heading">
            {rec.summary}
          </h3>
        </>
      )}

      {rec.warnings.length > 0 && (
        <ul className="sf-note sf-note-warn sf-list" aria-label="ملاحظات">
          {rec.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      {rec.status === 'unavailable' && rec.otherColorsWithIdealSize.length > 0 && (
        <p className="sf-note sf-note-info">
          مقاس <bdi>{rec.idealSize}</bdi> متاح في: <bdi>{rec.otherColorsWithIdealSize.join('، ')}</bdi>. اللون اللي اخترته{' '}
          <bdi>{selectedColor}</bdi>.
        </p>
      )}

      {rec.reasons.length > 0 && (
        <>
          <p className="sf-section">ليه المقاس ده</p>
          <ul className="sf-list">
            {rec.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </>
      )}

      {rec.alternativeSize && (
        <div className="sf-alt">
          <span>
            بين مقاسين؟ <strong>{rec.alternativeSize}</strong> كمان قريب منك.
          </span>
          <button type="button" className="sf-link" onClick={() => onApply(rec.alternativeSize!)}>
            خد {rec.alternativeSize} بداله
          </button>
        </div>
      )}

      <p className="sf-help">
        الترشيح مبني على جدول مقاسات القطعة دي، وهو مساعدة مش ضمان للمقاس.
      </p>

      <div className="sf-actions">
        {canApply && (
          <button type="button" className="btn btn-primary" onClick={() => onApply(rec.recommendedSize!)}>
            اختار المقاس ده
          </button>
        )}
        <button type="button" className="btn btn-outline" onClick={onEdit}>
          عدّل المقاسات
        </button>
      </div>
    </div>
  );
}
