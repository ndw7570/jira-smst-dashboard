import { kstStamp } from "../lib/format";
import { palette } from "../styles/tokens";

export type PdfScope = "all" | "sum";

export const PDF_CLOSE_MS = 1500;

const MAX_PT = 14400;

const PAGE_BACKGROUND = palette.light.page;

export function pdfFileName(now: number, scope: PdfScope): string {
  const { day, time } = kstStamp(now);
  const stamp = `${day.replace(/-/g, "")}_${time.replace(":", "")}`;
  return `Jira_Smartsheet_사용률현황_${stamp}${scope === "sum" ? "_요약" : ""}.pdf`;
}

export const PDF_FAILED = "PDF를 만들지 못했습니다";

export function checkSaveSupport() {
  if (!("download" in document.createElement("a"))) {
    throw new Error("이 브라우저는 파일 저장을 지원하지 않음");
  }
}

async function loadLibraries() {
  try {
    const [h2c, pdf] = await Promise.all([import("html2canvas"), import("jspdf")]);
    return { html2canvas: h2c.default, JsPdf: pdf.jsPDF };
  } catch (error) {
    throw new Error(PDF_FAILED, { cause: error });
  }
}

export async function renderPdf(element: HTMLElement): Promise<{ save: (fileName: string) => void }> {
  const { html2canvas, JsPdf } = await loadLibraries();
  const scale = Math.max(0.8, Math.min(2, 30000 / Math.max(1, element.scrollHeight)));
  const canvas = await html2canvas(element, {
    scale,
    backgroundColor: PAGE_BACKGROUND,
    logging: false,
    useCORS: true,
    scrollX: 0,
    scrollY: 0,
    onclone: (_document, clone) => {
      clone.style.left = "0px";
    },
  });
  const image = canvas.toDataURL("image/jpeg", 0.92);
  let width = (canvas.width / scale) * 0.75;
  let height = (canvas.height / scale) * 0.75;
  if (height > MAX_PT) {
    width *= MAX_PT / height;
    height = MAX_PT;
  }
  if (width > MAX_PT) {
    height *= MAX_PT / width;
    width = MAX_PT;
  }
  const doc = new JsPdf({
    orientation: width > height ? "landscape" : "portrait",
    unit: "pt",
    format: [width, height],
    compress: true,
  });
  doc.addImage(image, "JPEG", 0, 0, width, height);
  return { save: (fileName) => doc.save(fileName) };
}
