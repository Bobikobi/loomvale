/** What the scripted first hour (./cli) runs inside the page: the watcher that writes the frames, and the choice of the next step. */

/** In the page: twenty looks a second at what a player could see, and every key as it goes down. */
export const WATCH = `(() => {
  const g = window.__game, R = window.__fh = { f: [], acts: [], keys: [] }, T = 64;
  const vis = (e) => { if (!e || e.hidden) return false; const c = getComputedStyle(e), r = e.getBoundingClientRect(); return c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05 && r.height > 0; };
  const text = (q) => { const e = document.querySelector(q); return vis(e) ? e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 160) : ''; };
  addEventListener('keydown', (e) => { if (!e.repeat) (['Space', 'KeyE', 'KeyZ', 'Enter'].includes(e.code) ? R.acts : /^Shift/.test(e.code) ? [] : R.keys).push(performance.now()); }, true);
  let last = 0;
  const look = () => {
    requestAnimationFrame(look);
    const t = performance.now(), w = g.world, s = g.session;
    if (t - last < 50 || !s || !w.body) return;
    last = t;
    const v = w.cameras.main.worldView, p = s.state.player, me = [w.body.x / T, w.body.y / T];
    const V = 16, inView = (x, y) => x * V >= v.x && y * V >= v.y && x * V <= v.right && y * V <= v.bottom; // the camera's view counts 16 a tile, the body 64
    const box = text('.dialog') || (document.querySelector('#ui > .layer') ? 'a window' : ''), toast = text('.toasts'), prompt = text('.prompt'), task = text('#hud-tracker');
    let foe = -1;
    for (const h of w.threats(s)) if (h.out) { const d = Math.hypot(h.at[0] - me[0], h.at[1] - me[1]); if (foe < 0 || d < foe) foe = d; }
    // a pit or a trap counts while it is drawn in full: what the dark hides is laid at a faint 0.12 (world.ts shadeFor)
    for (const h of w.hazards || []) if (h.kind !== 'predator' && h.rule && h.spr.visible && h.spr.alpha > 0.5) { const r = h.rule.rect, d = Math.hypot(r.x + r.w / 2 - me[0], r.y + r.h / 2 - me[1]); if (foe < 0 || d < foe) foe = d; }
    R.f.push({ t, can: !!w.canControl(s), box: !!box, away: !!(w.room || w.entering || (w.peek && w.peek.active)), work: !!s.busy, words: !!task, spark: JSON.parse(w.glintKey || '[]').some((q) => inView(q.x + 0.5, q.y + 0.5)),
      hunt: !!p.chase, points: [...document.querySelectorAll('[data-points="safe"]')].some(vis), hp: p.hp, foe, at: [...s.pos],
      seen: [box, toast, prompt, p.hp, p.gold, JSON.stringify(p.bag), !!w.figure?.active, !!s.busy].join('|'), says: [box, toast, prompt, task].filter(Boolean).join(' / ') });
  };
  look();
})()`;

/** In the page: the next steps to a spark in view, to the nearest thing not yet tried that offers itself, or to a random open tile near her. */
export const NEXT = (tried: string[], pick: number) => `(() => {
  const g = window.__game, w = g.world, s = g.session, tried = new Set(${JSON.stringify(tried)}), v = w.cameras.main.worldView;
  const inView = (x, y) => (x + 0.5) * 16 >= v.x && (y + 0.5) * 16 >= v.y && (x + 0.5) * 16 <= v.right && (y + 0.5) * 16 <= v.bottom;
  const goals = JSON.parse(w.glintKey || '[]').filter((q) => inView(q.x, q.y) && !tried.has(q.x + ',' + q.y));
  const prev = new Map([[s.pos + '', null]]), q = [[...s.pos]], order = [];
  while (q.length) { const [x, y] = q.shift(); order.push([x, y]); for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const n = [x + dx, y + dy], k = n + ''; if (prev.has(k) || !inView(...n) || !w.canWalk(s, n[0], n[1], [x, y])) continue; prev.set(k, [x, y]); q.push(n); } }
  let end, face, goal;
  for (const [x, y] of order) { const t = goals.find((q) => Math.abs(q.x - x) + Math.abs(q.y - y) <= 1); if (t) { end = [x, y]; goal = [t.x, t.y]; face = t.x > x ? 'right' : t.x < x ? 'left' : t.y > y ? 'down' : 'up'; break; } }
  if (!end) end = order[Math.floor(order.length / 2) + ${pick} % Math.max(1, Math.ceil(order.length / 2))] ?? order[0];
  const path = []; for (let c = end; prev.get(c + ''); c = prev.get(c + '')) path.unshift(c);
  return { path, face, goal };
})()`;

/** What decides whether a refused press may answer now: the kinds of things in the bag, and the task's words however faded. */
export const HAS = `JSON.stringify([Object.entries(window.__game.session.state.player.bag).filter(([, n]) => n > 0).map(([k]) => k).sort(), document.querySelector('#hud-tracker .tracker-title')?.textContent ?? ''])`;

/** The browser driver has no Shift key, so a run is held from inside the page. */
export const SHIFT = (type: 'keydown' | 'keyup') => `window.dispatchEvent(new KeyboardEvent('${type}', { code: 'ShiftLeft', key: 'Shift', bubbles: true, cancelable: true }))`;
