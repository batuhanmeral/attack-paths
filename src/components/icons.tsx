const PATHS = {
  play: "M4 2.500l9 5.500-9 5.500z",
  pause: "M4 3h3v10H4zM9 3h3v10H9z",
  forward: "M3 3l6.500 5L3 13zM11 3h2v10h-2z",
  back: "M13 3L6.500 8l6.500 5zM3 3h2v10H3z",
  restart: "M8 3L3 8l5 5zM13 3L8 8l5 5z",
  finish: "M3 3l5 5-5 5zM8 3l5 5-5 5z",
  sun: "M8 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM7.250 .5h1.500v2.500h-1.500zM7.250 13h1.500v2.500h-1.500zM.5 7.250h2.500v1.500H.5zM13 7.250h2.500v1.500H13zM2.200 3.260l1.060-1.060 1.770 1.770-1.060 1.060zM10.970 12.030l1.060-1.060 1.770 1.770-1.060 1.060zM12.740 2.200l1.060 1.060-1.770 1.770-1.060-1.060zM3.970 10.970l1.060 1.060-1.770 1.770-1.060-1.060z",
  moon: "M6.500 1.500a6.750 6.750 0 1 0 8 8.500A5.750 5.750 0 0 1 6.500 1.500z",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} fill="currentColor" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
