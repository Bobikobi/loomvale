/**
 * The words over a game that cannot go on: no graphics engine in the browser, or a valley that stopped (the owner's report of 25.12,
 * a valley that loaded and stood still). One frame for both, the title's own.
 */
import { GAME_TITLE } from '../config';
import { button, h } from './dom';

export const NO_GRAPHICS =
  "Loomvale draws with your browser's graphics engine (WebGL), and it is off here. In Chrome: Settings, System, turn on 'Use graphics acceleration when available', then restart Chrome. Your save is safe.";
export const VALLEY_BROKE = 'Something broke in the valley. Reload to go on; your save is safe.';
/** The same, where the browser keeps no save (`session.unsaved`): no promise is made that reloading would break. */
export const VALLEY_BROKE_UNSAVED = 'Something broke in the valley. Reload to start again: this browser is not keeping a save.';

/** Whether the browser gives a WebGL context at all. Without one Phaser would draw on a plain canvas, where the painted valley throws every frame. */
export function hasWebGL(doc: Pick<Document, 'createElement'>): boolean {
  const canvas = doc.createElement('canvas');
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  // a phone holds only a few contexts: the asking one is let go
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

/** A failure of the engine's start that is the graphics engine's own: no context, or one too old for it (Phaser's words). */
export const graphicsFault = (e: unknown): boolean => /webgl|ANGLE_|OES_/i.test(String(e));

export function notice(words: string, label: string, press: () => void): HTMLElement {
  return h(
    'div',
    { class: 'title-screen notice' },
    h('div', { class: 'title-box ui-window' }, h('h1', { class: 'logo' }, GAME_TITLE), h('p', { role: 'alert' }, words), h('div', { class: 'title-actions' }, button(label, press, 'big'))),
  );
}
