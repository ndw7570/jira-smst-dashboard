import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "../api/envelope";
import { api, type Tokens } from "../api/client";
import { returnPath, useAuth, type FromState } from "../auth/AuthProvider";
import { GoogleButton } from "../auth/GoogleButton";
import { googleErrorMessage, loginErrorMessage } from "../auth/messages";
import { AlertBox, AuthLayout, Field, Hint } from "../components/AuthLayout";
import { Button } from "../components/ui/Button";

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>((location.state as FromState | null)?.notice ?? null);
  const [googleFailed, setGoogleFailed] = useState(false);
  const [googleKey, setGoogleKey] = useState(0);

  async function enter(path: string, body: unknown, toMessage: (error: unknown) => string) {
    setBusy(true);
    setError(null);
    setGoogleFailed(false);
    try {
      signIn(await api.post<Tokens>(path, body));
      navigate(returnPath(location.state), { replace: true });
    } catch (caught) {
      setError(toMessage(caught));
      if (toMessage === googleErrorMessage && caught instanceof ApiError && caught.status === 503) setGoogleFailed(true);
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void enter("/users/auth/login/", { username, password }, loginErrorMessage);
  }

  return (
    <AuthLayout title="로그인">
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field
          label="아이디"
          name="username"
          autoComplete="username"
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
        <Field
          label="비밀번호"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button type="submit" variant="primary" className="min-h-10" disabled={busy}>
          로그인
        </Button>
      </form>
      <Hint>비밀번호를 잊었으면 관리자에게 재발급을 요청하세요</Hint>
      {error ? <AlertBox>{error}</AlertBox> : null}
      <div className="flex items-center gap-3 text-sm text-gray-500 before:flex-1 before:border-t before:border-gray-200 after:flex-1 after:border-t after:border-gray-200 dark:before:border-gray-800 dark:after:border-gray-800">
        또는
      </div>
      <GoogleButton
        key={googleKey}
        onCredential={(credential) => void enter("/users/auth/google/", { credential }, googleErrorMessage)}
        onLoadError={(message) => {
          setError(message);
          setGoogleFailed(true);
        }}
      />
      {googleFailed ? (
        <Button
          onClick={() => {
            setError(null);
            setGoogleFailed(false);
            setGoogleKey((now) => now + 1);
          }}
        >
          다시 시도
        </Button>
      ) : null}
    </AuthLayout>
  );
}
