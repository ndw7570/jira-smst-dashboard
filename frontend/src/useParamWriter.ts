import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export function useParamWriter() {
  const [params, setParams] = useSearchParams();
  const write = useCallback(
    (values: Record<string, string | null>) =>
      setParams(
        (current) => {
          const updated = new URLSearchParams(current);
          for (const [key, value] of Object.entries(values)) {
            if (value === null || value === "") updated.delete(key);
            else updated.set(key, value);
          }
          return updated;
        },
        { replace: true },
      ),
    [setParams],
  );
  return { params, write };
}
