// Just enough Node typings for the regression checks to run the code-map generator and read its
// output, since the project deliberately carries no @types/node. Exactly as used.
declare module 'node:fs' {
  export function readdirSync(dir: string): string[];
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function statSync(path: string): { isDirectory(): boolean };
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
}
declare module 'node:child_process' {
  export function execFileSync(file: string, args: string[], options?: { encoding: 'utf8' }): string;
}
declare const process: { execPath: string };
