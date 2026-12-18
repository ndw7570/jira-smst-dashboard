import { useState } from "react";
import { apiErrorLines } from "../auth/messages";
import { cx, focusRing } from "../lib/cx";
import { Button } from "./ui/Button";
import { Dialog, DialogFooter } from "./ui/Dialog";

interface ReasonDialogProps {
  title: string;
  submitLabel: string;
  onSubmit: (reason: string) => Promise<void>;
  onCancel: () => void;
}

export function ReasonDialog({ title, submitLabel, onSubmit, onCancel }: ReasonDialogProps) {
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
    <Dialog title={title} onEscape={onCancel}>
      <label className="flex flex-col gap-1 text-sm text-gray-600 dark:text-gray-400">
        사유
        <textarea
          className={cx(
            "min-h-18 rounded-md border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-50",
            focusRing,
          )}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      {errors.length > 0 ? (
        <p role="alert" className="text-sm">
          {errors.join(" ")}
        </p>
      ) : null}
      <DialogFooter>
        <Button onClick={onCancel}>취소</Button>
        <Button variant="primary" disabled={busy || reason.trim() === ""} onClick={() => void submit()}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
