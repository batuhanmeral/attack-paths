"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { applyTheme, currentTheme, saveTheme } from "@/lib/theme";
import { Icon } from "./icons";

/** Shows the theme it switches to. The header only renders in the browser, so the page is there to read. */
export function ThemeButton() {
  const t = useTranslations("app");
  const [theme, setTheme] = useState(currentTheme);
  const next = theme === "dark" ? "light" : "dark";
  const label = t(next === "light" ? "toLight" : "toDark");
  useEffect(() => applyTheme(theme), [theme]);

  return (
    <button
      type="button"
      className="btn btn-quiet w-8 px-0"
      aria-label={label}
      title={label}
      onClick={() => {
        setTheme(next);
        saveTheme(next);
      }}
    >
      <Icon name={next === "light" ? "sun" : "moon"} />
    </button>
  );
}
