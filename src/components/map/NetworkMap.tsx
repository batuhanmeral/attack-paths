"use client";

import {
  Background,
  BackgroundVariant,
  ConnectionLineType,
  ConnectionMode,
  ReactFlow,
  useReactFlow,
  useViewportStore,
  type Connection,
  type CoordinateExtent,
  type EdgeChangeset,
  type NodeChangeset,
} from "@xyflow/react";
import { useEffect, useState, type DragEvent } from "react";
import { useTranslations } from "use-intl";
import { territories } from "@/engine/network";
import { LIMITS } from "@/engine/scenario";
import { NODE_TYPES, type NodeType } from "@/engine/types";
import { currentFrame } from "@/lib/exercise";
import { useLabels } from "@/lib/labels";
import { canConnect, connect, moveNodes } from "@/lib/network-edit";
import { stancesOf } from "@/lib/stance";
import { useApp } from "@/store/app";
import { LinkEdge, type LinkEdgeType } from "./LinkEdge";
import { AttackOverlay, Territories } from "./Overlays";
import { SYMBOL_HEIGHT, SYMBOL_WIDTH, UnitSymbol, type Stance } from "./symbols";
import { UnitNode, type UnitNodeType } from "./UnitNode";
import { usePlaceNode } from "./usePlaceNode";

const nodeTypes = { unit: UnitNode };
const edgeTypes = { link: LinkEdge };

/** Drag-and-drop payload type of the node palette. */
export const NODE_MIME = "application/x-attack-paths-node";

/** The map ends where nodes have to stop, with room for a symbol at the edge. */
const EXTENT: CoordinateExtent = [
  [-LIMITS.coordinate - 200, -LIMITS.coordinate - 200],
  [LIMITS.coordinate + 200, LIMITS.coordinate + 200],
];
const FIT = { padding: "6%", maxZoom: 1.25 } as const;

export function NetworkMap() {
  const t = useTranslations();
  const scenario = useApp((s) => s.scenario);
  const loadout = useApp((s) => s.loadout);
  const selection = useApp((s) => s.selection);
  const editable = useApp((s) => s.view === "build");
  const recording = useApp((s) => (s.view === "exercise" ? s.recording : null));
  const fog = useApp((s) => s.fog);
  const { edit, select, remove } = useApp.getState();
  const labels = useLabels(scenario);
  const placeNode = usePlaceNode();
  /** Positions of nodes while they are being dragged. */
  const [dragged, setDragged] = useState<Record<string, { x: number; y: number }>>({});
  const [connecting, setConnecting] = useState(false);

  const placements = scenario.loadouts[loadout];
  const state = recording ? currentFrame(recording) : null;
  const stances = state ? stancesOf(state, fog) : null;
  const placed = scenario.nodes.map((n) => ({ ...n, ...dragged[n.id] }));
  const nodeMap = new Map(placed.map((n) => [n.id, n]));
  const defensesAt = (at: string) => placements.filter((p) => p.at === at).map((p) => p.defense);

  const nodes: UnitNodeType[] = placed.map((n) => ({
    id: n.id,
    type: "unit",
    position: { x: n.x, y: n.y },
    width: SYMBOL_WIDTH,
    height: SYMBOL_HEIGHT,
    // Without this React Flow measures again after every change and hides the links meanwhile.
    measured: { width: SYMBOL_WIDTH, height: SYMBOL_HEIGHT },
    // Attack arrows are drawn on layer 5, below the symbols.
    zIndex: 10,
    selected: selection?.kind === "node" && selection.id === n.id,
    ariaLabel: [t(`node.${n.type}.name`), labels.nodeName(n), t(`stance.${stances?.get(n.id) ?? "friendly"}`)].join(", "),
    data: {
      type: n.type,
      name: labels.nodeName(n),
      crown: n.crown,
      stance: stances?.get(n.id) ?? "friendly",
      defenses: defensesAt(n.id).map((d) => t(`defense.${d}.short`)),
      editable,
      connectHint: t("map.connect"),
    },
  }));

  const edges: LinkEdgeType[] = scenario.edges.map((e) => {
    const defenses = defensesAt(e.id);
    const rule = !defenses.includes("firewallRule") ? null : nodeMap.get(e.source)?.type === "firewall" ? "source" : "target";
    return {
      id: e.id,
      type: "link",
      source: e.source,
      target: e.target,
      selected: selection?.kind === "edge" && selection.id === e.id,
      ariaLabel: t("map.link", { a: labels.node(e.source), b: labels.node(e.target) }),
      data: { segmented: defenses.includes("segmentation"), rule, blocked: state?.blockedEdges.includes(e.id) ?? false },
    };
  });

  /** The new item is often reported first, so this looks at the selection as it is by now. */
  const deselect = (kind: "node" | "edge", id: string) => {
    const now = useApp.getState().selection;
    if (now?.kind === kind && now.id === id) select(null);
  };

  const onNodesChange = (changes: NodeChangeset<UnitNodeType>) => {
    const moved: Record<string, { x: number; y: number }> = {};
    let settled = false;
    for (const change of changes) {
      if (change.type === "select" && change.selected) select({ kind: "node", id: change.id });
      if (change.type === "select" && !change.selected) deselect("node", change.id);
      if (change.type === "position") {
        if (change.position) moved[change.id] = change.position;
        if (!change.dragging) settled = true;
      }
    }
    const next = { ...dragged, ...moved };
    if (!settled) {
      if (Object.keys(moved).length > 0) setDragged(next);
      return;
    }
    setDragged({});
    if (editable) edit((s) => moveNodes(s, next), "move");
  };

  const onEdgesChange = (changes: EdgeChangeset<LinkEdgeType>) => {
    for (const change of changes) {
      if (change.type !== "select") continue;
      if (change.selected) select({ kind: "edge", id: change.id });
      else deselect("edge", change.id);
    }
  };

  const onDrop = (event: DragEvent) => {
    const type = event.dataTransfer.getData(NODE_MIME) as NodeType;
    if (!editable || !NODE_TYPES.includes(type)) return;
    event.preventDefault();
    placeNode(type, { x: event.clientX, y: event.clientY });
  };

  return (
    <div className="relative h-full" onDrop={onDrop} onDragOver={(e) => editable && e.preventDefault()}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onDelete={({ nodes: gone, edges: cut }) => remove([...gone, ...cut].map((item) => item.id))}
        onConnect={(c: Connection) => edit((s) => connect(s, c.source, c.target))}
        onConnectStart={() => setConnecting(true)}
        onConnectEnd={() => setConnecting(false)}
        isValidConnection={(c) => canConnect(scenario, c.source, c.target)}
        onPaneClick={() => select(null)}
        forceColorMode="light"
        connectionMode={ConnectionMode.Loose}
        connectionLineType={ConnectionLineType.Straight}
        connectionLineStyle={{ stroke: "var(--color-ink)", strokeWidth: 2.5, strokeDasharray: "7 5" }}
        connectionRadius={60}
        elevateEdgesOnSelect={false}
        nodesDraggable={editable}
        nodesConnectable={editable}
        deleteKeyCode={editable ? ["Delete", "Backspace"] : null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        snapToGrid
        snapGrid={[10, 10]}
        fitView
        fitViewOptions={FIT}
        minZoom={0.25}
        maxZoom={2}
        translateExtent={EXTENT}
        className={connecting ? "connecting" : ""}
        aria-label={t("map.label")}
        attributionPosition="bottom-right"
      >
        <AutoFit />
        <Background variant={BackgroundVariant.Lines} gap={100} color="var(--color-map-line)" lineWidth={1} />
        <Territories groups={territories(scenario, placements)} nodes={nodeMap} stances={stances} />
        {state && !fog && <AttackOverlay state={state} scenario={scenario} nodes={nodeMap} />}
      </ReactFlow>
      {scenario.nodes.length === 0 && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center p-8 text-center text-base text-ink-2">{t("map.empty")}</p>
      )}
      <MapControls />
      <Legend stances={state !== null} />
    </div>
  );
}

/** Fits the network when another one is opened, and when the player below takes some of the height. */
function AutoFit() {
  const { fitView } = useReactFlow();
  const width = useViewportStore((s) => s.width);
  const height = useViewportStore((s) => s.height);
  const opened = useApp((s) => s.opened);
  useEffect(() => {
    if (width === 0 || height === 0) return;
    const frame = requestAnimationFrame(() => void fitView(FIT));
    return () => cancelAnimationFrame(frame);
  }, [width, height, opened, fitView]);
  return null;
}

function MapControls() {
  const t = useTranslations("map");
  const flow = useReactFlow();
  const buttons = [
    { label: t("zoomIn"), run: () => flow.zoomIn({ duration: 150 }), d: "M8 3v10M3 8h10" },
    { label: t("zoomOut"), run: () => flow.zoomOut({ duration: 150 }), d: "M3 8h10" },
    { label: t("fit"), run: () => flow.fitView({ ...FIT, duration: 250 }), d: "M2.500 6V2.500H6M10 2.500h3.500V6M13.500 10v3.500H10M6 13.500H2.500V10" },
  ];
  return (
    <div className="absolute top-3 right-3 flex flex-col">
      {buttons.map(({ label, run, d }) => (
        <button key={label} type="button" className="btn -mb-px size-8 rounded-none p-0 first:rounded-t-[3px] last:rounded-b-[3px]" aria-label={label} title={label} onClick={run}>
          <svg viewBox="0 0 16 16" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
            <path d={d} />
          </svg>
        </button>
      ))}
    </div>
  );
}

const STANCES: Stance[] = ["friendly", "suspect", "hostile", "isolated"];

function Legend({ stances }: { stances: boolean }) {
  const t = useTranslations();
  return (
    <ul aria-label={t("map.legend")} className="pointer-events-none absolute bottom-2 left-3 flex max-w-[70%] flex-wrap items-center gap-x-4 gap-y-1 font-map text-sm text-ink-2 max-sm:hidden">
      {stances ? (
        STANCES.map((stance) => (
          <li key={stance} className="flex items-center gap-1.5">
            <UnitSymbol type="workstation" stance={stance} size={22} />
            {t(`stance.${stance}`)}
          </li>
        ))
      ) : (
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-5 rounded-[3px] border border-friend/50 bg-friend/15" />
          {t("map.territory")}
        </li>
      )}
      <li className="flex items-center gap-1.5">
        <svg viewBox="0 0 20 22" width={15} height={17} aria-hidden>
          <path d="M2 21V2h15l-4 5 4 5H2" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth={2} strokeLinejoin="round" />
        </svg>
        {t("map.crown")}
      </li>
    </ul>
  );
}
