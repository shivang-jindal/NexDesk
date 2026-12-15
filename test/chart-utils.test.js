// test/chart-utils.test.js — Pure helpers behind the sustainability chart
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildChartSeries, barLayout } from '../public/views/chart-utils.js';

const NOW = Date.UTC(2026, 0, 15, 12); // 2026-01-15

describe('buildChartSeries', () => {
  it('zero-fills every day, oldest first, ending today', () => {
    const series = buildChartSeries([], 30, NOW);
    assert.strictEqual(series.length, 30);
    assert.strictEqual(series[0].date, '2025-12-17');
    assert.strictEqual(series[29].date, '2026-01-15');
    assert.ok(series.every(s => s.carbon === 0 && s.energy === 0));
  });

  it('joins logs by date and ignores entries outside the window', () => {
    const series = buildChartSeries([
      { date: '2026-01-14', carbon_footprint: 2.5, energy_kwh: 10 },
      { date: '2026-01-15', carbon_footprint: '1.25', energy_kwh: '3' },
      { date: '2020-01-01', carbon_footprint: 99, energy_kwh: 99 },
    ], 7, NOW);
    assert.strictEqual(series.length, 7);
    assert.strictEqual(series.at(-2).carbon, 2.5);
    assert.strictEqual(series.at(-1).carbon, 1.25);
    assert.strictEqual(series.at(-1).energy, 3);
    assert.strictEqual(series.reduce((a, s) => a + s.carbon, 0), 3.75);
  });

  it('handles a one-day window and null input', () => {
    const series = buildChartSeries(null, 1, NOW);
    assert.strictEqual(series.length, 1);
    assert.strictEqual(series[0].date, '2026-01-15');
  });
});

describe('barLayout', () => {
  it('keeps every bar inside the viewport and scales to the peak', () => {
    const series = buildChartSeries([
      { date: '2026-01-15', carbon_footprint: 4 },
      { date: '2026-01-14', carbon_footprint: 2 },
    ], 7, NOW);
    const { max, bars } = barLayout(series, { width: 100, height: 50, padding: 5, gap: 1 });
    assert.strictEqual(max, 4);
    assert.strictEqual(bars.length, 7);
    for (const bar of bars) {
      assert.ok(bar.x >= 5);
      assert.ok(bar.x + bar.width <= 95 + 1e-9);
      assert.ok(bar.y >= 5 - 1e-9);
      assert.ok(bar.y + bar.height <= 45 + 1e-9);
    }
    const peak = bars.at(-1);
    assert.strictEqual(peak.height, 40);
    assert.ok(bars.every(b => b.height >= 0));
  });

  it('uses a minimum scale of 1 so zero data still renders a baseline', () => {
    const { max, bars } = barLayout([{ date: '2026-01-15', carbon: 0, energy: 0 }]);
    assert.strictEqual(max, 1);
    assert.strictEqual(bars[0].height, 0);
  });
});
