/** Walks TS source and yields every template literal's raw text, honouring `${ ... }` nesting. */
export function templateLiterals(text: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '`') {
      const start = ++i;
      let depth = 0; // inside ${ }: brace nesting inside the substitution
      let inStr: string | null = null;
      while (i < text.length) {
        const c = text[i];
        if (inStr) {
          if (c === '\\') i++;
          else if (c === inStr) inStr = null;
        } else if (depth === 0) {
          if (c === '`') break;
          if (c === '\\') i++;
          else if (c === '$' && text[i + 1] === '{') {
            depth = 1;
            i++;
          }
        } else {
          if (c === '"' || c === "'" || c === '`') inStr = c;
          else if (c === '{') depth++;
          else if (c === '}') depth--;
        }
        i++;
      }
      out.push(text.slice(start, i));
      i++;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i);
      i = nl < 0 ? text.length : nl;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      while (i < text.length && text[i] !== q) {
        if (text[i] === '\\') i++;
        i++;
      }
      i++;
      continue;
    }
    i++;
  }
  return out;
}
