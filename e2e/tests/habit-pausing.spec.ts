import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { BACKEND_URL, MOBILE_VIEWPORT, createUser, switchToUser } from '../helpers';

const USER_NAME = 'Habit Pausing Test User';

function localIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function yesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localIso(d);
}

async function ids(request: APIRequestContext) {
  const users = (await (await request.get(`${BACKEND_URL}/api/users`)).json()) as { id: number; name: string }[];
  const userId = users.find((u) => u.name === USER_NAME)!.id;
  const habits = (await (
    await request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
  ).json()) as { id: number; name: string }[];
  return { userId, habitId: (name: string) => habits.find((h) => h.name === name)!.id };
}

async function pickerOptions(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Log entry' }).click();
  await page.getByRole('combobox', { name: 'Habit' }).click();
}

async function closePicker(page: Page) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
}

test.describe('Pausing a habit', () => {
  test.use({ viewport: MOBILE_VIEWPORT });

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    page.setViewportSize(MOBILE_VIEWPORT);
    await createUser(page, USER_NAME);
    await page.close();
  });

  test('a paused habit leaves the picker and its two-habit Routine, keeps its Entries editable, and comes back on resume', async ({
    page,
  }) => {
    await switchToUser(page, USER_NAME);
    const { userId, habitId } = await ids(page.request);
    await page.request.post(`${BACKEND_URL}/api/routines`, {
      data: { userId, name: 'Pair to pause', habitDefinitionIds: [habitId('Rowing'), habitId('Writing')] },
    });
    await page.request.post(`${BACKEND_URL}/api/entries`, {
      data: { userId, habitDefinitionId: habitId('Rowing'), date: yesterdayIso(), data: { duration: 20 } },
    });

    // Pause it from Settings; the confirmation says it can be resumed.
    await page.goto('/settings/habits');
    await page.getByRole('button', { name: 'Pause Rowing' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('You can resume it whenever you like');
    await dialog.getByRole('button', { name: 'Pause' }).click();
    const row = page.getByRole('listitem').filter({ hasText: /^Rowing/ });
    await expect(row.getByText('Paused')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume Rowing' })).toBeVisible();

    // The Routine it was in, left with one habit, is gone.
    await expect(page.getByText('Pair to pause')).toHaveCount(0);

    // Out of the log picker.
    await pickerOptions(page);
    await expect(page.getByRole('option', { name: 'Writing' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Rowing' })).toHaveCount(0);
    await closePicker(page);

    // Its existing Entry is still listed and editable in the Journal.
    await page.goto('/journal');
    const entry = page.getByRole('listitem').filter({ hasText: 'Rowing' }).first();
    await entry.getByRole('button', { name: /edit entry/i }).click();
    await page.getByLabel('Duration (min)').fill('25');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Rowing' }).first()).toContainText('25');

    // Metrics sets it apart under Paused.
    await page.goto('/metrics');
    await expect(page.getByRole('grid', { name: 'Rowing heatmap' })).toHaveCount(0);
    await page.getByRole('button', { name: /^Paused/ }).click();
    await expect(page.getByRole('grid', { name: 'Rowing heatmap' })).toBeVisible();

    // Resume: back in the picker and the main Metrics, not in the Routine.
    await page.goto('/settings/habits');
    await page.getByRole('button', { name: 'Resume Rowing' }).click();
    await expect(page.getByRole('button', { name: 'Pause Rowing' })).toBeVisible();
    await expect(page.getByText('Pair to pause')).toHaveCount(0);
    await pickerOptions(page);
    await expect(page.getByRole('option', { name: 'Rowing' })).toBeVisible();
    await closePicker(page);
    await page.goto('/metrics');
    await expect(page.getByRole('grid', { name: 'Rowing heatmap' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Paused/ })).toHaveCount(0);
  });

  test('a Reward on a paused habit stays active, is marked Paused and offers no Log today', async ({
    page,
  }) => {
    await switchToUser(page, USER_NAME);
    const { userId, habitId } = await ids(page.request);
    await page.request.post(`${BACKEND_URL}/api/rewards`, {
      data: {
        userId,
        habitDefinitionId: habitId('Cooking'),
        name: 'Cast iron pan',
        price: 60,
        tariff: 2,
        startDate: localIso(),
      },
    });

    await page.goto('/rewards');
    const card = page.getByRole('listitem').filter({ hasText: 'Cast iron pan' }).first();
    await expect(card.getByRole('button', { name: 'Log today' })).toBeVisible();

    await page.request.post(`${BACKEND_URL}/api/habit-definitions/${habitId('Cooking')}/pause`, {
      data: { userId, today: localIso() },
    });
    await page.goto('/rewards');
    await expect(card.getByText('Paused', { exact: true })).toBeVisible();
    await expect(card).toContainText("Cooking is paused. Paused days don't count for or against the week.");
    await expect(card.getByRole('button', { name: 'Log today' })).toHaveCount(0);

    await page.goto('/');
    const compact = page.getByRole('listitem').filter({ hasText: 'Cast iron pan' }).first();
    await expect(compact.getByText('Paused', { exact: true })).toBeVisible();
    await expect(compact.getByRole('button', { name: 'Log today' })).toHaveCount(0);

    // Resuming restores Log today.
    await page.request.post(`${BACKEND_URL}/api/habit-definitions/${habitId('Cooking')}/resume`, {
      data: { userId, today: localIso() },
    });
    await page.goto('/rewards');
    await expect(card.getByRole('button', { name: 'Log today' })).toBeVisible();
  });
});
