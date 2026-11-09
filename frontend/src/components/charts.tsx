// Small server-rendered charts for the admin dashboard (plain HTML + CSS, no chart library).
// Rules: one hue per single series, thin bars with a 4px rounded end, hairline grid, hover tooltip,
// values in text colours (never the bar colour) and a table view for every chart.

type Point = { label: string; value: number };

function niceMax(n: number) {
  // keep the middle tick a whole number
  if (n <= 4) return 4;
  if (n <= 10) return 10;
  const p = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / p) * p;
}

function TableView({ data, label }: { data: Point[]; label: string }) {
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer text-muted hover:text-heading">Show as table</summary>
      <table className="mt-2 w-full text-left">
        <thead>
          <tr className="border-b border-line text-muted">
            <th className="py-1 font-semibold">{label}</th>
            <th className="py-1 text-right font-semibold">Count</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label} className="border-b border-line/60">
              <td className="py-1">{d.label}</td>
              <td className="py-1 text-right tabular-nums">{d.value.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Vertical columns over time (e.g. sign-ups per week). */
export function ColumnChart({ data, barClass = "bg-chart-student", axisLabel }: { data: Point[]; barClass?: string; axisLabel: string }) {
  if (!data.length) return <p className="py-8 text-center text-sm text-muted">No data in the last 12 weeks.</p>;
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const peak = data.reduce((a, b) => (b.value > a.value ? b : a));
  return (
    <figure>
      <div className="relative flex h-44 pl-8">
        {/* y-axis ticks + hairline grid */}
        {[0, 0.5, 1].map((t) => (
          <div key={t} className="absolute right-0 left-8 border-t border-chart-grid" style={{ bottom: `${t * 100}%` }}>
            <span className="absolute -top-2 -left-8 w-6 text-right text-[11px] text-muted tabular-nums">{Math.round(max * t)}</span>
          </div>
        ))}
        <div className="relative flex flex-1 items-end justify-around gap-0.5">
          {data.map((d) => (
            <div key={d.label} className="group relative flex h-full flex-1 items-end justify-center" tabIndex={0}>
              <div
                className={`w-full max-w-6 rounded-t-[4px] ${barClass} group-hover:opacity-80`}
                style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 2 : 0 }}
              />
              {d === peak && d.value > 0 && (
                <span className="absolute text-[11px] font-semibold text-heading tabular-nums" style={{ bottom: `calc(${(d.value / max) * 100}% + 2px)` }}>
                  {d.value}
                </span>
              )}
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-[2px] border border-line bg-surface px-2 py-1 text-xs shadow group-hover:block group-focus:block"
              >
                <span className="text-muted">{d.label}:</span> <span className="font-semibold text-heading">{d.value}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between pl-8 text-[11px] text-muted">
        <span>{data[0]!.label}</span>
        <span>{data[data.length - 1]!.label}</span>
      </div>
      <TableView data={data} label={axisLabel} />
    </figure>
  );
}

/** Horizontal bars, largest first (e.g. members per major). */
export function BarList({ data, barClass = "bg-chart-student", label }: { data: Point[]; barClass?: string; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure>
      <ul className="space-y-2">
        {data.map((d) => (
          <li key={d.label} className="text-sm">
            <div className="flex justify-between gap-2">
              <span className="truncate">{d.label}</span>
              <span className="font-semibold text-heading tabular-nums">{d.value}</span>
            </div>
            <div className="mt-0.5 h-2.5 bg-chart-grid/60">
              <div className={`h-2.5 rounded-r-[4px] ${barClass}`} style={{ width: `${(d.value / max) * 100}%` }} title={`${d.label}: ${d.value}`} />
            </div>
          </li>
        ))}
      </ul>
      <TableView data={data} label={label} />
    </figure>
  );
}

/** One bar split into parts (e.g. students / interns / graduates), with a legend and labels. */
export function SplitBar({ parts }: { parts: { label: string; value: number; barClass: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <figure>
      <div className="flex h-6 gap-0.5 overflow-hidden rounded-[4px]" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
        {parts.map((p) =>
          p.value ? <div key={p.label} className={p.barClass} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${p.value}`} /> : null,
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className={`size-3 rounded-[2px] ${p.barClass}`} aria-hidden="true" />
            {p.label}
            <span className="font-semibold text-heading tabular-nums">{p.value}</span>
            <span className="text-muted">({Math.round((p.value / total) * 100)}%)</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function StatTile({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "alert" }) {
  return (
    <div className={`card p-4 ${tone === "alert" && value > 0 ? "border-l-4 border-l-brand" : ""}`}>
      <p className="text-xs font-semibold text-muted uppercase">{label}</p>
      <p className="mt-1 text-3xl font-bold text-heading tabular-nums">{value.toLocaleString()}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
