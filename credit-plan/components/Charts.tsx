import { monthShort } from "@/lib/dates";

const axisLabel = (month: string) => `${monthShort(month)} ’${month.slice(2, 4)}`;
import { uah } from "@/lib/format";
import type { MonthRow } from "@/lib/types";

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * p;
}

function short(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1)} млн`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} тис`;
  return String(Math.round(n));
}

export function DebtChart({ plan, baseline, startDebt }: { plan: MonthRow[]; baseline: MonthRow[]; startDebt: number }) {
  const W = 760;
  const H = 280;
  const pad = { l: 52, r: 12, t: 14, b: 30 };
  const n = Math.max(plan.length, baseline.length, 2);
  const max = niceMax(startDebt);
  const x = (i: number) => pad.l + (i / n) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const series = (rows: MonthRow[]) => {
    const pts = [[0, startDebt], ...rows.map((r, i) => [i + 1, r.debtEnd])] as [number, number][];
    for (let i = rows.length + 1; i <= n; i++) pts.push([i, 0]);
    return pts.map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  };
  const planPath = series(plan);
  const basePath = series(baseline);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const step = Math.max(1, Math.ceil(n / 8));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Графік залишку боргу за місяцями">
      <defs>
        <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#cff56a" stopOpacity="0.4" />
          <stop offset="1" stopColor="#cff56a" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(max * t)} y2={y(max * t)} stroke="rgba(190,235,225,0.12)" />
          <text x={pad.l - 8} y={y(max * t) + 4} textAnchor="end">
            {short(max * t)}
          </text>
        </g>
      ))}
      {plan.map((r, i) =>
        i % step === 0 ? (
          <text key={i} x={x(i + 1)} y={H - 8} textAnchor="middle">
            {axisLabel(r.month)}
          </text>
        ) : null,
      )}
      <path d={`${planPath} L${x(n)} ${y(0)} L${x(0)} ${y(0)} Z`} fill="url(#area)" />
      <path d={basePath} fill="none" stroke="#ff7a63" strokeWidth="2" strokeDasharray="5 6" />
      <path d={planPath} fill="none" stroke="#cff56a" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

export const ALLOC_COLORS = {
  living: "#5bb6ff",
  travel: "#ffc24d",
  min: "#ff7a63",
  extra: "#cff56a",
  buffer: "#3fe0c5",
  sink: "#e9f3ef",
};

export function AllocationChart({ rows }: { rows: MonthRow[] }) {
  const W = 760;
  const H = 290;
  const pad = { l: 52, r: 8, t: 14, b: 30 };
  const data = rows.slice(0, 18);
  const parts = data.map((r) => ({
    living: r.living,
    travel: r.travel,
    min: r.minTotal,
    extra: r.extraTotal,
    buffer: r.toBuffer,
    sink: r.toSink + r.toPot,
  }));
  const totals = parts.map((p) => p.living + p.travel + p.min + p.extra + p.buffer + p.sink);
  const max = niceMax(Math.max(1, ...totals));
  const bw = (W - pad.l - pad.r) / Math.max(1, data.length);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const keys: (keyof typeof ALLOC_COLORS)[] = ["living", "travel", "min", "extra", "buffer", "sink"];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Розподіл грошей по місяцях">
      {[0, 0.5, 1].map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(max * t)} y2={y(max * t)} stroke="rgba(190,235,225,0.12)" />
          <text x={pad.l - 8} y={y(max * t) + 4} textAnchor="end">
            {short(max * t)}
          </text>
        </g>
      ))}
      {data.map((r, i) => {
        let acc = 0;
        return (
          <g key={r.month}>
            <title>{`${r.month}: ${uah(totals[i])}`}</title>
            {keys.map((k) => {
              const v = parts[i][k];
              if (v <= 0) return null;
              const y0 = y(acc + v);
              const h = y(acc) - y0;
              acc += v;
              return <rect key={k} x={pad.l + i * bw + bw * 0.14} y={y0} width={bw * 0.72} height={Math.max(0, h - 0.5)} rx="2" fill={ALLOC_COLORS[k]} />;
            })}
            {(data.length <= 9 || i % 2 === 0) && (
              <text x={pad.l + i * bw + bw / 2} y={H - 8} textAnchor="middle">
                {axisLabel(r.month)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
