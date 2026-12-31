interface StillSceneWrite {
  minute: number;
  /** the game's day (0 the first, noon to noon); left out, the clock only goes on to the next such minute */
  day?: number;
  fire?: { at: readonly [number, number]; lit: boolean; /** the wood it still has, in logs; left out, as much as a fire holds */ logs?: number };
}

/** A page expression for capture rigs. Resolve the session and player at each write. */
export function stillSceneWrite(write: StillSceneWrite): string {
  return `(() => {
    const { minute, day: onDay, fire } = ${JSON.stringify(write)};
    const game = window.__game;
    const day = game.bundle.params.day_length_ms;
    const painted = window.__painted;
    if (painted) {
      // setMinute also updates the tick that hold=clock restores on the next frame.
      painted.setMinute(minute);
    } else {
      const session = game.session;
      const firstTick = Math.round((minute / 1440) * day) - Math.floor(day / 2);
      const days = Math.max(0, Math.ceil((session.tick - firstTick) / day));
      session.tick = firstTick + days * day;
    }
    if (onDay !== undefined) {
      const tick = onDay * day + Math.round(((((minute - 720) % 1440) + 1440) % 1440 / 1440) * day);
      game.session.tick = tick;
      // hold=clock puts its own frozen tick back on the next frame
      if (painted && painted.frozenTick !== undefined) painted.frozenTick = tick;
    }
    if (fire) {
      const { tick, state } = game.session;
      state.player.own = { at: fire.at, lit: tick - 1000, until: !fire.lit ? tick : fire.logs === undefined ? tick + 10 * day : tick + Math.round(fire.logs * 100000), log: 100000 };
    }
    return 1;
  })()`;
}
