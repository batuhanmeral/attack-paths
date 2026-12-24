import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPreset } from "@/engine/presets";

const DOCUMENT = "attack-paths.document";
const UI = "attack-paths.ui";
const KEPT = "attack-paths.kept";

function memory(failing?: string) {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (key === failing) throw new Error("full");
      items.set(key, value);
    },
  };
}

/** A tab has its own copy of the app and its own sessionStorage, and shares only localStorage. */
async function openTab(session = memory()) {
  vi.resetModules();
  vi.stubGlobal("sessionStorage", session);
  const [{ useApp }, { restoreSession, saveSession }] = [await import("./app"), await import("./session")];
  restoreSession();
  const app = () => useApp.getState();
  return {
    app,
    save: () => {
      vi.stubGlobal("sessionStorage", session);
      saveSession();
    },
    /** The page starts again in the same tab. */
    reload: () => openTab(session),
    restore: restoreSession,
    saveAnyway: saveSession,
    rename: (name: string) => app().edit((s) => ({ ...s, name })),
    keptNames: () => app().kept.map((k) => k.scenario.name),
  };
}

let storage: ReturnType<typeof memory>;
const stored = (key: string) => JSON.parse(storage.items.get(key) ?? "null");
const link = (name: string) => ({ scenario: { ...buildPreset("shop"), name } });

function useStorage(next: ReturnType<typeof memory>) {
  storage = next;
  vi.stubGlobal("localStorage", next);
}

beforeEach(() => useStorage(memory()));
afterEach(() => vi.unstubAllGlobals());

describe("two tabs", () => {
  it("keep the newer work when the older tab closes without changes", async () => {
    const first = await openTab();
    first.rename("Start");
    first.save();
    const old = await openTab();
    const recent = await openTab();
    recent.rename("Newer");
    recent.save();
    old.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Newer");
    expect((await openTab()).app().scenario.name).toBe("Newer");
  });

  it("keep the newer work when the older one was the first visit", async () => {
    const old = await openTab();
    const recent = await openTab();
    recent.rename("Newer");
    recent.save();
    old.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Newer");
  });

  it("do not mix the view of one with the document of the other", async () => {
    const old = await openTab();
    old.save();
    const recent = await openTab();
    recent.app().openShared(link("Link"));
    recent.save();
    old.app().setView("analysis");
    old.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Link");
    expect(stored(UI)).toMatchObject({ view: "build", shared: true });
  });

  it("keep both networks when both were changed", async () => {
    const old = await openTab();
    const recent = await openTab();
    recent.rename("Newer");
    recent.save();
    old.rename("Older");
    old.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Older");
    expect(old.keptNames()).toEqual(["Newer"]);
    expect((await openTab()).keptNames()).toEqual(["Newer"]);

    // Its own saves are not another tab's work.
    old.rename("Older, changed");
    old.save();
    expect(old.keptNames()).toEqual(["Newer"]);
  });

  it("do not count a look at the exercise as a change", async () => {
    const old = await openTab();
    const recent = await openTab();
    recent.rename("Newer");
    recent.save();
    old.app().setView("exercise");
    old.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Newer");
  });

  it("add one entry when they are used by turns, and push nothing out", async () => {
    const first = await openTab();
    first.rename("Mine");
    first.app().openShared(link("Link"));
    first.save();
    const second = await openTab();
    for (let i = 0; i < 12; i++) {
      first.rename(`First ${i}`);
      first.save();
      second.rename(`Second ${i}`);
      second.save();
    }
    const names = (await openTab()).keptNames();
    expect(names).toContain("Mine");
    expect(names).toContain("First 11");
    expect(names.length).toBeLessThanOrEqual(4);
  });

  it("do not drop what the other kept itself when it goes on with a link", async () => {
    const first = await openTab();
    const second = await openTab();
    second.rename("Second");
    second.save();
    first.rename("First");
    first.save();
    second.app().openShared(link("Link"));
    second.rename("Link, changed");
    second.save();
    first.rename("First, changed");
    first.save();
    expect(first.keptNames()).toEqual(expect.arrayContaining(["Second", "Link, changed"]));
  });

  it("each come back with their own network after a reload", async () => {
    const old = await openTab();
    old.rename("Older");
    old.save();
    const recent = await openTab();
    recent.rename("Newer");
    recent.save();
    old.save();
    const reloaded = await old.reload();
    expect(reloaded.app().scenario.name).toBe("Older");
    // It still knows that the stored one belongs to the other tab.
    reloaded.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Newer");
    reloaded.rename("Older, changed");
    reloaded.save();
    expect(reloaded.keptNames()).toEqual(["Newer"]);
  });

  it("do not keep an unchanged link of the other", async () => {
    const old = await openTab();
    const recent = await openTab();
    recent.app().openShared(link("Link"));
    recent.save();
    old.rename("Older");
    old.save();
    expect(old.keptNames()).toEqual([]);
  });

  it("do not overwrite a network that could not be kept", async () => {
    useStorage(memory(KEPT));
    const old = await openTab();
    const recent = await openTab();
    recent.rename("Newer");
    recent.save();
    old.rename("Older");
    old.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Newer");
  });
});

describe("a session", () => {
  it("comes back with the view and the loadout, even for an untouched example", async () => {
    const tab = await openTab();
    tab.app().setLoadout("B");
    tab.app().setView("analysis");
    tab.save();
    expect((await openTab()).app()).toMatchObject({ view: "analysis", loadout: "B" });
  });

  it("keeps the exercise of A while B is selected on the build screen", async () => {
    const tab = await openTab();
    tab.app().setView("exercise");
    tab.app().intervene({ type: "isolate", node: "ws1" });
    tab.app().setView("build");
    tab.app().setLoadout("B");
    tab.save();
    expect((await openTab()).app().recording).toMatchObject({ loadout: "A", interventions: [{}] });
  });

  it("survives a shared link and a reload", async () => {
    const tab = await openTab();
    tab.rename("Mine");
    tab.save();
    const reloaded = await openTab();
    reloaded.app().openShared(link("Link"));
    reloaded.save();
    const last = await openTab();
    expect(last.app().scenario.name).toBe("Link");
    expect(last.keptNames()).toEqual(["Mine"]);
  });

  it("skips only the kept networks that cannot be read", async () => {
    storage.items.set(KEPT, JSON.stringify([link("One"), { scenario: null }, link("Two")]));
    expect((await openTab()).keptNames()).toEqual(["One", "Two"]);
  });

  it("starts fresh when the stored text cannot be read, and leaves it until there is new work", async () => {
    storage.items.set(DOCUMENT, "{broken");
    const tab = await openTab();
    tab.save();
    expect(storage.items.get(DOCUMENT)).toBe("{broken");
    tab.rename("Mine");
    tab.save();
    expect(stored(DOCUMENT).scenario.name).toBe("Mine");
  });

  it("works when the browser blocks storage", async () => {
    const tab = await openTab();
    for (const name of ["localStorage", "sessionStorage"]) {
      vi.stubGlobal(name, undefined);
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get: () => {
          throw new DOMException("denied", "SecurityError");
        },
      });
    }
    expect(() => tab.restore()).not.toThrow();
    tab.app().openShared(link("Link"));
    expect(() => tab.saveAnyway()).not.toThrow();
    expect(tab.app().scenario.name).toBe("Link");
  });
});
