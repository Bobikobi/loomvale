interface StillSceneWrite {
  minute: number;
  fire?: { at: readonly [number, number]; lit: boolean };
}

/** A page expression for capture rigs. Resolve the session and player at each write. */
export function stillSceneWrite(write: StillSceneWrite): string {
  return `(() => {
    const { minute, fire } = ${JSON.stringify(write)};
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
    if (fire) {
      const { tick, state } = game.session;
      state.player.own = { at: fire.at, lit: tick - 1000, until: fire.lit ? tick + 10 * day : tick, log: 100000 };
    }
    return 1;
  })()`;
}
