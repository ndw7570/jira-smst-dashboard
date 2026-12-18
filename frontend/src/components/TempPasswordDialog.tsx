import { useState } from "react";
import { Button } from "./ui/Button";
import { Dialog, DialogFooter } from "./ui/Dialog";

interface TempPasswordDialogProps {
  username: string;
  password: string;
  days: number;
  onClose: () => void;
}

export function TempPasswordDialog({ username, password, days, onClose }: TempPasswordDialogProps) {
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setCopied(false);
      setCopyError("복사하지 못했습니다. 위 비밀번호를 직접 적어 두세요");
    }
  }

  return (
    <Dialog title="임시 비밀번호">
      <p className="text-sm text-gray-500 dark:text-gray-400">{username}</p>
      <div className="break-all rounded-md border border-dashed border-gray-300 bg-gray-50 px-3 py-2.5 font-mono text-base dark:border-gray-700 dark:bg-gray-950">
        {password}
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400">닫으면 다시 볼 수 없음. 복사해 본인에게 전달하세요</p>
      <p className="text-sm text-gray-500 dark:text-gray-400">{days}일 안에 로그인해 새 비밀번호로 바꾸세요</p>
      {copied ? <p role="status">복사됨</p> : null}
      {copyError ? (
        <p role="alert" className="text-sm">
          {copyError}
        </p>
      ) : null}
      <DialogFooter>
        <Button onClick={() => void copy()}>복사</Button>
        <Button variant="primary" onClick={onClose}>
          닫기
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
