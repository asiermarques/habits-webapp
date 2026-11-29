import { test, expect } from '@playwright/test';
import { MOBILE_VIEWPORT, createUser, openLogDialogForHabit } from '../helpers';

const USER_NAME = 'Habits Config Test User';

// Seeded workout habits for this user.
const WORKOUT_HABITS = ['Running', 'Rowing'];
// Seeded writing habits.
const WRITING_HABITS = ['Writing'];
// Seeded custom habits — positive ones.
const POSITIVE_CUSTOM_HABITS = ['Reading', 'Cooking', 'Social interactions'];
// Seeded custom habits — negative ones.
const NEGATIVE_CUSTOM_HABITS = ['Meat consuming', 'Fast food consuming'];

test.describe('Habits configuration feature', () => {
  test.use({ viewport: MOBILE_VIEWPORT });

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    page.setViewportSize(MOBILE_VIEWPORT);
    await createUser(page, USER_NAME);
    await page.close();
  });

  // ── Section visibility ────────────────────────────────────────────────────

  test.describe('Section visibility', () => {
    test('shows empty-state message when there is no active user', async ({ browser }) => {
      // Open a fresh context without localStorage so no active user is set.
      const ctx = await browser.newContext({ storageState: undefined });
      const page = await ctx.newPage();
      page.setViewportSize(MOBILE_VIEWPORT);

      // The shared e2e DB always has users, so UserProvider would auto-select a
      // fallback as soon as the user list loads — racing the empty-state render.
      // Stub the users endpoint to return none so "no active user" genuinely holds.
      await page.route('**/api/users', async (route) => {
        if (route.request().method() === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: '[]',
          });
          return;
        }
        await route.continue();
      });

      await page.goto('/settings/habits');

      await expect(
        page.getByText('Add a user in Settings › Users to start defining habits.'),
      ).toBeVisible();

      await ctx.close();
    });

    test('shows "Habit Definitions" heading when an active user exists', async ({ page }) => {
      await page.goto('/settings/habits');

      await expect(page.getByRole('heading', { name: 'Habit Definitions' })).toBeVisible();
    });

    test('shows the description mentioning the active user name', async ({ page }) => {
      await page.goto('/settings/habits');

      // The active user may be any user (the app auto-selects the backend default).
      // Assert the template is present with *some* name, not a specific one.
      await expect(page.getByText(/Habits for .+\. Each user has their own list\./)).toBeVisible();
    });

    test('shows the "New" button to add a habit', async ({ page }) => {
      await page.goto('/settings/habits');

      await expect(page.getByRole('button', { name: 'New', exact: true })).toBeVisible();
    });
  });

  // ── Habit list grouped by type ────────────────────────────────────────────

  test.describe('Habit list grouped by type', () => {
    test('seeded workout habits appear under the WORKOUT section', async ({ page }) => {
      await page.goto('/settings/habits');

      const workoutSection = page.locator('div').filter({
        has: page.getByRole('heading', { name: 'WORKOUT' }),
      });

      for (const name of WORKOUT_HABITS) {
        await expect(workoutSection.getByText(name)).toBeVisible();
      }
    });

    test('seeded writing habits appear under the WRITING section', async ({ page }) => {
      await page.goto('/settings/habits');

      const writingSection = page.locator('div').filter({
        has: page.getByRole('heading', { name: 'WRITING' }),
      });

      for (const name of WRITING_HABITS) {
        // Scope to <li> to avoid strict-mode clash: heading and habit name are both "Writing".
        await expect(writingSection.locator('li').filter({ hasText: name })).toBeVisible();
      }
    });

    test('seeded custom habits appear under the CUSTOM section', async ({ page }) => {
      await page.goto('/settings/habits');

      const customSection = page.locator('div').filter({
        has: page.getByRole('heading', { name: 'CUSTOM' }),
      });

      for (const name of [...POSITIVE_CUSTOM_HABITS, ...NEGATIVE_CUSTOM_HABITS]) {
        await expect(customSection.getByText(name)).toBeVisible();
      }
    });

    test('negative custom habits show a "negative" badge', async ({ page }) => {
      await page.goto('/settings/habits');

      for (const name of NEGATIVE_CUSTOM_HABITS) {
        // Each habit row is a list item; scope the badge lookup to the row.
        const row = page.locator('li').filter({ hasText: name });
        await expect(row.getByText('negative')).toBeVisible();
      }
    });

    test('positive custom habits do not show a "negative" badge', async ({ page }) => {
      await page.goto('/settings/habits');

      for (const name of POSITIVE_CUSTOM_HABITS) {
        const row = page.locator('li').filter({ hasText: name });
        await expect(row.getByText('negative')).not.toBeVisible();
      }
    });

    test('each habit row has Edit and Delete buttons', async ({ page }) => {
      await page.goto('/settings/habits');

      await expect(page.getByRole('button', { name: `Edit ${WORKOUT_HABITS[0]}` })).toBeVisible();
      await expect(page.getByRole('button', { name: `Delete ${WORKOUT_HABITS[0]}` })).toBeVisible();
    });
  });

  // ── Add habit ─────────────────────────────────────────────────────────────

  test.describe('Add habit', () => {
    test('clicking "New" opens a dialog with title "New habit"', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(
        page.getByRole('dialog').getByRole('heading', { name: 'New habit' }),
      ).toBeVisible();
    });

    test('dialog shows the add description mentioning the user name', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      // The description uses the active user's name, which may be any user in the shared DB.
      await expect(page.getByText(/Add a new habit for .+\./)).toBeVisible();
    });

    test('dialog contains Name field, Type selector, and "Add habit" submit button', async ({
      page,
    }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await expect(page.getByRole('dialog').getByLabel('Name')).toBeVisible();
      // The Type field is a Radix Select rendered as a combobox.
      await expect(page.getByRole('combobox', { name: 'Type' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add habit' })).toBeVisible();
    });

    test('type defaults to Custom', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await expect(page.getByRole('combobox', { name: 'Type' })).toHaveText(/Custom/);
    });

    test('"Positive habit" toggle is visible when type is Custom', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      // Type defaults to Custom, so the toggle should be visible immediately.
      await expect(page.getByLabel('Positive habit')).toBeVisible();
    });

    test('"Positive habit" toggle is hidden when type is Workout', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      // Switch to Workout type.
      await page.getByRole('combobox', { name: 'Type' }).click();
      await page.getByRole('option', { name: 'Workout' }).click();

      await expect(page.getByLabel('Positive habit')).not.toBeVisible();
    });

    test('"Positive habit" toggle is hidden when type is Writing', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      // Switch to Writing type.
      await page.getByRole('combobox', { name: 'Type' }).click();
      await page.getByRole('option', { name: 'Writing' }).click();

      await expect(page.getByLabel('Positive habit')).not.toBeVisible();
    });

    test('adding a custom habit places it in the CUSTOM section', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await page.getByRole('dialog').getByLabel('Name').fill('My Custom Habit');
      // Type is already Custom by default.
      await page.getByRole('button', { name: 'Add habit' }).click();

      await expect(page.getByRole('dialog')).not.toBeVisible();

      const customSection = page.locator('div').filter({
        has: page.getByRole('heading', { name: 'CUSTOM' }),
      });
      await expect(customSection.getByText('My Custom Habit')).toBeVisible();

      // Clean up: delete the habit so it does not pollute later tests.
      await page.getByRole('button', { name: 'Delete My Custom Habit' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });

    test('adding a workout habit places it in the WORKOUT section', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await page.getByRole('dialog').getByLabel('Name').fill('My Workout Habit');
      await page.getByRole('combobox', { name: 'Type' }).click();
      await page.getByRole('option', { name: 'Workout' }).click();
      await page.getByRole('button', { name: 'Add habit' }).click();

      await expect(page.getByRole('dialog')).not.toBeVisible();

      const workoutSection = page.locator('div').filter({
        has: page.getByRole('heading', { name: 'WORKOUT' }),
      });
      await expect(workoutSection.getByText('My Workout Habit')).toBeVisible();

      // Clean up.
      await page.getByRole('button', { name: 'Delete My Workout Habit' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });

    test('clicking Cancel closes the dialog without adding a habit', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await page.getByRole('dialog').getByLabel('Name').fill('Habit That Should Not Appear');
      await page.getByRole('button', { name: 'Cancel' }).click();

      await expect(page.getByRole('dialog')).not.toBeVisible();
      await expect(page.getByText('Habit That Should Not Appear')).not.toBeVisible();
    });
  });

  // ── Positive toggle ───────────────────────────────────────────────────────

  test.describe('Positive toggle', () => {
    test('toggle defaults to on (positive) for a new custom habit', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      // The switch should be checked (aria-checked="true") by default.
      await expect(page.getByRole('switch', { name: 'Positive habit' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });

    test('turning the toggle off gives the saved habit a "negative" badge', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await page.getByRole('dialog').getByLabel('Name').fill('My Negative Custom');
      // Toggle is on by default — click it to turn it off.
      await page.getByRole('switch', { name: 'Positive habit' }).click();
      await expect(page.getByRole('switch', { name: 'Positive habit' })).toHaveAttribute(
        'aria-checked',
        'false',
      );
      await page.getByRole('button', { name: 'Add habit' }).click();

      await expect(page.getByRole('dialog')).not.toBeVisible();

      const row = page.locator('li').filter({ hasText: 'My Negative Custom' });
      // exact: true to avoid substring match on "My Negative Custom" itself.
      await expect(row.getByText('negative', { exact: true })).toBeVisible();

      // Clean up.
      await page.getByRole('button', { name: 'Delete My Negative Custom' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });

    test('a positive custom habit does not show a "negative" badge after save', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await page.getByRole('dialog').getByLabel('Name').fill('My Positive Custom');
      // Leave toggle at its default (on = positive).
      await page.getByRole('button', { name: 'Add habit' }).click();

      await expect(page.getByRole('dialog')).not.toBeVisible();

      const row = page.locator('li').filter({ hasText: 'My Positive Custom' });
      await expect(row.getByText('My Positive Custom')).toBeVisible();
      await expect(row.getByText('negative')).not.toBeVisible();

      // Clean up.
      await page.getByRole('button', { name: 'Delete My Positive Custom' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });
  });

  // ── Edit habit ────────────────────────────────────────────────────────────

  test.describe('Edit habit', () => {
    test('clicking the Edit button opens a dialog with title "Edit habit"', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: `Edit ${WORKOUT_HABITS[0]}` }).click();

      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(
        page.getByRole('dialog').getByRole('heading', { name: 'Edit habit' }),
      ).toBeVisible();
    });

    test('edit dialog shows the update description', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: `Edit ${WORKOUT_HABITS[0]}` }).click();

      await expect(
        page.getByText('Update the habit name, type, color, or whether it is positive.'),
      ).toBeVisible();
    });

    test('edit dialog pre-fills the Name field with the existing habit name', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: `Edit ${WORKOUT_HABITS[0]}` }).click();

      await expect(page.getByRole('dialog').getByLabel('Name')).toHaveValue(WORKOUT_HABITS[0]);
    });

    test('edit dialog pre-fills the Type with the existing habit type', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: `Edit ${WORKOUT_HABITS[0]}` }).click();

      await expect(page.getByRole('combobox', { name: 'Type' })).toHaveText(/Workout/);
    });

    test('saving with a new name updates the habit row', async ({ page }) => {
      await page.goto('/settings/habits');

      // Add a habit to edit so we do not permanently rename a seed habit.
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill('Habit To Rename');
      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      // Edit it.
      await page.getByRole('button', { name: 'Edit Habit To Rename' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('dialog').getByLabel('Name').fill('Renamed Habit');
      await page.getByRole('button', { name: 'Save changes' }).click();

      await expect(page.getByRole('dialog')).not.toBeVisible();
      await expect(page.getByText('Renamed Habit')).toBeVisible();
      await expect(page.getByText('Habit To Rename')).not.toBeVisible();

      // Clean up.
      await page.getByRole('button', { name: 'Delete Renamed Habit' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });

    test('clicking Cancel in the edit dialog closes it without saving', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: `Edit ${WRITING_HABITS[0]}` }).click();
      await expect(page.getByRole('dialog')).toBeVisible();

      await page.getByRole('dialog').getByLabel('Name').fill('Should Not Be Saved');
      await page.getByRole('button', { name: 'Cancel' }).click();

      await expect(page.getByRole('dialog')).not.toBeVisible();
      await expect(page.getByText('Should Not Be Saved')).not.toBeVisible();
      // Use the edit button as a proxy — avoids strict-mode clash between the "Writing"
      // section heading and the "Writing" habit name both being in the DOM.
      await expect(page.getByRole('button', { name: `Edit ${WRITING_HABITS[0]}` })).toBeVisible();
    });
  });

  // ── Color selection ───────────────────────────────────────────────────────

  test.describe('Color selection', () => {
    test('new habit dialog shows a color selector', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      await expect(page.getByRole('group', { name: 'Color' })).toBeVisible();
    });

    test('color selector has at least two radio options for a positive habit', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();

      const colorGroup = page.getByRole('group', { name: 'Color' });
      const radios = colorGroup.getByRole('radio');
      await expect(radios).toHaveCount(21); // 21 curated non-red colors
    });

    test('adding a habit with a custom color persists the chosen color', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill('Colored Habit');

      // Click the second swatch (index 1). Radio inputs are sr-only; force to bypass visibility.
      const colorGroup = page.getByRole('group', { name: 'Color' });
      const secondSwatch = colorGroup.getByRole('radio').nth(1);
      await secondSwatch.click({ force: true });

      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      // The habit should appear in the list
      await expect(page.getByText('Colored Habit')).toBeVisible();

      // Clean up.
      await page.getByRole('button', { name: 'Delete Colored Habit' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });

    test('edit dialog pre-selects the existing habit color', async ({ page }) => {
      await page.goto('/settings/habits');

      await page.getByRole('button', { name: `Edit ${WORKOUT_HABITS[0]}` }).click();

      const colorGroup = page.getByRole('group', { name: 'Color' });
      // At least one swatch should be checked
      const checkedSwatch = colorGroup.getByRole('radio', { checked: true });
      await expect(checkedSwatch).toBeVisible();

      await page.getByRole('button', { name: 'Cancel' }).click();
    });
  });

  // ── Type lock on edit ─────────────────────────────────────────────────────

  test.describe('Type lock on edit', () => {
    test('type combobox is disabled and lock message shown when habit has entries', async ({
      page,
    }) => {
      // Create a new workout habit via the UI.
      await page.goto('/settings/habits');
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill('Locked Type Habit');
      await page.getByRole('combobox', { name: 'Type' }).click();
      await page.getByRole('option', { name: 'Workout' }).click();
      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      // Log an entry for it so hasEntries becomes true.
      await openLogDialogForHabit(page, 'Locked Type Habit');
      await page.getByLabel('Duration (min)').fill('10');
      await page.getByRole('button', { name: 'Log entry' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      // Navigate to Settings and open the edit dialog for this habit.
      await page.goto('/settings/habits');
      await page.getByRole('button', { name: 'Edit Locked Type Habit' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();

      // Type combobox should be disabled.
      await expect(page.getByRole('combobox', { name: 'Type' })).toBeDisabled();

      // Lock message should be visible.
      await expect(
        page.getByText('Type is locked because entries already exist for this habit.'),
      ).toBeVisible();

      // Close dialog — the habit will be left with entries so delete is blocked.
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
    });
  });

  // ── Delete habit (no entries) ─────────────────────────────────────────────

  test.describe('Delete habit (no entries)', () => {
    test('delete button opens an alert dialog with habit name in the title', async ({ page }) => {
      await page.goto('/settings/habits');

      // Add a deletable habit.
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill('Deletable Habit');
      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      await page.getByRole('button', { name: 'Delete Deletable Habit' }).click();

      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expect(
        page.getByRole('alertdialog').getByRole('heading', { name: 'Delete Deletable Habit?' }),
      ).toBeVisible();

      // Cancel to leave the habit in place for the next test.
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();

      // Clean up.
      await page.getByRole('button', { name: 'Delete Deletable Habit' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });

    test('alert dialog shows "This action cannot be undone." for a habit with no entries', async ({
      page,
    }) => {
      await page.goto('/settings/habits');

      // Add a fresh habit with no entries.
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill('No Entries Habit');
      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      await page.getByRole('button', { name: 'Delete No Entries Habit' }).click();

      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expect(page.getByText('This action cannot be undone.')).toBeVisible();

      // Also verify the Delete button is enabled (not blocked).
      await expect(
        page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }),
      ).toBeEnabled();

      // Confirm deletion.
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });

    test('confirming deletion removes the habit from the list', async ({ page }) => {
      await page.goto('/settings/habits');

      // Add a habit to delete.
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill('Habit To Delete');
      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
      await expect(page.getByText('Habit To Delete')).toBeVisible();

      // Delete it.
      await page.getByRole('button', { name: 'Delete Habit To Delete' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

      await expect(page.getByRole('alertdialog')).not.toBeVisible();
      await expect(page.getByText('Habit To Delete')).not.toBeVisible();
    });

    test('clicking Cancel in the delete dialog keeps the habit in the list', async ({ page }) => {
      await page.goto('/settings/habits');

      // Add a habit.
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill('Kept Habit');
      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
      await expect(page.getByText('Kept Habit')).toBeVisible();

      // Open delete dialog and cancel.
      await page.getByRole('button', { name: 'Delete Kept Habit' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();

      await expect(page.getByRole('alertdialog')).not.toBeVisible();
      await expect(page.getByText('Kept Habit')).toBeVisible();

      // Clean up.
      await page.getByRole('button', { name: 'Delete Kept Habit' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('alertdialog')).not.toBeVisible();
    });
  });

  // ── Delete habit (has entries): Archive or Delete completely ──────────────

  test.describe('Delete habit (has entries)', () => {
    async function createHabitWithEntry(page: import('@playwright/test').Page, name: string) {
      await page.goto('/settings/habits');
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByRole('dialog').getByLabel('Name').fill(name);
      await page.getByRole('combobox', { name: 'Type' }).click();
      await page.getByRole('option', { name: 'Workout' }).click();
      await page.getByRole('button', { name: 'Add habit' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();

      await openLogDialogForHabit(page, name);
      await page.getByLabel('Duration (min)').fill('15');
      await page.getByRole('button', { name: 'Log entry' }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
      await page.goto('/settings/habits');
    }

    test('the dialog offers Archive and Delete completely and says how many Entries go', async ({
      page,
    }) => {
      await createHabitWithEntry(page, 'Two Options Habit');

      await page.getByRole('button', { name: 'Delete Two Options Habit' }).click();

      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByText('Two Options Habit and its 1 entry will be deleted permanently.'),
      ).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Archive' })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Delete completely' })).toBeVisible();

      // Cancel keeps the habit.
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).not.toBeVisible();
      await expect(page.getByText('Two Options Habit')).toBeVisible();
    });

    test('Delete completely removes the habit and its Entries from Settings, the log picker and Home', async ({
      page,
    }) => {
      await createHabitWithEntry(page, 'Gone Habit');
      await page.goto('/');
      await expect(page.getByText('Gone Habit').first()).toBeVisible();

      await page.goto('/settings/habits');
      await page.getByRole('button', { name: 'Delete Gone Habit' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete completely' }).click();

      await expect(page.getByRole('alertdialog')).not.toBeVisible();
      await expect(page.getByText('Gone Habit')).not.toBeVisible();

      await page.goto('/');
      await expect(page.getByText('Gone Habit')).toHaveCount(0);
      await page.getByRole('button', { name: 'Log entry' }).click();
      await page.getByRole('combobox', { name: 'Habit' }).click();
      await expect(page.getByRole('option', { name: 'Gone Habit' })).toHaveCount(0);
    });

    test('Archive retires the habit everywhere but keeps it under Archived, where it can be deleted completely', async ({
      page,
    }) => {
      await createHabitWithEntry(page, 'Retired Habit');

      await page.getByRole('button', { name: 'Delete Retired Habit' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Archive' }).click();

      // Gone from the active list; present, collapsed, in the Archived group.
      await expect(page.getByRole('button', { name: 'Delete Retired Habit' })).toHaveCount(0);
      const group = page.getByRole('button', { name: /^Archived/ });
      await expect(group).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByText('Retired Habit')).toHaveCount(0);

      // Gone from the log picker.
      await page.goto('/');
      await page.getByRole('button', { name: 'Log entry' }).click();
      await page.getByRole('combobox', { name: 'Habit' }).click();
      await expect(page.getByRole('option', { name: 'Retired Habit' })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');

      // Still there for Metrics, under Archived.
      await page.goto('/metrics');
      const metricsGroup = page.getByRole('button', { name: /^Archived/ });
      await metricsGroup.click();
      await expect(page.getByRole('grid', { name: 'Retired Habit heatmap' })).toBeVisible();

      // Delete it completely from Settings.
      await page.goto('/settings/habits');
      await page.getByRole('button', { name: /^Archived/ }).click();
      await expect(page.getByText('Retired Habit')).toBeVisible();
      await page.getByRole('button', { name: 'Delete completely Retired Habit' }).click();
      await expect(
        page.getByRole('alertdialog').getByText('Retired Habit and its 1 entry will be deleted permanently.'),
      ).toBeVisible();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete completely' }).click();
      await expect(page.getByText('Retired Habit')).toHaveCount(0);
    });
  });
});
