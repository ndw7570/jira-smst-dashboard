import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TempPasswordDialog } from "./TempPasswordDialog";

const SECRET = "Synthetic-Temp-7q";

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { value, configurable: true });
}

function setExecCommand(result: boolean, seen: { text: string; inDialog: boolean }[]) {
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: vi.fn((command: string) => {
      const active = document.activeElement as HTMLTextAreaElement | null;
      if (command === "copy") seen.push({ text: active?.value ?? "", inDialog: active?.closest('[role="dialog"]') !== null });
      return result;
    }),
  });
}

async function pressCopy(clipboard: unknown) {
  const user = userEvent.setup({ delay: null });
  setClipboard(clipboard);
  render(<TempPasswordDialog username="synthetic@example.com" password={SECRET} days={7} onClose={() => {}} />);
  const dialog = screen.getByRole("dialog", { name: "임시 비밀번호" });
  await user.click(within(dialog).getByRole("button", { name: "복사" }));
  return dialog;
}

const original = navigator.clipboard;

afterEach(() => {
  setClipboard(original);
  Reflect.deleteProperty(document, "execCommand");
});

describe("TempPasswordDialog copy on http without the clipboard API [2026-12-24]", () => {
  it("copies with execCommand from a textarea inside the dialog when navigator.clipboard is missing", async () => {
    const seen: { text: string; inDialog: boolean }[] = [];
    setExecCommand(true, seen);
    const dialog = await pressCopy(undefined);
    expect(seen).toEqual([{ text: SECRET, inDialog: true }]);
    expect(within(dialog).getByRole("status")).toHaveTextContent("복사됨");
    expect(dialog.querySelector("textarea")).toBeNull();
  });

  it("falls back to execCommand when navigator.clipboard rejects", async () => {
    const seen: { text: string; inDialog: boolean }[] = [];
    setExecCommand(true, seen);
    const dialog = await pressCopy({ writeText: vi.fn(() => Promise.reject(new Error("denied"))) });
    expect(seen.map((s) => s.text)).toEqual([SECRET]);
    expect(within(dialog).getByRole("status")).toHaveTextContent("복사됨");
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it("selects the password for Ctrl+C and keeps the error when both ways fail", async () => {
    setExecCommand(false, []);
    const dialog = await pressCopy(undefined);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("복사하지 못했습니다. 위 비밀번호를 직접 적어 두세요");
    expect(within(dialog).queryByRole("status")).toBeNull();
    expect(window.getSelection()?.toString()).toBe(SECRET);
    expect(dialog.querySelector("textarea")).toBeNull();
  });
});
