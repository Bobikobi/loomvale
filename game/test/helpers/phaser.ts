/** Headless Phaser for tests that only need to import game modules. */
export function phaserStub(exports: Record<string | symbol, unknown> = {}): Record<string | symbol, unknown> {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (exports[key] ?? target[key] ?? stub),
    has: () => true,
  });
}
