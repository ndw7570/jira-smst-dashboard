import { useState, type FormEvent } from "react";
import styles from "../pages/AccountsPage.module.css";

interface AccountFormProps {
  busy: boolean;
  onCreate: (loginId: string) => Promise<boolean>;
}

export function AccountForm({ busy, onCreate }: AccountFormProps) {
  const [loginId, setLoginId] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await onCreate(loginId.trim())) setLoginId("");
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      <label className={styles.field}>
        로그인 ID (회사 이메일)
        <input
          type="email"
          required
          autoComplete="off"
          value={loginId}
          onChange={(event) => setLoginId(event.target.value)}
        />
      </label>
      <button type="submit" className={styles.primary} disabled={busy}>
        계정 만들기
      </button>
      <p className={styles.hint}>
        회사 이메일을 아이디로 넣으세요. 나중에 Google 로그인과 같은 계정으로
        이어집니다. 만들면 임시 비밀번호가 한 번만 보입니다.
      </p>
    </form>
  );
}
