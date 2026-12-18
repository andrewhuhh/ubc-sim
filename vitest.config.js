import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations('server/migrations'), CASINO_ROUND_MS: '1500', DUEL_ANSWER_MS: '800', DUEL_REVEAL_MS: '100', RACE_LOBBY_MS: '1800', RACE_COUNT_MS: '1000', RACE_RIDE_MS: '300', PARTY_GRACE_MS: '400', TEST_CLOCK: process.env.TEST_CLOCK ?? '', POSTERS_OPEN: '1', CRAFT_OPEN: '1', VISITS: '', HUBS: '', QUESTS: '', COURIER_QUOTES: '', CHECKIN_OPEN: '1', ADMIN_KEY: 'test-admin-key-0123456789', VOICE_SFU: 'test', REALTIME_APP_ID: 'test-app', REALTIME_APP_TOKEN: 'test-token' } },
    }),
  ],
  resolve: { alias: { three: fileURLToPath(new URL('./vendor/three.module.min.js', import.meta.url)) } },
  test: {
    include: ['server/test/**/*.test.js'],
    setupFiles: ['server/test/setup.js'],
  },
}));
