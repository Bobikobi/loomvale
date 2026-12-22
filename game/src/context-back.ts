/**
 * The browser may take the page's graphics away (the laptop slept, the graphics driver restarted) and give them back empty. The
 * painted land closes each picture once it is on the graphics card, so what was drawn cannot be uploaded again: the page is
 * loaded again instead, with the game saved first.
 */
export function reloadOnContextBack(canvas: Pick<EventTarget, 'addEventListener'>, page: Pick<Document, 'hidden'>, game: () => { save(): void; readonly unsaved?: boolean } | undefined, reload: () => void): void {
  canvas.addEventListener('webglcontextrestored', () => {
    const played = game();
    // a hidden page was saved as it hid, and the game may have been played on in another tab since
    if (!page.hidden) played?.save();
    // a browser that keeps no save would lose the whole game: a land with holes in it is the smaller harm
    if (!played?.unsaved) reload();
  });
}
