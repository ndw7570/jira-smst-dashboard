import { BoardHead, boardStyle } from "../parts";

export function TopProjectsBoard() {
  return (
    <section style={boardStyle} aria-label="활동 상위 프로젝트">
      <BoardHead n={5} title="활동 상위 프로젝트" />
    </section>
  );
}
