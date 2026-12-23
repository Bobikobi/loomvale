/** When the page goes away, the game on it is saved; when it comes back to a newer save, it gives way to it. */
type Page = Pick<Document, 'hidden' | 'addEventListener'>;

/**
 * Saves as the page is hidden and as it is left. A page left while hidden was saved when it hid and has not run since, so it
 * saves nothing more: the same game may have been played on in another tab, and that newer save would be lost.
 */
export function saveOnLeave(page: Page, win: Pick<Window, 'addEventListener'>, save: () => void): void {
  let kept = false;
  page.addEventListener('visibilitychange', () => {
    kept = page.hidden;
    if (page.hidden) save();
  });
  win.addEventListener('pagehide', () => {
    if (!kept) save();
  });
}

/**
 * A tab shown again whose save was played on in another tab loads the page again, and with it the newer game: a whole page, since
 * the other tab may have run a newer build. `whenWritten` runs what it is given at once, or when no window holds words the player typed.
 */
export function giveWayOnReturn(page: Page, game: () => { giveWay(): boolean } | undefined, whenWritten: (go: () => void) => void, reload: () => void): void {
  page.addEventListener('visibilitychange', () => {
    if (!page.hidden && game()?.giveWay()) whenWritten(reload);
  });
}
