"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { PROFILES } from "@/engine/catalog";
import { LIMITS } from "@/engine/scenario";
import { NODE_TYPES, PROFILE_IDS } from "@/engine/types";
import { useLabels } from "@/lib/labels";
import { canAddNode, findProblem } from "@/lib/network-edit";
import { randomSeed, useApp } from "@/store/app";
import { NODE_MIME } from "../map/NetworkMap";
import { UnitSymbol } from "../map/symbols";
import { usePlaceNode } from "../map/usePlaceNode";

export function BuildPanel() {
  const t = useTranslations();
  const scenario = useApp((s) => s.scenario);
  const { edit, setView } = useApp.getState();
  const placeNode = usePlaceNode();
  const labels = useLabels(scenario);
  const profile = PROFILES[scenario.profile];

  return (
    <div className="flex flex-col gap-6 p-4">
      <section aria-labelledby="attacker-title">
        <h2 id="attacker-title" className="heading">
          {t("build.attacker")}
        </h2>
        <select
          className="field mt-1.5 font-semibold"
          aria-labelledby="attacker-title"
          value={scenario.profile}
          onChange={(e) => {
            const next = PROFILE_IDS.find((id) => id === e.target.value);
            if (next) edit((s) => ({ ...s, profile: next }));
          }}
        >
          {PROFILE_IDS.map((id) => (
            <option key={id} value={id}>
              {t(`profile.${id}.name`)}
            </option>
          ))}
        </select>
        <p className="mt-2">{t(`profile.${scenario.profile}.about`)}</p>
        <p className="mt-1 text-ink-2">{t("build.goal", { goal: t(`profile.${scenario.profile}.goal`) })}</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5">
          <Trait name={t("profileField.skill")} share={profile.skill / 1.2} />
          <Trait name={t("profileField.stealth")} share={profile.stealth} />
          <Trait name={t("profileField.patience")} share={profile.patience / 10} />
        </dl>
        <button type="button" className="btn btn-main mt-4 w-full" disabled={findProblem(scenario) !== null} onClick={() => setView("exercise")}>
          {t("build.start")}
        </button>
      </section>

      <section aria-labelledby="nodes-title">
        <h2 id="nodes-title" className="heading">
          {t("build.nodes")}
        </h2>
        <p className="hint mt-1">
          {scenario.nodes.length >= LIMITS.nodes ? t("build.nodeLimit", { max: LIMITS.nodes }) : t("build.nodesHint")}
        </p>
        <ul className="mt-2 grid grid-cols-3 gap-1">
          {NODE_TYPES.map((type) => {
            const allowed = canAddNode(scenario, type);
            return (
              <li key={type}>
                <button
                  type="button"
                  draggable={allowed}
                  disabled={!allowed}
                  title={t(`node.${type}.about`)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(NODE_MIME, type);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => placeNode(type)}
                  className="flex h-full w-full cursor-grab flex-col items-center gap-1 rounded-[3px] px-1 pt-2 pb-1.5 font-map text-sm leading-[1.1] font-semibold hover:bg-ink/8 disabled:opacity-40"
                >
                  <UnitSymbol type={type} size={36} />
                  {t(`node.${type}.name`)}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <label className="block">
          <span className="font-semibold">{t("build.scenarioName")}</span>
          <input
            className="field mt-1"
            maxLength={LIMITS.name}
            value={scenario.name}
            placeholder={labels.scenarioName}
            onChange={(e) => edit((s) => ({ ...s, name: e.target.value }), "scenario-name")}
          />
        </label>
        <div>
          <label className="font-semibold" htmlFor="seed">
            {t("build.seed")}
          </label>
          <div className="mt-1 flex gap-1.5">
            <NumberField id="seed" value={scenario.seed} max={LIMITS.seed} onChange={(seed) => edit((s) => ({ ...s, seed }), "seed")} />
            <button type="button" className="btn shrink-0" onClick={() => edit((s) => ({ ...s, seed: randomSeed() }))}>
              {t("build.newSeed")}
            </button>
          </div>
          <p className="hint mt-1">{t("build.seedHint")}</p>
        </div>
      </section>
    </div>
  );
}

function Trait({ name, share }: { name: string; share: number }) {
  return (
    <>
      <dt className="text-ink-2">{name}</dt>
      <dd className="h-1.5 rounded-full bg-hostile/20" aria-label={`${Math.round(share * 100)}/100`}>
        <div className="h-full rounded-full bg-hostile" style={{ width: `${Math.min(1, share) * 100}%` }} />
      </dd>
    </>
  );
}

/** Whole number input that lets the user clear the field while typing. */
export function NumberField({ id, value, max, onChange }: { id: string; value: number; max: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      id={id}
      className="field tabular-nums"
      inputMode="numeric"
      value={draft ?? String(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        setDraft(digits);
        if (digits !== "") onChange(Math.min(max, Number(digits)));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
