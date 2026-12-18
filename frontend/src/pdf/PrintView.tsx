import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { PdfScope } from "./exportPdf";

interface PrintViewProps {
  scope: PdfScope;
  onReady: (element: HTMLElement) => void;
}

export function PrintView({ scope, onReady }: PrintViewProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) throw new Error("PrintView root is missing");
    ref.current.setAttribute("inert", "");
    onReady(ref.current);
  }, [onReady]);

  return createPortal(
    <div
      ref={ref}
      data-theme="light"
      data-print-view={scope}
      aria-hidden="true"
      className="fixed top-0 -left-[10000px] w-[1280px] bg-gray-50 p-8 text-gray-900"
    >
      <div className="text-xs font-extrabold tracking-[.14em] text-gray-500">INTERX</div>
      <h1 className="text-xl font-semibold">Jira · Smartsheet 사용률 현황</h1>
      <p className="mt-4 text-sm text-gray-500">준비 중</p>
    </div>,
    document.body,
  );
}
