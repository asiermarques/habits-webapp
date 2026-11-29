import { test, expect } from '@playwright/test';
import { BACKEND_URL, MOBILE_VIEWPORT, createUser, switchToUser } from '../helpers';

const USER_NAME = 'Rewards Test User';

test.describe('Rewards', () => {
  test.use({ viewport: MOBILE_VIEWPORT });

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    page.setViewportSize(MOBILE_VIEWPORT);
    await createUser(page, USER_NAME);
    await page.close();
  });

  test('a Reward created in Settings shows on Rewards at 0 of its price', async ({ page }) => {
    await switchToUser(page, USER_NAME);
    await page.goto('/settings/habits');

    await page.getByRole('button', { name: 'Add reward to Running' }).click();
    await page.getByLabel('Name', { exact: true }).fill('New trainers');
    await page.getByLabel('Price').fill('120');
    await page.getByLabel('Per day').fill('3');
    await page.getByRole('button', { name: 'Create reward' }).click();

    await expect(page.getByText('New trainers').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add reward to Running' })).toHaveCount(0);

    await page.goto('/rewards');
    await expect(page.getByRole('progressbar', { name: 'New trainers' })).toHaveAttribute('aria-valuetext', '0 of 120 EUR');
  });

  test('a Negative Habit cannot carry a Reward', async ({ page }) => {
    await switchToUser(page, USER_NAME);
    await page.goto('/settings/habits');

    await expect(page.getByRole('button', { name: 'Add reward to Reading' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add reward to Fast food consuming' })).toHaveCount(0);
  });

  test.describe('Editing from Rewards', () => {
    const HOME_EDITOR = 'Home Reward Editor';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, HOME_EDITOR);
      await page.close();
    });

    test('a Reward can be edited from its card on Rewards', async ({ page }) => {
      await switchToUser(page, HOME_EDITOR);
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'Add reward to Running' }).click();
      await page.getByLabel('Name', { exact: true }).fill('Trail shoes');
      await page.getByLabel('Price').fill('140');
      await page.getByLabel('Per day').fill('3');
      await page.getByRole('button', { name: 'Create reward' }).click();
      await expect(page.getByRole('button', { name: 'Edit reward for Running' })).toBeVisible();

      await page.goto('/rewards');
      await expect(page.getByRole('progressbar', { name: 'Trail shoes' })).toHaveAttribute('aria-valuetext', '0 of 140 EUR');

      await page.getByRole('button', { name: 'Edit reward Trail shoes' }).click();
      await page.getByLabel('Name', { exact: true }).fill('Trail running shoes');
      await page.getByLabel('Price').fill('160');
      await page.getByRole('button', { name: 'Save reward' }).click();

      await expect(page.getByRole('progressbar', { name: 'Trail running shoes' })).toHaveAttribute('aria-valuetext', '0 of 160 EUR');
    });
  });

  test.describe('Pot', () => {
    const POT_USER = 'Pot Test User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, POT_USER);
      await page.close();
    });

    test('an Earning Week that has settled shows up in the Pot on Rewards', async ({ page }) => {
      await switchToUser(page, POT_USER);

      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === POT_USER)!.id;
      const habits = (await (
        await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
      ).json()) as { id: number; name: string }[];
      const running = habits.find((h) => h.name === 'Running')!;

      // The Monday two weeks ago: its week has certainly settled by today.
      const monday = new Date();
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 14);
      const day = (offset: number) => {
        const d = new Date(monday);
        d.setDate(d.getDate() + offset);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };

      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { userId, habitDefinitionId: running.id, name: 'Marathon shoes', price: 120, tariff: 3, startDate: day(0) },
      });
      for (let i = 0; i < 5; i++) {
        await page.request.post(`${BACKEND_URL}/api/entries`, {
          data: {
            userId,
            habitDefinitionId: running.id,
            date: day(i),
            recordedOn: day(i),
            data: { duration: 30 },
          },
        });
      }

      await page.goto('/rewards');
      await expect(page.getByRole('progressbar', { name: 'Marathon shoes' })).toHaveAttribute('aria-valuetext', '15 of 120 EUR');
      await expect(page.getByText(/settle on Monday/i)).toBeVisible();
    });
  });

  test.describe('Achievement', () => {
    const ACHIEVER = 'Achiever Test User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, ACHIEVER);
      await page.close();
    });

    test('a Reward whose Pot reaches the price leaves the active Rewards, enters the history and frees the habit', async ({
      page,
    }) => {
      await switchToUser(page, ACHIEVER);

      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === ACHIEVER)!.id;
      const habits = (await (
        await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
      ).json()) as { id: number; name: string }[];
      const running = habits.find((h) => h.name === 'Running')!;

      const monday = new Date();
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 14);
      const day = (offset: number) => {
        const d = new Date(monday);
        d.setDate(d.getDate() + offset);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };

      // Price 10 with Tariff 3 over 5 Complete Days (15) is reached by the first settled week.
      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { userId, habitDefinitionId: running.id, name: 'Cheap treat', price: 10, tariff: 3, startDate: day(0) },
      });
      for (let i = 0; i < 5; i++) {
        await page.request.post(`${BACKEND_URL}/api/entries`, {
          data: { userId, habitDefinitionId: running.id, date: day(i), recordedOn: day(i), data: { duration: 30 } },
        });
      }

      // Rewards sees the Pot capped at the price and asks the server to record the
      // achievement; once it has, the Reward leaves the active block.
      const settled = page.waitForResponse(
        (res) => res.url().includes('/api/rewards/settle') && res.request().method() === 'POST',
      );
      await page.goto('/rewards');
      expect((await settled).ok()).toBe(true);
      await expect(page.getByRole('progressbar', { name: 'Cheap treat' })).toHaveCount(0);

      // It now sits in the history, on the same page.
      const history = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Reward history' }) });
      await expect(history).toBeVisible();
      await expect(history.getByText('Cheap treat')).toBeVisible();
      await expect(history.getByText('10 EUR', { exact: true })).toBeVisible();
      // The week that reached the price asks only for what was left of it.
      await expect(history.getByText('Pending to move: 10 EUR')).toBeVisible();

      await page.goto('/settings/habits');
      await expect(page.getByRole('button', { name: 'Add reward to Running' })).toBeVisible();
    });
  });

  test.describe('Edit and abandon', () => {
    const EDITOR = 'Reward Editor Test User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, EDITOR);
      await page.close();
    });

    test('a Reward can be edited, then abandoned into the history, freeing the habit', async ({ page }) => {
      await switchToUser(page, EDITOR);
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'Add reward to Running' }).click();
      await page.getByLabel('Name', { exact: true }).fill('Weekend away');
      await page.getByLabel('Price').fill('300');
      await page.getByLabel('Per day').fill('4');
      await page.getByRole('button', { name: 'Create reward' }).click();
      await expect(page.getByRole('button', { name: 'Edit reward Weekend away' })).toBeVisible();

      // Edit the price.
      await page.getByRole('button', { name: 'Edit reward Weekend away' }).click();
      await page.getByLabel('Price').fill('250');
      await page.getByRole('button', { name: 'Save reward' }).click();
      await expect(page.getByRole('button', { name: 'Edit reward Weekend away' })).toContainText('250 EUR');

      // Abandon it, with confirmation.
      await page.getByRole('button', { name: 'Edit reward Weekend away' }).click();
      await page.getByRole('button', { name: 'Abandon reward' }).click();
      await page.getByRole('button', { name: 'Yes, abandon' }).click();

      await expect(page.getByRole('button', { name: 'Add reward to Running' })).toBeVisible();

      // It leaves the active Rewards for the history.
      await page.goto('/rewards');
      await expect(page.getByRole('heading', { name: 'Reward history' })).toBeVisible();
      await expect(page.getByText('Abandoned')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Edit reward Weekend away' })).toHaveCount(0);
    });
  });

  test.describe('When the habit can no longer carry the Reward', () => {
    const OWNER = 'Reward Habit Change User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, OWNER);
      await page.close();
    });

    async function createHabitWithReward(
      page: import('@playwright/test').Page,
      habitName: string,
      rewardName: string,
    ) {
      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === OWNER)!.id;
      const habit = (await (
        await page.request.post(`${BACKEND_URL}/api/habit-definitions`, {
          data: { userId, name: habitName, type: 'custom', positive: true },
        })
      ).json()) as { id: number };
      const today = new Date();
      const startDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { userId, habitDefinitionId: habit.id, name: rewardName, price: 90, tariff: 2, startDate },
      });
    }

    test('switching a Custom habit to negative abandons its Reward', async ({ page }) => {
      await switchToUser(page, OWNER);
      await createHabitWithReward(page, 'Meditate', 'Retreat');
      await page.goto('/settings/habits');
      await expect(page.getByRole('button', { name: 'Edit reward Retreat' })).toBeVisible();

      await page.getByRole('button', { name: 'Edit Meditate', exact: true }).click();
      await page.getByRole('switch', { name: 'Positive habit' }).click();
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page.getByRole('button', { name: 'Edit reward Retreat' })).toHaveCount(0);

      await page.goto('/rewards');
      await expect(page.getByRole('heading', { name: 'Reward history' })).toBeVisible();
      await expect(page.getByText('Abandoned · Meditate')).toBeVisible();
    });

    test('deleting a habit abandons its Reward, which stays in the history', async ({ page }) => {
      await switchToUser(page, OWNER);
      await createHabitWithReward(page, 'Journaling', 'New notebook');
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'Delete Journaling' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('button', { name: 'Delete Journaling' })).toHaveCount(0);

      await page.goto('/rewards');
      await expect(page.getByText('Abandoned · Journaling')).toBeVisible();
      await expect(page.getByText('New notebook')).toBeVisible();
    });
  });

  test.describe('Offline', () => {
    const OFFLINE_USER = 'Reward Offline Test User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, OFFLINE_USER);
      await page.close();
    });

    test('an Entry logged offline marks the Reward figure as pending until it syncs', async ({ page }) => {
      await switchToUser(page, OFFLINE_USER);

      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === OFFLINE_USER)!.id;
      const habits = (await (
        await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
      ).json()) as { id: number; name: string }[];
      const running = habits.find((h) => h.name === 'Running')!;
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { userId, habitDefinitionId: running.id, name: 'Offline reward', price: 90, tariff: 2, startDate: today },
      });

      await page.goto('/rewards');
      await expect(page.getByRole('progressbar', { name: 'Offline reward' })).toHaveAttribute('aria-valuetext', '0 of 90 EUR');
      await expect(page.getByText('Includes changes not synced yet')).toHaveCount(0);

      await page.context().setOffline(true);
      await page.getByRole('button', { name: 'Log entry' }).click();
      await page.getByRole('combobox', { name: 'Habit' }).click();
      await page.getByRole('option', { name: 'Running' }).click();
      await page.getByLabel('Duration (min)').fill('15');
      await page.getByRole('button', { name: 'Log entry' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      // The week has not settled, so the figure itself is unchanged, but it is
      // no longer presented as confirmed while the change is queued.
      await expect(page.getByText('Includes changes not synced yet')).toBeVisible();

      await page.context().setOffline(false);
      await expect(page.getByRole('status')).not.toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Includes changes not synced yet')).toHaveCount(0);
      await expect(page.getByRole('progressbar', { name: 'Offline reward' })).toHaveAttribute('aria-valuetext', '0 of 90 EUR');
    });
  });

  test.describe('Weekly transfer prompts', () => {
    const MOVER = 'Reward Mover Test User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, MOVER);
      await page.close();
    });

    test('settled Earning Weeks add up to pending to move, which survives abandoning', async ({ page }) => {
      await switchToUser(page, MOVER);

      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === MOVER)!.id;
      const habits = (await (
        await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
      ).json()) as { id: number; name: string }[];
      const running = habits.find((h) => h.name === 'Running')!;

      // Two settled weeks, three weeks ago: 5 Complete Days (15) and 4 (12).
      const monday = new Date();
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 21);
      const day = (offset: number) => {
        const d = new Date(monday);
        d.setDate(d.getDate() + offset);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { userId, habitDefinitionId: running.id, name: 'Long trip', price: 500, tariff: 3, startDate: day(0) },
      });
      for (const offset of [0, 1, 2, 3, 4, 7, 8, 9, 10]) {
        await page.request.post(`${BACKEND_URL}/api/entries`, {
          data: { userId, habitDefinitionId: running.id, date: day(offset), recordedOn: day(offset), data: { duration: 30 } },
        });
      }

      await page.goto('/rewards');
      await expect(page.getByRole('progressbar', { name: 'Long trip' })).toHaveAttribute('aria-valuetext', '27 of 500 EUR');
      await expect(page.getByText('Pending to move: 27 EUR')).toBeVisible();

      // Abandoning does not cancel what is still to be moved.
      await page.goto('/settings/habits');
      await page.getByRole('button', { name: 'Edit reward Long trip' }).click();
      await page.getByRole('button', { name: 'Abandon reward' }).click();
      await page.getByRole('button', { name: 'Yes, abandon' }).click();
      await expect(page.getByRole('button', { name: 'Edit reward Long trip' })).toHaveCount(0);

      await page.goto('/rewards');
      await expect(page.getByText('Abandoned · Running')).toBeVisible();
      await expect(page.getByText('Pending to move: 27 EUR')).toBeVisible();
      await expect(page.getByRole('progressbar', { name: 'Long trip' })).toHaveCount(0);
    });
  });

  test.describe('Marking transfers', () => {
    const MARKER = 'Reward Transfer Marker User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, MARKER);
      await page.close();
    });

    test('marking a prompt lowers pending to move and leaves the Pot alone', async ({ page }) => {
      await switchToUser(page, MARKER);

      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === MARKER)!.id;
      const habits = (await (
        await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
      ).json()) as { id: number; name: string }[];
      const running = habits.find((h) => h.name === 'Running')!;

      const monday = new Date();
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 21);
      const day = (offset: number) => {
        const d = new Date(monday);
        d.setDate(d.getDate() + offset);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { userId, habitDefinitionId: running.id, name: 'Piano', price: 500, tariff: 3, startDate: day(0) },
      });
      for (const offset of [0, 1, 2, 3, 4, 7, 8, 9, 10]) {
        await page.request.post(`${BACKEND_URL}/api/entries`, {
          data: { userId, habitDefinitionId: running.id, date: day(offset), recordedOn: day(offset), data: { duration: 30 } },
        });
      }

      await page.goto('/rewards');
      await expect(page.getByText('Pending to move: 27 EUR')).toBeVisible();

      // Mark the oldest prompt (15): only its full amount can be marked.
      await page.getByRole('button', { name: /Mark as transferred, week of/ }).first().click();

      await expect(page.getByText('Pending to move: 12 EUR')).toBeVisible();
      await expect(page.getByText('Transferred: 15 EUR')).toBeVisible();
      await expect(page.getByRole('progressbar', { name: 'Piano' })).toHaveAttribute('aria-valuetext', '27 of 500 EUR');
      await expect(page.getByRole('button', { name: /Mark as transferred, week of/ })).toHaveCount(1);

      // Marked prompts survive a reload.
      await page.reload();
      await expect(page.getByText('Transferred: 15 EUR')).toBeVisible();
    });
  });

  test.describe('Correcting the log after transferring', () => {
    const FLOOR = 'Reward Floor Test User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, FLOOR);
      await page.close();
    });

    test('deleting Entries never takes the Pot below what was already transferred', async ({ page }) => {
      await switchToUser(page, FLOOR);

      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === FLOOR)!.id;
      const habits = (await (
        await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
      ).json()) as { id: number; name: string }[];
      const running = habits.find((h) => h.name === 'Running')!;

      const monday = new Date();
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 21);
      const day = (offset: number) => {
        const d = new Date(monday);
        d.setDate(d.getDate() + offset);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { userId, habitDefinitionId: running.id, name: 'Drum kit', price: 500, tariff: 3, startDate: day(0) },
      });
      // Week one: 5 Complete Days (15). Week two: 5 Complete Days (15).
      const entryIds: number[] = [];
      for (const offset of [0, 1, 2, 3, 4, 7, 8, 9, 10, 11]) {
        const res = await page.request.post(`${BACKEND_URL}/api/entries`, {
          data: { userId, habitDefinitionId: running.id, date: day(offset), recordedOn: day(offset), data: { duration: 30 } },
        });
        entryIds.push(((await res.json()) as { id: number }).id);
      }

      await page.goto('/rewards');
      await expect(page.getByRole('progressbar', { name: 'Drum kit' })).toHaveAttribute('aria-valuetext', '30 of 500 EUR');
      // Move the first week's 15.
      await page.getByRole('button', { name: /Mark as transferred, week of/ }).first().click();
      await expect(page.getByText('Transferred: 15 EUR')).toBeVisible();

      // Correct the log: delete every Entry. The 15 really left, so it stays.
      for (const id of entryIds) await page.request.delete(`${BACKEND_URL}/api/entries/${id}`);
      await page.reload();

      await expect(page.getByRole('progressbar', { name: 'Drum kit' })).toHaveAttribute('aria-valuetext', '15 of 500 EUR');
      await expect(page.getByText('Transferred: 15 EUR')).toBeVisible();
      await expect(page.getByText(/Pending to move/)).toHaveCount(0);
    });
  });

  test.describe('Continuous Reward', () => {
    const CONTINUOUS = 'Continuous Reward Test User';

    test.beforeAll(async ({ browser }) => {
      const page = await browser.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);
      await createUser(page, CONTINUOUS);
      await page.close();
    });

    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    async function ids(page: import('@playwright/test').Page) {
      const users = (await (await page.request.get(`${BACKEND_URL}/api/users`)).json()) as {
        id: number;
        name: string;
      }[];
      const userId = users.find((u) => u.name === CONTINUOUS)!.id;
      const habits = (await (
        await page.request.get(`${BACKEND_URL}/api/habit-definitions?userId=${userId}`)
      ).json()) as { id: number; name: string }[];
      return { userId, running: habits.find((h) => h.name === 'Running')! };
    }

    test('earns each settled week with no price, can be marked, given a price, and abandoned', async ({ page }) => {
      await switchToUser(page, CONTINUOUS);
      await page.goto('/settings/habits');

      // Create it with only the saving per session.
      await page.getByRole('button', { name: 'Add reward to Running' }).click();
      await page.getByRole('radio', { name: 'Continuous reward' }).check();
      await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
      await page.getByLabel('Per day').fill('3');
      await page.getByRole('button', { name: 'Create reward' }).click();
      await expect(page.getByRole('button', { name: 'Edit reward Continuous reward' })).toContainText('3 EUR');

      await page.goto('/rewards');
      await expect(page.getByText('Continuous reward', { exact: true })).toBeVisible();
      await expect(page.getByText('Last week: 0 EUR')).toBeVisible();

      // Backdate it: abandon, then re-create with an earlier start so weeks settle.
      const { userId, running } = await ids(page);
      const rewards = (await (await page.request.get(`${BACKEND_URL}/api/rewards?userId=${userId}`)).json()) as {
        id: number;
      }[];
      await page.request.post(`${BACKEND_URL}/api/rewards/${rewards[0].id}/abandon`, {
        data: { userId, today: iso(new Date()) },
      });
      const monday = new Date();
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 14);
      const day = (offset: number) => {
        const d = new Date(monday);
        d.setDate(d.getDate() + offset);
        return iso(d);
      };
      await page.request.post(`${BACKEND_URL}/api/rewards`, {
        data: { kind: 'continuous', userId, habitDefinitionId: running.id, tariff: 3, startDate: day(0) },
      });
      for (const offset of [0, 1, 2, 3, 4, 7, 8, 9, 10]) {
        await page.request.post(`${BACKEND_URL}/api/entries`, {
          data: { userId, habitDefinitionId: running.id, date: day(offset), recordedOn: day(offset), data: { duration: 30 } },
        });
      }

      // Two settled weeks (15 and 12): last week earned 12, nothing capped, 27 to move.
      await page.goto('/rewards');
      await expect(page.getByText('Last week: 12 EUR')).toBeVisible();
      await expect(page.getByText('Pending to move: 27 EUR')).toBeVisible();
      await expect(page.getByText(/ of \d+ EUR/)).toHaveCount(0);

      // Marking the 15 leaves 12 to move.
      await page.getByRole('button', { name: /Mark as transferred, week of/ }).first().click();
      await expect(page.getByText('Pending to move: 12 EUR')).toBeVisible();

      // Giving it a name and a price at or below what it earned achieves it.
      await page.goto('/settings/habits');
      await page.getByRole('button', { name: 'Edit reward Continuous reward' }).click();
      await page.getByRole('button', { name: 'Give it a name and price' }).click();
      await page.getByLabel('Name', { exact: true }).fill('Trainers');
      await page.getByLabel('Price').fill('20');
      await page.getByRole('button', { name: 'Save reward' }).click();
      await expect(page.getByRole('button', { name: 'Add reward to Running' })).toBeVisible();

      await page.goto('/rewards');
      const history = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Reward history' }) });
      await expect(history.getByText('Achieved · Running')).toBeVisible();
      await expect(history.getByText('20 EUR', { exact: true })).toBeVisible();
    });

    test('a Priced Reward switches to a Continuous Reward after a confirmation that says what is lost', async ({
      page,
    }) => {
      await switchToUser(page, CONTINUOUS);
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'Add reward to Running' }).click();
      await page.getByLabel('Name', { exact: true }).fill('Weekend away');
      await page.getByLabel('Price').fill('300');
      await page.getByLabel('Per day').fill('4');
      await page.getByRole('button', { name: 'Create reward' }).click();

      await page.getByRole('button', { name: 'Edit reward Weekend away' }).click();
      await page.getByRole('button', { name: 'Switch to a continuous reward' }).click();
      await expect(page.getByText(/starts from zero today/)).toBeVisible();
      await expect(page.getByText(/count for neither/)).toBeVisible();

      // Cancelling keeps the Priced Reward: its edit dialog is still there, unchanged.
      await page.getByRole('button', { name: 'Keep my reward' }).click();
      await expect(page.getByLabel('Price')).toHaveValue('300');

      await page.getByRole('button', { name: 'Switch to a continuous reward' }).click();
      await page.getByLabel('Per day for the new reward').fill('2');
      await page.getByRole('button', { name: 'Yes, switch' }).click();

      await expect(page.getByRole('button', { name: 'Edit reward Continuous reward' })).toContainText('2 EUR');

      await page.goto('/rewards');
      await expect(page.getByText('Abandoned · Running').first()).toBeVisible();
    });
  });
});
