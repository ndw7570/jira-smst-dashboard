import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { api, hasSession, type Tokens } from "../api/client";
import { returnPath, useAuth } from "../auth/AuthProvider";
import { apiErrorLines } from "../auth/messages";
import { AlertBox, AuthLayout, Field, Hint } from "../components/AuthLayout";
import { Button } from "../components/ui/Button";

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
    <AuthLayout title="비밀번호 바꾸기">
      <Hint>8자 이상 3종류 또는 12자 이상 2종류(대문자, 소문자, 숫자, 특수문자)</Hint>
      <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
        <Field
          label="현재 비밀번호"
          type="password"
          autoComplete="current-password"
          required
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <Field
          label="새 비밀번호"
          type="password"
          autoComplete="new-password"
          required
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        <Field
          label="새 비밀번호 확인"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
        <Button type="submit" variant="primary" className="min-h-10" disabled={busy}>
          바꾸기
        </Button>
      </form>
      <Button className="min-h-10" onClick={() => void signOut()}>
        로그아웃
      </Button>
      {errors.length > 0 ? (
        <AlertBox>
          <ul>
            {errors.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </AlertBox>
      ) : null}
    </AuthLayout>
  );
}
