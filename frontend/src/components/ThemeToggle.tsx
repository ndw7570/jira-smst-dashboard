import { chooseTheme, currentTheme } from "../theme";
import styles from "./TopBar.module.css";

export function ThemeToggle() {
  return (
    <button
      type="button"
      className={styles.btn}
      onClick={() => chooseTheme(currentTheme() === "dark" ? "light" : "dark")}
    >
      <span aria-hidden="true">◐ </span>테마 바꾸기
    </button>
  );
}
