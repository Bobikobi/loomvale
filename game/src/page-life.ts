/** When the page goes away, the game on it is saved. */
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
