import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActiveReward, HabitDefinition, Routine } from '@habitsapp/shared';
import { todayIso } from '@/entries/date';
import { RoutinesSection } from '../RoutinesSection';
import { apiFetch } from '@/lib/api';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const habit = (id: number, name: string, positive = true): HabitDefinition => ({
  id,
  userId: 1,
  name,
  type: 'custom',
  positive,
  color: '#3b82f6',
  createdAt: '',
  hasEntries: false, entryCount: 0, archived: false, paused: false,
});

const habits = [
  habit(1, 'Meditate'),
  habit(2, 'Stretch'),
  habit(3, 'Journal'),
  habit(4, 'Fast food', false),
];

const morning: Routine = {
  id: 10,
  userId: 1,
  name: 'Morning',
  habitDefinitionIds: [1, 2, 3],
  createdAt: '',
};

const morningReward: ActiveReward = {
  id: 7,
  userId: 1,
  habitDefinitionId: null,
  routineId: 10,
  kind: 'priced',
  name: 'Spa day',
  price: 100,
  tariff: 2,
  status: 'active',
  startDate: '2026-11-23',
  pot: 0,
  earningDates: [],
  previousTariffs: [],
    pauses: [],
  prompts: [],
  routine: { id: 10, name: 'Morning', habitDefinitionIds: [1, 2, 3], previousMembers: [] },
  createdAt: '',
};

function mockApi(routines: Routine[], rewards: ActiveReward[] = [], habitList = habits) {
  apiFetchMock.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path.startsWith('/habit-definitions')) return habitList;
    if (path.startsWith('/routines') && (init?.method ?? 'GET') === 'GET') return routines;
    if (path.startsWith('/routines')) return morning;
    if (path.startsWith('/rewards')) return rewards;
    if (path === '/settings') return { currency: 'EUR', locale: 'en' };
    return {};
  });
}

describe('RoutinesSection', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });

  it('lists each Routine with the names of its habits', async () => {
    mockApi([morning]);

    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    const row = (await screen.findByText('Morning')).closest('li')!;
    expect(row).toHaveTextContent('Meditate');
    expect(row).toHaveTextContent('Stretch');
    expect(row).toHaveTextContent('Journal');
  });

  it('creates a Routine from the chosen Positive Habits only', async () => {
    mockApi([]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: /new routine/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('checkbox', { name: 'Fast food' })).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/name/i), 'Morning');
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Meditate' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Stretch' }));
    await user.click(within(dialog).getByRole('button', { name: /add routine/i }));

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/routines', {
        method: 'POST',
        body: { userId: 1, name: 'Morning', habitDefinitionIds: [1, 2] },
      }),
    );
  });

  it('does not offer a Paused Habit in the Routine form', async () => {
    mockApi([], [], [...habits, { ...habit(5, 'Running'), paused: true }]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: /new routine/i }));
    const dialog = await screen.findByRole('dialog');

    expect(await within(dialog).findByRole('checkbox', { name: 'Meditate' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox', { name: 'Running' })).not.toBeInTheDocument();
  });

  it('keeps the submit disabled until two habits are chosen', async () => {
    mockApi([]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: /new routine/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/name/i), 'Solo');
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Meditate' }));

    expect(within(dialog).getByRole('button', { name: /add routine/i })).toBeDisabled();
  });

  it('edits a Routine: removes a habit and renames it', async () => {
    mockApi([morning]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: /edit morning/i }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText(/name/i);
    await user.clear(name);
    await user.type(name, 'Early');
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Journal' }));
    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/routines/10', {
        method: 'PUT',
        body: { userId: 1, name: 'Early', habitDefinitionIds: [1, 2], today: todayIso() },
      }),
    );
  });

  it('deletes a Routine only after confirmation', async () => {
    mockApi([morning]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: /delete morning/i }));
    expect(apiFetchMock).not.toHaveBeenCalledWith('/routines/10?userId=1', { method: 'DELETE' });
    await user.click(await screen.findByRole('button', { name: /^delete$/i }));

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/routines/10?userId=1', { method: 'DELETE' }),
    );
  });

  it('creates a Reward on the Routine, not on a habit', async () => {
    mockApi([morning]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: 'Add reward to Morning' }));
    await user.type(screen.getByLabelText('Name'), 'Spa day');
    await user.type(screen.getByLabelText('Price'), '100');
    await user.type(screen.getByLabelText('Per day'), '2');
    await user.click(screen.getByRole('button', { name: 'Create reward' }));

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/rewards', {
        method: 'POST',
        body: {
          kind: 'priced',
          userId: 1,
          routineId: 10,
          name: 'Spa day',
          price: 100,
          tariff: 2,
          startDate: todayIso(),
        },
      }),
    );
  });

  it('shows the Routine Reward on its row and opens the same Edit Reward dialog', async () => {
    mockApi([morning], [morningReward]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    const row = (await screen.findByText('Morning')).closest('li')!;
    expect(await within(row).findByText('Spa day')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Add reward to Morning' })).not.toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Edit reward for Morning' }));

    expect(await screen.findByLabelText('Price')).toHaveValue(100);
  });

  it("warns that deleting a rewarded Routine abandons its Reward", async () => {
    mockApi([morning], [morningReward]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RoutinesSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: /delete morning/i }));

    expect(await screen.findByText(/its reward will be abandoned/i)).toBeInTheDocument();
  });
});
