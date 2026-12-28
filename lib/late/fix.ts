/**
 * A change that wins back time when the group is late. skip: drop a stop today ·
 * move: put a stop on another day (same time) · shorten: spend less time at a stop.
 * `minutes` is the time it frees for the stops after it.
 */
export type LateFix =
  | { kind: "skip"; stopId: string; minutes: number }
  | { kind: "move"; stopId: string; toDay: number; minutes: number }
  | { kind: "shorten"; stopId: string; minutes: number };

export type LateSuggestion = LateFix & { id: string; title: string; why: string };
