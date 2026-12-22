import type { CSSProperties, ReactNode } from "react";
import type { Tv, TvToolKey } from "../../api/tv";
import { Area, Donut, Gauge, VBars, Waiting } from "../charts";
import { MonthsOr, eventsPending, midRow, mmdd, monthTotals, overall, prevDays, prevSuffix, reviewPending, seatSum, sinceText } from "../parts";
import { C, TOOL_COLOR, TOOL_LABEL, TOOLS, fadeIn, fmt, growX, monthLabel, useMotion } from "../theme";
import { EventFlow } from "./EventFlow";
import { manwon, splitWon } from "./MoneyBoard";
import { dayTicks } from "./UsageBoard";

const LAB: CSSProperties = { fontSize: 22, color: C.ink3, whiteSpace: "nowrap" };

function Cell({ span, n, title, note, children }: { span: number; n: number; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      style={{ gridColumn: `span ${span}`, background: C.surface, borderRadius: 18, padding: "16px 22px", display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0 }}
    >
      <div style={{ fontSize: 28, fontWeight: 700, display: "flex", alignItems: "center", gap: 10, marginBottom: 6, whiteSpace: "nowrap" }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: "50%",
            background: C.ink,
            color: C.page,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 22,
          }}
        >
          {n}
        </span>
        {title}
        {note ? <span style={{ fontSize: 22, color: C.ink3, fontWeight: 400, marginLeft: "auto" }}>{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Big({ value, unit, label, note, color = C.ink }: { value: string; unit?: string; label: ReactNode; note?: string; color?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
      <span style={{ fontSize: 60, fontWeight: 800, lineHeight: 1, fontVariantNumeric: "tabular-nums", color, whiteSpace: "nowrap" }}>
        {value}
        {unit ? <small style={{ fontSize: 24, color: C.ink3, fontWeight: 500, marginLeft: 4 }}>{unit}</small> : null}
      </span>
      <span style={LAB}>{label}</span>
      {note ? <span style={{ ...LAB, whiteSpace: "normal", wordBreak: "keep-all" }}>{note}</span> : null}
    </div>
  );
}

function UsageNumber({ value, label, diff, color = C.ink }: { value: number | null; label: string; diff: ReactNode; color?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", minWidth: 0, containerType: "inline-size" }}>
      <span
        data-big
        className="tv-usage-number"
        style={{ fontWeight: 800, lineHeight: 1, fontVariantNumeric: "tabular-nums", color, whiteSpace: "nowrap", overflow: "hidden" }}
      >
        {fmt(value)}
      </span>
      <span style={LAB}>{label}</span>
      <span style={LAB}>{diff}</span>
    </div>
  );
}

function Diff({ diff, unit, goodUp, tag = "" }: { diff: number | null; unit: string; goodUp: boolean; tag?: string }) {
  if (diff === null) return null;
  if (diff === 0) return <span style={{ color: C.ink3 }}>직전과 같음{tag}</span>;
  return (
    <span style={{ color: diff > 0 === goodUp ? C.ok : C.bad }}>
      {`${diff > 0 ? "▲" : "▼"} ${fmt(Math.abs(diff))}${unit}`}
      {tag ? <span style={{ color: C.ink3 }}>{tag}</span> : null}
    </span>
  );
}

function shortTag(tv: Tv, tool?: TvToolKey): string {
  return prevDays(tv, tool) < tv.period.days ? ` · ${prevSuffix(tv, tool)}` : "";
}

function Accounts({ tv }: { tv: Tv }) {
  const all = overall(tv);
  return (
    <Cell span={4} n={1} title="계정 현황" note={all ? `좌석 ${fmt(all.accounts)} · 사용 ${fmt(all.used)}` : undefined}>
      {all ? (
        <>
          <div style={{ display: "flex", gap: 24, alignItems: "center", justifyContent: "center", flex: 1, minHeight: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flex: "none" }}>
              <Donut
                size={220}
                width={28}
                segments={[
                  { value: tv.tools.jira?.used ?? 0, color: C.jira },
                  { value: tv.tools.smartsheet?.used ?? 0, color: C.ss },
                  { value: all.unused, color: C.other },
                ]}
              >
                <text x={110} y={131} textAnchor="middle" fontSize={60} fontWeight={800} fill={C.ink}>
                  {all.used_rate === null ? "-" : `${all.used_rate}%`}
                </text>
              </Donut>
              <span style={LAB}>두 도구 사용률</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {TOOLS.map((key) => {
                const tool = tv.tools[key];
                return (
                  <div key={key} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <Gauge
                      ratio={tool && tool.accounts ? tool.used / tool.accounts : null}
                      color={TOOL_COLOR[key]}
                      size={110}
                      width={12}
                      big={tool?.used_rate == null ? "-" : `${tool.used_rate}%`}
                      bigSize={28}
                    />
                    <div>
                      <div style={{ fontSize: 24, fontWeight: 600 }}>{TOOL_LABEL[key]}</div>
                      {tool ? (
                        <>
                          <div style={LAB}>
                            사용 <b style={{ color: C.ink }}>{fmt(tool.used)}</b> · 미사용 <b style={{ color: C.ink }}>{fmt(tool.unused)}</b>
                          </div>
                          <div style={LAB}>좌석 {fmt(tool.accounts)}</div>
                        </>
                      ) : (
                        <div style={LAB}>수집 전</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div style={{ ...LAB, textAlign: "center" }}>
            미사용 {fmt(all.unused)}좌석 · 사용 <Diff diff={all.prev ? all.used - all.prev.used : null} unit="명" goodUp tag={shortTag(tv)} />
          </div>
        </>
      ) : (
        <Waiting font={24}>수집 전입니다</Waiting>
      )}
    </Cell>
  );
}

function Usage({ tv }: { tv: Tv }) {
  const all = overall(tv);
  const jira = tv.tools.jira;
  const ss = tv.tools.smartsheet;
  const present = TOOLS.filter((key) => tv.tools[key] !== null);
  const days = present.length ? tv.tools[present[0]]!.daily.map((d) => d.day) : [];
  return (
    <Cell span={5} n={2} title="사용량 현황" note={all ? `1인당 ${fmt(all.per_person)}건 · 최근 30일` : "최근 30일"}>
      <div data-testid="usage-numbers" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 24 }}>
        <UsageNumber value={all?.items ?? null} label="활동 건수" diff={<Diff diff={all?.prev ? all.items - all.prev.items : null} unit="" goodUp tag={shortTag(tv)} />} />
        <UsageNumber
          value={jira?.items ?? null}
          label="Jira 티켓"
          color={C.jira3}
          diff={<Diff diff={jira ? jira.items - jira.prev.items : null} unit="" goodUp tag={shortTag(tv, "jira")} />}
        />
        <UsageNumber
          value={ss?.items ?? null}
          label="Smartsheet 행"
          color={C.ss3}
          diff={<Diff diff={ss ? ss.items - ss.prev.items : null} unit="" goodUp tag={shortTag(tv, "smartsheet")} />}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "flex-end", marginTop: 6 }}>
        {present.length ? (
          <Area
            width={700}
            height={230}
            font={22}
            labels={dayTicks(days)}
            series={present.map((key) => ({ values: tv.tools[key]!.daily.map((d) => d.value), color: TOOL_COLOR[key] }))}
          />
        ) : (
          <Waiting font={24}>수집 전입니다</Waiting>
        )}
      </div>
    </Cell>
  );
}

function Money({ tv }: { tv: Tv }) {
  if (tv.money) {
    const leak = splitWon(tv.money.leaking);
    const saved = splitWon(tv.money.saved_total);
    const year = splitWon(tv.money.annual);
    return (
      <Cell span={3} n={4} title="돈" note="월별 비용 · 만원">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Big value={leak.num} unit={leak.unit} label="지금 새는 돈 / 월" color={C.badInk} />
          <Big value={saved.num} unit={saved.unit} label={`아낀 돈 누적 · 1년이면 ${year.num}${year.unit}`} color={C.okInk} />
        </div>
        <div style={{ flex: 1, minHeight: 0, display: "flex", marginTop: 8 }}>
          <MonthsOr tv={tv} values={tv.money.months.map((m) => m.value)} labels={tv.money.months.map((m) => m.month)} font={22} big={48} format={manwon}>
            <VBars values={tv.money.months.map((m) => m.value)} labels={tv.money.months.map((m) => monthLabel(m.month))} colors={C.money} font={22} format={manwon} />
          </MonthsOr>
        </div>
      </Cell>
    );
  }
  const seats = seatSum(tv);
  const months = monthTotals(tv, "seat_months");
  return (
    <Cell span={3} n={4} title="좌석 정리" note="월별 좌석 수">
      <div style={{ display: "flex", gap: 24 }}>
        <Big value={fmt(seats?.unused ?? null)} unit="개" label="미사용 좌석" color={C.badInk} />
        <Big value={fmt(seats?.freed_total ?? null)} unit="개" label="해제 누적" color={C.okInk} />
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", marginTop: 8 }}>
        {months.values.length ? (
          <MonthsOr tv={tv} values={months.values} labels={months.labels} font={22} big={48}>
            <VBars values={months.values} labels={months.labels.map(monthLabel)} colors={C.money} font={22} />
          </MonthsOr>
        ) : (
          <Waiting font={24}>수집 전입니다</Waiting>
        )}
      </div>
    </Cell>
  );
}

function Events({ tv }: { tv: Tv }) {
  const pending = eventsPending(tv);
  return (
    <Cell span={5} n={3} title="변동 현황" note="생성 → 수정 → 삭제 · 리본 굵기 = 건수">
      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <EventFlow totals={tv.events.totals} byTool={null} pool={overall(tv)?.accounts ?? null} width={700} height={310} font={24} small={22} />
      </div>
      {pending ? <div style={{ ...LAB, textAlign: "center" }}>{sinceText(pending)}</div> : null}
    </Cell>
  );
}

function Reclaim({ tv }: { tv: Tv }) {
  const motion = useMotion();
  const r = tv.reclaim_total;
  const since = tv.since.reclaim;
  const months = monthTotals(tv, "reclaimed_months");
  const waiting = (value: number | null, unit: string) => (value === null && since ? { value: "-" } : { value: fmt(value), unit });
  const pending = since !== null && [r.target, r.reclaimed, r.remaining, r.new].some((value) => value === null);
  const span = Math.max(1, r.target ?? 0, (r.reclaimed ?? 0) + (r.remaining ?? 0));
  const width = (value: number | null) => `${((value ?? 0) / span) * 100}%`;
  const bar = (value: number | null, color: string, text: string, fg = C.ink) => (
    <div style={{ height: 34, width: width(value), minWidth: value ? 60 : 0, background: color, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 700, color: fg, whiteSpace: "nowrap", overflow: "hidden", ...growX(motion) }}>
      {value ? text : null}
    </div>
  );
  return (
    <Cell span={4} n={6} title="회수 목록" note="직전 30일 미사용 → 최근 30일">
      <div style={{ display: "flex", gap: 26 }}>
        <Big {...waiting(r.reclaimed, "명 회수")} label={r.reclaimed === null && since ? "회수" : `회수율 ${r.rate === null ? "-" : `${r.rate}%`}`} color={C.okInk} />
        <Big {...waiting(r.remaining, "명")} label="남은 대상" color={C.badInk} />
        <Big {...waiting(r.new, "명")} label="신규" color={C.jira3} />
      </div>
      {r.target === null ? null : (
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          {bar(r.target, C.other, `회수 대상 ${fmt(r.target)}명`)}
          <div style={{ display: "flex", gap: 6 }}>
            {bar(r.reclaimed, C.ok, `회수 ${fmt(r.reclaimed)}`, C.onOk)}
            {bar(r.remaining, C.bad, `남은 대상 ${fmt(r.remaining)}`)}
          </div>
        </div>
      )}
      {pending && since ? <div style={{ ...LAB, marginTop: 10, whiteSpace: "normal" }}>{sinceText(since)}</div> : null}
      <div style={{ flex: 1, minHeight: 0, display: "flex", marginTop: 8 }}>
        {months.values.length ? (
          <MonthsOr tv={tv} values={months.values} labels={months.labels} font={22} big={48} quiet={pending}>
            <VBars values={months.values} labels={months.labels.map(monthLabel)} colors={C.ok} font={22} />
          </MonthsOr>
        ) : null}
      </div>
    </Cell>
  );
}

const BIN_KEYS = ["1-30", "31-60", "61-90", "90+", "none"] as const;
const BIN_LABEL = ["1~30", "31~60", "61~90", "90+", "없음"];
const BIN_COLOR = [C.heat1, C.heat2, C.heat3, C.heat5, C.other];

function Persons({ tv }: { tv: Tv }) {
  const p = tv.persons;
  const total = p.used + p.unused;
  const review = reviewPending(tv);
  const values = BIN_KEYS.map((key) => (key === "90+" && review ? null : p.idle_bins[key]));
  return (
    <Cell span={3} n={5} title="개인별 현황" note="이름 가림">
      <div style={{ display: "flex", gap: 22 }}>
        <Big value={fmt(p.used)} label="사용" color={C.okInk} />
        <Big value={fmt(p.unused)} label="미사용" color={C.badInk} />
        <Big value={fmt(p.review)} label="검토 대상 90일+" />
      </div>
      <div style={{ display: "flex", height: 22, borderRadius: 7, overflow: "hidden", gap: 3, margin: "10px 0 4px", background: C.track }}>
        <i style={{ width: total ? `${(p.used / total) * 100}%` : 0, background: C.ok }} />
        <i style={{ width: total ? `${(p.unused / total) * 100}%` : 0, background: C.bad }} />
      </div>
      <div style={LAB}>미사용 기간 분포 (명, 일)</div>
      <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
        <VBars values={values} labels={BIN_LABEL} colors={BIN_COLOR} font={22} />
      </div>
      {review ? <div style={LAB}>90일+ 는 {mmdd(review.since)} 부터</div> : null}
    </Cell>
  );
}

export function AllView({ tv }: { tv: Tv }) {
  const motion = useMotion();
  return (
    <div
      data-testid="tv-all"
      style={{ ...midRow("repeat(12, 1fr)"), gridTemplateRows: "1.05fr 1fr", gap: 18, ...fadeIn(motion) }}
    >
      <Accounts tv={tv} />
      <Usage tv={tv} />
      <Money tv={tv} />
      <Events tv={tv} />
      <Reclaim tv={tv} />
      <Persons tv={tv} />
    </div>
  );
}
