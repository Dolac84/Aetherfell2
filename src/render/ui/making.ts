// The making screen before a new traveller sets out: skills to start ahead in, weapon, armour class, and the body built part by part on a turning paperdoll figure
import type { Entity, Making, SkillId } from '../../types';
import { CONTENT, itemDef } from '../../content';
import { artVariants } from '../entities/assembler';
import { DollFigure } from './paperdollFigure';
import { esc } from './pieces';
import { describe } from './bagParts';

const FIG_W = 320;
const FIG_H = 520;
/** Finer than the paperdoll's 3, so the figure fills the screen's height. */
const DETAIL = 4;
/** Pixels of sideways drag that turn the figure one step. */
const DRAG_STEP = 28;

const MK = CONTENT.making;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** The styles of a group as the look keeps them, first none ('') where the body need not have one. */
const stylesOf = (group: string, ways: readonly string[]): string[] => [...(group in (CONTENT.art.player?.features ?? {}) ? [''] : []), ...ways.map((w) => `${group}.${w}`)];

/** The traveller first offered: the first of every choice, a look picked from the name so friends start apart. */
function firstMaking(name: string): Making {
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const colors: Record<string, string> = {};
  for (const [slot, list] of Object.entries(MK.colors)) colors[slot] = list[(h >>> slot.length) % list.length] ?? '';
  return {
    origin: Object.keys(MK.origins)[0],
    skills: [],
    weapon: MK.weapons[0] ?? '',
    armour: Object.keys(MK.armours)[0] ?? '',
    look: { shape: h % 6, tall: 1, wide: 1, colors, features: ['cape', ...Object.entries(MK.styles).flatMap(([g, ways]) => stylesOf(g, ways)[0] && `${g}.${ways[h % ways.length]}` || [])] },
  };
}

/**
 * Fills the menu panel with the making screen. The figure is the same one the paperdoll shows,
 * painted from a traveller the sim builds from these very choices (`preview`).
 */
export function buildMaking(panel: HTMLElement, name: string, preview: (m: Making) => Entity, done: (m: Making | null) => void): void {
  const m = firstMaking(name);
  const shapes = artVariants(CONTENT.art.player ?? { colors: {}, parts: [] });
  panel.classList.add('making');
  panel.innerHTML = `<h1>${esc(name)}</h1>
    <div class="make-body">
      <div class="doll-stage"><canvas width="${FIG_W}" height="${FIG_H}"></canvas></div>
      <div class="make-side page"></div>
    </div>
    <div class="row"><button data-m="back">Back</button><button data-m="go">Set out</button></div>`;
  const canvas = panel.querySelector('canvas') as HTMLCanvasElement;
  const side = panel.querySelector('.make-side') as HTMLElement;
  const fig = new DollFigure(canvas, DETAIL);
  const paint = (): void => fig.paint(preview(m));

  /** One cycled choice: [label, current shown, step]. */
  const cyclers: Record<string, [string, () => string, (d: number) => void]> = {
    origin: ['From', () => MK.origins[m.origin ?? '']?.name ?? '', (d) => {
      const ks = Object.keys(MK.origins);
      m.origin = ks[wrap(ks.indexOf(m.origin ?? '') + d, ks.length)] ?? m.origin;
    }],
    weapon: ['Weapon', () => itemDef(CONTENT, m.weapon)?.name ?? '', (d) => (m.weapon = MK.weapons[wrap(MK.weapons.indexOf(m.weapon) + d, MK.weapons.length)] ?? m.weapon)],
    armour: ['Armour', () => MK.armours[m.armour]?.name ?? '', (d) => {
      const ks = Object.keys(MK.armours);
      m.armour = ks[wrap(ks.indexOf(m.armour) + d, ks.length)] ?? m.armour;
    }],
    shape: ['Body', () => `${m.look.shape + 1}`, (d) => (m.look.shape = wrap(m.look.shape + d, shapes))],
    tall: ['Height', () => `${MK.tall.indexOf(m.look.tall) + 1}`, (d) => (m.look.tall = MK.tall[Math.max(0, Math.min(MK.tall.length - 1, MK.tall.indexOf(m.look.tall) + d))] ?? 1)],
    wide: ['Build', () => `${MK.wide.indexOf(m.look.wide) + 1}`, (d) => (m.look.wide = MK.wide[Math.max(0, Math.min(MK.wide.length - 1, MK.wide.indexOf(m.look.wide) + d))] ?? 1)],
  };
  for (const [slot, list] of Object.entries(MK.colors)) {
    cyclers[`c:${slot}`] = [cap(slot), () => `<span class="make-swatch" style="background:${esc(m.look.colors[slot] ?? '')}"></span>`, (d) => (m.look.colors[slot] = list[wrap(list.indexOf(m.look.colors[slot] ?? '') + d, list.length)] ?? '')];
  }

  // Hair and beard, each a style by name.
  for (const [group, ways] of Object.entries(MK.styles)) {
    const all = stylesOf(group, ways);
    const now = (): number => Math.max(0, all.findIndex((f) => m.look.features.includes(f)));
    cyclers[`s:${group}`] = [cap(group), () => cap(all[now()]?.split('.')[1] ?? 'none'), (d) => {
      const next = all[wrap(now() + d, all.length)];
      m.look.features = [...m.look.features.filter((f) => !all.includes(f)), ...(next ? [next] : [])];
    }];
  }

  /** The click note on a chosen weapon: its name and what it is, as the bag tells it. */
  const gearTip = (k: string): string => {
    const o = k === 'origin' ? MK.origins[m.origin ?? ''] : undefined;
    if (o) return [o.name, o.about, ...Object.entries(o.stats).map(([s, v]) => `${cap(s)} ${v > 0 ? '+' : ''}${v}`), `Carries: ${o.kit.map((s) => `${s.count > 1 ? `${s.count} ` : ''}${itemDef(CONTENT, s.id)?.name.toLowerCase() ?? s.id}`).join(', ')}`].join('\n');
    const def = k === 'weapon' ? itemDef(CONTENT, m.weapon) : undefined;
    return def ? [def.name, ...describe(def)].join('\n') : '';
  };

  const draw = (): void => {
    const skills = (Object.keys(CONTENT.rules.skills) as SkillId[])
      .map((k) => {
        const on = m.skills.includes(k);
        // Once every pick is taken, the rest grey out until one is let go.
        return `<button data-s="${k}" class="${on ? 'on' : ''}"${!on && m.skills.length >= MK.picks ? ' disabled' : ''}>${esc(cap(k))}</button>`;
      })
      .join('');
    const row = (k: string): string => {
      const c = cyclers[k];
      const tip = gearTip(k);
      return c ? `<div class="make-row"><span>${c[0]}</span><button data-c="${k}" data-d="-1">‹</button><b${tip ? ` data-tip="${esc(tip)}"` : ''}>${c[1]()}</b><button data-c="${k}" data-d="1">›</button></div>` : '';
    };
    const toggles = MK.features.map((f) => `<button data-f="${f}" class="${m.look.features.includes(f) ? 'on' : ''}">${esc(cap(f))}</button>`).join('');
    side.innerHTML = `<h3>Home</h3>${row('origin')}<h3>Skills <small>${m.skills.length}/${MK.picks}</small></h3><div class="make-picks">${skills}</div>
      <h3>Gear</h3>${row('weapon')}${row('armour')}
      <h3>Look</h3>${Object.keys(cyclers).filter((k) => !['origin', 'weapon', 'armour'].includes(k)).map(row).join('')}
      <div class="make-picks">${toggles}</div>`;
  };

  side.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b) return;
    const { s, c, d, f } = b.dataset;
    if (s) {
      const sk = s as SkillId;
      if (m.skills.includes(sk)) m.skills = m.skills.filter((x) => x !== sk);
      else if (m.skills.length < MK.picks) m.skills.push(sk);
    } else if (c) cyclers[c]?.[2](Number(d));
    else if (f) m.look.features = m.look.features.includes(f) ? m.look.features.filter((x) => x !== f) : [...m.look.features, f];
    m.look = { ...m.look };
    draw();
    paint();
  });
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    fig.turn(ev.deltaY > 0 ? 1 : -1);
    paint();
  }, { passive: false });
  let dragX: number | null = null;
  let turned = 0;
  canvas.addEventListener('pointerdown', (ev) => {
    dragX = ev.clientX;
    turned = 0;
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (dragX === null) return;
    const steps = Math.trunc((ev.clientX - dragX) / DRAG_STEP);
    if (steps === turned) return;
    fig.turn(steps - turned);
    turned = steps;
    paint();
  });
  canvas.addEventListener('pointerup', () => (dragX = null));
  panel.querySelectorAll<HTMLButtonElement>('button[data-m]').forEach((b) =>
    b.addEventListener('click', () => {
      panel.classList.remove('making');
      done(b.dataset.m === 'go' ? m : null);
    }),
  );
  draw();
  paint();
}
