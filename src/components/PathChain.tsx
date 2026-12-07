import type { Scenario } from "@/engine/types";
import type { Labels } from "@/lib/labels";
import { UnitSymbol } from "./map/symbols";

/** An attack path as a row of units, from the entry point to the target. */
export function PathChain({ nodes, scenario, labels }: { nodes: string[]; scenario: Scenario; labels: Labels }) {
  return (
    <ol className="flex flex-wrap items-start gap-y-2">
      {nodes.map((id, i) => {
        const node = scenario.nodes.find((n) => n.id === id);
        return (
          <li key={`${id}-${i}`} className="flex items-start">
            {i > 0 && (
              <svg viewBox="0 0 24 34" width={22} height={32} aria-hidden className="mt-0.5">
                <path d="M1 17h15" stroke="var(--color-hostile)" strokeWidth={3} />
                <path d="M13 10l10 7-10 7z" fill="var(--color-hostile)" />
              </svg>
            )}
            <span className="flex w-20 flex-col items-center gap-0.5 text-center font-map text-sm leading-[1.1] font-semibold">
              {node && <UnitSymbol type={node.type} stance="hostile" size={36} />}
              {labels.node(id)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
