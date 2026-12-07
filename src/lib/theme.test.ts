import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme, currentTheme, saveTheme, THEME_COLORS, THEME_SCRIPT } from "./theme";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function openPage(storage: Partial<Storage>) {
  const meta = { setAttribute: vi.fn() };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("document", { documentElement: { dataset: {} }, querySelector: () => meta });
  new Function(THEME_SCRIPT)();
  return meta;
}

function memory(): Partial<Storage> {
  const values = new Map<string, string>();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

afterEach(() => vi.unstubAllGlobals());

describe("theme", () => {
  it("starts dark", () => {
    openPage(memory());
    expect(currentTheme()).toBe("dark");
  });

  it("keeps the choice for the next visit", () => {
    const storage = memory();
    const meta = openPage(storage);
    applyTheme("light");
    saveTheme("light");
    expect(currentTheme()).toBe("light");
    expect(meta.setAttribute).toHaveBeenCalledWith("content", THEME_COLORS.light);

    openPage(storage);
    expect(currentTheme()).toBe("light");
    saveTheme("dark");
    openPage(storage);
    expect(currentTheme()).toBe("dark");
  });

  it("works when storage is forbidden", () => {
    const deny = () => {
      throw new Error("denied");
    };
    openPage({ getItem: deny, setItem: deny });
    expect(currentTheme()).toBe("dark");
    expect(() => saveTheme("light")).not.toThrow();
  });
});

function luminance(hex: string) {
  const channel = (at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe.each([
  ["light", 1],
  ["dark", 2],
] as const)("%s colors", (theme, group) => {
  const color = (name: string) => {
    const pair = css.match(new RegExp(`--color-${name}: light-dark\\((#\\w{6}), (#\\w{6})\\);`));
    return (pair?.[group] ?? css.match(new RegExp(`--color-${name}: (#\\w{6});`))?.[1])!;
  };

  it("keep text readable", () => {
    const pairs: [string, string][] = [
      ...["paper", "map", "raised"].flatMap((back) => ["ink", "ink-2", "ink-3", "friend", "hostile"].map((text): [string, string] => [text, back])),
      ...["friend-fill", "hostile-fill", "suspect-fill", "idle-fill"].map((back): [string, string] => ["ink", back]),
      ["raised", "hostile"],
      ["raised", "friend"],
      ["on-mark", "restored"],
      ["on-mark", "gaveup"],
    ];
    const weak = pairs.filter(([text, back]) => contrast(color(text), color(back)) < 4.5);
    expect(weak).toEqual([]);
  });

  it("match the browser bar", () => {
    expect(THEME_COLORS[theme]).toBe(color("paper"));
  });
});
