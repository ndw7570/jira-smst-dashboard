export function setViewport(width: number, { reducedMotion = false }: { reducedMotion?: boolean } = {}) {
  window.matchMedia = (query: string) => {
    const minWidth = Number(/min-width:\s*(\d+)px/.exec(query)?.[1]);
    const prefersDark = query.includes("prefers-color-scheme: dark");
    const prefersReduced = query.includes("prefers-reduced-motion: reduce");
    if (Number.isNaN(minWidth) && !prefersDark && !prefersReduced) {
      throw new Error(`unsupported media query in test: ${query}`);
    }
    let matches = width >= minWidth;
    if (prefersDark) matches = false;
    if (prefersReduced) matches = reducedMotion;
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  };
}
