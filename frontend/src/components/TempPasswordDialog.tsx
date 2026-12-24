import { useRef, useState } from "react";
import { Button } from "./ui/Button";
import { Dialog, DialogFooter } from "./ui/Dialog";

interface TempPasswordDialogProps {
  username: string;
  password: string;
  days: number;
  onClose: () => void;
}

async function writeWithClipboardApi(text: string) {
  if (!navigator.clipboard) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function writeWithHiddenTextarea(text: string, inside: HTMLElement) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.setAttribute("aria-hidden", "true");
  area.style.position = "fixed";
  area.style.opacity = "0";
  area.style.pointerEvents = "none";
  inside.appendChild(area);
  area.focus();
  area.select();
  try {
    return typeof document.execCommand === "function" && document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

function selectText(element: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function TempPasswordDialog({ username, password, days, onClose }: TempPasswordDialogProps) {
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const shown = useRef<HTMLDivElement>(null);

  async function copy() {
    setCopyError(null);
    const box = shown.current;
    if (!box) throw new Error("임시 비밀번호 칸이 화면에 없습니다");
    const done = (await writeWithClipboardApi(password)) || writeWithHiddenTextarea(password, box.parentElement ?? box);
    if (done) {
      setCopied(true);
      return;
    }
    setCopied(false);
    selectText(box);
    setCopyError("복사하지 못했습니다. 위 비밀번호를 직접 적어 두세요");
  }

  return (
    <Dialog title="임시 비밀번호">
      <p className="text-sm text-ink-3">{username}</p>
      <div ref={shown} className="break-all rounded-md border border-dashed border-line-strong bg-page px-3 py-2.5 font-mono text-base">
        {password}
      </div>
      <p className="text-sm text-ink-3">닫으면 다시 볼 수 없음. 복사해 본인에게 전달하세요</p>
      <p className="text-sm text-ink-3">{days}일 안에 로그인해 새 비밀번호로 바꾸세요</p>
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
