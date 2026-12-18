import { useState, type FormEvent } from "react";
import { inputClass } from "./AuthLayout";
import { Button } from "./ui/Button";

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
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void submit(event)}>
      <label className="flex flex-[1_1_260px] flex-col gap-1 text-sm text-gray-600 dark:text-gray-400">
        로그인 ID (회사 이메일)
        <input
          className={inputClass}
          type="email"
          required
          autoComplete="off"
          value={loginId}
          onChange={(event) => setLoginId(event.target.value)}
        />
      </label>
      <Button type="submit" variant="primary" className="min-h-10" disabled={busy}>
        계정 만들기
      </Button>
      <p className="basis-full text-sm text-gray-500 dark:text-gray-400">
        회사 이메일을 아이디로 넣으세요. 나중에 Google 로그인과 같은 계정으로
        이어집니다. 만들면 임시 비밀번호가 한 번만 보입니다.
      </p>
    </form>
  );
}
