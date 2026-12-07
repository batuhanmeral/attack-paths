import type { NodeType } from "@/engine/types";

/** Who holds a node, as far as the current view knows. */
export type Stance = "friendly" | "suspect" | "hostile" | "isolated";

const GLYPHS: Record<NodeType, string> = {
  internet: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c-5 5-5 12 0 17M12 3.5c5 5 5 12 0 17",
  firewall: "M3 5.5h18v13H3zM3 12h18M9 5.5V12M15 5.5V12M6 12v6.500M12 12v6.500M18 12v6.500",
  switch: "M4 9h14l-3.500-3.500M20 15H6l3.500 3.500",
  vpn: "M5.500 11h13v8.500h-13zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 14.500v2",
  web: "M3 5h18v14H3zM3 9.500h18M6 7.250h.01M9 7.250h.01",
  mail: "M3 6h18v12.500H3zM3.500 6.500L12 13.500l8.500-7",
  workstation: "M4 4.500h16v11H4zM8.500 19.500h7M12 15.500v4",
  app: "M4.500 4.500h15v6.500h-15zM4.500 13h15v6.500h-15zM8 7.750h.01M8 16.250h.01M12 7.750h4M12 16.250h4",
  file: "M3 6h6.500l2 2.500H21v10.500H3z",
  ad: "M9 3.500h6v5H9zM3.500 15.500h6v5h-6zM14.500 15.500h6v5h-6zM12 8.500V12M6.500 15.500V12h11v3.500",
  database: "M5 6.500c0-3.500 14-3.500 14 0s-14 3.500-14 0v11c0 3.500 14 3.500 14 0v-11M5 12c0 3.500 14 3.500 14 0",
  backup: "M3.500 4.500h17v4.500h-17zM5 9v10.500h14V9M12 11v5.500M9.500 14.500l2.500 2.500 2.500-2.500",
  ot: "M3 20V11l5 3v-3l5 3V4.500h4.500L19 20z",
};

const FRAMES: Record<Stance, string> = {
  friendly: "M-32-20h64v40h-64z",
  isolated: "M-32-20h64v40h-64z",
  hostile: "M0-29L36 0 0 29-36 0z",
  suspect: "M-14-14C-14-31 14-31 14-14 36-26 36 26 14 14 14 31-14 31-14 14-36 26-36-26-14-14z",
};

const COLORS: Record<Stance, { fill: string; stroke: string }> = {
  friendly: { fill: "var(--color-friend-fill)", stroke: "var(--color-friend)" },
  suspect: { fill: "var(--color-suspect-fill)", stroke: "var(--color-suspect)" },
  hostile: { fill: "var(--color-hostile-fill)", stroke: "var(--color-hostile)" },
  isolated: { fill: "var(--color-idle-fill)", stroke: "var(--color-idle)" },
};

export const SYMBOL_WIDTH = 72;
export const SYMBOL_HEIGHT = 60;

interface UnitSymbolProps {
  type: NodeType;
  stance?: Stance;
  crown?: boolean;
  /** Height in pixels; the width follows. */
  size?: number;
  selected?: boolean;
}

/** Wargame unit: the frame tells who holds it, the glyph what it is, a flag marks the target. */
export function UnitSymbol({ type, stance = "friendly", crown = false, size = SYMBOL_HEIGHT, selected = false }: UnitSymbolProps) {
  const outside = type === "internet";
  const { fill, stroke } = COLORS[stance];
  return (
    <svg
      viewBox="-37 -31 74 62"
      height={size}
      width={(size * 74) / 62}
      aria-hidden
      className="block shrink-0 overflow-visible"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g className={`unit-focus ${selected ? "opacity-100" : "opacity-0"}`} fill="none" stroke="var(--color-ink)" strokeWidth={2.5}>
        {outside ? <circle r={29} /> : <path d={FRAMES[stance]} transform="scale(1.14 1.2)" />}
      </g>
      {outside ? (
        <circle r={23} fill="var(--color-raised)" stroke="var(--color-ink)" strokeWidth={2} />
      ) : (
        <path d={FRAMES[stance]} fill={fill} stroke={stroke} strokeWidth={2.2} strokeDasharray={stance === "isolated" ? "5 4" : undefined} />
      )}
      <path d={GLYPHS[type]} transform="translate(-12 -12)" fill="none" stroke="var(--color-ink)" strokeWidth={1.7} />
      {crown && (
        <g stroke="var(--color-ink)" strokeWidth={1.8}>
          <path d="M-32-20V-40" fill="none" />
          <path d="M-32-40h17l-5 5.500 5 5.500h-17z" fill="var(--color-ink)" />
        </g>
      )}
    </svg>
  );
}
