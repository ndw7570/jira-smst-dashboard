import { useState } from "react";
import { Modal } from "./Modal";
import styles from "./Modal.module.css";

interface TempPasswordDialogProps {
  username: string;
  password: string;
  days: number;
  onClose: () => void;
}

export function TempPasswordDialog({
  username,
  password,
  days,
  onClose,
}: TempPasswordDialogProps) {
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
    <Modal title="임시 비밀번호">
      <p className={styles.note}>{username}</p>
      <div className={styles.secret}>{password}</div>
      <p className={styles.note}>
        이 창을 닫으면 다시 볼 수 없습니다. 지금 복사해 본인에게 전달하세요.{" "}
        {days}일 안에 로그인해 새 비밀번호로 바꿔야 합니다.
      </p>
      {copied ? <p role="status">복사했습니다</p> : null}
      {copyError ? (
        <p role="alert" className={styles.error}>
          {copyError}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="button" onClick={() => void copy()}>
          복사
        </button>
        <button type="button" className={styles.primary} onClick={onClose}>
          닫기
        </button>
      </div>
    </Modal>
  );
}
