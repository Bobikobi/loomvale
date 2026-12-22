/** What a session gives here: its save, whether the save could not be kept, and on the server's session the walk still owed. */
interface Played {
  save(): void;
  readonly unsaved?: boolean;
  flushMoves?(): Promise<void>;
}

/** A page younger than this is left as it is: graphics that go again and again would load it again and again. */
const YOUNG_MS = 30_000;
/** The longest the page waits for the server to take the walk. */
const WALK_MS = 1_500;

/**
 * The browser may take the page's graphics away (the laptop slept, the graphics driver restarted) and give them back empty. The
 * painted land closes each picture once it is on the graphics card, so what was drawn cannot be uploaded again: the page is
 * loaded again instead, with the game saved first and any words the player is typing left to be finished (`whenWritten`, ui.ts).
 */
export function reloadOnContextBack(
  canvas: Pick<EventTarget, 'addEventListener'>,
  page: Pick<Document, 'hidden'>,
  game: () => Played | undefined,
  whenWritten: (go: () => void) => void,
  reload: () => void,
  age: () => number = () => performance.now(),
): void {
  const go = async (): Promise<void> => {
    const played = game();
    // a hidden page was saved as it hid, and the game may have been played on in another tab since
    if (played && !page.hidden) {
      played.save();
      if (played.flushMoves) await Promise.race([played.flushMoves().catch(() => undefined), new Promise((done) => setTimeout(done, WALK_MS))]);
    }
    // a browser that keeps no save would lose the whole game: a land with holes in it is the smaller harm
    if (!played?.unsaved) reload();
  };
  canvas.addEventListener('webglcontextrestored', () => {
    if (age() >= YOUNG_MS) whenWritten(() => void go());
  });
}
