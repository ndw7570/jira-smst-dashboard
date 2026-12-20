import type { CSSProperties, ReactNode } from "react";
import { C, fmt, growX, growY, useMotion, type Scale } from "./theme";

export interface Segment {
  value: number;
  color: string;
}

export function Donut({ segments, size, width, children }: { segments: Segment[]; size: number; width: number; children?: ReactNode }) {
  const r = (size - width) / 2;
  const circle = 2 * Math.PI * r;
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  let offset = 0;
  const half = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none" }}>
      <circle cx={half} cy={half} r={r} fill="none" stroke={C.track} strokeWidth={width} />
      {total > 0
        ? segments.map((segment, index) => {
            const length = (circle * segment.value) / total;
            const gap = segments.filter((s) => s.value > 0).length > 1 ? 4 : 0;
            const arc = (
              <circle
                key={index}
                cx={half}
                cy={half}
                r={r}
                fill="none"
                stroke={segment.color}
                strokeWidth={width}
                strokeDasharray={`${Math.max(0, length - gap)} ${circle - length + gap}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${half} ${half})`}
              />
            );
            offset += length;
            return arc;
          })
        : null}
      {children}
    </svg>
  );
}

export function Gauge({
  ratio,
  color,
  size,
  width,
  big,
  small,
  bigSize,
  smallSize,
}: {
  ratio: number | null;
  color: string;
  size: number;
  width: number;
  big: string;
  small?: string;
  bigSize: number;
  smallSize: number;
}) {
  const r = (size - width) / 2;
  const circle = 2 * Math.PI * r;
  const half = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none" }}>
      <circle cx={half} cy={half} r={r} fill="none" stroke={C.track} strokeWidth={width} />
      {ratio !== null && ratio > 0 ? (
        <circle
          cx={half}
          cy={half}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={`${circle * Math.min(1, ratio)} ${circle}`}
          transform={`rotate(-90 ${half} ${half})`}
        />
      ) : null}
      <text x={half} y={small ? half + bigSize * 0.2 : half + bigSize * 0.35} textAnchor="middle" fontSize={bigSize} fontWeight={800} fill={C.ink}>
        {big}
      </text>
      {small ? (
        <text x={half} y={half + bigSize * 0.2 + smallSize * 1.3} textAnchor="middle" fontSize={smallSize} fill={C.ink3}>
          {small}
        </text>
      ) : null}
    </svg>
  );
}

export interface Series {
  values: (number | null)[];
  color: string;
}

function runs(values: (number | null)[]) {
  const result: { index: number; value: number }[][] = [];
  let current: { index: number; value: number }[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length) result.push(current);
      current = [];
    } else current.push({ index, value });
  });
  if (current.length) result.push(current);
  return result;
}

export function Area({
  series,
  labels,
  width,
  height,
  font,
}: {
  series: Series[];
  labels: string[];
  width: number;
  height: number;
  font: number;
}) {
  const pad = { l: font * 2.6, r: 24, t: 20, b: font + 22 };
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = Math.max(1, ...all) * 1.1;
  const n = Math.max(2, labels.length);
  const x = (i: number) => pad.l + ((width - pad.l - pad.r) * i) / (n - 1);
  const y = (v: number) => pad.t + (height - pad.t - pad.b) * (1 - v / max);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ flex: "none" }}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={width - pad.r} y1={y(max * f)} y2={y(max * f)} stroke={C.line} strokeWidth={1.5} />
          <text x={pad.l - 12} y={y(max * f) + font * 0.35} textAnchor="end" fontSize={font} fill={C.ink3}>
            {Math.round(max * f)}
          </text>
        </g>
      ))}
      {series.map((s, si) =>
        runs(s.values).map((run, ri) => {
          const points = run.map((p) => `${x(p.index)},${y(p.value)}`).join(" ");
          const first = run[0];
          const last = run[run.length - 1];
          return (
            <g key={`${si}-${ri}`}>
              <polygon points={`${x(first.index)},${y(0)} ${points} ${x(last.index)},${y(0)}`} fill={s.color} opacity={0.18} />
              <polyline points={points} fill="none" stroke={s.color} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={x(last.index)} cy={y(last.value)} r={8} fill={s.color} />
            </g>
          );
        }),
      )}
      {labels.map((label, i) =>
        label ? (
          <text key={i} x={x(i)} y={height - 8} textAnchor={i === labels.length - 1 ? "end" : "middle"} fontSize={font} fill={C.ink3}>
            {label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export function Spark({ values, color }: { values: number[]; color: string }) {
  const W = 160;
  const H = 56;
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 4 - ((v - min) / (max - min || 1)) * (H - 10)}`).join(" ");
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth={4} strokeLinejoin="round" opacity={0.9} />
    </svg>
  );
}

export interface BarRow {
  id?: string;
  name: string;
  value: number;
  color: string;
}

export function HBars({ rows, font, nameWidth }: { rows: BarRow[]; font: number; nameWidth: number }) {
  const motion = useMotion();
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1, justifyContent: "center" }}>
      {rows.map((row) => (
        <div
          key={row.id ?? row.name}
          style={{ display: "grid", gridTemplateColumns: `${nameWidth}px 1fr 120px`, gap: 16, alignItems: "center", fontSize: font }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.name}</span>
          <div style={{ height: 32, background: C.track, borderRadius: 8, overflow: "hidden" }}>
            <i style={{ display: "block", height: "100%", width: `${(row.value / max) * 100}%`, background: row.color, borderRadius: 8, ...growX(motion) }} />
          </div>
          <b style={{ textAlign: "right" }}>{fmt(row.value)}</b>
        </div>
      ))}
    </div>
  );
}

export function VBars({
  values,
  labels,
  colors,
  font,
  format = fmt,
}: {
  values: (number | null)[];
  labels: string[];
  colors: string | string[];
  font: number;
  format?: (value: number | null) => string;
}) {
  const motion = useMotion();
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 14, flex: 1, minHeight: 0, paddingBottom: font + 12, height: "100%" }}>
      {values.map((value, i) => (
        <div
          key={labels[i]}
          style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", position: "relative" }}
        >
          <b style={{ fontSize: font, marginBottom: 6, whiteSpace: "nowrap" }}>{format(value)}</b>
          <i
            style={{
              display: "block",
              width: "70%",
              height: `${((value ?? 0) / max) * 100}%`,
              minHeight: 6,
              maxHeight: `calc(100% - ${font + 12}px)`,
              borderRadius: "10px 10px 0 0",
              background: Array.isArray(colors) ? colors[i] : colors,
              ...growY(motion),
            }}
          />
          <span style={{ position: "absolute", bottom: -(font + 10), fontSize: font, color: C.ink3, whiteSpace: "nowrap" }}>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

export function Delta({
  diff,
  unit,
  goodUp,
  scale,
  suffix = "직전 30일",
}: {
  diff: number | null;
  unit: string;
  goodUp: boolean | null;
  scale: Scale;
  suffix?: string;
}) {
  if (diff === null) return <span style={{ color: C.ink3 }}>직전 비교 없음</span>;
  if (diff === 0) return <span style={{ color: C.ink3 }}>직전과 같음</span>;
  const up = diff > 0;
  return (
    <span style={{ fontSize: scale.label }}>
      <span style={{ color: goodUp === null ? C.ink : up === goodUp ? C.ok : C.bad }}>
        {up ? "▲" : "▼"} {fmt(Math.abs(diff))}
        {unit}
      </span>
      {suffix ? <span style={{ color: C.ink3 }}> {suffix}</span> : null}
    </span>
  );
}

export const cardStyle: CSSProperties = {
  background: C.surface,
  borderRadius: 20,
  padding: "22px 28px",
  display: "flex",
  flexDirection: "column",
  minHeight: 0,
  minWidth: 0,
  position: "relative",
};

export function Card({ title, note, children, style }: { title?: ReactNode; note?: ReactNode; children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ ...cardStyle, ...style }}>
      {title ? (
        <div style={{ fontSize: 30, fontWeight: 600, display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
          {title}
          {note ? <span style={{ fontSize: 28, color: C.ink3, fontWeight: 400, marginLeft: "auto" }}>{note}</span> : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export function Kpi({ label, value, unit, delta, spark }: { label: ReactNode; value: string; unit?: string; delta?: ReactNode; spark?: ReactNode }) {
  return (
    <div
      style={{
        background: C.surface,
        borderRadius: 20,
        padding: "14px 28px",
        height: 206,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        position: "relative",
        overflow: "hidden",
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: 28, color: C.ink3, display: "flex", alignItems: "center", gap: 10, whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", letterSpacing: "-.02em", whiteSpace: "nowrap" }}>
        {value}
        {unit ? <small style={{ fontSize: 32, fontWeight: 500, color: C.ink3, marginLeft: 6 }}>{unit}</small> : null}
      </div>
      {delta !== undefined ? <div style={{ fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>{delta}</div> : null}
      {spark ? <div style={{ position: "absolute", right: 24, top: 20 }}>{spark}</div> : null}
    </div>
  );
}

export function Swatch({ color, size = 20 }: { color: string; size?: number }) {
  return <i style={{ width: size, height: size, borderRadius: 5, display: "inline-block", background: color, flex: "none" }} />;
}

export function Legend({ items, font, children }: { items: { label: string; color: string }[]; font: number; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 22, fontSize: font, color: C.ink3, alignItems: "center", flexWrap: "wrap" }}>
      {items.map((item) => (
        <span key={item.label} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Swatch color={item.color} /> {item.label}
        </span>
      ))}
      {children}
    </div>
  );
}

export function Waiting({ font, children }: { font: number; children: ReactNode }) {
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", fontSize: font, color: C.ink3, textAlign: "center" }}>
      {children}
    </div>
  );
}
