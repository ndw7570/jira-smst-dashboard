import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FRONTEND = process.cwd();
const SRC = join(FRONTEND, "src");

const sources = readdirSync(SRC, { recursive: true, encoding: "utf-8" })
  .filter((file) => /\.(ts|tsx|css)$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(join(SRC, file), "utf-8") }));

const packageJson = { file: "package.json", text: readFileSync(join(FRONTEND, "package.json"), "utf-8") };

function filesWith(pattern: RegExp, files = sources) {
  return files.filter(({ text }) => pattern.test(text)).map(({ file }) => file);
}

describe("spec text search in frontend/src", () => {
  it("finds no treemap code [f5-2차-1]", () => {
    expect(sources.length).toBeGreaterThan(50);
    expect(filesWith(/treemap|zoomToNode|leafDepth|breadcrumb/i)).toEqual([]);
    expect(filesWith(/useEChart/, sources.filter(({ file }) => /overview/i.test(file)))).toEqual([]);
  });

  it("has nothing from the removed v0.0.1 list [A4-1]", () => {
    expect(existsSync(join(SRC, "view"))).toBe(false);
    expect(filesWith(/30일 이상|라이선스 미보유|7일 사용률|상위 8|생성 · 완료/)).toEqual([]);
  });

  it("has no chart.js, css modules or banned words, 주의 only in Jira 주의 티켓, and 활성 only inside 비활성 or 다시 활성 except the TV board 5 words [A4-3, v0.0.5.4, f7-49, f5-17]", () => {
    const all = [...sources, packageJson];
    expect(filesWith(/chart\.js|react-chartjs-2|\.module\.css/, all)).toEqual([]);
    expect(filesWith(/CUD|실사용|방치|주의(?! 티켓)/, all)).toEqual([]);
    expect(filesWith(/(?<!비|다시 )활성/, all)).toEqual([join("tv", "boards", "TopProjectsBoard.tsx")]);
  });

  it("has no 표로 보기 or 모두 보기 [A4-7]", () => {
    expect(filesWith(/표로 보기|모두 보기/)).toEqual([]);
  });

  it("has no 외 n개 [A4-13]", () => {
    expect(filesWith(/외 (\d+|n|\$\{[^}]+\})개/)).toEqual([]);
  });

  it("has none of the old wording and keeps the wording list in docs [A4-15]", () => {
    const old = [
      "클릭: 하위 이동",
      "새로고침으로 확인",
      "요청했습니다. 20초 안에 시작합니다",
      "이미 요청돼 있습니다",
      "전체 수집 중입니다",
      "초 뒤 다시 요청하세요",
      "운영자 이상 등급만",
      "Google 로그인 버튼을 불러오지",
      "Google 로그인 서버에 연결하지",
      "PDF 라이브러리를 불러오지",
      "임시 비밀번호가 만료되었습니다",
      "같은 아이디의 계정이 이미",
      "참여 프로젝트 포함",
      "실제 대조 뒤",
    ];
    expect(old.flatMap((text) => filesWith(new RegExp(text)).map((file) => `${file}: ${text}`))).toEqual([]);
    const wording = readFileSync(join(FRONTEND, "..", "docs", "wording-v0.0.3.md"), "utf-8");
    expect(wording).toMatch(/^# 화면 문구 바꾼 목록/m);
  });

  it("has no status polling left [A4-18]", () => {
    expect(filesWith(/useStatusPoll|STATUS_POLL_MS|FORCE_REFRESH_MS|api\/usage\/status/)).toEqual([]);
  });

  it("names every borrowed library and its license in THIRD_PARTY_NOTICES.md [A4-21]", () => {
    const notices = readFileSync(join(FRONTEND, "THIRD_PARTY_NOTICES.md"), "utf-8");
    expect(notices).toMatch(/Tremor.*Apache License 2\.0/);
    for (const line of [
      /echarts.*\| Apache-2\.0/,
      /zrender.*\| BSD-3-Clause/,
      /tailwindcss.*\| MIT/,
      /react-day-picker \| MIT/,
      /date-fns \| MIT/,
    ]) {
      expect(notices).toMatch(line);
    }
  });

  it("has no 맡은 프로젝트 column anywhere, only the people sub menu name in tabs.ts [A2-14, f8-14]", () => {
    expect(filesWith(/맡은 프로젝트/)).toEqual(["tabs.ts"]);
    expect(readFileSync(join(SRC, "tabs.ts"), "utf-8").match(/맡은 프로젝트/g)).toHaveLength(1);
  });
});
