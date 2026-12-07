"use client";

import { useReactFlow } from "@xyflow/react";
import { useTranslations } from "use-intl";
import type { NodeType } from "@/engine/types";
import { addNode } from "@/lib/network-edit";
import { useApp } from "@/store/app";
import { SYMBOL_HEIGHT, SYMBOL_WIDTH } from "./symbols";

/** Adds a node at a screen position, or at a free spot near the middle of the view. */
export function usePlaceNode() {
  const t = useTranslations();
  const flow = useReactFlow();

  return (type: NodeType, screen?: { x: number; y: number }) => {
    const { scenario, edit, select } = useApp.getState();
    const pane = document.querySelector(".react-flow")?.getBoundingClientRect();
    const middle = pane ? { x: pane.x + pane.width / 2, y: pane.y + pane.height / 2 } : { x: 0, y: 0 };
    const at = flow.screenToFlowPosition(screen ?? middle);
    let x = Math.round((at.x - SYMBOL_WIDTH / 2) / 10) * 10;
    let y = Math.round((at.y - SYMBOL_HEIGHT / 2) / 10) * 10;
    const crowded = () => scenario.nodes.some((n) => Math.abs(n.x - x) < 100 && Math.abs(n.y - y) < 90);
    for (let ring = 1; !screen && crowded() && ring < 200; ring++) {
      // Walks outwards in a spiral until the spot is free.
      x += Math.round((Math.cos(ring * 0.9) * ring * 14) / 10) * 10;
      y += Math.round((Math.sin(ring * 0.9) * ring * 14) / 10) * 10;
    }
    const count = scenario.nodes.filter((n) => n.type === type).length;
    const name = t(`node.${type}.name`);
    const added = addNode(scenario, type, count === 0 ? name : t("build.newNode", { name, n: count + 1 }), x, y);
    if (!added) return;
    edit(() => added.scenario);
    select({ kind: "node", id: added.id });
  };
}
