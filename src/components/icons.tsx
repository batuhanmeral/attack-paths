const PATHS = {
  play: "M4 2.500l9 5.500-9 5.500z",
  pause: "M4 3h3v10H4zM9 3h3v10H9z",
  forward: "M3 3l6.500 5L3 13zM11 3h2v10h-2z",
  back: "M13 3L6.500 8l6.500 5zM3 3h2v10H3z",
  restart: "M8 3L3 8l5 5zM13 3L8 8l5 5z",
  finish: "M3 3l5 5-5 5zM8 3l5 5-5 5z",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} fill="currentColor" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
