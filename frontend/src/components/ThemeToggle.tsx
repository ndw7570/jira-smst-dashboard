import { chooseTheme, currentTheme } from "../theme";
import { Button } from "./ui/Button";

export function ThemeToggle({ withLabel = false }: { withLabel?: boolean }) {
  return (
    <Button
      variant="ghost"
      aria-label="테마 바꾸기"
      title="테마 바꾸기"
      onClick={() => chooseTheme(currentTheme() === "dark" ? "light" : "dark")}
    >
      <span aria-hidden="true">◐</span>
      {withLabel ? <span className="ml-1">테마 바꾸기</span> : null}
    </Button>
  );
}
