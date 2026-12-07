"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { buildPreset, PRESET_IDS, type PresetId } from "@/engine/presets";
import type { Scenario } from "@/engine/types";
import { useLabels } from "@/lib/labels";
import { useApp } from "@/store/app";
import { centerOf } from "../map/geometry";
import { SYMBOL_HEIGHT, SYMBOL_WIDTH } from "../map/symbols";
import { Modal } from "./Modal";

export function ScenarioButton({ name }: { name: string }) {
  const t = useTranslations("menu");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn max-w-60 min-w-0" onClick={() => setOpen(true)} title={t("scenarios")}>
        <span className="truncate">{name}</span>
        <svg viewBox="0 0 12 12" width={10} height={10} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>
      {open && <ScenarioDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ScenarioDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations();
  const openPreset = useApp((s) => s.openPreset);
  const kept = useApp((s) => s.kept);
  const reopenKept = useApp((s) => s.reopenKept);
  const choose = (id: PresetId) => {
    openPreset(id);
    onClose();
  };
  return (
    <Modal title={t("scenarios.title")} onClose={onClose} wide>
      <p className="max-w-prose text-ink-2">{t("scenarios.intro")}</p>
      <ul className="mt-4 grid grid-cols-3 gap-x-5 gap-y-6 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {PRESET_IDS.map((id) => {
          const scenario = buildPreset(id);
          return (
            <li key={id}>
              <button type="button" className="group flex h-full w-full flex-col text-left" onClick={() => choose(id)}>
                <span className="block w-full border border-line bg-map group-hover:border-ink">
                  <Thumbnail scenario={scenario} />
                </span>
                <span className="mt-2 font-map text-lg leading-tight font-bold">{t(`preset.${id}.name`)}</span>
                <span className="mt-0.5 text-ink-2">{t(`preset.${id}.about`)}</span>
                <span className="mt-1.5 text-xs text-ink-3">
                  {t(`profile.${scenario.profile}.name`)}, {t("scenarios.nodes", { count: scenario.nodes.length })},{" "}
                  {t("scenarios.budget", { count: scenario.budget })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {kept.length > 0 && (
        <section className="mt-8 border-t border-line pt-4">
          <h3 className="heading">{t("scenarios.kept")}</h3>
          <p className="mt-1 max-w-prose text-ink-2">{t("scenarios.keptIntro")}</p>
          <ul className="mt-3 flex flex-wrap gap-3">
            {kept.map((doc, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="group w-52 text-left"
                  onClick={() => {
                    reopenKept(doc);
                    onClose();
                  }}
                >
                  <KeptNetwork scenario={doc.scenario} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Modal>
  );
}

function KeptNetwork({ scenario }: { scenario: Scenario }) {
  const t = useTranslations("scenarios");
  const { scenarioName } = useLabels(scenario);
  return (
    <>
      <span className="block w-full border border-line bg-map group-hover:border-ink">
        <Thumbnail scenario={scenario} />
      </span>
      <span className="mt-2 block truncate font-map text-lg leading-tight font-bold">{scenarioName}</span>
      <span className="block text-xs text-ink-3">{t("nodes", { count: scenario.nodes.length })}</span>
    </>
  );
}

/** The network drawn small: links, plain units and the target. */
function Thumbnail({ scenario }: { scenario: Scenario }) {
  if (scenario.nodes.length === 0) return <svg className="h-32 w-full" aria-hidden />;
  const xs = scenario.nodes.map((n) => n.x);
  const ys = scenario.nodes.map((n) => n.y);
  const [left, top] = [Math.min(...xs) - 60, Math.min(...ys) - 60];
  const width = Math.max(560, Math.max(...xs) + SYMBOL_WIDTH + 60 - left);
  const height = Math.max(...ys) + SYMBOL_HEIGHT + 60 - top;
  const at = new Map(scenario.nodes.map((n) => [n.id, centerOf(n)]));
  return (
    <svg viewBox={`${left} ${top} ${width} ${height}`} className="h-32 w-full" aria-hidden>
      {scenario.edges.map((e) => {
        const [a, b] = [at.get(e.source)!, at.get(e.target)!];
        return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-ink-3)" strokeWidth={4} />;
      })}
      {scenario.nodes.map((n) => {
        const { x, y } = at.get(n.id)!;
        return n.type === "internet" ? (
          <circle key={n.id} cx={x} cy={y} r={24} fill="var(--color-raised)" stroke="var(--color-ink)" strokeWidth={5} />
        ) : (
          <rect
            key={n.id}
            x={x - 32}
            y={y - 20}
            width={64}
            height={40}
            fill={n.crown ? "var(--color-ink)" : "var(--color-friend-fill)"}
            stroke={n.crown ? "var(--color-ink)" : "var(--color-friend)"}
            strokeWidth={5}
          />
        );
      })}
    </svg>
  );
}
