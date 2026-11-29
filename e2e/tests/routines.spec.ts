import { test, expect } from '@playwright/test';
import { BACKEND_URL, MOBILE_VIEWPORT, createUser, switchToUser } from '../helpers';

const USER_NAME = 'Routines Test User';

function localIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function logToday(
  request: import('@playwright/test').APIRequestContext,
  userName: string,
  habitName: string,
) {
  const users = (await (await request.get(`${BACKEND_URL}/api/users`)).json()) as {
    id: number;
    name: string;
  }[];
  const userId = users.find((u) => u.name === userName)!.id;
  const habits = (await (
    await request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
  ).json()) as { id: number; name: string }[];
  const habit = habits.find((h) => h.name === habitName)!;
  await request.post(`${BACKEND_URL}/api/entries`, {
    data: { userId, habitDefinitionId: habit.id, date: localIso(), recordedOn: localIso(), data: { number: 1 } },
  });
}

test.describe('Routines', () => {
  test.use({ viewport: MOBILE_VIEWPORT });

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    page.setViewportSize(MOBILE_VIEWPORT);
    await createUser(page, USER_NAME);
    await page.close();
  });

  test('a Routine created in Settings shows on Home and completes as its habits are logged', async ({
    page,
  }) => {
    await switchToUser(page, USER_NAME);
    await page.goto('/settings/habits');

    await page.getByRole('button', { name: 'New routine' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill('Morning');
    await dialog.getByRole('checkbox', { name: 'Reading' }).check();
    await dialog.getByRole('checkbox', { name: 'Cooking' }).check();
    await expect(dialog.getByRole('checkbox', { name: 'Fast food consuming' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Add routine' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Morning' }).first()).toContainText(
      'Reading, Cooking',
    );

    await logToday(page.request, USER_NAME, 'Reading');
    await page.goto('/');
    const card = page.getByRole('listitem').filter({ hasText: 'Morning' }).first();
    await expect(card).toContainText('Not complete today');
    await expect(card.getByRole('listitem').filter({ hasText: 'Cooking' })).toContainText('Missing');

    await logToday(page.request, USER_NAME, 'Cooking');
    await page.goto('/');
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Morning' }).first(),
    ).toContainText('Complete today');
  });

  test('deleting a Routine asks for confirmation and keeps the habits', async ({ page }) => {
    await switchToUser(page, USER_NAME);
    await page.goto('/settings/habits');

    await page.getByRole('button', { name: 'Delete Morning' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Delete Morning' })).toHaveCount(0);
    await expect(page.getByText('Reading').first()).toBeVisible();
  });
});

test.describe('Routine Rewards', () => {
  test.use({ viewport: MOBILE_VIEWPORT });
  const REWARD_USER = 'Routine Rewards Test User';

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    page.setViewportSize(MOBILE_VIEWPORT);
    await createUser(page, REWARD_USER);
    await page.close();
  });

  test('a Reward on a Routine shows on Rewards and logs only the habits still missing today', async ({
    page,
  }) => {
    await switchToUser(page, REWARD_USER);
    const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
      id: number;
      name: string;
    }[];
    const userId = users.find((u) => u.name === REWARD_USER)!.id;
    const habits = (await (
      await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
    ).json()) as { id: number; name: string }[];
    const ids = ['Reading', 'Cooking'].map((n) => habits.find((h) => h.name === n)!.id);
    await page.request.post(`${BACKEND_URL}/api/routines`, {
      data: { userId, name: 'Evening', habitDefinitionIds: ids },
    });

    await page.goto('/settings/habits');
    await page.getByRole('button', { name: 'Add reward to Evening' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Spa day');
    await page.getByLabel('Price').fill('100');
    await page.getByLabel('Per day').fill('2');
    await page.getByRole('button', { name: 'Create reward' }).click();
    await expect(page.getByRole('button', { name: 'Edit reward for Evening' })).toBeVisible();

    await logToday(page.request, REWARD_USER, 'Reading');
    await page.goto('/rewards');
    await expect(page.getByRole('progressbar', { name: 'Spa day' })).toHaveAttribute(
      'aria-valuetext',
      '0 of 100 EUR',
    );
    await page.getByRole('button', { name: 'Log today' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('combobox', { name: 'Habit' })).toHaveText('Cooking');
  });
});
