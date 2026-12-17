import styles from "./ErrorBox.module.css";

export function ErrorBox({ reason }: { reason: string }) {
  return (
    <div className={styles.box} role="alert">
      데이터를 불러오지 못했습니다. {reason}
    </div>
  );
}
