import type { RngStreams } from "./types";

/** Finalizer from MurmurHash3: spreads close integers over the 32-bit range. */
export function mix(value: number): number {
  let h = value >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Seed of the i-th run of a Monte Carlo batch. */
export function deriveSeed(seed: number, index: number): number {
  return mix((mix(seed) + Math.imul(index + 1, 0x9e3779b1)) >>> 0);
}

/**
 * Independent streams keep one part of the simulation from shifting another:
 * an extra false alarm must not change the attacker's next roll.
 */
export function createStreams(seed: number): RngStreams {
  return {
    attacker: deriveSeed(seed, 0x101),
    outcome: deriveSeed(seed, 0x202),
    noise: deriveSeed(seed, 0x303),
    soc: deriveSeed(seed, 0x404),
  };
}

/** Mulberry32 step on one stream. Returns a number in [0, 1). */
export function draw(streams: RngStreams, stream: keyof RngStreams): number {
  const state = (streams[stream] + 0x6d2b79f5) >>> 0;
  streams[stream] = state;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
