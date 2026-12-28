import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['kernel/test/**/*.test.ts', 'tools/test/**/*.test.ts', 'schema/test/**/*.test.ts', 'mcp/test/**/*.test.ts', 'game/test/**/*.test.ts', 'server/test/**/*.test.ts', 'relay/test/**/*.test.ts'],
    // every temp folder a test makes lands in the run's own and goes with it at the end
    globalSetup: ['tools/test/setup/run-tmp.ts'],
    // a test's files never enter the machine's own store (tools/src/blob-store.ts); its test names one
    env: { LOOMVALE_BLOB_DIR: '' },
    testTimeout: 30000,
    // a hook gets as long as a test: a beforeAll that loads the bundle passed 10 s on a busy machine and lost 32 files (15.11)
    hookTimeout: 30000,
  },
});
