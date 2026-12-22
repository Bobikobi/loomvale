/** What a session gives here: its save, whether the save could not be kept, and on the server's session the walk still owed. */
interface Played {
  save(): void;
  readonly unsaved?: boolean;
  flushMoves?(): Promise<void>;
}

/** A page younger than this waits until it is this old: graphics that go again and again load it at most once in this time. */
const YOUNG_MS = 30_000;
/** The longest the page waits for the server to take the walk. */
const WALK_MS = 1_500;

/**
 * The browser may take the page's graphics away (the laptop slept, the graphics driver restarted) and give them back empty. The
 * painted land closes each picture once it is on the graphics card, so what was drawn cannot be uploaded again: the page is
 * loaded again instead, with the game saved first and any words the player is typing left to be finished (`whenWritten`, ui.ts).
 * A young page waits its time out first, with the view covered (`cover`, which gives back how to take the cover off).
 */
export function reloadOnContextBack(
  canvas: Pick<EventTarget, 'addEventListener'>,
  page: Pick<Document, 'hidden'>,
  game: () => Played | undefined,
  whenWritten: (go: () => void) => void,
  reload: () => void,
  cover: () => () => void,
  age: () => number = () => performance.now(),
): void {
  /** Whether the page is on its way out. */
  const go = async (): Promise<boolean> => {
    const played = game();
    // a hidden page was saved as it hid, and the game may have been played on in another tab since
    if (played && !page.hidden) {
      played.save();
      if (played.flushMoves) await Promise.race([played.flushMoves().catch(() => undefined), new Promise((done) => setTimeout(done, WALK_MS))]);
    }
    // a browser that keeps no save would lose the whole game: a view with nothing drawn is the smaller harm
    if (played?.unsaved) return false;
    reload();
    return true;
  };
  let waiting = false;
  const wait = (): void => {
    if (waiting) return;
    const left = YOUNG_MS - age();
    if (left <= 0) return void go();
    waiting = true;
    const uncover = cover();
    setTimeout(async () => {
      if (await go()) return;
      waiting = false;
      uncover();
    }, left);
  };
  // the words come first: the cover would lie over the window they are typed in
  canvas.addEventListener('webglcontextrestored', () => whenWritten(wait));
}
