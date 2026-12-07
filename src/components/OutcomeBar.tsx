"use client";

import { useTranslations } from "use-intl";
import type { BatchResult } from "@/engine/montecarlo";
import { OUTCOMES, type Outcome } from "@/engine/types";
import type { Labels } from "@/lib/labels";

const FILL: Record<Outcome, string> = {
  breach: "bg-hostile text-raised",
  mitigated: "bg-restored text-on-mark",
  contained: "bg-friend text-raised",
  repelled: "bg-gaveup text-on-mark",
};

export function OutcomeLegend() {
  const t = useTranslations("outcome");
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1">
      {OUTCOMES.map((id) => (
        <li key={id} className="flex items-center gap-1.5" title={t(`${id}.about`)}>
          <span className={`size-3 rounded-[3px] ${FILL[id]}`} />
          {t(`${id}.name`)}
        </li>
      ))}
    </ul>
  );
}

/** How the runs of one loadout ended, as parts of a whole. */
export function OutcomeBar({ batch, labels, name }: { batch: BatchResult; labels: Labels; name: string }) {
  const t = useTranslations("outcome");
  const parts = OUTCOMES.map((id) => ({ id, share: batch.runs === 0 ? 0 : batch.outcomes[id] / batch.runs })).filter((p) => p.share > 0);
  const text = (p: (typeof parts)[number]) => `${t(`${p.id}.name`)}: ${labels.percent(p.share, 1)}`;
  return (
    <div role="img" aria-label={`${name}. ${parts.map(text).join(", ")}`} className="flex h-7 gap-0.5">
      {parts.map((p) => (
        <div
          key={p.id}
          title={text(p)}
          style={{ flexGrow: p.share, flexBasis: 0 }}
          className={`min-w-[3px] rounded-[4px] pt-1 pl-2 font-semibold hover:brightness-110 ${FILL[p.id]}`}
        >
          {p.share > 0.07 && labels.percent(p.share)}
        </div>
      ))}
    </div>
  );
}
