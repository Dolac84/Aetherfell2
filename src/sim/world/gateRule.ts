import type { Pt, SiteLayout } from './sites';

/**
 * Says which street ends of a walled place roads really use (set by roads.ts, which knows the land). A gate opens in
 * the wall only where a road runs out of it; null = not known (every dry gate opens).
 * Lives in its own file with no imports of substance: sites.ts and roads.ts import each other through other files, and a
 * variable inside sites.ts is not ready yet when roads.ts registers its rule (the bundled game died at start-up).
 */
export type GateRule = (seed: number, site: SiteLayout) => Pt[] | null;
/** One piece of the work the rule needs (the place's ways); true once the rule can answer at once. */
export type GateWarm = (seed: number, site: SiteLayout) => boolean;
export const gateRule: { current: GateRule | null; warm: GateWarm | null } = { current: null, warm: null };
export function setGateRule(f: GateRule, warm: GateWarm): void {
  gateRule.current = f;
  gateRule.warm = warm;
}
