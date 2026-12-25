/**
 * The real date as the look reads it, and the only place that asks for it. It is asked once when the player wakes and once at each midnight of the valley, so nothing changes in the middle
 * of an evening and nothing is asked in a frame. Only the look may read it: no rule and no reward does.
 *
 * `ask` is where the date comes from: the device while the game runs without an account, the server's answer with one. A tool that takes pictures or numbers lays its own date
 * (`window.__realDate`, game/e2e/fixed-date.ts), so none of them moves because the calendar did.
 */
type Dated = { __realDate?: number };

/** The device's date (UTC ms), or the one a tool holds. */
export const deviceDate = (): number => (globalThis as Dated).__realDate ?? Date.now();

export class RealDate {
  private midnight: number | undefined;
  private held = 0;

  constructor(private readonly dayLengthMs: number, private readonly ask: () => number = deviceDate) {}

  /** The date (UTC ms) that holds at a tick. A day of the game starts at noon, so its midnight is half a day on. */
  at(tick: number): number {
    const midnight = Math.floor(tick / this.dayLengthMs + 0.5);
    if (midnight !== this.midnight) {
      this.midnight = midnight;
      this.held = this.ask();
    }
    return this.held;
  }
}
