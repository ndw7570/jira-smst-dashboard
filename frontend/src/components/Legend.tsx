import styles from "./Legend.module.css";

const items = [
  { state: "act", mark: "●", label: "활성" },
  { state: "low", mark: "▲", label: "주의" },
  { state: "none", mark: "○", label: "미사용" },
] as const;

export function Legend() {
  return (
    <ul className={styles.legend} aria-label="범례">
      {items.map((item) => (
        <li key={item.state}>
          <span className={styles.mark} data-state={item.state} aria-hidden="true">
            {item.mark}
          </span>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
