// Minimal declarations for the Node built-ins the check scripts use.
//
// THIS TREE HAS NO @types/node, and this file exists so the chain does not become the reason to add one.
// The rest of scripts/ already declares the few globals it needs inline (`declare const process: ...` in
// fireBench.ts, settlementSmoke.ts, siteKit.ts, viewmodelShot.ts); this file does the same for the module
// forms the newer suites import, in one place instead of eleven.
//
// Only what the scripts actually call is declared. If a script starts using another export, add it here —
// that is cheaper than pulling in several megabytes of ambient types for four functions.

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string, encoding: 'utf8'): void;
  export function existsSync(path: string): boolean;
  export function readdirSync(path: string): string[];
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function statSync(path: string): { isDirectory(): boolean; size: number };
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function dirname(p: string): string;
  export function normalize(p: string): string;
  export function resolve(...parts: string[]): string;
}

declare module 'node:os' {
  export function tmpdir(): string;
}

declare module 'node:child_process' {
  export function execFileSync(file: string, args: readonly string[], options?: { cwd?: string; encoding?: 'utf8'; maxBuffer?: number }): string;
  export function execSync(command: string, options?: { stdio?: string }): { toString(): string };
  export function spawn(command: string, args: readonly string[], options?: { stdio?: string; shell?: boolean }): { pid: number; kill(): void; killed: boolean };
}

declare module 'node:module' {
  export function createRequire(url: string): (id: string) => unknown;
}

declare const process: {
  argv: string[];
  env: Record<string, string | undefined>;
  cwd(): string;
  exit(code?: number): never;
  platform: string;
  pid: number;
};
