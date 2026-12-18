import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useDashboard } from "../api/dashboard";
import { Button } from "../components/ui/Button";
import { peopleView } from "../pages/people/usePeopleParams";
import { projectView } from "../pages/projects/useProjectParams";
import { usePeriod } from "../period/usePeriod";
import { useTabParams } from "../tabMemory";
import { checkSaveSupport, PDF_CLOSE_MS, PDF_FAILED, pdfFileName, renderPdf, type PdfScope } from "./exportPdf";
import { PrintView } from "./PrintView";

type Job = { scope: PdfScope; resolve: (element: HTMLElement) => void };

const SCOPES: { value: PdfScope; label: string; hint: string }[] = [
  { value: "all", label: "전체", hint: "사람별 현황 (지금 필터 · 검색 그대로)" },
  { value: "sum", label: "요약만", hint: "도구별 사용률 · 활용 현황 · 이름과 이메일 제외" },
];

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function PdfMenu() {
  const dashboard = useDashboard(usePeriod());
  const data = dashboard.data;
  const people = peopleView(useTabParams("/people"));
  const projects = projectView(useTabParams("/projects"));
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<PdfScope>("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const busyRef = useRef(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const checkedRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = useCallback(() => {
    if (busyRef.current) return;
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (open) checkedRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  function toggle() {
    if (open) {
      close();
      return;
    }
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setMessage("");
    setOpen(true);
  }

  const show = (text: string) => flushSync(() => setMessage(text));

  async function save() {
    if (busyRef.current || !data) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      show("저장 기능 확인 중");
      checkSaveSupport();
      await nextFrame();
      show("PDF 만드는 중");
      const element = await new Promise<HTMLElement>((resolve) => setJob({ scope, resolve }));
      await nextFrame();
      await nextFrame();
      const doc = await renderPdf(element);
      setJob(null);
      show("저장 확인 창에서 허용");
      await nextFrame();
      doc.save(pdfFileName(Date.now(), scope));
      show("저장됨");
      closeTimer.current = setTimeout(close, PDF_CLOSE_MS);
    } catch (error) {
      const reason = reasonOf(error);
      show(reason === PDF_FAILED ? reason : `${PDF_FAILED} · ${reason}`);
      setFailed(true);
    } finally {
      setJob(null);
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <Button
        ref={buttonRef}
        variant="ghost"
        disabled={!data}
        aria-expanded={open}
        aria-controls="pdf-panel"
        onClick={toggle}
      >
        PDF 저장
      </Button>
      {open ? (
        <div id="pdf-panel" role="dialog" aria-label="PDF 저장 범위" className="absolute right-0 top-full z-40 mt-2 flex w-72 flex-col gap-2 rounded-md border border-gray-200 bg-white p-3 text-sm shadow-md dark:border-gray-800 dark:bg-gray-950">
          <div className="font-semibold">PDF 저장 범위</div>
          {SCOPES.map((item) => (
            <label key={item.value} className="flex items-start gap-2">
              <input
                ref={scope === item.value ? checkedRef : undefined}
                type="radio"
                name="pdf-scope"
                value={item.value}
                checked={scope === item.value}
                disabled={busy}
                onChange={() => setScope(item.value)}
              />
              <span className="flex flex-col">
                {item.label}
                <small className="text-xs text-gray-500 dark:text-gray-400">{item.hint}</small>
              </span>
            </label>
          ))}
          <div className="flex justify-end gap-2">
            <Button disabled={busy} onClick={close}>
              취소
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void save()}>
              저장
            </Button>
          </div>
          <div role="status" className="min-h-5 text-xs text-gray-600 dark:text-gray-300">
            {message}
          </div>
          {failed ? (
            <Button disabled={busy} onClick={() => void save()}>
              다시 시도
            </Button>
          ) : null}
        </div>
      ) : null}
      {job && data ? (
        <PrintView data={data} scope={job.scope} people={people} projects={projects} onReady={job.resolve} />
      ) : null}
    </div>
  );
}
