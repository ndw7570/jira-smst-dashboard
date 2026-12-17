import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useDashboard } from "../api/dashboard";
import topBar from "../components/TopBar.module.css";
import { lastPeopleView } from "../peopleView";
import { checkSaveSupport, PDF_CLOSE_MS, pdfFileName, renderPdf, type PdfScope } from "./exportPdf";
import styles from "./PdfMenu.module.css";
import { PrintView } from "./PrintView";

type Job = { scope: PdfScope; resolve: (element: HTMLElement) => void };

const SCOPES: { value: PdfScope; label: string; hint: string }[] = [
  { value: "all", label: "전체", hint: "사람별 현황 · 참여 프로젝트 포함 · 현재 선택한 필터와 검색 기준" },
  { value: "sum", label: "요약만", hint: "도구별 사용률 · 활용 현황 · 이름과 이메일 제외" },
];

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function PdfMenu() {
  const dashboard = useDashboard();
  const data = dashboard.data;
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<PdfScope>("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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
      show("저장 확인 창에서 허용해 주세요");
      await nextFrame();
      doc.save(pdfFileName(data.R.now, scope));
      show("저장했습니다");
      closeTimer.current = setTimeout(() => {
        if (!busyRef.current) setOpen(false);
      }, PDF_CLOSE_MS);
    } catch (error) {
      show(`저장하지 못했습니다. ${reasonOf(error)}`);
    } finally {
      setJob(null);
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <button
        ref={buttonRef}
        type="button"
        className={topBar.btn}
        disabled={!data}
        aria-expanded={open}
        aria-controls="pdf-panel"
        onClick={toggle}
      >
        PDF 저장
      </button>
      {open ? (
        <div id="pdf-panel" role="dialog" aria-label="PDF 저장 범위" className={styles.panel}>
          <div className={styles.title}>PDF 저장 범위</div>
          {SCOPES.map((item) => (
            <label key={item.value} className={styles.option}>
              <input
                ref={scope === item.value ? checkedRef : undefined}
                type="radio"
                name="pdf-scope"
                value={item.value}
                checked={scope === item.value}
                disabled={busy}
                onChange={() => setScope(item.value)}
              />
              <span>
                {item.label}
                <small>{item.hint}</small>
              </span>
            </label>
          ))}
          <div className={styles.actions}>
            <button type="button" className={topBar.btn} disabled={busy} onClick={close}>
              취소
            </button>
            <button type="button" className={topBar.btn} disabled={busy} onClick={() => void save()}>
              저장
            </button>
          </div>
          <div role="status" className={styles.message}>
            {message}
          </div>
        </div>
      ) : null}
      {job && data ? (
        <PrintView data={data} scope={job.scope} people={lastPeopleView()} onReady={job.resolve} />
      ) : null}
    </div>
  );
}
