// Every chart in scripts/size-chart-data.mjs must pass the same validation the
// admin API applies, and behave sensibly in the engine.
// Run: npm run test:sizing
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error plain .mjs data module without types
import { SIZE_CHARTS } from '../../scripts/size-chart-data.mjs';
import { sizeChartInputSchema, parseStoredChart } from '../../lib/sizing/chart-schema';
import { recommendSize, inputFieldsForChart } from '../../lib/sizing/engine';

type Entry = { name: string; categorySlugs: string[]; [k: string]: unknown };

const stockAll = ['S', 'M', 'L', 'XL'].map((size) => ({ size, color: 'Grey', stock: 5, active: true }));
const toChart = (c: Entry) =>
  parseStoredChart({ id: c.name, notes: null, fit: null, stretch: null, ...(c as object) } as Parameters<typeof parseStoredChart>[0])!;

describe('owner-supplied size charts', () => {
  for (const c of SIZE_CHARTS as Entry[]) {
    test(`"${c.name}" passes admin validation and is verified`, () => {
      const parsed = sizeChartInputSchema.safeParse(c);
      assert.equal(parsed.success, true, JSON.stringify(parsed.success ? '' : parsed.error.issues));
      assert.equal(c.verified, true);
      assert.ok(String(c.source).length > 10);
    });
  }

  test('sweats chart: asks for height only (garment waist has no ease so is not compared)', () => {
    const chart = toChart((SIZE_CHARTS as Entry[])[0]);
    assert.deepEqual(inputFieldsForChart(chart), { required: ['HEIGHT'], optional: [] });
  });

  test('sweats chart: heights map to the sizes in the table', () => {
    const chart = toChart((SIZE_CHARTS as Entry[])[0]);
    const pick = (h: number) => recommendSize(chart, { measurements: { HEIGHT: h }, preferredFit: null }, stockAll, 'Grey');
    assert.equal(pick(150).recommendedSize, 'S'); // no XS: S is the smallest size
    assert.equal(pick(165).recommendedSize, 'S');
    assert.equal(pick(175).recommendedSize, 'M');
    assert.equal(pick(186).recommendedSize, 'L');
    assert.equal(pick(195).recommendedSize, 'XL');
  });

  test('sweats chart: height-only results are labelled preliminary and never high confidence', () => {
    const chart = toChart((SIZE_CHARTS as Entry[])[0]);
    for (const h of [150, 165, 175, 186, 195]) {
      const r = recommendSize(chart, { measurements: { HEIGHT: h }, preferredFit: null }, stockAll, 'Grey');
      assert.notEqual(r.confidence, 'high');
      assert.equal(r.basis.preliminaryOnly, true);
    }
  });

  for (const c of SIZE_CHARTS as Entry[]) {
    test(`"${c.name}": no XS row, and every whole-cm height from 120 to 230 falls inside exactly one size`, () => {
      const chart = toChart(c);
      assert.ok(!chart.sizes.some((s) => s.size === 'XS'));
      for (let h = 120; h <= 230; h++) {
        const rows = chart.sizes.filter((s) => s.measurements.HEIGHT!.min <= h && h <= s.measurements.HEIGHT!.max);
        assert.equal(rows.length, 1, `${h} cm matches ${rows.map((r) => r.size).join(', ') || 'no size'}`);
      }
    });
  }

  test('hoodie chart: 160, 176 and 189 cm (gaps in the original table) get a recommendation that includes their row', () => {
    const chart = toChart((SIZE_CHARTS as Entry[])[1]);
    for (const [h, size] of [[160, 'S'], [176, 'M'], [189, 'L']] as const) {
      const r = recommendSize(chart, { measurements: { HEIGHT: h }, preferredFit: null }, stockAll, 'Grey');
      assert.equal(r.status, 'recommended');
      // At a row's edge the engine sizes up and offers the table's size as the alternative.
      assert.ok([r.recommendedSize, r.alternativeSize].includes(size), `${h} cm → ${r.recommendedSize}/${r.alternativeSize}`);
    }
  });
});
