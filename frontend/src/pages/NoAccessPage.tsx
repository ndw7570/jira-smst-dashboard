import { useAuth } from "../auth/AuthProvider";
import styles from "./AuthPage.module.css";

export function NoAccessPage() {
  const { signOut } = useAuth();

  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <span className={styles.brand}>INTERX</span>
        <h1 className={styles.title}>볼 권한이 없습니다</h1>
        <p className={styles.hint}>이 화면은 운영자 이상 등급만 볼 수 있습니다. 관리자에게 등급을 요청하세요.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => void signOut()}>
            로그아웃
          </button>
          <button type="button" className={styles.secondary} onClick={() => void signOut()}>
            다른 계정으로 로그인
          </button>
        </div>
      </section>
    </div>
  );
}
