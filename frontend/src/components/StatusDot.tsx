import type { DotState } from "../api/dashboard";
import styles from "./StatusDot.module.css";

export function StatusDot({ state }: { state: DotState }) {
  return <span className={styles.dot} data-state={state} data-testid="status-dot" aria-hidden="true" />;
}
