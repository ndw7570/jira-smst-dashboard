import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { api, hasSession, type Tokens } from "../api/client";
import { returnPath, useAuth } from "../auth/AuthProvider";
import { apiErrorLines } from "../auth/messages";
import styles from "./AuthPage.module.css";

export function PasswordPage() {
  const { signIn, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  if (!hasSession()) return <Navigate to="/login" replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (next !== confirm) {
      setErrors(["새 비밀번호가 서로 다릅니다"]);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      signIn(await api.post<Tokens>("/users/password/", { current_password: current, new_password: next }));
      navigate(returnPath(location.state), { replace: true });
    } catch (caught) {
      setErrors(apiErrorLines(caught));
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <span className={styles.brand}>INTERX</span>
        <h1 className={styles.title}>비밀번호 바꾸기</h1>
        <p className={styles.hint}>12자 이상, 영문 · 숫자 · 기호 섞기</p>
        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <label className={styles.field}>
            현재 비밀번호
            <input
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            새 비밀번호
            <input
              type="password"
              autoComplete="new-password"
              required
              value={next}
              onChange={(event) => setNext(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            새 비밀번호 확인
            <input
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </label>
          <button type="submit" className={styles.primary} disabled={busy}>
            바꾸기
          </button>
        </form>
        <button type="button" className={styles.secondary} onClick={() => void signOut()}>
          로그아웃
        </button>
        {errors.length > 0 ? (
          <div role="alert" className={styles.error}>
            <ul>
              {errors.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
