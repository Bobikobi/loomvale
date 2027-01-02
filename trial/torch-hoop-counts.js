// Paste into the console on develop and on this branch at the same viewport,
// with the painted land loaded, clear weather (?debug&sky=clear&cloud=0) and
// an empty or unlit hand. Run both stairs at noon and at 23:00 on each build.
// Example: await hoopCounts.sample('south', 'night')
window.hoopCounts = {
  async sample(stair, hour, frames = 120, row = 11) {
    const x = { south: 17, ruins: 23 }[stair];
    const minute = { day: 720, night: 1380 }[hour];
    if (x === undefined || minute === undefined || !Number.isInteger(frames) || frames < 1) {
      throw new Error('Use south or ruins, day or night, and a positive frame count.');
    }

    const { world, session } = window.__game; const game = world.sys.game;
    const painted = window.__painted;
    const gl = game.renderer.gl;
    if (!gl || world.torchLit) throw new Error(`no start: gl ${!!gl}, lit ${world.torchLit}`);
    session.pos = [x, row];
    session.state.player.at = [x, row];
    world.placePlayer(x, row);
    painted.setMinute(minute);

    const waitForRender = () => new Promise((resolve) => game.events.once('postrender', resolve));
    const deadline = performance.now() + 60_000;
    while (Math.abs(painted.litMinute - minute) > 6 || !painted.deferredDone()) {
      if (performance.now() > deadline) throw new Error('The scene did not settle.');
      await waitForRender();
    }
    for (let i = 0; i < 120; i++) await waitForRender();

    const counters = world.pool?.counters ?? { redraw: 0, fill: 0 };
    const { redraw, fill } = counters;
    const glMethods = new Map();
    let calls = 0;
    let previous = 0;
    const draws = [];
    try {
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const original = gl[name];
        if (typeof original !== 'function') continue;
        glMethods.set(name, original);
        gl[name] = function (...args) {
          calls++;
          return original.apply(this, args);
        };
      }
      for (let i = 0; i < frames; i++) {
        await waitForRender();
        draws.push(calls - previous);
        previous = calls;
      }
    } finally {
      for (const [name, original] of glMethods) gl[name] = original;
    }
    const visibleHoops = [...(world.torchHoops?.shown?.values() ?? [])].filter(({ cell }) => cell.visible).length;
    return { stair, hour, frames, visibleHoops, redraw: counters.redraw - redraw, fill: counters.fill - fill, draws };
  },

  compare(develop, branch) {
    if (['stair', 'hour', 'frames'].some((key) => develop[key] !== branch[key])) {
      throw new Error('Compare equal samples from the same stair and hour.');
    }
    const limit = (branch.hour === 'night' ? 4 : 2) * branch.visibleHoops;
    const extraPeakDraws = Math.max(...branch.draws) - Math.max(...develop.draws);
    const extraRedraw = branch.redraw - develop.redraw;
    const extraFill = branch.fill - develop.fill;
    return {
      extraPeakDraws, limit, extraRedraw, extraFill,
      pass: extraPeakDraws <= limit && (branch.hour === 'day' || (extraRedraw <= 0 && extraFill <= 0)),
    };
  },
};
