import { createContext, useContext } from "react";
import { useTheme, type Theme } from "../../theme";
import { paletteFor, type ChartPalette } from "./palette";

export const ForcedTheme = createContext<Theme | null>(null);

export const PrintMode = createContext(false);

export function useChartPalette(): ChartPalette {
  const forced = useContext(ForcedTheme);
  const theme = useTheme();
  return paletteFor(forced ?? theme);
}
