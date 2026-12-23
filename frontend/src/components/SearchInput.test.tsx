import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchInput } from "./SearchInput";

function setup(value = "") {
  const onCommit = vi.fn();
  const view = render(<SearchInput aria-label="검색" value={value} onCommit={onCommit} />);
  const box = screen.getByRole("searchbox", { name: "검색" }) as HTMLInputElement;
  return { onCommit, box, view };
}

describe("SearchInput", () => {
  it("keeps the composing Hangul in the box and does not commit until composition ends", () => {
    const { onCommit, box } = setup();
    fireEvent.compositionStart(box);
    fireEvent.change(box, { target: { value: "ㄴ" } });
    fireEvent.change(box, { target: { value: "나" } });
    fireEvent.change(box, { target: { value: "남" } });
    expect(box.value).toBe("남");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits the finished syllable when composition ends", () => {
    const { onCommit, box } = setup();
    fireEvent.compositionStart(box);
    fireEvent.change(box, { target: { value: "남" } });
    fireEvent.compositionEnd(box, { target: { value: "남" } });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("남");
  });

  it("commits plain typing right away", () => {
    const { onCommit, box } = setup();
    fireEvent.change(box, { target: { value: "na" } });
    expect(onCommit).toHaveBeenCalledWith("na");
  });

  it("does not revert the box to a stale value before the parent catches up", () => {
    const { box } = setup("");
    fireEvent.change(box, { target: { value: "na" } });
    expect(box.value).toBe("na");
  });

  it("follows the value when it changes from outside", () => {
    const { box, view, onCommit } = setup("남");
    view.rerender(<SearchInput aria-label="검색" value="덕" onCommit={onCommit} />);
    expect(box.value).toBe("덕");
  });
});
