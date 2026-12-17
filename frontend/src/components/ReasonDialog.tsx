import { useState } from "react";
import { apiErrorLines } from "../auth/messages";
import { Modal } from "./Modal";
import styles from "./Modal.module.css";

interface ReasonDialogProps {
  title: string;
  submitLabel: string;
  onSubmit: (reason: string) => Promise<void>;
  onCancel: () => void;
}

export function ReasonDialog({
  title,
  submitLabel,
  onSubmit,
  onCancel,
}: ReasonDialogProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function submit() {
    setBusy(true);
    setErrors([]);
    try {
      await onSubmit(reason.trim());
    } catch (caught) {
      setErrors(apiErrorLines(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onEscape={onCancel}>
      <label className={styles.field}>
        사유
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      {errors.length > 0 ? (
        <p role="alert" className={styles.error}>
          {errors.join(" ")}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="button" onClick={onCancel}>
          취소
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={busy || reason.trim() === ""}
          onClick={() => void submit()}
        >
          {submitLabel}
        </button>
      </div>
    </Modal>
  );
}
