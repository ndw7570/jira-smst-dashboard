import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { chart } from "../styles/tokens";
import { C, ROTATION_SCALE, fmt, growX, growY, useMotion, type Scale } from "./theme";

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
    <svg data-ring width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none" }}>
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
  bigSize,
}: {
  ratio: number | null;
  color: string;
  size: number;
  width: number;
  big: string;
  bigSize: number;
}) {
  const r = (size - width) / 2;
  const circle = 2 * Math.PI * r;
  const half = size / 2;
  return (
    <svg data-ring width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none" }}>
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
      <text x={half} y={half + bigSize * 0.35} textAnchor="middle" fontSize={bigSize} fontWeight={800} fill={C.ink}>
        {big}
      </text>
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
  const pad = { l: font * 2.6, r: 24, t: Math.round(font * 1.7), b: font + 22 };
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

export interface RatioSeries extends Series {
  key: string;
}

const RATIO_BOX = { w: 820, h: 430, l: 70, r: 670, t: 20, b: 370 };
const RATIO_TICKS = [0, 25, 50, 75, 100];
const LAST_FONT = 32;
const LAST_GAP = 34;

function spread(ys: (number | null)[]): (number | null)[] {
  const order = ys.flatMap((y, i) => (y === null ? [] : [{ y, i }])).sort((a, b) => a.y - b.y);
  order.forEach((item, k) => {
    if (k > 0) item.y = Math.max(item.y, order[k - 1].y + LAST_GAP);
  });
  const placed = new Map(order.map((item) => [item.i, item.y]));
  return ys.map((_, i) => placed.get(i) ?? null);
}

export function RatioLines({ series, labels, font }: { series: RatioSeries[]; labels: string[]; font: number }) {
  const { w, h, l, r, t, b } = RATIO_BOX;
  const x = (i: number) => l + ((r - l) * i) / Math.max(1, labels.length - 1);
  const y = (v: number) => b - ((b - t) * v) / 100;
  const lasts = series.map((s) => runs(s.values).at(-1)?.at(-1) ?? null);
  const placed = spread(lasts.map((last) => (last ? y(last.value) + 10 : null)));
  return (
    <svg data-testid="ratio-lines" width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ display: "block" }}>
      {RATIO_TICKS.map((tick) => (
        <g key={tick}>
          <line x1={l} x2={r} y1={y(tick)} y2={y(tick)} stroke={C.line} strokeWidth={1.5} />
          <text data-tick x={l - 12} y={y(tick) + 10} textAnchor="end" fontSize={font} fill={C.ink3}>
            {tick}
          </text>
        </g>
      ))}
      {labels.map((label, i) => (
        <text key={label} data-month x={x(i)} y={h - 14} textAnchor="middle" fontSize={font} fill={C.ink3}>
          {label}
        </text>
      ))}
      {series.map((s, si) => {
        const parts = runs(s.values);
        const last = lasts[si];
        return (
          <g key={s.key}>
            {parts.map((run, ri) => (
              <polyline
                key={ri}
                data-series={s.key}
                points={run.map((p) => `${x(p.index)},${y(p.value)}`).join(" ")}
                fill="none"
                stroke={s.color}
                strokeWidth={5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {parts.flat().map((p) => (
              <circle key={p.index} data-series={s.key} cx={x(p.index)} cy={y(p.value)} r={7} fill={s.color} />
            ))}
            {last ? (
              <text data-last={s.key} x={x(last.index) + 18} y={placed[si] ?? undefined} fontSize={LAST_FONT} fontWeight={700} fill={C.ink}>
                {`${last.value}%`}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

export function Spark({ values, color }: { values: number[]; color: string }) {
  const W = 160;
  const H = 40;
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 4 - ((v - min) / (max - min || 1)) * (H - 8)}`).join(" ");
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" style={{ display: "block" }}>
      <polyline points={points} fill="none" stroke={color} strokeWidth={4} strokeLinejoin="round" vectorEffect="non-scaling-stroke" opacity={0.9} />
    </svg>
  );
}

export const SPARK_MIN_WIDTH = 120;
export const SPARK_GAP = 15;

export function sparkFits(rowWidth: number, deltaWidth: number) {
  if (rowWidth <= 0) return true;
  return rowWidth - deltaWidth - SPARK_GAP >= SPARK_MIN_WIDTH;
}

function useSparkFits(rowRef: { current: HTMLDivElement | null }, deltaRef: { current: HTMLDivElement | null }) {
  const [fits, setFits] = useState(true);
  useEffect(() => {
    const row = rowRef.current;
    const delta = deltaRef.current;
    if (!row || !delta || typeof ResizeObserver === "undefined") return;
    const measure = () => setFits(sparkFits(row.clientWidth, delta.offsetWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [rowRef, deltaRef]);
  return fits;
}

export interface BarRow {
  id?: string;
  name: string;
  value: number;
  color: string;
}

export function HBars({ rows, font, nameWidth, max: sharedMax }: { rows: BarRow[]; font: number; nameWidth?: number; max?: number }) {
  const motion = useMotion();
  const max = Math.max(1, sharedMax ?? 0, ...rows.map((row) => row.value));
  const oneLine = nameWidth !== undefined;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 11, flex: 1, justifyContent: "center" }}>
      {rows.map((row) => (
        <div
          key={row.id ?? row.name}
          data-top-row
          style={{ display: "flex", flexWrap: oneLine ? "nowrap" : "wrap", alignItems: "center", columnGap: 15, rowGap: 4, fontSize: font }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: oneLine ? `0 0 ${nameWidth}px` : "1 1 0%", minWidth: 0 }}>{row.name}</span>
          <div style={{ height: 20, background: C.track, borderRadius: 7, overflow: "hidden", flex: oneLine ? "1 1 0%" : "0 0 100%", order: oneLine ? 0 : 3 }}>
            <i style={{ display: "block", height: "100%", width: `${(row.value / max) * 100}%`, background: row.color, borderRadius: 7, ...growX(motion) }} />
          </div>
          <b style={{ textAlign: "right", flex: "0 0 110px" }}>{fmt(row.value)}</b>
        </div>
      ))}
    </div>
  );
}

export interface StackPiece {
  key: string;
  value: number;
  color: string;
}

const PIECE_MIN = 4;
const PIECE_ROUND = "4px 4px 0 0";

export function pieceFits(height: number, font: number) {
  if (height <= 0) return true;
  return height >= Math.ceil(font * 1.2);
}

function usePieceFits(ref: { current: HTMLElement | null }, font: number) {
  const [fits, setFits] = useState(true);
  useEffect(() => {
    const piece = ref.current;
    if (!piece || typeof ResizeObserver === "undefined") return;
    const measure = () => setFits(pieceFits(piece.clientHeight, font));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(piece);
    return () => observer.disconnect();
  }, [ref, font]);
  return fits;
}

function Piece({ piece, top, font }: { piece: StackPiece; top: boolean; font: number }) {
  const ref = useRef<HTMLElement | null>(null);
  const fits = usePieceFits(ref, font);
  return (
    <i
      ref={ref}
      data-seg={piece.key}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        flexGrow: piece.value,
        flexShrink: 1,
        flexBasis: 0,
        minHeight: PIECE_MIN,
        background: piece.color,
        borderRadius: top ? PIECE_ROUND : 0,
      }}
    >
      {fits ? <b style={{ fontSize: font, lineHeight: 1.2, fontStyle: "normal", color: C.onAccent, whiteSpace: "nowrap" }}>{fmt(piece.value)}</b> : null}
    </i>
  );
}

function Stack({ pieces, width, height, maxHeight, font }: { pieces: StackPiece[]; width: string; height: string; maxHeight: string; font: number }) {
  const motion = useMotion();
  const drawn = pieces.filter((piece) => piece.value > 0).reverse();
  return (
    <span
      data-stack
      style={{ display: "flex", flexDirection: "column", width, height, minHeight: PIECE_MIN, maxHeight, gap: chart.segmentGap, ...growY(motion) }}
    >
      {drawn.map((piece, i) => (
        <Piece key={piece.key} piece={piece} top={i === 0} font={font} />
      ))}
    </span>
  );
}

export function VBars({
  values,
  labels,
  colors,
  font,
  format = fmt,
  stacks,
  barWidth = "70%",
  gap = 13,
}: {
  values: (number | null)[];
  labels: string[];
  colors: string | string[];
  font: number;
  format?: (value: number | null) => string;
  stacks?: StackPiece[][];
  barWidth?: string;
  gap?: number;
}) {
  const motion = useMotion();
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  const maxHeight = `calc(100% - ${font + 12}px)`;
  const slot = { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", position: "relative" } as const;
  const name = (label: string) => (
    <span style={{ position: "absolute", top: "calc(100% + 6px)", lineHeight: 1.2, fontSize: font, color: C.ink3, whiteSpace: "nowrap" }}>{label}</span>
  );
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap, flex: 1, minHeight: 0, paddingBottom: Math.round(font * 1.2 + 6), height: "100%" }}>
      {values.map((value, i) =>
        value === null ? (
          <div key={labels[i]} data-bar-empty style={slot}>
            {name(labels[i])}
          </div>
        ) : (
          <div key={labels[i]} data-bar style={slot}>
            <b style={{ fontSize: font, marginBottom: 6, whiteSpace: "nowrap" }}>{format(value)}</b>
            {stacks ? (
              <Stack pieces={stacks[i]} width={barWidth} height={`${(value / max) * 100}%`} maxHeight={maxHeight} font={font} />
            ) : (
              <i
                style={{
                  display: "block",
                  width: barWidth,
                  height: `${(value / max) * 100}%`,
                  minHeight: 6,
                  maxHeight,
                  borderRadius: "9px 9px 0 0",
                  background: Array.isArray(colors) ? colors[i] : colors,
                  ...growY(motion),
                }}
              />
            )}
            {name(labels[i])}
          </div>
        ),
      )}
    </div>
  );
}

export function Delta({
  diff,
  unit,
  goodUp,
  scale,
}: {
  diff: number | null;
  unit: string;
  goodUp: boolean | null;
  scale: Scale;
}) {
  if (diff === null) return null;
  if (diff === 0) return <span style={{ color: C.ink3 }}>직전과 같음</span>;
  const up = diff > 0;
  return (
    <span style={{ fontSize: scale.label }}>
      <span style={{ color: goodUp === null ? C.ink : up === goodUp ? C.okInk : C.badInk }}>
        {up ? "▲" : "▼"} {fmt(Math.abs(diff))}
        {unit}
      </span>
    </span>
  );
}

export const CARD_TITLE = 32;

export const cardStyle: CSSProperties = {
  background: C.surface,
  borderRadius: 18,
  padding: "20px 26px",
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
        <div style={{ fontSize: CARD_TITLE, fontWeight: 600, display: "flex", alignItems: "center", gap: 11, marginBottom: 9 }}>
          {title}
          {note ? <span style={{ fontSize: 28, color: C.ink3, fontWeight: 400, marginLeft: "auto" }}>{note}</span> : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export function Kpi({ label, value, unit, delta, spark }: { label: ReactNode; value: string; unit?: string; delta?: ReactNode; spark?: ReactNode }) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const deltaRef = useRef<HTMLDivElement | null>(null);
  const sparkFitsRow = useSparkFits(rowRef, deltaRef);
  return (
    <div
      style={{
        background: C.surface,
        borderRadius: 18,
        padding: "13px 26px",
        height: 190,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        position: "relative",
        overflow: "hidden",
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: 28, color: C.ink3, display: "flex", alignItems: "center", gap: 9, whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ fontSize: ROTATION_SCALE.big, fontWeight: 800, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", letterSpacing: "-.02em", whiteSpace: "nowrap" }}>
        {value}
        {unit ? <small style={{ fontSize: 32, fontWeight: 500, color: C.ink3, marginLeft: 6 }}>{unit}</small> : null}
      </div>
      {delta !== undefined || spark ? (
        <div ref={rowRef} data-kpi-row style={{ display: "flex", alignItems: "center", gap: SPARK_GAP, minWidth: 0, height: 37 }}>
          {delta !== undefined ? (
            <div ref={deltaRef} style={{ flex: "none", fontSize: 28, color: C.ink3, whiteSpace: "nowrap" }}>
              {delta}
            </div>
          ) : null}
          {spark && sparkFitsRow ? (
            <div data-kpi-spark style={{ flex: 1, minWidth: 0 }}>
              {spark}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function Swatch({ color, size = 18 }: { color: string; size?: number }) {
  return <i style={{ width: size, height: size, borderRadius: 5, display: "inline-block", background: color, flex: "none" }} />;
}

export function Legend({
  items,
  font,
  column = false,
  children,
}: {
  items: { label: string; color: string }[];
  font: number;
  column?: boolean;
  children?: ReactNode;
}) {
  const layout: CSSProperties = column
    ? { flexDirection: "column", alignItems: "flex-start", gap: 10 }
    : { alignItems: "center", flexWrap: "wrap", gap: 20 };
  return (
    <div style={{ display: "flex", fontSize: font, color: C.ink3, ...layout }}>
      {items.map((item) => (
        <span key={item.label} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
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
