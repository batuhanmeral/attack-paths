"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { NodeType } from "@/engine/types";
import { UnitSymbol, type Stance } from "./symbols";

export type UnitNodeData = {
  type: NodeType;
  name: string;
  crown: boolean;
  stance: Stance;
  /** Short names of the defenses on this node. */
  defenses: string[];
  editable: boolean;
  connectHint: string;
};
export type UnitNodeType = Node<UnitNodeData, "unit">;

export function UnitNode({ data, selected }: NodeProps<UnitNodeType>) {
  return (
    <div className="relative grid h-[60px] w-[72px] place-items-center">
      <UnitSymbol type={data.type} stance={data.stance} crown={data.crown} selected={selected} size={60} />
      <div className="pointer-events-none unit-label absolute top-full left-1/2 w-max max-w-36 -translate-x-1/2 text-center font-map leading-[1.1]">
        <div className="text-[15px] font-bold">{data.name}</div>
        {data.defenses.length > 0 && <div className="text-[13px] font-medium text-friend">{data.defenses.join(", ")}</div>}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className={`unit-handle ${data.editable ? "" : "hidden!"}`}
        isConnectable={data.editable}
        title={data.connectHint}
      />
    </div>
  );
}
