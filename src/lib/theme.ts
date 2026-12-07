export type Theme = "light" | "dark";

const THEME_KEY = "attack-paths.theme";

/** Browser bar colors, the same as the paper color of each theme. */
export const THEME_COLORS: Record<Theme, string> = { light: "#f8f8f9", dark: "#24272c" };

/** Runs in <head> before the first paint, so a saved light theme does not flash dark. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light")document.documentElement.dataset.theme="light"}catch{}`;

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be full or forbidden. The choice then lasts until a reload.
  }
}
