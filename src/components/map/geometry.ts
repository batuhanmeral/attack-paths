import type { NetEdge, NetNode } from "@/engine/types";
import { SYMBOL_HEIGHT, SYMBOL_WIDTH } from "./symbols";

export interface Point {
  x: number;
  y: number;
}

export const centerOf = (n: Pick<NetNode, "x" | "y">): Point => ({ x: n.x + SYMBOL_WIDTH / 2, y: n.y + SYMBOL_HEIGHT / 2 });

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Convex hull by Andrew's monotone chain. */
export function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const half = (list: Point[]) => {
    const chain: Point[] = [];
    for (const p of list) {
      while (chain.length >= 2 && cross(chain.at(-2)!, chain.at(-1)!, p) <= 0) chain.pop();
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

/** Outline of a territory, wide enough for symbols and the labels below them. */
export function territoryPath(nodes: Pick<NetNode, "x" | "y">[]): string {
  const corners = nodes.flatMap(({ x, y }) => [
    { x: x - 6, y: y - 2 },
    { x: x + SYMBOL_WIDTH + 6, y: y - 2 },
    { x: x - 6, y: y + SYMBOL_HEIGHT + 26 },
    { x: x + SYMBOL_WIDTH + 6, y: y + SYMBOL_HEIGHT + 26 },
  ]);
  return `M${hull(corners)
    .map((p) => `${p.x} ${p.y}`)
    .join("L")}Z`;
}

/** Node ids along a chain of links that starts at `from`. */
export function routeNodes(from: string, edgeIds: readonly string[], edges: readonly NetEdge[]): string[] {
  const route = [from];
  for (const id of edgeIds) {
    const edge = edges.find((e) => e.id === id);
    if (!edge) break;
    route.push(edge.source === route.at(-1) ? edge.target : edge.source);
  }
  return route;
}

/** Shortens the last leg so that an arrow stops in front of the symbol. */
export function trimEnd(points: Point[], by: number): Point[] {
  const end = points.at(-1);
  const before = points.at(-2);
  if (!end || !before) return points;
  const length = Math.hypot(end.x - before.x, end.y - before.y);
  const share = Math.max(0.2, (length - by) / Math.max(length, 1));
  return [...points.slice(0, -1), { x: before.x + (end.x - before.x) * share, y: before.y + (end.y - before.y) * share }];
}

/** Polyline with rounded corners. */
export function smoothPath(points: Point[], radius = 16): string {
  const [first, ...rest] = points;
  if (!first) return "";
  let d = `M${first.x} ${first.y}`;
  rest.forEach((p, i) => {
    const next = rest[i + 1];
    if (!next) {
      d += `L${p.x} ${p.y}`;
      return;
    }
    const previous = points[i]!;
    const toward = (target: Point) => {
      const length = Math.hypot(target.x - p.x, target.y - p.y) || 1;
      const r = Math.min(radius, length / 2) / length;
      return { x: p.x + (target.x - p.x) * r, y: p.y + (target.y - p.y) * r };
    };
    const a = toward(previous);
    const b = toward(next);
    d += `L${a.x} ${a.y}Q${p.x} ${p.y} ${b.x} ${b.y}`;
  });
  return d;
}
