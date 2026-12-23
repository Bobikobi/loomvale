/**
 * The window page keeps nothing and reads nothing kept (window.ts): the first import of its entry, so it stands before any module of the game runs. Every reader of the browser's
 * stores in the game already lives with a browser that refuses them (private mode), and this page is such a browser. Nothing is sent either: the service's beacons find no door.
 */
const refuse = (): never => {
  throw new DOMException('the window page keeps nothing', 'SecurityError');
};
for (const name of ['localStorage', 'sessionStorage', 'indexedDB'] as const) Object.defineProperty(window, name, { configurable: false, get: refuse });
Object.defineProperty(navigator, 'sendBeacon', { value: () => true });

export {};
