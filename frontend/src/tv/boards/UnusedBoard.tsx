import { BoardHead, boardStyle } from "../parts";

export function UnusedBoard() {
  return (
    <section style={boardStyle} aria-label="미사용자">
      <BoardHead n={4} title="미사용자" />
    </section>
  );
}
