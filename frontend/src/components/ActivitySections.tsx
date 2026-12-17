import type { ReactNode } from "react";
import type { DashboardData } from "../api/dashboard";
import type { Tool } from "../api/types";
import { dailyTrend, riskRows, staleSpaces, statusDist, topProjects } from "../view/activity";
import { fmt } from "../view/format";
import styles from "./ActivitySections.module.css";
import { StatusDonut, TopBarsChart, TrendChart } from "./charts/Charts";
import { ErrorBox } from "./ErrorBox";

type Side = { tool: Tool; sub: string; body: ReactNode };

function Block({ title, hint, sides }: { title: string; hint: string; sides: [Side, Side] }) {
  return (
    <section className={styles.block} aria-label={title}>
      <h3>
        {title}
        <span>{hint}</span>
      </h3>
      <div className={styles.pair}>
        {sides.map((side) => (
          <div key={side.tool} data-testid={side.tool} className={styles.side}>
            <div className={styles.sub} data-tool={side.tool}>
              {side.sub}
            </div>
            {side.body}
          </div>
        ))}
      </div>
    </section>
  );
}

function StaleTable({ data }: { data: NonNullable<ReturnType<typeof staleSpaces>> }) {
  return (
    <>
      <div className={styles.rate}>
        <div className={styles.label}>30일 이상 미갱신 스페이스</div>
        <div className={styles.value}>
          {fmt(data.count)}
          <small>개 / 전체 {fmt(data.total)}</small>
        </div>
      </div>
      {data.rows.length ? (
        <>
          <table className={styles.mini}>
            <thead>
              <tr>
                <th scope="col">스페이스</th>
                <th scope="col" className={styles.right}>
                  마지막 갱신
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.name}>
                  <td className={styles.clip} title={row.name}>
                    {row.name}
                  </td>
                  <td className={styles.num}>{row.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.more ? <p className={styles.note}>외 {data.more}개</p> : null}
        </>
      ) : (
        <p className={styles.none}>해당 없음</p>
      )}
    </>
  );
}

function RiskTable({ data }: { data: NonNullable<ReturnType<typeof riskRows>> }) {
  return (
    <>
      <div className={styles.rates}>
        <div className={styles.rate}>
          <div className={styles.label}>리스크 표시 작업</div>
          <div className={styles.value} data-testid="risk-count">
            {data.error ? "-" : fmt(data.count)}
            <small>건</small>
          </div>
        </div>
        <div className={styles.rate}>
          <div className={styles.label}>30일 수정 시트</div>
          <div className={styles.value}>
            {fmt(data.sheets)}
            <small>개</small>
          </div>
        </div>
      </div>
      {data.error ? (
        <ErrorBox reason={data.error} />
      ) : data.rows.length ? (
        <>
          <table className={styles.mini}>
            <thead>
              <tr>
                <th scope="col">리스크 작업</th>
                <th scope="col">시트</th>
                <th scope="col">R/O</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, i) => (
                <tr key={`${i}-${row.t}`}>
                  <td className={styles.clip} title={row.title}>
                    {row.t}
                  </td>
                  <td className={styles.clip} title={row.sh}>
                    {row.sh}
                  </td>
                  <td>
                    <span className={styles.badge} title={row.title}>
                      {row.ro}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.more ? <p className={styles.note}>외 {data.more}건</p> : null}
        </>
      ) : (
        <p className={styles.none}>해당 없음</p>
      )}
    </>
  );
}

export function ActivitySections({ data }: { data: DashboardData }) {
  const { R } = data;
  const failed = (tool: Tool) => <ErrorBox reason={(tool === "jira" ? data.J.error : data.S.error) ?? ""} />;
  const side = (tool: Tool, sub: string, body: (tool: Tool) => ReactNode | null): Side => ({
    tool,
    sub,
    body: body(tool) ?? failed(tool),
  });

  const top = (tool: Tool) => {
    const items = topProjects(R, tool);
    return items && <TopBarsChart tool={tool} items={items} height={250} />;
  };
  const trend = (tool: Tool) => {
    const value = dailyTrend(R, tool);
    return value && <TrendChart tool={tool} trend={value} height={250} />;
  };
  const dist = (tool: Tool) => {
    const value = statusDist(R, tool);
    return value && <StatusDonut tool={tool} dist={value} height={220} />;
  };
  const stale = () => {
    const value = staleSpaces(R);
    return value && <StaleTable data={value} />;
  };
  const risk = () => {
    const value = riskRows(R);
    return value && <RiskTable data={value} />;
  };

  return (
    <div className={styles.blocks}>
      <Block
        title="프로젝트별 활동량"
        hint="최근 30일 · 상위 8"
        sides={[side("jira", "Jira 스페이스(갱신 작업)", top), side("smartsheet", "Smartsheet 시트(수정 행)", top)]}
      />
      <Block
        title="활동 추이"
        hint="최근 30일 · 일별"
        sides={[
          side("jira", "Jira 생성 · 완료 작업", trend),
          side("smartsheet", "Smartsheet 수정 행 · 수정자", trend),
        ]}
      />
      <Block
        title="진행 상태 분포"
        hint="최근 30일 갱신분"
        sides={[side("jira", "Jira 상태 범주", dist), side("smartsheet", "Smartsheet 상태", dist)]}
      />
      <Block
        title="방치 · 리스크"
        hint="30일 이상 미갱신 · 리스크 표시"
        sides={[
          side("jira", "Jira 미갱신 스페이스", stale),
          side("smartsheet", "Smartsheet 리스크 표시 작업", risk),
        ]}
      />
    </div>
  );
}
