import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActiveReward } from '@habitsapp/shared';
import { RewardsBlock } from '../RewardsBlock';
import { formatDate } from '@/entries/date';
import { apiFetch } from '@/lib/api';
import {
  addPendingEntryCreate,
  addPendingEntryDelete,
  discardAllPending,
} from '@/entries/offlineStore';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

function reward(overrides: Partial<ActiveReward>): ActiveReward {
  return {
    id: 1,
    userId: 1,
    habitDefinitionId: 1,
    name: 'New trainers',
    price: 120,
    tariff: 3,
    status: 'active',
    startDate: '2026-11-23', // a Monday
    pot: 0,
    earningDates: [],
    previousTariffs: [],
    prompts: [],
    createdAt: '2026-11-26 10:00:00',
    ...overrides,
  };
}

function mockApi(rewards: ActiveReward[]) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path === '/rewards/settle') return { achieved: [] };
    if (path.startsWith('/rewards')) return rewards;
    if (path === '/settings') return { currency: 'EUR', locale: 'en' };
    return {};
  });
}

describe('RewardsBlock', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    // Through the store's own API, so its per-user snapshot cache is invalidated
    // too — clearing localStorage alone would leave a stale snapshot behind.
    discardAllPending();
    localStorage.clear();
    // Thursday 2026-11-26, local time. Only Date is faked so Query's timers stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows each active Reward at 0 of its price in the global Currency', async () => {
    mockApi([reward({ id: 1, name: 'New trainers', price: 120 })]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await screen.findByText('New trainers · 0 of 120 EUR')).toBeInTheDocument();
  });

  it('lists every active Reward when several habits have one', async () => {
    mockApi([
      reward({ id: 1, name: 'New trainers', price: 120 }),
      reward({ id: 2, habitDefinitionId: 2, name: 'New book', price: 25 }),
    ]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await screen.findByText('New trainers · 0 of 120 EUR')).toBeInTheDocument();
    expect(screen.getByText('New book · 0 of 25 EUR')).toBeInTheDocument();
  });

  it('shows the Pot accrued so far as money', async () => {
    mockApi([reward({ name: 'New trainers', price: 120, pot: 15 })]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await screen.findByText('New trainers · 15 of 120 EUR')).toBeInTheDocument();
  });

  it('asks the server for the Pot windowed against the User’s local day', async () => {
    mockApi([reward({})]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/rewards?userId=1&today=2026-11-26'),
    );
  });

  it('says that weeks settle on Monday', async () => {
    mockApi([reward({})]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await screen.findByText(/settle on Monday/i)).toBeInTheDocument();
  });

  it('shows the minimum for the first partial week of a Reward started on a Thursday', async () => {
    mockApi([reward({ startDate: '2026-11-26' })]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await screen.findByText('Minimum this first week: 2')).toBeInTheDocument();
  });

  it('shows no first-week minimum for a Reward started on a Monday', async () => {
    mockApi([reward({ startDate: '2026-11-23' })]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await screen.findByText(/New trainers/);
    expect(screen.queryByText(/Minimum this first week/)).not.toBeInTheDocument();
  });

  it('stops showing the first-week minimum once that week has settled', async () => {
    mockApi([reward({ startDate: '2026-11-19' })]); // Thursday of the previous week

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await screen.findByText(/New trainers/);
    expect(screen.queryByText(/Minimum this first week/)).not.toBeInTheDocument();
  });

  it('asks the server to record the achievement once a Pot has reached its price', async () => {
    mockApi([reward({ price: 120, pot: 120 })]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/rewards/settle', {
        method: 'POST',
        body: { userId: 1, today: '2026-11-26' },
      }),
    );
  });

  it('does not settle while every Pot is still below its price', async () => {
    mockApi([reward({ price: 120, pot: 119 })]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await screen.findByText(/New trainers/);
    expect(apiFetchMock).not.toHaveBeenCalledWith('/rewards/settle', expect.anything());
  });

  describe('with Entries queued offline', () => {
    // Thursday 2026-11-26. The week of Mon 2026-11-16 has settled; the Reward
    // started on that Monday with three earning days so far.
    const threeDays = ['2026-11-16', '2026-11-17', '2026-11-18'];

    it('includes a queued Entry in the Pot and marks the figure as pending', async () => {
      mockApi([reward({ habitDefinitionId: 1, startDate: '2026-11-16', earningDates: threeDays })]);
      addPendingEntryCreate({
        userId: 1,
        habitDefinitionId: 1,
        type: 'workout',
        date: '2026-11-19',
        data: { duration: 30 },
        recordedOn: '2026-11-19',
      });

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('New trainers · 12 of 120 EUR')).toBeInTheDocument();
      expect(screen.getByText('Includes changes not synced yet')).toBeInTheDocument();
    });

    it('removes a queued deletion from the Pot', async () => {
      mockApi([
        reward({
          habitDefinitionId: 1,
          startDate: '2026-11-16',
          pot: 12,
          earningDates: [...threeDays, '2026-11-19'],
        }),
      ]);
      addPendingEntryDelete({
        entryId: 50,
        userId: 1,
        habitDefinitionId: 1,
        type: 'workout',
        date: '2026-11-19',
        data: { duration: 30 },
      });

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('New trainers · 0 of 120 EUR')).toBeInTheDocument();
      expect(screen.getByText('Includes changes not synced yet')).toBeInTheDocument();
    });

    it('shows the confirmed figure with no hint when nothing is queued', async () => {
      mockApi([reward({ habitDefinitionId: 1, startDate: '2026-11-16', pot: 12, earningDates: [...threeDays, '2026-11-19'] })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('New trainers · 12 of 120 EUR')).toBeInTheDocument();
      expect(screen.queryByText('Includes changes not synced yet')).not.toBeInTheDocument();
    });

    it('does not ask the server to record an achievement that only exists optimistically', async () => {
      mockApi([reward({ habitDefinitionId: 1, price: 12, startDate: '2026-11-16', earningDates: threeDays })]);
      addPendingEntryCreate({
        userId: 1,
        habitDefinitionId: 1,
        type: 'workout',
        date: '2026-11-19',
        data: { duration: 30 },
        recordedOn: '2026-11-19',
      });

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      await screen.findByText('New trainers · 12 of 12 EUR');
      expect(apiFetchMock).not.toHaveBeenCalledWith('/rewards/settle', expect.anything());
    });
  });

  describe('pending to move', () => {
    it('shows the sum of the weekly transfer prompts', async () => {
      mockApi([
        reward({
          prompts: [
            { weekStart: '2026-11-09', amount: 15, transferred: false },
            { weekStart: '2026-11-16', amount: 12, transferred: false },
          ],
        }),
      ]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('Pending to move: 27 EUR')).toBeInTheDocument();
    });

    it('shows nothing when there is nothing to move', async () => {
      mockApi([reward({ prompts: [] })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      await screen.findByText(/New trainers/);
      expect(screen.queryByText(/Pending to move/)).not.toBeInTheDocument();
    });

    it('counts a prompt that only exists because of an Entry queued offline', async () => {
      mockApi([
        reward({
          habitDefinitionId: 1,
          startDate: '2026-11-16',
          earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'],
          prompts: [],
        }),
      ]);
      addPendingEntryCreate({
        userId: 1,
        habitDefinitionId: 1,
        type: 'workout',
        date: '2026-11-19',
        data: { duration: 30 },
        recordedOn: '2026-11-19',
      });

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('Pending to move: 12 EUR')).toBeInTheDocument();
    });
  });

  describe('marking transfers', () => {
    const prompts = [
      { weekStart: '2026-11-09', amount: 15, transferred: true },
      { weekStart: '2026-11-16', amount: 12, transferred: false },
    ];

    it('counts only unmarked prompts as pending, and shows what was transferred', async () => {
      mockApi([reward({ prompts })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('Pending to move: 12 EUR')).toBeInTheDocument();
      expect(screen.getByText('Transferred: 15 EUR')).toBeInTheDocument();
    });

    it('offers to mark each unmarked prompt, and only those', async () => {
      mockApi([reward({ prompts })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      const mark = await screen.findByRole('button', {
        name: `Mark as transferred, week of ${formatDate('2026-11-16')}`,
      });
      expect(mark).toBeEnabled();
      expect(screen.getAllByRole('button', { name: /Mark as transferred/ })).toHaveLength(1);
    });

    it('records the transfer for that week when the button is pressed', async () => {
      mockApi([reward({ id: 3, prompts })]);
      const user = userEvent.setup();

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      await user.click(
        await screen.findByRole('button', {
          name: `Mark as transferred, week of ${formatDate('2026-11-16')}`,
        }),
      );

      await vi.waitFor(() =>
        expect(apiFetchMock).toHaveBeenCalledWith('/rewards/3/transfers', {
          method: 'POST',
          body: { userId: 1, weekStart: '2026-11-16', today: '2026-11-26' },
        }),
      );
    });

    it('does not offer to mark while changes are queued offline', async () => {
      mockApi([
        reward({
          habitDefinitionId: 1,
          startDate: '2026-11-16',
          earningDates: ['2026-11-16', '2026-11-17', '2026-11-18'],
          prompts: [],
        }),
      ]);
      addPendingEntryCreate({
        userId: 1,
        habitDefinitionId: 1,
        type: 'workout',
        date: '2026-11-19',
        data: { duration: 30 },
        recordedOn: '2026-11-19',
      });

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      await screen.findByText('Pending to move: 12 EUR');
      expect(
        screen.getByRole('button', {
          name: `Mark as transferred, week of ${formatDate('2026-11-16')}`,
        }),
      ).toBeDisabled();
    });
  });

  it('renders nothing when there is no active Reward', async () => {
    mockApi([]);

    const { container } = render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await vi.waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(expect.stringContaining('/rewards?userId=1&today=')));
    expect(container).toBeEmptyDOMElement();
  });
});
