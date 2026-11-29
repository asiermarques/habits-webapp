import { defineConfig } from '@playwright/test';

// Records the README demo (docs/assets/demo.gif): `npm run demo:record`.
// Not part of the e2e suite — it has its own ports and its own throwaway
// database, so it can run next to the e2e servers or a dev session.
const BACKEND_PORT = 4002;
const FRONTEND_PORT = 4174;
const BACKEND_URL = `http://localhost:${BACKEND_PORT}`;
const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;

export default defineConfig({
  testDir: './e2e/demo',
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './e2e/demo/global-setup.ts',
  timeout: 180_000,
  use: { baseURL: FRONTEND_URL },
  webServer: [
    {
      name: 'backend',
      command: 'npm run dev:e2e --workspace=backend',
      url: `${BACKEND_URL}/health`,
      timeout: 60_000,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        DATABASE_URL: './habits.demo.db',
        PORT: String(BACKEND_PORT),
        CORS_ORIGIN: FRONTEND_URL,
        GATE_PASSWORD: '',
        SESSION_SECRET: '',
      },
    },
    {
      name: 'frontend',
      // A variable already in the environment wins over frontend/.env, so the
      // app talks to the demo backend. --bypass-lock: Vite otherwise refuses to
      // start next to a running `npm run dev`; this one has its own port.
      command: `npm run dev --workspace=frontend -- --port ${FRONTEND_PORT} --strictPort --bypass-lock`,
      url: FRONTEND_URL,
      timeout: 60_000,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { VITE_API_URL: BACKEND_URL },
    },
  ],
});
