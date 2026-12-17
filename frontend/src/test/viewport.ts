export function setViewport(width: number) {
  window.matchMedia = (query: string) => {
    const minWidth = Number(/min-width:\s*(\d+)px/.exec(query)?.[1]);
    const prefersDark = query.includes("prefers-color-scheme: dark");
    if (Number.isNaN(minWidth) && !prefersDark) {
      throw new Error(`unsupported media query in test: ${query}`);
    }
    return {
      matches: prefersDark ? false : width >= minWidth,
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
