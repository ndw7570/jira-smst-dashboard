import "pretendard/dist/web/variable/pretendardvariable.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "./styles/tokens.css";
import "./styles/global.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyTheme, currentTheme } from "./theme";

const container = document.getElementById("root");
if (!container) throw new Error("#root element is missing in index.html");

applyTheme(currentTheme());

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
