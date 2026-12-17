import type { Tool } from "../api/types";
import type { CardStats } from "../view/cards";
import { fmt } from "../view/format";
import { ErrorBox } from "./ErrorBox";
import styles from "./ToolCard.module.css";

interface ToolCardProps {
  tool: Tool;
  title: string;
  subtitle: string | null;
  stats: CardStats | null;
  error: string | null;
  loaded: boolean;
}

function Tile({ label, value, unit, hint }: { label: string; value: string; unit: string; hint: string }) {
  return (
    <div className={styles.tile}>
      <div className={styles.label}>{label}</div>
      <div className={styles.value}>
        {value}
        <small>{unit}</small>
      </div>
      <div className={styles.hint}>{hint}</div>
    </div>
  );
}

function Body({ stats, title, error, loaded }: Pick<ToolCardProps, "stats" | "title" | "error" | "loaded">) {
  if (!stats) {
    if (error !== null || loaded) return <ErrorBox reason={error ?? ""} />;
    return <p className={styles.placeholder}>{title} 데이터 불러오는 중</p>;
  }
  return (
    <>
      <div className={styles.tiles}>
        <Tile label="7일 사용률" value={String(stats.rate7)} unit="%" hint={`활동 ${fmt(stats.counts.act)}명`} />
        <Tile
          label="30일 사용률"
          value={String(stats.rate30)}
          unit="%"
          hint={`활동 ${fmt(stats.counts.act + stats.counts.low)}명`}
        />
        <Tile label={stats.volume.label} value={fmt(stats.volume.value)} unit="건" hint={stats.volume.hint} />
        <Tile label="미사용" value={fmt(stats.counts.none)} unit="명" hint={`대상 대비 ${stats.nonePct}%`} />
      </div>
      <div className={styles.stack} aria-hidden="true">
        <i data-state="act" style={{ width: `${stats.bar.act}%` }} />
        <i data-state="low" style={{ width: `${stats.bar.low}%` }} />
        <i data-state="none" style={{ width: `${stats.bar.none}%` }} />
      </div>
      <div className={styles.counts}>
        <span>
          <span className={styles.act}>● </span>활성 <b>{fmt(stats.counts.act)}</b>명
        </span>
        <span>
          <span className={styles.low}>▲ </span>주의 <b>{fmt(stats.counts.low)}</b>명
        </span>
        <span>
          <span className={styles.none}>○ </span>미사용 <b>{fmt(stats.counts.none)}</b>명
        </span>
      </div>
      {stats.notes.map((note) => (
        <p key={note} className={styles.note}>
          ※ {note}
        </p>
      ))}
    </>
  );
}

export function ToolCard({ tool, title, subtitle, stats, error, loaded }: ToolCardProps) {
  return (
    <section className={styles.card} data-tool={tool} aria-label={title}>
      <div className={styles.head}>
        <h3>{title}</h3>
        {stats && subtitle ? (
          <span>
            {subtitle} · 대상 {fmt(stats.total)}명
          </span>
        ) : null}
      </div>
      <Body stats={stats} title={title} error={error} loaded={loaded} />
    </section>
  );
}
