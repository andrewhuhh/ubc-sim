import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations('server/migrations'), RESEND_API_KEY: 'test-key' } },
    }),
  ],
  test: {
    include: ['server/test/**/*.test.js'],
    setupFiles: ['server/test/setup.js'],
  },
}));
