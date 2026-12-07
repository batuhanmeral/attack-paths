"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { DEFENSES, MODEL, PROFILES, SOC, TECHNIQUES } from "@/engine/catalog";
import { DEFENSE_IDS, PROFILE_IDS, TECHNIQUE_IDS, type DefenseId, type TechniqueId } from "@/engine/types";
import { attackUrl, useLabels } from "@/lib/labels";
import { useApp } from "@/store/app";
import { Modal } from "./Modal";

export function AssumptionsButton() {
  const t = useTranslations("app");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="font-semibold underline" onClick={() => setOpen(true)}>
        {t("seeAssumptions")}
      </button>
      {open && <AssumptionsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** Every number the engine uses, read from the same catalog. */
function AssumptionsDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations();
  const labels = useLabels(useApp((s) => s.scenario));
  const effects = (map: Partial<Record<TechniqueId, number>>, show: (n: number) => string) => {
    const rows = Object.entries(map) as [TechniqueId, number][];
    if (rows.length === 0) return <span className="text-ink-3">{t("assumptions.none")}</span>;
    return (
      <ul className="flex flex-wrap gap-x-3">
        {rows.map(([id, value]) => (
          <li key={id} title={labels.technique(id, "name")} className="whitespace-nowrap tabular-nums">
            <span className="text-ink-3">{id}</span> {show(value)}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <Modal title={t("assumptions.title")} onClose={onClose} wide>
      <div className="flex max-w-prose flex-col gap-2">
        <p>{t("assumptions.intro")}</p>
        <p>{t("assumptions.formula")}</p>
      </div>

      <h3 className="heading mt-6">{t("assumptions.defenses")}</h3>
      <div className="overflow-x-auto">
        <table className="data-table mt-1 min-w-[44rem]">
          <thead>
            <tr>
              <th scope="col">{t("assumptions.defense")}</th>
              <th scope="col" className="num">
                {t("assumptions.cost")}
              </th>
              <th scope="col">{t("assumptions.prevents")}</th>
              <th scope="col">{t("assumptions.detects")}</th>
            </tr>
          </thead>
          <tbody>
            {DEFENSE_IDS.map((id: DefenseId) => (
              <tr key={id}>
                <th scope="row">{t(`defense.${id}.name`)}</th>
                <td className="num">{DEFENSES[id].cost}</td>
                <td>{effects(DEFENSES[id].prevents, (n) => `×${labels.number(n, 2)}`)}</td>
                <td>{effects(DEFENSES[id].detects, (n) => labels.percent(n))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="heading mt-6">{t("assumptions.techniques")}</h3>
      <div className="overflow-x-auto">
        <table className="data-table mt-1 min-w-[36rem]">
          <thead>
            <tr>
              <th scope="col">{t("assumptions.technique")}</th>
              <th scope="col">{t("assumptions.tactic")}</th>
              <th scope="col" className="num">
                {t("assumptions.base")}
              </th>
              <th scope="col" className="num">
                {t("assumptions.duration")}
              </th>
            </tr>
          </thead>
          <tbody>
            {TECHNIQUE_IDS.map((id) => (
              <tr key={id}>
                <th scope="row">
                  <a className="underline decoration-line underline-offset-3" href={attackUrl(id)} target="_blank" rel="noreferrer">
                    {id}
                  </a>{" "}
                  {labels.technique(id, "name")}
                </th>
                <td>{t(`tactic.${TECHNIQUES[id].tactic}`)}</td>
                <td className="num">{labels.percent(TECHNIQUES[id].base)}</td>
                <td className="num">{t("time.minutes", { n: TECHNIQUES[id].minutes })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="heading mt-6">{t("assumptions.attackers")}</h3>
      <div className="overflow-x-auto">
        <table className="data-table mt-1 min-w-[30rem]">
          <thead>
            <tr>
              <th scope="col">{t("build.attacker")}</th>
              <th scope="col" className="num">
                {t("profileField.skill")}
              </th>
              <th scope="col" className="num">
                {t("profileField.stealth")}
              </th>
              <th scope="col" className="num">
                {t("profileField.patience")}
              </th>
              <th scope="col" className="num">
                {t("assumptions.duration")}
              </th>
            </tr>
          </thead>
          <tbody>
            {PROFILE_IDS.map((id) => (
              <tr key={id}>
                <th scope="row">{t(`profile.${id}.name`)}</th>
                <td className="num">×{labels.number(PROFILES[id].skill, 2)}</td>
                <td className="num">{labels.percent(PROFILES[id].stealth)}</td>
                <td className="num">{PROFILES[id].patience}</td>
                <td className="num">×{labels.number(PROFILES[id].pace, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="heading mt-6">{t("assumptions.other")}</h3>
      <div className="mt-1 flex max-w-prose flex-col gap-2">
        <p>
          {t("assumptions.socText", {
            fast: SOC.staffed.triageMinutes,
            slow: SOC.unstaffed.triageMinutes,
            good: labels.whole(SOC.staffed.accuracy),
            poor: labels.whole(SOC.unstaffed.accuracy),
          })}
        </p>
        <p>
          {t("assumptions.backupText", { immutable: labels.whole(MODEL.recoverImmutable), server: labels.whole(MODEL.recoverBackupServer) })}
        </p>
        <p>{t("assumptions.noiseText", { rate: labels.whole(MODEL.falseAlertRate) })}</p>
      </div>
    </Modal>
  );
}
