"use client";

import { BaseEdge, useInternalNode, type Edge, type EdgeProps } from "@xyflow/react";
import { SYMBOL_HEIGHT, SYMBOL_WIDTH } from "./symbols";

export type LinkEdgeData = {
  segmented: boolean;
  /** Which end the firewall is on, when a rule is in place. */
  rule: "source" | "target" | null;
  blocked: boolean;
};
export type LinkEdgeType = Edge<LinkEdgeData, "link">;

/** A straight link between symbol centers, with map marks for the defenses on it. */
export function LinkEdge({ id, source, target, data, selected }: EdgeProps<LinkEdgeType>) {
  const a = useInternalNode(source)?.internals.positionAbsolute;
  const b = useInternalNode(target)?.internals.positionAbsolute;
  if (!a || !b) return null;
  const [ax, ay] = [a.x + SYMBOL_WIDTH / 2, a.y + SYMBOL_HEIGHT / 2];
  const [bx, by] = [b.x + SYMBOL_WIDTH / 2, b.y + SYMBOL_HEIGHT / 2];
  const point = (share: number) => `translate(${ax + (bx - ax) * share} ${ay + (by - ay) * share})`;
  const at = (share: number) => `${point(share)} rotate(${angle})`;
  const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  const path = `M${ax} ${ay}L${bx} ${by}`;
  const blocked = data?.blocked ?? false;

  return (
    <>
      <path d={path} className={`link-halo ${selected ? "opacity-100" : "opacity-0"}`} fill="none" stroke="var(--color-ink)" strokeWidth={7} />
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={22}
        style={{
          stroke: selected ? "var(--color-raised)" : blocked ? "var(--color-idle)" : "var(--color-ink-2)",
          strokeWidth: selected ? 3 : 1.8,
          strokeDasharray: blocked ? "3 6" : undefined,
        }}
      />
      {data?.segmented && (
        <g transform={at(0.5)} stroke="var(--color-friend)" strokeWidth={4} strokeLinecap="butt">
          <path d="M-5-15V15M5-15V15" stroke="var(--color-raised)" strokeWidth={8} />
          <path d="M-5-15V15M5-15V15" />
        </g>
      )}
      {data?.rule && (
        <g transform={at(data.rule === "source" ? 0.36 : 0.64)}>
          <rect x={-7} y={-7} width={14} height={14} fill="var(--color-friend)" stroke="var(--color-raised)" strokeWidth={2} />
          <path d="M-3.500 3.500l7-7" stroke="var(--color-raised)" strokeWidth={2} />
        </g>
      )}
      {blocked && (
        <g transform={point(0.5)} strokeLinecap="round">
          <circle r={11} fill="var(--color-raised)" stroke="var(--color-idle)" strokeWidth={2} />
          <path d="M-4.500-4.500l9 9M4.500-4.500l-9 9" stroke="var(--color-ink)" strokeWidth={2.5} />
        </g>
      )}
    </>
  );
}
