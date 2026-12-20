import { useEffect, useState } from "react";
import { STAGE_H, STAGE_W } from "./theme";

export function useNow(stepMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

function stageScale(fill: boolean) {
  const sx = window.innerWidth / STAGE_W;
  const sy = window.innerHeight / STAGE_H;
  return fill ? Math.max(sx, sy) : Math.min(sx, sy);
}

export function useStageScale(fill: boolean) {
  const [scale, setScale] = useState(() => stageScale(fill));
  useEffect(() => {
    const update = () => setScale(stageScale(fill));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [fill]);
  return scale;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED_MOTION).matches);
  useEffect(() => {
    const media = window.matchMedia(REDUCED_MOTION);
    const update = (event: MediaQueryListEvent) => setReduced(event.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}

export function kstTime(ms: number, withSeconds: boolean) {
  return new Date(ms + 9 * 3_600_000).toISOString().slice(11, withSeconds ? 19 : 16);
}
