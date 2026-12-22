import { describe, expect, it } from "vitest";
import { maskName } from "./mask";

describe("report name mask, same cases as the server tv mask [f5-2차-9 f4-32]", () => {
  it.each([
    ["김민준", "김○준"],
    ["  이서연 ", "이○연"],
    ["남궁민수", "남○○수"],
    ["김민", "김○"],
    ["hong.gd", "HO***d"],
    ["Hong", "HO***g"],
    ["John Smith", "JO***h"],
    ["_svc", "이름 없음"],
    ["9f2c-0001", "이름 없음"],
    ["712020:abc", "이름 없음"],
    ["  ", "이름 없음"],
    ["", "이름 없음"],
    [null, "이름 없음"],
    [undefined, "이름 없음"],
  ])("shapes %j as %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["Lee", "L***"],
    ["Li", "L***"],
    ["J", "J***"],
  ])("keeps only the first letter of a short latin word: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["a@x.test", "A***"],
    ["j.kim", "J***"],
    ["john2", "JO***"],
  ])("never leaks a non-letter: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["남궁민수", "남○○수"],
    ["남궁민수아", "남○○아"],
  ])("keeps at most two dots: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["홍길동/개발팀", "홍○동/개발팀"],
    ["홍길동(퇴사)", "홍○동(퇴사)"],
    ["Hong[ext]", "HO***g[ext]"],
    ["/개발팀", "이름 없음"],
    ["홍 길동", "홍○동"],
  ])("hides only the name before a tag and does not cut at a space: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });

  it.each([
    ["山田", "山○"],
    ["山田太郎", "山○○郎"],
    ["ㄱ나", "ㄱ○"],
  ])("keeps first and last for uncased scripts: %j", (name, masked) => {
    expect(maskName(name)).toBe(masked);
  });
});
