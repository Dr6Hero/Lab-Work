import { useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { LabResult } from '../types';
import { formatTestDate } from '../lib/utils';
import { getTranslations, type AppLang } from '../lib/i18n';

interface MetricTrendChartProps {
  visits: LabResult[];
  lang?: AppLang;
}

interface DataPoint {
  date: string;
  value: number;
  unit: string;
  raw: string;
}

function parseNumeric(val: string): number | null {
  const m = val.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const num = Number(m[0]);
  return Number.isFinite(num) ? num : null;
}

export function MetricTrendChart({ visits, lang = 'en' }: MetricTrendChartProps) {
  const t = getTranslations(lang);

  const seriesMap = useMemo(() => {
    const map = new Map<string, { label: string; points: DataPoint[] }>();
    // Sort oldest -> newest for trend line
    const chrono = [...visits].sort((a, b) => (a.testDate || '').localeCompare(b.testDate || ''));
    for (const v of chrono) {
      for (const m of v.metrics || []) {
        const key = m.name.trim().toLowerCase();
        const num = parseNumeric(m.value || '');
        if (!key || num === null) continue;
        const existing = map.get(key);
        const point: DataPoint = {
          date: v.testDate || '',
          value: num,
          unit: m.unit || '',
          raw: m.value,
        };
        if (existing) existing.points.push(point);
        else map.set(key, { label: m.name.trim(), points: [point] });
      }
    }
    return map;
  }, [visits]);

  const metricKeys = useMemo(
    () => Array.from(seriesMap.entries()).filter(([, s]) => s.points.length >= 2),
    [seriesMap]
  );

  const [selectedKey, setSelectedKey] = useState<string>('');
  if (metricKeys.length === 0) return null;

  const activeEntry =
    metricKeys.find(([k]) => k === selectedKey) || metricKeys[0];
  const activeSeries = activeEntry[1];
  const pts = activeSeries.points;

  const width = 520;
  const height = 180;
  const padX = 44;
  const padY = 26;

  const values = pts.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal || Math.max(Math.abs(maxVal) * 0.2, 1);

  const coords = pts.map((p, idx) => {
    const x =
      pts.length === 1
        ? width / 2
        : padX + (idx / (pts.length - 1)) * (width - padX * 2);
    const y =
      height -
      padY -
      ((p.value - minVal) / span) * (height - padY * 2);
    return { x, y, p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const latest = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const delta = latest.value - prev.value;

  return (
    <section
      dir={t.isAr ? 'rtl' : 'ltr'}
      className="bg-[#F8FAFA] border border-[#DDE5E5] rounded-2xl p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#0B6A6C]" />
          <h3 className="text-xs font-bold text-[#112426]">{t.trendChartTitle}</h3>
        </div>
        {metricKeys.length > 1 ? (
          <select
            value={activeEntry[0]}
            onChange={(e) => setSelectedKey(e.target.value)}
            className="min-h-[34px] px-2.5 rounded-lg border border-[#DDE5E5] bg-white text-xs font-medium text-[#112426]"
          >
            {metricKeys.map(([key, s]) => (
              <option key={key} value={key}>
                {s.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-xs font-semibold text-[#0B6A6C]">{activeSeries.label}</span>
        )}
      </div>

      <div dir="ltr" className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-44 block"
          role="img"
          aria-label={`${activeSeries.label} trend chart`}
        >
          {/* Baseline */}
          <line
            x1={padX}
            y1={height - padY}
            x2={width - padX}
            y2={height - padY}
            stroke="#DDE5E5"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={padY}
            x2={width - padX}
            y2={padY}
            stroke="#EEF3F3"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <polyline
            fill="none"
            stroke="#0B6A6C"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polyline}
          />
          {coords.map(({ x, y, p }, i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="4.5" fill="#0B6A6C" stroke="#FFFFFF" strokeWidth="2" />
              <text
                x={x}
                y={y - 10}
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill="#112426"
              >
                {p.raw}
              </text>
              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                fontSize="9.5"
                fill="#6E8285"
              >
                {p.date.slice(5) || p.date}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#526669] flex-wrap gap-2">
        <span>
          {t.latestVisit}:{' '}
          <strong dir="ltr" className="font-mono text-[#112426]">
            {latest.raw} {latest.unit}
          </strong>{' '}
          (<span dir="ltr">{formatTestDate(latest.date)}</span>)
        </span>
        <span dir="ltr" className="font-mono font-semibold text-[#0B6A6C]">
          {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)} {latest.unit}
        </span>
      </div>
    </section>
  );
}
