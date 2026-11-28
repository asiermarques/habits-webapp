import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActiveReward, HabitDefinition } from '@habitsapp/shared';
import { HabitsSection } from '../HabitsSection';
import { apiFetch } from '@/lib/api';
import { todayIso } from '@/entries/date';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const habit = (overrides: Partial<HabitDefinition>): HabitDefinition => ({
  id: 1,
  userId: 1,
  name: 'Running',
  type: 'workout',
  positive: true,
  color: '#3b82f6',
  createdAt: '',
  hasEntries: false,
  ...overrides,
});

const activeReward: ActiveReward = {
  id: 7,
  userId: 1,
  habitDefinitionId: 2,
  name: 'New book',
  price: 25,
  tariff: 1,
  status: 'active',
  startDate: '2026-11-26',
  pot: 0,
  earningDates: [],
  previousTariffs: [],
  prompts: [],
  createdAt: '2026-11-26 10:00:00',
};

function mockApi(habits: HabitDefinition[], rewards: ActiveReward[] = []) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path.startsWith('/habit-definitions')) return habits;
    if (path.startsWith('/rewards')) return rewards;
    return {};
  });
}

describe('HabitsSection rewards', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });

  it('creates a Reward on a positive habit with the User’s local day as start date', async () => {
    mockApi([habit({ id: 1, name: 'Running' })]);
    const user = userEvent.setup();

    render(
      <TestProviders>
        <HabitsSection />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: 'Add reward to Running' }));
    await user.type(screen.getByLabelText('Name'), 'New trainers');
    await user.type(screen.getByLabelText('Price'), '120');
    await user.type(screen.getByLabelText('Per day'), '3');
    await user.click(screen.getByRole('button', { name: 'Create reward' }));

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/rewards', {
        method: 'POST',
        body: {
          userId: 1,
          habitDefinitionId: 1,
          name: 'New trainers',
          price: 120,
          tariff: 3,
          startDate: todayIso(),
        },
      }),
    );
  });

  it('offers no Reward on a Negative Habit', async () => {
    mockApi([habit({ id: 3, name: 'Fast food', type: 'custom', positive: false })]);

    render(
      <TestProviders>
        <HabitsSection />
      </TestProviders>,
    );

    await vi.waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(expect.stringContaining('/rewards?userId=1&today=')));
    expect(screen.queryByRole('button', { name: /add reward/i })).not.toBeInTheDocument();
    expect(await screen.findByText('Fast food')).toBeInTheDocument();
  });

  it('shows the active Reward instead of an add button for a habit that has one', async () => {
    mockApi([habit({ id: 2, name: 'Reading', type: 'custom' })], [activeReward]);

    render(
      <TestProviders>
        <HabitsSection />
      </TestProviders>,
    );

    expect(await screen.findByText('New book')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add reward to Reading' })).not.toBeInTheDocument();
  });

  describe('editing and abandoning', () => {
    it('edits the name, price and Tariff of the active Reward', async () => {
      mockApi([habit({ id: 2, name: 'Reading', type: 'custom' })], [activeReward]);
      const user = userEvent.setup();

      render(
        <TestProviders>
          <HabitsSection />
        </TestProviders>,
      );

      await user.click(await screen.findByRole('button', { name: 'Edit reward New book' }));
      const price = screen.getByLabelText('Price');
      expect(price).toHaveValue(25);
      await user.clear(price);
      await user.type(price, '80');
      await user.click(screen.getByRole('button', { name: 'Save reward' }));

      await vi.waitFor(() =>
        expect(apiFetchMock).toHaveBeenCalledWith('/rewards/7', {
          method: 'PUT',
          body: { userId: 1, today: todayIso(), name: 'New book', price: 80, tariff: 1 },
        }),
      );
    });

    it('does not let the price be saved as zero', async () => {
      mockApi([habit({ id: 2, name: 'Reading', type: 'custom' })], [activeReward]);
      const user = userEvent.setup();

      render(
        <TestProviders>
          <HabitsSection />
        </TestProviders>,
      );

      await user.click(await screen.findByRole('button', { name: 'Edit reward New book' }));
      await user.clear(screen.getByLabelText('Price'));
      await user.type(screen.getByLabelText('Price'), '0');

      expect(screen.getByRole('button', { name: 'Save reward' })).toBeDisabled();
    });

    it('abandons the Reward only after confirmation', async () => {
      mockApi([habit({ id: 2, name: 'Reading', type: 'custom' })], [activeReward]);
      const user = userEvent.setup();

      render(
        <TestProviders>
          <HabitsSection />
        </TestProviders>,
      );

      await user.click(await screen.findByRole('button', { name: 'Edit reward New book' }));
      await user.click(screen.getByRole('button', { name: 'Abandon reward' }));
      expect(apiFetchMock).not.toHaveBeenCalledWith('/rewards/7/abandon', expect.anything());

      await user.click(await screen.findByRole('button', { name: 'Yes, abandon' }));

      await vi.waitFor(() =>
        expect(apiFetchMock).toHaveBeenCalledWith('/rewards/7/abandon', {
          method: 'POST',
          body: { userId: 1, today: todayIso() },
        }),
      );
    });
  });
});
