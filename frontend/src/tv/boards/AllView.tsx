import type { CSSProperties, ReactNode } from "react";
import type { Tv, TvActivePerson, TvToolKey } from "../../api/tv";
import { Area, Donut, Gauge, HBars, VBars, Waiting } from "../charts";
import { KINDS, KindTag, MONTH_SLOTS, ToolDot, activityFrom, fromDay, midRow, monthSlots, overall, periodWord, unusedWord } from "../parts";
import { ALL_SCALE, C, TOOL_COLOR, TOOL_LABEL, TOOLS, fadeIn, fmt, monthLabel, useMotion } from "../theme";
import { REASON_SHORT, shownReasons } from "./EventLine";
import { Butterfly, WING_ALL } from "./TopProjectsBoard";
import { ToolLegend } from "./TrendBoard";
import { IDLE_ALL, IdleBars, signed, unusedView } from "./UnusedBoard";
import { dayTicks } from "./UsageBoard";

const LAB: CSSProperties = { fontSize: 22, color: C.ink3, whiteSpace: "nowrap" };

function Cell({ span, title, note, children }: { span: number; title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <section
      aria-label={title}
      style={{ gridColumn: `span ${span}`, background: C.surface, borderRadius: 17, padding: "15px 20px", display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0 }}
    >
      <div style={{ fontSize: 28, fontWeight: 700, display: "flex", alignItems: "center", gap: 9, marginBottom: 6, whiteSpace: "nowrap" }}>
        {title}
        {note ? <span style={{ fontSize: 22, color: C.ink3, fontWeight: 400, marginLeft: "auto" }}>{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

function BigNumber({ value, unit }: { value: number | null; unit: string }) {
  return (
    <span style={{ fontSize: ALL_SCALE.big, fontWeight: 800, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: C.ink, whiteSpace: "nowrap" }}>
      {fmt(value)}
      {value === null ? null : <small style={{ fontSize: 24, color: C.ink3, fontWeight: 500, marginLeft: 4 }}>{unit}</small>}
    </span>
  );
}

function Pair({ label, value }: { label: string; value: string }) {
  return (
    <span style={LAB}>
      {label} <b style={{ color: C.ink }}>{value}</b>
    </span>
  );
}

function UsageNumber({ value, label, diff, tool }: { value: number | null; label: string; diff: ReactNode; tool?: TvToolKey }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", minWidth: 0, containerType: "inline-size" }}>
      <span
        data-big
        className="tv-usage-number"
        style={{ fontWeight: 800, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: C.ink, whiteSpace: "nowrap", overflow: "hidden" }}
      >
        {fmt(value)}
      </span>
      <span style={LAB}>
        {tool ? <ToolDot tool={tool} size={15} /> : null}
        {label}
      </span>
      <span style={LAB}>{diff}</span>
    </div>
  );
}

function Diff({ diff, unit, goodUp }: { diff: number | null; unit: string; goodUp: boolean }) {
  if (diff === null) return null;
  if (diff === 0) return <span style={{ color: C.ink3 }}>직전과 같음</span>;
  return <span style={{ color: diff > 0 === goodUp ? C.okInk : C.badInk }}>{`${diff > 0 ? "▲" : "▼"} ${fmt(Math.abs(diff))}${unit}`}</span>;
}

function Accounts({ tv }: { tv: Tv }) {
  const all = overall(tv);
  return (
    <Cell span={4} title="계정 현황" note={all ? `계정 ${fmt(all.accounts)}, 사용 ${fmt(all.used)}` : undefined}>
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
                <text x={110} y={131} textAnchor="middle" fontSize={ALL_SCALE.big} fontWeight={800} fill={C.ink}>
                  {all.used_rate === null ? "-" : `${all.used_rate}%`}
                </text>
              </Donut>
              <span style={LAB}>전체 계정 사용률</span>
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
                            사용 <b style={{ color: C.ink }}>{fmt(tool.used)}</b>, 미사용 <b style={{ color: C.ink }}>{fmt(tool.unused)}</b>
                          </div>
                          <div style={LAB}>계정 {fmt(tool.accounts)}</div>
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
        </>
      ) : (
        <Waiting font={24}>수집 전입니다</Waiting>
      )}
    </Cell>
  );
}

const ACTIVE_FONT = 28;
const ACTIVE_NAME_WIDTH = 100;

function ActiveGroup({ kind, title, people, empty, max }: { kind: "top" | "least"; title: string; people: TvActivePerson[]; empty: string; max: number }) {
  return (
    <div data-active-group={kind} style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
      <div style={{ fontSize: ACTIVE_FONT, color: C.ink3, whiteSpace: "nowrap", marginBottom: 6 }}>{title}</div>
      {people.length ? (
        <HBars rows={people.map((person) => ({ name: person.name, value: person.activity, color: C.act }))} font={ACTIVE_FONT} nameWidth={ACTIVE_NAME_WIDTH} max={max} />
      ) : (
        <Waiting font={ACTIVE_FONT}>{empty}</Waiting>
      )}
    </div>
  );
}

function ActiveUsage({ tv, top, least }: { tv: Tv; top: TvActivePerson[]; least: TvActivePerson[] }) {
  const all = overall(tv);
  const max = Math.max(0, ...top.map((person) => person.activity), ...least.map((person) => person.activity));
  return (
    <Cell span={5} title="사용량 현황">
      <div data-testid="usage-active-line" style={{ fontSize: ACTIVE_FONT, color: C.ink3, whiteSpace: "nowrap", marginBottom: 8 }}>
        활동 <b style={{ color: C.ink }}>{fmt(all?.items ?? null)}</b>건, 1인당 <b style={{ color: C.ink }}>{fmt(all?.per_person ?? null)}</b>건, {periodWord(tv)}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 28 }}>
        <ActiveGroup kind="top" title="활동 상위 5명" people={top} empty="활동한 사람이 없습니다" max={max} />
        <ActiveGroup kind="least" title="활동 하위 5명" people={least} empty="활동한 사람이 더 없습니다" max={max} />
      </div>
    </Cell>
  );
}

function Usage({ tv }: { tv: Tv }) {
  const top = tv.people_work?.top_active;
  const least = tv.people_work?.least_active;
  if (top && least) return <ActiveUsage tv={tv} top={top} least={least} />;
  return <PlainUsage tv={tv} />;
}

function PlainUsage({ tv }: { tv: Tv }) {
  const all = overall(tv);
  const jira = tv.tools.jira;
  const ss = tv.tools.smartsheet;
  const present = TOOLS.filter((key) => tv.tools[key] !== null);
  const daily = (key: TvToolKey) => fromDay(tv.tools[key]?.daily ?? [], activityFrom(tv));
  const days = present.length ? daily(present[0]).map((d) => d.day) : [];
  return (
    <Cell span={5} title="사용량 현황" note={all ? `1인당 ${fmt(all.per_person)}건, ${periodWord(tv)}` : periodWord(tv)}>
      <div data-testid="usage-numbers" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 22 }}>
        <UsageNumber value={all?.items ?? null} label="활동 건수" diff={<Diff diff={all?.prev ? all.items - all.prev.items : null} unit="" goodUp />} />
        <UsageNumber
          value={jira?.items ?? null}
          label="Jira 티켓"
          tool="jira"
          diff={<Diff diff={jira ? jira.items - jira.prev.items : null} unit="" goodUp />}
        />
        <UsageNumber
          value={ss?.items ?? null}
          label="Smartsheet 행"
          tool="smartsheet"
          diff={<Diff diff={ss ? ss.items - ss.prev.items : null} unit="" goodUp />}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "flex-end", marginTop: 6 }}>
        {days.length ? (
          <Area
            width={700}
            height={230}
            font={22}
            labels={dayTicks(days)}
            series={present.map((key) => ({ values: daily(key).map((d) => d.value), color: TOOL_COLOR[key] }))}
          />
        ) : (
          <Waiting font={24}>{present.length ? "-" : "수집 전입니다"}</Waiting>
        )}
      </div>
    </Cell>
  );
}

function Trend({ tv }: { tv: Tv }) {
  const months = monthSlots(tv, "seat_months");
  return (
    <Cell span={3} title="계정 추이" note={`월별, 최근 ${MONTH_SLOTS}개월`}>
      <div style={{ display: "flex", marginBottom: 4 }}>
        <ToolLegend font={22} dot={14} gap={18} />
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
        {months.some((m) => m.value !== null) ? (
          <VBars
            values={months.map((m) => m.value)}
            labels={months.map((m) => monthLabel(m.month))}
            colors={C.jira}
            font={22}
            stacks={months.map((m) => m.pieces)}
            gap={9}
          />
        ) : (
          <Waiting font={24}>{months.length ? "-" : "수집 전입니다"}</Waiting>
        )}
      </div>
    </Cell>
  );
}

function Unused({ tv }: { tv: Tv }) {
  const view = unusedView(tv);
  return (
    <Cell span={4} title="미사용자" note={unusedWord(tv)}>
      <div style={{ display: "flex", gap: 40, alignItems: "flex-start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          <BigNumber value={view.unused} unit="명" />
          <span style={LAB}>미사용 인원</span>
          {view.total === null ? null : <span style={LAB}>전체 {fmt(view.total)}명</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          <BigNumber value={view.rate} unit="%" />
          <span style={LAB}>미사용 비율</span>
          {view.change === null ? null : <span style={LAB}>직전 대비 {signed(view.change)}명</span>}
        </div>
      </div>
      {view.bins.length ? (
        <IdleBars bins={view.bins} base={view.unused} size={IDLE_ALL} style={{ marginTop: 10 }} />
      ) : (
        <Waiting font={24}>-</Waiting>
      )}
    </Cell>
  );
}

function TopProjects({ tv }: { tv: Tv }) {
  return (
    <Cell span={5} title="활동 상위 프로젝트" note={`상위 5, ${periodWord(tv)}`}>
      <Butterfly tv={tv} size={WING_ALL} />
    </Cell>
  );
}

function Changes({ tv }: { tv: Tv }) {
  const { totals, changed_by_reason } = tv.events;
  const { reclaimed, rate, target } = tv.reclaim_total;
  const reasons = shownReasons(changed_by_reason);
  return (
    <Cell span={3} title="계정 변동" note={periodWord(tv)}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginTop: 4 }}>
        {KINDS.map((kind) => (
          <div key={kind} style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <div>
              <KindTag kind={kind} font={22} />
            </div>
            <BigNumber value={totals[kind]} unit="건" />
          </div>
        ))}
      </div>
      {reasons.length ? (
        <div data-testid="change-reasons" style={{ ...LAB, whiteSpace: "normal", lineHeight: 1.3, marginTop: 6 }}>
          {reasons.map(({ reason, count }, i) => (
            <span key={reason}>
              {i ? ", " : ""}
              {REASON_SHORT[reason]} <b style={{ color: C.ink }}>{fmt(count)}</b>
            </span>
          ))}
        </div>
      ) : null}
      <div style={{ borderTop: `2px solid ${C.line}`, marginTop: "auto", paddingTop: 12, display: "flex", alignItems: "flex-end", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={LAB}>회수</span>
          <BigNumber value={reclaimed} unit="개" />
        </div>
        {reclaimed === null ? null : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 4 }}>
            {rate === null ? null : <Pair label="회수율" value={`${rate}%`} />}
            {target === null ? null : <Pair label="회수 대상" value={`${fmt(target)}개`} />}
          </div>
        )}
      </div>
    </Cell>
  );
}

export function AllView({ tv }: { tv: Tv }) {
  const motion = useMotion();
  return (
    <div
      data-testid="tv-all"
      style={{ ...midRow("repeat(12, 1fr)"), gridTemplateRows: "1fr 1fr", gap: 17, ...fadeIn(motion) }}
    >
      <Accounts tv={tv} />
      <Usage tv={tv} />
      <Trend tv={tv} />
      <Unused tv={tv} />
      <TopProjects tv={tv} />
      <Changes tv={tv} />
    </div>
  );
}
