"use client";

import { useLocale, useTranslations } from "use-intl";
import type { PresetId } from "@/engine/presets";
import { DOMAIN_ADMIN, ORG, type DefenseId, type Factor, type NetNode, type Scenario, type TechniqueId } from "@/engine/types";
import type { Messages } from "@/i18n/messages";

type TechniqueKey = keyof Messages["technique"];
type NodeLabelKey = keyof Messages["nodeLabel"];
type FalseCauseKey = keyof Messages["falseCause"];

/** Message keys cannot contain the dot of a sub-technique id. */
const techniqueKey = (id: TechniqueId) => id.replace(".", "_") as TechniqueKey;

export const attackUrl = (id: TechniqueId) => `https://attack.mitre.org/techniques/${id.replace(".", "/")}/`;

/** Turns engine ids and numbers into text in the current language. */
export function useLabels(scenario: Scenario) {
  const t = useTranslations();
  const locale = useLocale();
  const number = (value: number, digits = 0) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);

  const nodeName = (node: NetNode): string => {
    if (node.label) return node.label;
    const key = node.labelKey as NodeLabelKey | undefined;
    return key && t.has(`nodeLabel.${key}`) ? t(`nodeLabel.${key}`) : t(`node.${node.type}.name`);
  };
  const node = (id: string): string => {
    const found = scenario.nodes.find((n) => n.id === id);
    return found ? nodeName(found) : id;
  };
  const edge = (id: string): string => {
    const found = scenario.edges.find((e) => e.id === id);
    return found ? `${node(found.source)} / ${node(found.target)}` : id;
  };
  const place = (at: string): string =>
    at === ORG ? t("factor.org") : scenario.edges.some((e) => e.id === at) ? edge(at) : node(at);
  const list = (items: string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(items);

  return {
    node,
    nodeName,
    edge,
    place,
    list,
    number,
    scenarioName: scenario.name || (scenario.nameKey ? t(`preset.${scenario.nameKey as PresetId}.name`) : t("app.name")),
    account(id: string): string {
      if (id === DOMAIN_ADMIN) return t("account.domainAdmin");
      const [kind, owner = ""] = id.split(":");
      return t(kind === "user" ? "account.user" : "account.service", { name: node(owner) });
    },
    technique: (id: TechniqueId, field: "name" | "did" | "signal") => t(`technique.${techniqueKey(id)}.${field}`),
    falseCause(id: TechniqueId): string {
      const key = id as FalseCauseKey;
      return t.has(`falseCause.${key}`) ? t(`falseCause.${key}`) : t("falseCause.other");
    },
    placement: (defense: DefenseId, at: string) => t("report.where", { defense: t(`defense.${defense}.name`), place: place(at) }),
    defenses: (factors: readonly Factor[]) =>
      list([...new Set(factors.map((f) => t("factor.defense", { name: t(`defense.${f.defense!}.name`), place: place(f.at!) })))]),
    percent: (share: number, digits = 0) =>
      new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: digits }).format(share),
    /** Whole percentage without its sign, for sentences that carry their own. */
    whole: (share: number) => number(share * 100),
    stamp(minutes: number): string {
      const total = Math.floor(minutes);
      const pad = (n: number) => String(n).padStart(2, "0");
      const clock = `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
      return t("time.stamp", { day: Math.floor(total / 1440) + 1, clock });
    },
    duration(minutes: number | null): string {
      if (minutes === null) return t("time.none");
      if (minutes < 90) return t("time.minutes", { n: number(minutes) });
      if (minutes < 48 * 60) return t("time.hours", { n: number(minutes / 60, 1) });
      return t("time.days", { n: number(minutes / 1440, 1) });
    },
  };
}

export type Labels = ReturnType<typeof useLabels>;
