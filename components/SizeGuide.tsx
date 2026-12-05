import type { MeasurementKey, Range, SizeChartData } from '@/lib/sizing/measurements';
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS_AR, measurementUnit } from '@/lib/sizing/measurements';
import { whatsappLink } from '@/lib/store-policy';

// Product-page size guide: the product's verified size chart as a plain table
// in centimetres, plus the "model is 180 cm wearing L" line, so shoppers can
// pick a size without asking. Server-renderable (no state).

// The smallest and largest rows of a height/weight column are open-ended in
// practice (stored as the finder's 120–230 cm input limits), so they read
// "167 أو أقل" and "190+" instead of "120–167" and "190–230".
function formatRange(r: Range | undefined, edge: 'first' | 'last' | null): string {
  if (!r) return '—';
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  if (r.min === r.max) return fmt(r.min);
  if (edge === 'first') return `${fmt(r.max)} أو أقل`;
  if (edge === 'last') return `${fmt(r.min)}+`;
  return `${fmt(r.min)}–${fmt(r.max)}`;
}

const OPEN_ENDED: MeasurementKey[] = ['HEIGHT', 'WEIGHT'];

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
                      {MEASUREMENT_LABELS_AR[k]}
                      {flat && (k === 'CHEST' || k === 'WAIST' || k === 'HIPS') ? ' (عرض)' : ''}
                      <span className="sg-unit"> {measurementUnit(k) === 'kg' ? 'كجم' : 'سم'}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chart.sizes.map((s, i) => (
                  <tr key={s.size}>
                    <th scope="row" dir="ltr">
                      {s.size}
                    </th>
                    {keys.map((k) => {
                      const edge =
                        !OPEN_ENDED.includes(k) || chart.sizes.length < 2
                          ? null
                          : i === 0
                            ? 'first'
                            : i === chart.sizes.length - 1
                              ? 'last'
                              : null;
                      const text = formatRange(s.measurements[k], edge);
                      // Number ranges stay LTR ("168–176" would flip in RTL); the Arabic "أو أقل" reads RTL.
                      return (
                        <td key={k} dir={edge === 'first' ? 'rtl' : 'ltr'}>
                          {text}
                        </td>
                      );
                    })}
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
