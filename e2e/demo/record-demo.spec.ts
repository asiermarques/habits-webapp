import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

// Records docs/assets/demo.gif — `npm run demo:record` (needs ffmpeg on PATH).
//
// Seeds one User with three months of history through the API, then walks
// the app once at phone size: Today → "Log today" completes the Morning
// routine → Rewards (mark a transfer) → Journal → Metrics. The video is cut
// to start on the first rendered frame and turned into a palette-optimised
// GIF, since the warm paper and grain band badly with GIF's default palette.

const API = 'http://localhost:4002/api';
const VIEWPORT = { width: 390, height: 844 };
const OUT_GIF = resolve(__dirname, '../../docs/assets/demo.gif');
const VIDEO_DIR = resolve(__dirname, '../../test-results/demo-video');
const GIF_FPS = 12;

type Habit = { id: number; name: string };

// ── Dates, in the local day like the app ────────────────────────────────────

const today = new Date();
today.setHours(12, 0, 0, 0);
const weekday = (today.getDay() + 6) % 7; // 0 = Monday
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// The day `day` (0 = Monday) of the week `weeksAgo` weeks before this one.
const dayOf = (weeksAgo: number, day: number) => {
  const d = new Date(today);
  d.setDate(d.getDate() - weekday - 7 * weeksAgo + day);
  return d;
};

// ── Seeding through the public API ──────────────────────────────────────────

async function post<T>(request: APIRequestContext, path: string, data: unknown): Promise<T> {
  const res = await request.post(`${API}${path}`, { data });
  expect(res.ok(), `${path} → ${res.status()} ${await res.text()}`).toBe(true);
  return (await res.json()) as T;
}

async function seed(request: APIRequestContext) {
  const user = await post<{ id: number }>(request, '/users', { name: 'Alex' });
  const habits = (await (await request.get(`${API}/habit-definitions?userId=${user.id}`)).json()) as Habit[];
  const id = (name: string) => habits.find((h) => h.name === name)!.id;

  // Per habit: which weekdays it happens on, week by week (12 = oldest, 0 = this week).
  const plan: { habit: string; days: (weeksAgo: number) => number[]; data: (n: number) => object }[] = [
    {
      habit: 'Running',
      days: (w) => (w === 3 || w === 1 ? [0, 1, 2, 3, 4] : w === 2 ? [0, 1, 3, 5] : w === 0 ? [0, 2] : [0, 2, 4, 5]),
      data: (n) => ({ duration: 26 + (n % 5) * 3, distance: 5 + (n % 4) * 0.6 }),
    },
    { habit: 'Rowing', days: () => [1, 4], data: (n) => ({ duration: 18 + (n % 3) * 4, distance: 4 }) },
    {
      habit: 'Reading',
      days: (w) => (w === 0 ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 5, 6]),
      data: (n) => ({ number: 1, duration: 25 + (n % 4) * 5 }),
    },
    {
      habit: 'Writing',
      days: (w) => (w <= 2 ? [0, 1, 2, 3, 4] : [1, 3]),
      data: (n) => ({ words: 350 + (n % 6) * 90, time: 30 }),
    },
    { habit: 'Cooking', days: () => [2, 5, 6], data: () => ({ number: 1 }) },
    { habit: 'Social interactions', days: () => [5], data: () => ({ number: 2 }) },
    { habit: 'Meat consuming', days: () => [3, 6], data: () => ({ number: 1 }) },
    { habit: 'Fast food consuming', days: (w) => (w % 2 === 0 ? [4] : []), data: () => ({ number: 1, amount: 9.5 }) },
  ];

  let n = 0;
  for (const { habit, days, data } of plan) {
    for (let w = 12; w >= 0; w--) {
      for (const day of days(w)) {
        // Today only Reading is done; Writing is what the demo logs live.
        if (w === 0 && (day > weekday || (day === weekday && habit !== 'Reading'))) continue;
        const date = iso(dayOf(w, day));
        await post(request, '/entries', {
          userId: user.id,
          habitDefinitionId: id(habit),
          date,
          recordedOn: date,
          data: data(n++),
        });
      }
    }
  }

  const morning = await post<{ id: number }>(request, '/routines', {
    userId: user.id,
    name: 'Morning',
    habitDefinitionIds: [id('Reading'), id('Writing')],
  });
  await post(request, '/rewards', {
    userId: user.id,
    habitDefinitionId: id('Running'),
    name: 'New trainers',
    price: 120,
    tariff: 3,
    startDate: iso(dayOf(3, 0)),
  });
  await post(request, '/rewards', {
    userId: user.id,
    routineId: morning.id,
    kind: 'continuous',
    tariff: 2,
    startDate: iso(dayOf(2, 0)),
  });
}

// ── Pacing helpers: the viewer needs time to read ───────────────────────────

const pause = (page: Page, ms = 1400) => page.waitForTimeout(ms);

async function glide(page: Page, top: number, ms = 1100) {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), top);
  await page.waitForTimeout(ms);
}

async function glideTo(page: Page, locator: ReturnType<Page['locator']>, offset = 120) {
  const box = await locator.boundingBox();
  const y = await page.evaluate(() => window.scrollY);
  if (box) await glide(page, Math.max(0, y + box.y - offset));
}

// ── The recording ───────────────────────────────────────────────────────────

test('record the README demo', async ({ browser, request }) => {
  await seed(request);

  mkdirSync(VIDEO_DIR, { recursive: true });
  const startedAt = Date.now();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    recordVideo: { dir: VIDEO_DIR, size: { width: VIEWPORT.width * 2, height: VIEWPORT.height * 2 } },
  });
  const page = await context.newPage();

  // Today.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Hello, Alex/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New trainers' })).toBeVisible();
  await page.waitForTimeout(400); // fonts and the entrance animation settle
  const trimFrom = (Date.now() - startedAt) / 1000;
  await pause(page, 2200);

  // "Log today" on the Morning routine's Reward offers only what is missing: Writing.
  const morningCard = page.getByRole('listitem').filter({ hasText: 'Continuous reward' });
  await glideTo(page, morningCard);
  await pause(page, 900);
  await morningCard.getByRole('button', { name: 'Log today' }).tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Habit' })).toHaveText('Writing');
  await pause(page, 900);
  await dialog.getByLabel('Words').pressSequentially('620', { delay: 140 });
  await pause(page, 500);
  await dialog.getByRole('button', { name: 'Log entry' }).tap();
  await expect(dialog).not.toBeVisible();

  // The routine is now complete for today.
  const routine = page.getByRole('listitem').filter({ hasText: /Morning.*Complete today/ }).first();
  await expect(routine).toBeVisible();
  await glideTo(page, routine, 200);
  await pause(page, 2000);

  // Rewards: the Pots, the week, and money to move.
  await page.getByRole('link', { name: /^Rewards/ }).tap();
  await expect(page.getByRole('heading', { name: 'Rewards.' })).toBeVisible();
  await pause(page, 2000);
  const mark = page.getByRole('button', { name: /Mark as transferred, week of/ }).first();
  await glideTo(page, mark, 360);
  await pause(page, 1000);
  await mark.tap();
  await pause(page, 1800);

  // Journal: this week's chart and every Entry.
  await page.getByRole('link', { name: 'Journal', exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'Journal.' })).toBeVisible();
  await pause(page, 2000);
  await glide(page, 520, 1400);
  await pause(page, 1200);

  // Metrics: the long view.
  await page.getByRole('link', { name: 'Metrics', exact: true }).tap();
  await expect(page.getByRole('heading', { name: /Metrics/ }).first()).toBeVisible();
  await pause(page, 2000);
  await glide(page, 700, 1600);
  await pause(page, 1200);
  await glide(page, 1500, 1600);
  await pause(page, 2000);

  const video = page.video()!;
  await context.close();
  const webm = await video.path();

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-ss', trimFrom.toFixed(2),
      '-i', webm,
      '-vf',
      `fps=${GIF_FPS},scale=${VIEWPORT.width}:-1:flags=lanczos,split[a][b];` +
        '[a]palettegen=max_colors=256:stats_mode=diff[p];' +
        '[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
      '-loop', '0',
      OUT_GIF,
    ],
    { stdio: 'inherit' },
  );
  console.log(`Wrote ${OUT_GIF} (${(statSync(OUT_GIF).size / 1024 / 1024).toFixed(1)} MB)`);
});
