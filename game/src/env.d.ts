/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `off` in CI's e2e build only (ci.yml): the painted ground is not mounted (trial.ts `paintedOff`). Never set by a deploy. */
  readonly VITE_PAINTED_GROUND?: string;
}
