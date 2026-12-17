import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { applyTheme, currentTheme } from "../theme";
import { ThemeToggle } from "./ThemeToggle";

function systemDark(dark: boolean) {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes("prefers-color-scheme: dark") ? dark : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
}

describe("theme", () => {
  it("follows the system setting without storing anything", () => {
    systemDark(true);
    act(() => applyTheme(currentTheme()));
    render(<ThemeToggle />);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.length).toBe(0);
  });

  it("stores only the chosen value under ix-theme", async () => {
    systemDark(true);
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: "테마 바꾸기" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem("ix-theme")).toBe("light");
    await userEvent.click(screen.getByRole("button", { name: "테마 바꾸기" }));
    expect(localStorage.getItem("ix-theme")).toBe("dark");
    expect(localStorage.length).toBe(1);
  });
});
