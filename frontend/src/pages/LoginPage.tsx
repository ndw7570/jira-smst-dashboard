import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, type Tokens } from "../api/client";
import { returnPath, useAuth, type FromState } from "../auth/AuthProvider";
import { GoogleButton } from "../auth/GoogleButton";
import { googleErrorMessage, loginErrorMessage } from "../auth/messages";
import styles from "./AuthPage.module.css";

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>((location.state as FromState | null)?.notice ?? null);

  async function enter(path: string, body: unknown, toMessage: (error: unknown) => string) {
    setBusy(true);
    setError(null);
    try {
      signIn(await api.post<Tokens>(path, body));
      navigate(returnPath(location.state), { replace: true });
    } catch (caught) {
      setError(toMessage(caught));
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void enter("/users/auth/login/", { username, password }, loginErrorMessage);
  }

  return (
    <div className={styles.page}>
      <section className={styles.card}>
        <span className={styles.brand}>INTERX</span>
        <h1 className={styles.title}>로그인</h1>
        <form className={styles.form} onSubmit={submit}>
          <label className={styles.field}>
            아이디
            <input
              name="username"
              autoComplete="username"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            비밀번호
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button type="submit" className={styles.primary} disabled={busy}>
            로그인
          </button>
        </form>
        <p className={styles.hint}>비밀번호를 잊었으면 관리자에게 재발급을 요청하세요</p>
        {error ? (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        ) : null}
        <div className={styles.divider}>또는</div>
        <GoogleButton
          onCredential={(credential) => void enter("/users/auth/google/", { credential }, googleErrorMessage)}
          onLoadError={setError}
        />
      </section>
    </div>
  );
}
