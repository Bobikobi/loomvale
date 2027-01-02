/**
 * Sound and motion for what the player earns: coins fly to the purse, a level
 * rings a jingle and flashes a banner, a skill point lights up. Display only:
 * it reads events after the kernel made them and changes nothing.
 */
import { type GameEvent, KINDLE_FROM, placeName } from '@game/kernel';
import { app } from '../app';
import { sound } from '../audio';
import { planBatch, type Cue } from '../audio/heard';
import { pickupSound } from '../audio/pickup';
import { feedTooLate } from '../fires';
import { chargedOnce, describe, gold, goldCharge } from '../text';
import { eatCue, tookFire } from '../work-sounds';
import { h } from './dom';

/** Cues of one batch play one after another, never on top of each other. */
const CUE_GAP_MS = 140;

/** The default sound of each HUD event, shared with the cue coverage tests. */
export const EVENT_SOUNDS = {
  gain: { sfx: 'pickup' },
  gold: { sfx: 'coin' },
  bound: { sfx: 'coin' },
  level: { jingle: 'level' },
  attr: { sfx: 'perfect' },
  quest: { sfx: 'ui' },
  // A first-of-kind item opens a journal page (G24). The found jingle stays rare (G25).
  discover: { sfx: 'journal' },
  riddle: { jingle: 'found' },
  learn: { sfx: 'perfect', detune: 200 },
  // a node of the tree is learning too, so it says the same
  node: { sfx: 'perfect', detune: 200 },
  restore: { jingle: 'quest' },
  build: { jingle: 'quest' },
  // solid food by its texture, a fire that takes apart from one that is fed: below
  eat: { sfx: 'pluck', detune: -400 },
  fire: { sfx: 'sizzle', detune: -200 },
  fire_out: { sfx: 'douse' },
  torch_lit: { sfx: 'sizzle', detune: 200 },
  torch_out: { sfx: 'douse', gain: 0.65 },
  nothing: { sfx: 'miss' },
  miss: { sfx: 'miss' },
  tool_broke: { sfx: 'tool-break' },
  hurt: { sfx: 'thud', detune: -300 },
  fall: { sfx: 'bell', detune: -1200 },
  seen: { sfx: 'growl' },
  safe: { sfx: 'safe' },
  bag_full: { sfx: 'bag' },
  unpack: { sfx: 'pickup' },
  drop: { sfx: 'drop' },
  spoil: { sfx: 'miss', detune: -300, gain: 0.65 },
  take_prey: { sfx: 'pluck', detune: -200 },
  wear: { sfx: 'good', gain: 0.65 },
  unwear: { sfx: 'good', detune: -500, gain: 0.65 },
  dawn: { sfx: 'wings', gain: 0.45 },
  visit: { sfx: 'step' },
  board: { sfx: 'step', gain: 0.8 },
  sea: { sfx: 'plop', gain: 0.65 },
  land: { sfx: 'step' },
} as const satisfies Partial<Record<GameEvent['e'], Cue>>;

const eventSounds: Partial<Record<GameEvent['e'], Cue>> = EVENT_SOUNDS;

/** `cheer` puts a level's word up: the page's, so it never stands over an open window (ui.ts `levelBanner`). */
export function feedback(root: HTMLElement, events: readonly GameEvent[], cheer: (text: string) => void = (text) => banner(root, text, 'level')): void {
  const cues: Cue[] = [];
  const add = (cue: Cue) => {
    // The batch planner chooses which discovery opens the journal.
    if ('sfx' in cue && cue.sfx === 'journal') {
      cues.push(cue);
      return;
    }
    // one of each per batch
    const k = 'sfx' in cue ? cue.sfx : cue.jingle;
    if (!cues.some((c) => ('sfx' in c ? c.sfx : c.jingle) === k)) cues.push(cue);
  };
  let goldIn = 0;
  let goldOut = 0;
  const action = app.session?.tail?.at(-1)?.a.t;
  const hungTorch = app.painted?.torchHoopOrigin() && events.some((e) => e.e === 'torch_hung');
  for (const e of chargedOnce(events)) {
    let cue = Object.hasOwn(eventSounds, e.e) ? eventSounds[e.e] : undefined;
    if (e.e === 'torch_out' && hungTorch) cue = undefined;
    switch (e.e) {
      case 'gain':
        cue = { sfx: pickupSound(app.bundle.items[e.item]) };
        break;
      case 'unpack':
        cue = { sfx: e.items.some(({ item }) => pickupSound(app.bundle.items[item]) === 'pickup-tool') ? 'pickup-tool' : 'pickup' };
        break;
      case 'discover':
        cue = { sfx: 'journal', ...(e.item == null ? {} : { pickup: pickupSound(app.bundle.items[e.item]) }) };
        break;
      case 'gold':
        if (e.delta > 0) goldIn += e.delta;
        else goldOut -= e.delta;
        cue = { ...EVENT_SOUNDS.gold, detune: e.delta > 0 ? 0 : -300 };
        break;
      case 'bound':
        cue = { ...EVENT_SOUNDS.bound, detune: e.delta > 0 ? 0 : -300 };
        break;
      case 'level':
        cheer(`${app.bundle.professions[e.profession]?.name ?? 'Level'} ${e.level}!`);
        break;
      case 'quest':
        if (e.state === 'done') cue = { jingle: 'quest' };
        break;
      case 'build':
        if (action === 'light' && e.camp === KINDLE_FROM) sound.near('fire-lit');
        break;
      case 'fire': {
        // A late feed keeps its plain answer. A pile being lit always has its own sound.
        const s = app.session;
        cue = undefined;
        if (action === 'light' || action === 'kindle') sound.near('fire-lit');
        else if (s && !feedTooLate(app.bundle, s.state, e.id, s.state.tick) && tookFire(app.bundle, s.state, e.id, e.until)) cue = { sfx: 'fire-lit' };
        break;
      }
      case 'drop':
        if (action === 'lay') cue = { sfx: 'log-drop' };
        break;
      case 'eat':
        cue = eatCue(app.bundle, e.item);
        break;
      case 'seen':
        // heard from where the predator stands: whole beside the player, fainter and duller the farther it is
        cue = { ...EVENT_SOUNDS.seen, heard: app.world?.hazardHeard?.(e.id) };
        break;
      case 'visit': {
        // The night threshold has a story box. Other visits sound only when they have their own toast.
        const s = app.session;
        if (s && e.slot !== 'core/night-threshold' && !describe(app.bundle, s.state, e)) cue = undefined;
        break;
      }
      case 'place': {
        // a place names itself once, on its first entry (G63): a plaque of frame D, quiet, and no cheer
        const name = placeName(app.bundle.map, e.id);
        if (name) banner(root, name, 'place');
        break;
      }
    }
    if (cue) add(cue);
  }
  // one gold, one coin: when coins fly to the purse, their landing is the batch's coin
  const batch = goldIn > 0 && purse() ? cues.filter((c) => !('sfx' in c && c.sfx === 'coin')) : cues;
  // a jingle carries a batch on its own; without one, two small cues speak for it (SOUND.md section 1.3)
  planBatch(batch).forEach((cue, i) =>
    window.setTimeout(() => {
      if ('jingle' in cue) sound.jingle(cue.jingle);
      else sound.sfx(cue.sfx, { gain: cue.gain, detune: cue.detune, heard: cue.heard, ...(cue.pickup && { pickup: cue.pickup }) });
    }, i * CUE_GAP_MS),
  );
  if (goldIn > 0) coinsToPurse(root, goldIn);
  if (goldOut > 0) purseFloat(root, `-${goldCharge(goldOut)}`, 'spent');
}

/** A word across the middle of the screen that rises and fades. */
export function banner(root: HTMLElement, text: string, kind: 'level' | 'point' | 'place'): HTMLElement {
  // a place's name is read, not cheered: no burst behind it, and it stands longest
  root.querySelector('.banner.place')?.remove();
  const el = h('div', { class: `banner ${kind}` }, h('span', null, text), kind === 'place' ? null : h('i', { class: 'burst' }));
  root.append(el);
  window.setTimeout(() => el.remove(), BANNER_MS[kind]);
  return el;
}

/** How long each banner stands, in ms: its CSS animation runs as long. */
export const BANNER_MS = { level: 2400, point: 1600, place: 3200 } as const;

function purse(): DOMRect | undefined {
  return document.querySelector('.hud-quest')?.getBoundingClientRect();
}

/** Where the player stands on the page, so earned things leave from there. */
function playerOnPage(): { x: number; y: number } {
  const s = app.session;
  if (s && app.world) {
    const p = app.world.screenOf(s.pos[0], s.pos[1]);
    return { x: p.x, y: p.y - 10 };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/** A few coins fly from the player to the purse; the purse shows the sum. */
function coinsToPurse(root: HTMLElement, mg: number): void {
  const to = purse();
  const from = playerOnPage();
  if (!to) return;
  const n = Math.min(6, 2 + Math.floor(mg / 10_000));
  for (let i = 0; i < n; i++) {
    const coin = h('i', { class: 'coin flying' });
    root.append(coin);
    const dx = to.left + 10 - from.x;
    const dy = to.top + to.height / 2 - from.y;
    const lift = -40 - Math.random() * 30;
    const anim = coin.animate(
      [
        { transform: `translate(${from.x}px, ${from.y}px) scale(1.4)`, opacity: 0 },
        { transform: `translate(${from.x + dx * 0.3}px, ${from.y + lift}px) scale(1.6)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${from.x + dx}px, ${from.y + dy}px) scale(1)`, opacity: 1 },
      ],
      { duration: 650, delay: i * 70, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'backwards' },
    );
    anim.onfinish = () => {
      coin.remove();
      if (i === n - 1) {
        sound.sfx('coin', { detune: 300 });
        purseFloat(root, `+${gold(mg)}`, 'earned');
      }
    };
  }
}

/** how far over the gold on the bottom bar the sum floats: clear of the bar's edge */
const PURSE_LIFT = 72;

function purseFloat(root: HTMLElement, text: string, kind: 'earned' | 'spent'): void {
  const at = purse();
  if (!at) return;
  const el = h('div', { class: `purse-float ${kind}`, style: `left:${at.left + at.width / 2}px;top:${at.top > window.innerHeight / 2 ? at.top - PURSE_LIFT : at.bottom + 2}px` }, text);
  root.append(el);
  window.setTimeout(() => el.remove(), 1300);
}
