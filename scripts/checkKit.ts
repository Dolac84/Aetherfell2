// The assertion kit every `<area>check.ts` suite is built on.
//
// THE ONE RULE: a check counts as evidence only when it can be made to fail on exactly its own defect.
// Every ordinary trial therefore carries two inputs — a good one and a deliberately broken one:
//
//   good input  -> test() must return true            (the check can pass)
//   injected    -> test() must return a reason string  (the check can fail)
//
// A trial whose injection still passes is VACUOUS and fails the suite. This is the lesson the old chain
// paid for: a frame-scanning assertion read 0 violet pixels and would have gone green while hiding the
// bug, because "no violet found" is also what a correct frame with no violet object looks like. The
// working version counted the CAUSE (was the object's rect where the projection maths puts it?), which
// cannot coincide with the content's own palette. Count causes, not colours.
//
// MASKS COME FROM GEOMETRY, NEVER FROM A COLOUR PREDICATE. When a check needs "the pixels this thing
// occupies", that region comes from the projection maths (project(), a rect the code itself computed,
// a documented viewport), never from "pixels that happen to be purple". A colour predicate quietly
// redefines itself the day the palette changes and matches content nobody meant to look at.
//
// KNOWN DEFECTS. A check written against the contract can be red today because the product has a real
// bug. Those are declared with `known` so they are reported by name and file rather than as a mystery
// red. They also fail the suite if they start PASSING — a stale entry means the bug was fixed and the
// ledger must be trimmed. A check that documents nothing is worse than no check at all.

/** True when the input is sound; a reason string when it is not. */
export type Verdict = true | string;

/** One assertion, with the injection that proves it can fail. */
export interface Trial<F> {
  /** What this assertion claims, in a few words. */
  name: string;
  /** The good input, built fresh so trials cannot leak state into each other. */
  good: () => F;
  /** A deliberately broken copy of the good input — broken in exactly the way this trial is about. */
  broken: (f: F) => F;
  /** Judges an input. */
  test: (f: F) => Verdict;
  /** Source files that a merge must not change without re-running this assertion (mergecheck reads these). */
  reads?: readonly string[];
}

/** An assertion that documents a real, open defect in the product. */
export interface KnownDefect {
  /** The claim the product is supposed to satisfy. */
  name: string;
  /** The state of the world that trips it today. */
  probe: () => Verdict;
  /** Where the defect lives, for the reader who has to fix it. */
  where: string;
  reads?: readonly string[];
}

let passed = 0;
let failed = 0;
let vacuous = 0;
let known = 0;
let stale = 0;
const readSet = new Set<string>();

function reasons(v: Verdict): string {
  return v === true ? '' : v;
}

/** Runs ordinary trials: good input must pass, the injected input must fail. Returns failures. */
export function runTrials<F>(title: string, trials: readonly Trial<F>[]): number {
  console.log(`# ${title}`);
  for (const t of trials) {
    for (const r of t.reads ?? []) readSet.add(r);
    let real: Verdict;
    try {
      real = t.test(t.good());
    } catch (e) {
      real = `threw on real input: ${e instanceof Error ? e.message : String(e)}`;
    }
    if (real !== true) {
      failed++;
      console.log(`FAIL ${t.name} — real input rejected: ${reasons(real)}`);
      continue;
    }
    let injected: Verdict;
    try {
      injected = t.test(t.broken(t.good()));
    } catch (e) {
      injected = `threw on injected input: ${e instanceof Error ? e.message : String(e)}`;
    }
    if (injected === true) {
      vacuous++;
      console.log(`FAIL ${t.name} — VACUOUS: the injected defect was not caught`);
      continue;
    }
    passed++;
    console.log(`PASS ${t.name} — caught: ${reasons(injected)}`);
  }
  return failed + vacuous;
}

/** Runs the defect ledger: each entry must still be tripping, for the reason it documents. */
export function runKnown(title: string, entries: readonly KnownDefect[]): number {
  console.log(`# ${title} (open defects)`);
  for (const k of entries) {
    for (const r of k.reads ?? []) readSet.add(r);
    let got: Verdict;
    try {
      got = k.probe();
    } catch (e) {
      got = `threw: ${e instanceof Error ? e.message : String(e)}`;
    }
    if (got === true) {
      stale++;
      console.log(`FAIL ${k.name} — STALE known issue at ${k.where}: the defect no longer trips, remove the entry`);
      continue;
    }
    known++;
    console.log(`KNOWN ${k.name} — ${reasons(got)} [${k.where}]`);
  }
  return stale;
}

/** The source files the trials and ledger entries declared they read. */
export function readsOf(): readonly string[] {
  return [...readSet].sort();
}

/** Prints the totals; throws when anything failed, so check.mjs sees a non-zero exit. */
export function finish(title: string): void {
  const bad = failed + vacuous + stale;
  console.log(`# ${title}: ${passed} assertions backed by injections, ${known} open defects documented, ${failed} failed, ${vacuous} vacuous, ${stale} stale`);
  if (bad > 0) throw new Error(`${title}: ${bad} check(s) failed`);
}

/** A rectangle in viewport pixels: derived from projection maths or a documented layout, never sampled from colour. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Every pixel index inside `r`, clipped to a `w`-wide grid. This mask IS the geometry. */
export function maskFromGeometry(r: Rect, w: number, h: number): number[] {
  const out: number[] = [];
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(w, Math.ceil(r.x + r.w));
  const y1 = Math.min(h, Math.ceil(r.y + r.h));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) out.push(y * w + x);
  return out;
}

/** How many of `mask`'s pixels differ between two equally sized frames. The cause, not a colour. */
export function changedIn(a: ArrayLike<number>, b: ArrayLike<number>, mask: readonly number[]): number {
  let n = 0;
  for (const i of mask) if (a[i] !== b[i]) n++;
  return n;
}

/** A stable 32-bit string hash (FNV-1a), for comparing states and source regions. */
export function hashText(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
