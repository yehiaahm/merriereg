import type { MeasurementKey, Range, SizeChartData } from '@/lib/sizing/measurements';
import { MEASUREMENT_KEYS, measurementUnit } from '@/lib/sizing/measurements';
import { whatsappLink } from '@/lib/store-policy';

// Product-page size guide: the product's verified size chart as a plain table
// in centimetres, plus the "model is 180 cm wearing L" line, so shoppers can
// pick a size without asking. Server-renderable (no state).

const LABELS_AR: Record<MeasurementKey, string> = {
  HEIGHT: 'الطول',
  WEIGHT: 'الوزن',
  CHEST: 'الصدر',
  WAIST: 'الوسط',
  HIPS: 'الأرداف',
  INSEAM: 'طول الرجل من الداخل',
  LENGTH: 'طول القطعة',
  SHOULDER: 'الكتف',
  SLEEVE: 'الكم',
};

function formatRange(r: Range | undefined): string {
  if (!r) return '—';
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return r.min === r.max ? fmt(r.min) : `${fmt(r.min)}–${fmt(r.max)}`;
}

export const SIZE_GUIDE_ID = 'size-guide';

export function SizeGuide({
  chart,
  modelInfo,
  productName,
}: {
  chart: SizeChartData | null;
  modelInfo: string | null;
  productName: string;
}) {
  const keys = chart ? MEASUREMENT_KEYS.filter((k) => chart.sizes.some((s) => s.measurements[k])) : [];
  const flat = chart?.basis === 'GARMENT' && chart.garmentFlat;
  const ask = whatsappLink(`مساء الخير، عايز أعرف مقاسي في ${productName}. طولي ___ ووزني ___`);

  return (
    <section id={SIZE_GUIDE_ID} dir="rtl" lang="ar" className="sg" aria-label="دليل المقاسات">
      <h2 className="sg-title">دليل المقاسات (بالسنتيمتر)</h2>
      {modelInfo && <p className="sg-model">📏 {modelInfo}</p>}

      {chart && keys.length > 0 ? (
        <>
          <div className="sg-scroll">
            <table className="sg-table">
              <thead>
                <tr>
                  <th scope="col">المقاس</th>
                  {keys.map((k) => (
                    <th key={k} scope="col">
                      {LABELS_AR[k]}
                      {flat && (k === 'CHEST' || k === 'WAIST' || k === 'HIPS') ? ' (عرض)' : ''}
                      <span className="sg-unit"> {measurementUnit(k) === 'kg' ? 'كجم' : 'سم'}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chart.sizes.map((s) => (
                  <tr key={s.size}>
                    <th scope="row" dir="ltr">
                      {s.size}
                    </th>
                    {keys.map((k) => (
                      <td key={k} dir="ltr">
                        {formatRange(s.measurements[k])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sg-note">
            {chart.basis === 'GARMENT'
              ? flat
                ? 'المقاسات دي للقطعة نفسها وهي مفرودة على الأرض (العرض = نص المحيط).'
                : 'المقاسات دي للقطعة نفسها.'
              : 'المقاسات دي لجسمك — اختار المقاس اللي جسمك جوه الرينج بتاعه.'}
          </p>
          {chart.notes && (
            <p className="sg-note" dir="auto">
              {chart.notes}
            </p>
          )}
        </>
      ) : (
        <p className="sg-note">جدول المقاسات للقطعة دي لسه هيتضاف.</p>
      )}

      {ask && (
        <p className="sg-note">
          لسه محتار؟{' '}
          <a href={ask} target="_blank" rel="noopener" className="sg-link">
            ابعتلنا طولك ووزنك على واتساب
          </a>{' '}
          ونقولك مقاسك.
        </p>
      )}
    </section>
  );
}
