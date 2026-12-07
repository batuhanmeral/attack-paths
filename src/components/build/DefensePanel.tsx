"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { DEFENSES } from "@/engine/catalog";
import { canPlace, placementCost } from "@/engine/network";
import { LIMITS } from "@/engine/scenario";
import { DEFENSE_IDS, ORG, type LoadoutId, type NetEdge, type NetNode, type Placement } from "@/engine/types";
import { useLabels } from "@/lib/labels";
import { canBeTarget, canConnect, connect, updateNode } from "@/lib/network-edit";
import { useApp } from "@/store/app";
import { NumberField } from "./BuildPanel";

export function DefensePanel() {
  const t = useTranslations();
  const scenario = useApp((s) => s.scenario);
  const selection = useApp((s) => s.selection);
  const { select } = useApp.getState();
  const node = selection?.kind === "node" ? scenario.nodes.find((n) => n.id === selection.id) : undefined;
  const edge = selection?.kind === "edge" ? scenario.edges.find((e) => e.id === selection.id) : undefined;

  return (
    <div className="flex flex-col">
      <BudgetHeader />
      <div className="flex flex-col gap-6 p-4">
        {(node || edge) && (
          <button type="button" className="-mb-3 self-start text-ink-2 underline" onClick={() => select(null)}>
            {t("build.back")}
          </button>
        )}
        {node && <NodeDetails key={node.id} node={node} />}
        {edge && <EdgeDetails edge={edge} />}
        <DefenseList at={node?.id ?? edge?.id ?? ORG} edge={edge} />
        {node && <NodeLinks node={node} />}
        {!node && !edge && <PlacedList />}
      </div>
    </div>
  );
}

function BudgetHeader() {
  const t = useTranslations("build");
  const scenario = useApp((s) => s.scenario);
  const loadout = useApp((s) => s.loadout);
  const { setLoadout, setPlacements, edit } = useApp.getState();
  const spent = placementCost(scenario.loadouts[loadout]);
  const left = scenario.budget - spent;
  const other: LoadoutId = loadout === "A" ? "B" : "A";

  return (
    <section className="sticky top-0 z-10 border-b border-line bg-paper p-4 max-lg:static" aria-label={t("loadout")}>
      <LoadoutSwitch value={loadout} onChange={setLoadout} />
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="font-map text-lg font-bold">{left >= 0 ? t("budgetLeft", { left }) : t("budgetOver", { over: -left })}</span>
        <span className="flex items-center gap-1.5 text-ink-2">
          {spent} /
          <span className="w-14">
            <NumberField id="budget" value={scenario.budget} max={LIMITS.budget} onChange={(budget) => edit((s) => ({ ...s, budget }), "budget")} />
          </span>
          <label htmlFor="budget" className="sr-only">
            {t("budgetEdit")}
          </label>
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-friend/20">
        <div
          className={`h-full rounded-full ${left < 0 ? "bg-hostile" : "bg-friend"}`}
          style={{ width: `${Math.min(100, (spent / Math.max(1, scenario.budget)) * 100)}%` }}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-ink-2">
        <button type="button" className="underline" onClick={() => setPlacements(loadout, scenario.loadouts[other])}>
          {t("copyFrom", { id: other })}
        </button>
        {spent > 0 && (
          <button type="button" className="underline" onClick={() => setPlacements(loadout, [])}>
            {t("clear")}
          </button>
        )}
      </div>
    </section>
  );
}

export function LoadoutSwitch({ value, onChange }: { value: LoadoutId; onChange: (id: LoadoutId) => void }) {
  const t = useTranslations("build");
  return (
    <div role="group" aria-label={t("loadout")} className="grid grid-cols-2">
      {(["A", "B"] as const).map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`btn rounded-none first:rounded-l-[3px] last:-ml-px last:rounded-r-[3px] ${value === id ? "btn-main z-1" : ""}`}
        >
          {t("loadoutName", { id })}
        </button>
      ))}
    </div>
  );
}

function NodeDetails({ node }: { node: NetNode }) {
  const t = useTranslations();
  const scenario = useApp((s) => s.scenario);
  const { edit, remove } = useApp.getState();
  const labels = useLabels(scenario);
  const name = labels.nodeName(node);
  /** Text while typing. Outside of that the field shows the name, also after an undo. */
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <section aria-label={name}>
      <h2 className="heading">{t(`node.${node.type}.name`)}</h2>
      <p className="mt-0.5 text-ink-2">{t(`node.${node.type}.about`)}</p>
      <label className="mt-3 block">
        <span className="font-semibold">{t("build.name")}</span>
        <input
          className="field mt-1"
          maxLength={LIMITS.label}
          value={draft ?? name}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            setDraft(e.target.value);
            // An empty field falls back to the name of the node type.
            edit((s) => updateNode(s, node.id, { label: e.target.value.trim(), labelKey: undefined }), `label-${node.id}`);
          }}
        />
      </label>
      {canBeTarget(node.type) && (
        <label className="mt-3 flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-ink"
            checked={node.crown}
            onChange={(e) => edit((s) => updateNode(s, node.id, { crown: e.target.checked }))}
          />
          <span>
            <span className="font-semibold">{t("build.crown")}</span>
            <span className="hint block">{t("build.crownHint")}</span>
          </span>
        </label>
      )}
      <button type="button" className="btn btn-small mt-3" onClick={() => remove([node.id])}>
        {t("build.delete")}
      </button>
    </section>
  );
}

function EdgeDetails({ edge }: { edge: NetEdge }) {
  const t = useTranslations();
  const { remove } = useApp.getState();
  const labels = useLabels(useApp((s) => s.scenario));
  return (
    <section>
      <h2 className="heading">{t("map.link", { a: labels.node(edge.source), b: labels.node(edge.target) })}</h2>
      <button type="button" className="btn btn-small mt-2" onClick={() => remove([edge.id])}>
        {t("build.deleteLink")}
      </button>
    </section>
  );
}

function DefenseList({ at, edge }: { at: string; edge?: NetEdge }) {
  const t = useTranslations();
  const scenario = useApp((s) => s.scenario);
  const loadout = useApp((s) => s.loadout);
  const { togglePlacement } = useApp.getState();
  const current = scenario.loadouts[loadout];
  const left = scenario.budget - placementCost(current);
  const fitting = DEFENSE_IDS.filter((id) => canPlace(scenario, id, at));

  return (
    <section aria-labelledby="defenses-title">
      <h2 id="defenses-title" className="heading">
        {at === ORG ? t("build.orgWide") : t("build.defenses")}
      </h2>
      {at === ORG && <p className="hint mt-1">{t("build.orgHint")}</p>}
      {edge && fitting.includes("firewallRule") && <p className="hint mt-1">{t("build.segmentOnly")}</p>}
      {fitting.length === 0 && <p className="mt-1 text-ink-2">{t("build.noDefenses")}</p>}
      <ul className="mt-2 divide-y divide-line border-y border-line empty:hidden">
        {fitting.map((id) => {
          const { cost } = DEFENSES[id];
          const placed = current.some((p) => p.defense === id && p.at === at);
          const affordable = placed || cost <= left;
          const name = t(`defense.${id}.name`);
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={placed}
                aria-label={t(placed ? "build.remove" : "build.add", { name })}
                aria-describedby={`about-${id}`}
                disabled={!affordable}
                onClick={() => togglePlacement({ defense: id, at })}
                className="flex w-full items-start gap-3 py-2.5 text-left hover:bg-ink/5"
              >
                <span
                  aria-hidden
                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-[3px] border-2 ${
                    placed ? "border-friend bg-friend text-raised" : affordable ? "border-ink-3" : "border-line"
                  }`}
                >
                  {placed && (
                    <svg viewBox="0 0 12 12" width={12} height={12} fill="none" stroke="currentColor" strokeWidth={2.4}>
                      <path d="M2 6.500l2.700 2.500L10 3" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`font-semibold ${affordable ? "" : "text-ink-3"}`}>{name}</span>
                    <span className="shrink-0 text-xs text-ink-2">{affordable ? t("build.cost", { cost }) : t("build.tooExpensive")}</span>
                  </span>
                  <span id={`about-${id}`} className="mt-0.5 block text-xs text-ink-2">
                    {t(`defense.${id}.about`)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NodeLinks({ node }: { node: NetNode }) {
  const t = useTranslations("build");
  const scenario = useApp((s) => s.scenario);
  const { edit, remove } = useApp.getState();
  const labels = useLabels(scenario);
  const links = scenario.edges.filter((e) => e.source === node.id || e.target === node.id);
  const free = scenario.nodes.filter((n) => canConnect(scenario, node.id, n.id));
  const [choice, setChoice] = useState("");
  const target = free.find((n) => n.id === choice) ?? free[0];

  return (
    <section aria-labelledby="links-title">
      <h2 id="links-title" className="heading">
        {t("links")}
      </h2>
      <ul className="mt-1">
        {links.map((e) => {
          const name = labels.node(e.source === node.id ? e.target : e.source);
          return (
            <li key={e.id} className="flex items-center justify-between py-0.5">
              {name}
              <button type="button" className="btn btn-quiet btn-small" aria-label={t("linkRemove", { name })} onClick={() => remove([e.id])}>
                <svg viewBox="0 0 12 12" width={12} height={12} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path d="M2.500 2.500l7 7M9.500 2.500l-7 7" />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>
      {target && (
        <div className="mt-2 flex gap-1.5">
          <select className="field" aria-label={t("linkTo")} value={target.id} onChange={(e) => setChoice(e.target.value)}>
            {free.map((n) => (
              <option key={n.id} value={n.id}>
                {labels.nodeName(n)}
              </option>
            ))}
          </select>
          <button type="button" className="btn shrink-0" onClick={() => edit((s) => connect(s, node.id, target.id))}>
            {t("linkAdd")}
          </button>
        </div>
      )}
    </section>
  );
}

function PlacedList() {
  const t = useTranslations();
  const scenario = useApp((s) => s.scenario);
  const loadout = useApp((s) => s.loadout);
  const { select, togglePlacement } = useApp.getState();
  const labels = useLabels(scenario);
  const local = scenario.loadouts[loadout].filter((p) => p.at !== ORG);
  const places = [...new Set(local.map((p) => p.at))];
  const open = (at: string) => select({ kind: scenario.edges.some((e) => e.id === at) ? "edge" : "node", id: at });

  return (
    <section aria-labelledby="placed-title">
      <h2 id="placed-title" className="heading">
        {t("build.placed")}
      </h2>
      {places.length === 0 && <p className="mt-1 text-ink-2">{t("build.nothingPlaced")}</p>}
      <ul className="mt-1.5 flex flex-col gap-2.5">
        {places.map((at) => (
          <li key={at}>
            <button type="button" className="font-semibold underline decoration-line underline-offset-3 hover:decoration-ink" onClick={() => open(at)}>
              {labels.place(at)}
            </button>
            <ul className="mt-1 flex flex-wrap gap-1">
              {local
                .filter((p) => p.at === at)
                .map((p: Placement) => {
                  const name = t(`defense.${p.defense}.name`);
                  return (
                    <li key={p.defense}>
                      <button type="button" className="btn btn-small" aria-label={t("build.remove", { name })} onClick={() => togglePlacement(p)}>
                        {name}
                        <span aria-hidden className="text-ink-3">
                          ×
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
