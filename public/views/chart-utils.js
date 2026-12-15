// views/chart-utils.js — Pure helpers for the sustainability chart (no DOM, unit-testable)

/**
 * Build a zero-filled daily series for the last `days` days, oldest first.
 * @param {Array<{date: string, carbon_footprint?: number, energy_kwh?: number}>} logs
 * @param {number} days
 * @param {number} now epoch ms
 */
export function buildChartSeries(logs, days = 30, now = Date.now()) {
  const byDate = new Map();
  for (const log of logs || []) {
    if (log?.date) byDate.set(String(log.date).slice(0, 10), log);
  }
  const count = Math.max(1, Math.floor(days));
  const series = [];
  for (let offset = count - 1; offset >= 0; offset--) {
    const date = new Date(now - offset * 86400000).toISOString().slice(0, 10);
    const log = byDate.get(date);
    series.push({
      date,
      carbon: Number(log?.carbon_footprint) || 0,
      energy: Number(log?.energy_kwh) || 0,
    });
  }
  return series;
}

/**
 * Lay bars out in an SVG viewport.
 * @returns {{max: number, bars: Array<{date: string, carbon: number, energy: number, x: number, y: number, width: number, height: number}>}}
 */
export function barLayout(series, { width = 720, height = 200, padding = 16, gap = 2 } = {}) {
  const list = series || [];
  const max = Math.max(1, ...list.map(s => s.carbon));
  const innerWidth = Math.max(0, width - padding * 2);
  const innerHeight = Math.max(0, height - padding * 2);
  const barWidth = list.length ? Math.max(1, (innerWidth - gap * (list.length - 1)) / list.length) : 0;
  const bars = list.map((entry, index) => {
    const barHeight = (entry.carbon / max) * innerHeight;
    return {
      ...entry,
      x: padding + index * (barWidth + gap),
      y: height - padding - barHeight,
      width: barWidth,
      height: barHeight,
    };
  });
  return { max, bars };
}
