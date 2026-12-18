import { vi } from "vitest";

export interface ObserverEntry {
  callback: () => void;
  disconnected: boolean;
}

export const observers: ObserverEntry[] = [];

class FakeResizeObserver {
  private entry: ObserverEntry;
  constructor(callback: () => void) {
    this.entry = { callback, disconnected: false };
    observers.push(this.entry);
  }
  observe() {}
  disconnect() {
    this.entry.disconnected = true;
  }
}

const CHART_SIZE = { width: 640, height: 384 };

function sizeOf(element: HTMLElement, axis: "width" | "height") {
  const inline = Number.parseFloat(element.style[axis]);
  if (inline) return inline;
  return element.hasAttribute("data-chart") ? CHART_SIZE[axis] : 0;
}

export function stubChartDom() {
  observers.length = 0;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return sizeOf(this, "width");
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return sizeOf(this, "height");
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    font: "",
    measureText: (text: string) => ({ width: text.length * 7 }),
  } as unknown as CanvasRenderingContext2D);
}
