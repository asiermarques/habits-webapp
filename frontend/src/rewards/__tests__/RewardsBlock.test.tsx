import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActiveContinuousReward, ActivePricedReward, ActiveReward } from '@habitsapp/shared';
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

// A Priced Reward's Pot renders as a progress bar named after the Reward, whose
// value reads "<pot> of <price>".
function getProgress(name: string, value: string) {
  const bar = screen.getByRole('progressbar', { name });
  expect(bar).toHaveAttribute('aria-valuetext', value);
  return bar;
}

async function findProgress(name: string, value: string) {
  await screen.findByRole('progressbar', { name });
  return vi.waitFor(() => getProgress(name, value));
}

function reward(overrides: Partial<ActivePricedReward>): ActiveReward {
  return {
    id: 1,
    userId: 1,
    habitDefinitionId: 1,
    kind: 'priced',
    name: 'New trainers',
    price: 120,
    tariff: 3,
    status: 'active',
    startDate: '2026-11-23', // a Monday
    pot: 0,
    earningDates: [],
    previousTariffs: [],
    pauses: [],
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

    expect(await findProgress('New trainers', '0 of 120 EUR')).toBeInTheDocument();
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

    expect(await findProgress('New trainers', '0 of 120 EUR')).toBeInTheDocument();
    expect(getProgress('New book', '0 of 25 EUR')).toBeInTheDocument();
  });

  it('opens Edit Reward from a Reward on Home, prefilled with its values', async () => {
    mockApi([reward({ id: 1, name: 'New trainers', price: 120, tariff: 3 })]);
    const user = userEvent.setup();

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: 'Edit reward New trainers' }));
    expect(await screen.findByRole('dialog', { name: 'Edit reward' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('New trainers');
    expect(screen.getByLabelText('Price')).toHaveValue(120);
  });

  it('saves an edit made from Home', async () => {
    mockApi([reward({ id: 1, name: 'New trainers', price: 120, tariff: 3 })]);
    const user = userEvent.setup();

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: 'Edit reward New trainers' }));
    const price = await screen.findByLabelText('Price');
    await user.clear(price);
    await user.type(price, '150');
    await user.click(screen.getByRole('button', { name: 'Save reward' }));

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/rewards/1', {
        method: 'PUT',
        body: { userId: 1, today: '2026-11-26', name: 'New trainers', price: 150, tariff: 3 },
      }),
    );
  });

  it('shows the Pot accrued so far as money', async () => {
    mockApi([reward({ name: 'New trainers', price: 120, pot: 15 })]);

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await findProgress('New trainers', '15 of 120 EUR')).toBeInTheDocument();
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

    await screen.findByRole('heading', { name: 'New trainers' });
    expect(screen.queryByText(/Minimum this first week/)).not.toBeInTheDocument();
  });

  it('stops showing the first-week minimum once that week has settled', async () => {
    mockApi([reward({ startDate: '2026-11-19' })]); // Thursday of the previous week

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await screen.findByRole('heading', { name: 'New trainers' });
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

    await screen.findByRole('heading', { name: 'New trainers' });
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

      expect(await findProgress('New trainers', '12 of 120 EUR')).toBeInTheDocument();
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

      expect(await findProgress('New trainers', '0 of 120 EUR')).toBeInTheDocument();
      expect(screen.getByText('Includes changes not synced yet')).toBeInTheDocument();
    });

    it('shows the confirmed figure with no hint when nothing is queued', async () => {
      mockApi([reward({ habitDefinitionId: 1, startDate: '2026-11-16', pot: 12, earningDates: [...threeDays, '2026-11-19'] })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await findProgress('New trainers', '12 of 120 EUR')).toBeInTheDocument();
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

      await findProgress('New trainers', '12 of 12 EUR');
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

      await screen.findByRole('heading', { name: 'New trainers' });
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

  describe('Continuous Reward', () => {
    const continuous = (overrides: Partial<ActiveContinuousReward> = {}): ActiveReward => ({
      id: 5,
      userId: 1,
      habitDefinitionId: 1,
      kind: 'continuous',
      tariff: 3,
      status: 'active',
      startDate: '2026-11-23', // a Monday
      pot: 0,
      lastWeekEarned: 0,
      earningDates: [],
      previousTariffs: [],
    pauses: [],
      prompts: [],
      createdAt: '2026-11-26 10:00:00',
      ...overrides,
    });

    it('opens Edit Reward on Home showing only the Tariff', async () => {
      mockApi([continuous({ tariff: 2 })]);
      const user = userEvent.setup();

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      await user.click(await screen.findByRole('button', { name: 'Edit reward Continuous reward' }));
      expect(await screen.findByLabelText('Per day')).toHaveValue(2);
      expect(screen.queryByLabelText('Price')).not.toBeInTheDocument();
    });

    it('shows the label and what it earned last week, with no price, total or progress', async () => {
      mockApi([continuous({ pot: 15, lastWeekEarned: 15 })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('Continuous reward')).toBeInTheDocument();
      expect(screen.getByText('Last week: 15 EUR')).toBeInTheDocument();
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('shows 0 last week and the first-week minimum before the first week settles', async () => {
      mockApi([continuous({ startDate: '2026-11-25' })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('Last week: 0 EUR')).toBeInTheDocument();
      expect(screen.getByText('Minimum this first week: 3')).toBeInTheDocument();
    });

    it('shows pending to move and marks a prompt for its full amount', async () => {
      mockApi([
        continuous({
          pot: 27,
          lastWeekEarned: 12,
          prompts: [
            { weekStart: '2026-11-09', amount: 15, transferred: false },
            { weekStart: '2026-11-16', amount: 12, transferred: false },
          ],
        }),
      ]);
      const user = userEvent.setup();

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      expect(await screen.findByText('Pending to move: 27 EUR')).toBeInTheDocument();
      await user.click(
        screen.getByRole('button', { name: `Mark as transferred, week of ${formatDate('2026-11-09')}` }),
      );
      await vi.waitFor(() =>
        expect(apiFetchMock).toHaveBeenCalledWith('/rewards/5/transfers', {
          method: 'POST',
          body: { userId: 1, weekStart: '2026-11-09', today: '2026-11-26' },
        }),
      );
    });

    it('is never settled as achieved, whatever it earned', async () => {
      mockApi([continuous({ pot: 5000, lastWeekEarned: 100 })]);

      render(
        <TestProviders>
          <RewardsBlock />
        </TestProviders>,
      );

      await screen.findByText('Continuous reward');
      expect(apiFetchMock).not.toHaveBeenCalledWith('/rewards/settle', expect.anything());
    });
  });
});


describe('RewardsBlock week track and invitation', () => {
  const running = {
    id: 1,
    userId: 1,
    name: 'Running',
    type: 'workout',
    positive: true,
    color: '#4a6f54',
    createdAt: 'now',
    hasEntries: true, entryCount: 1, archived: false, paused: false,
  };

  function mockWithHabits(rewards: ActiveReward[], habits: unknown[] = [running]) {
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
      if (path === '/rewards/settle') return { achieved: [] };
      if (path.startsWith('/rewards')) return rewards;
      if (path.startsWith('/habit-definitions')) return habits;
      if (path === '/settings') return { currency: 'EUR', locale: 'en' };
      return {};
    });
  }

  const renderBlock = () =>
    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

  beforeEach(() => {
    apiFetchMock.mockReset();
    discardAllPending();
    localStorage.clear();
    // Thursday 2026-11-26: Mon 23 and Tue 24 are past the Accrual Window.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('names the habit the Reward is for', async () => {
    mockWithHabits([reward({ startDate: '2026-11-16' })]);
    renderBlock();
    expect(await screen.findByText('Running')).toBeInTheDocument();
  });

  it('says how many more days this week needs to earn, and what it would earn', async () => {
    mockWithHabits([reward({ startDate: '2026-11-16', earningDates: ['2026-11-23', '2026-11-24'] })]);
    renderBlock();
    expect(await screen.findByText('2 of 4 days')).toBeInTheDocument();
    expect(screen.getByText('2 more days and this week earns 12 EUR.')).toBeInTheDocument();
  });

  it('marks each day of the week as counting, open or not logged', async () => {
    mockWithHabits([reward({ startDate: '2026-11-16', earningDates: ['2026-11-23'] })]);
    renderBlock();
    const week = await screen.findByRole('list', { name: 'This week' });
    const labels = [...week.querySelectorAll('li')].map((li) => li.getAttribute('aria-label'));
    expect(labels).toEqual([
      `${formatDate('2026-11-23')}: counts`,
      `${formatDate('2026-11-24')}: not logged`,
      `${formatDate('2026-11-25')}: still open`,
      `${formatDate('2026-11-26')}: still open`,
      `${formatDate('2026-11-27')}: still open`,
      `${formatDate('2026-11-28')}: still open`,
      `${formatDate('2026-11-29')}: still open`,
    ]);
    expect(week.querySelector('[aria-current="date"]')).toHaveAttribute(
      'aria-label',
      `${formatDate('2026-11-26')}: still open`,
    );
  });

  it('says what the week is earning once it reaches its minimum', async () => {
    const fourDays = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
    mockWithHabits([reward({ startDate: '2026-11-16', earningDates: fourDays })]);
    renderBlock();
    expect(
      await screen.findByText('This week is earning 12 EUR. Each extra day adds 3 EUR.'),
    ).toBeInTheDocument();
  });

  it('says the Reward is reached on Monday when this week covers the rest of the price', async () => {
    const fourDays = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
    mockWithHabits([reward({ startDate: '2026-11-16', price: 20, pot: 10, earningDates: fourDays })]);
    renderBlock();
    expect(
      await screen.findByText('Keep this up and New trainers is yours on Monday.'),
    ).toBeInTheDocument();
  });

  it('says plainly when the week can no longer reach its minimum', async () => {
    vi.setSystemTime(new Date(2026, 10, 28, 12)); // Saturday: only Fri, Sat, Sun left
    mockWithHabits([reward({ startDate: '2026-11-16' })]);
    renderBlock();
    expect(
      await screen.findByText("This week can't reach 4 days anymore. Next week starts fresh on Monday."),
    ).toBeInTheDocument();
  });

  it('invites the User to add a Reward when a positive habit has none', async () => {
    mockWithHabits([]);
    renderBlock();
    const invite = await screen.findByRole('link', { name: /What are your habits for\?/ });
    expect(invite).toHaveAttribute('href', '/settings/habits');
  });

  it('shows no invitation when every habit is negative', async () => {
    mockWithHabits([], [{ ...running, positive: false }]);
    const { container } = renderBlock();
    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith(expect.stringContaining('/habit-definitions')),
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('RewardsBlock with a Paused Habit', () => {
  const running = {
    id: 1, userId: 1, name: 'Running', type: 'workout', positive: true, color: '#4a6f54',
    createdAt: 'now', hasEntries: true, entryCount: 1, archived: false, paused: true,
  };

  beforeEach(() => {
    apiFetchMock.mockReset();
    discardAllPending();
    localStorage.clear();
    // Saturday 2026-11-28; the habit has been paused since Thursday 26.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function renderPaused(overrides: Partial<ActivePricedReward> = {}) {
    const paused = reward({
      startDate: '2026-11-16',
      earningDates: ['2026-11-23', '2026-11-24'],
      pauses: [{ pausedOn: '2026-11-26', resumedOn: null }],
      ...overrides,
    });
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
      if (path === '/rewards/settle') return { achieved: [] };
      if (path.startsWith('/rewards')) return [paused];
      if (path.startsWith('/habit-definitions')) return [running];
      if (path === '/settings') return { currency: 'EUR', locale: 'en' };
      return {};
    });
    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );
  }

  it('marks the card as Paused', async () => {
    renderPaused();
    const card = (await screen.findByText('Running')).closest('li')!;
    expect(within(card).getByText('Paused')).toBeInTheDocument();
  });

  it('shows the Paused Days as paused, not missed', async () => {
    renderPaused();
    const week = await screen.findByRole('list', { name: 'This week' });
    const labels = [...week.querySelectorAll('li')].map((li) => li.getAttribute('aria-label'));
    expect(labels).toEqual([
      `${formatDate('2026-11-23')}: counts`,
      `${formatDate('2026-11-24')}: counts`,
      `${formatDate('2026-11-25')}: not logged`,
      `${formatDate('2026-11-26')}: paused`,
      `${formatDate('2026-11-27')}: paused`,
      `${formatDate('2026-11-28')}: paused`,
      `${formatDate('2026-11-29')}: paused`,
    ]);
  });

  it('says the habit is paused instead of what the week needs', async () => {
    renderPaused();
    expect(
      await screen.findByText("Running is paused. Paused days don't count for or against the week."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/can't reach/)).not.toBeInTheDocument();
  });

  it('offers no Log today', async () => {
    renderPaused();
    await screen.findByText('Running');
    expect(screen.queryByRole('button', { name: /log today/i })).not.toBeInTheDocument();
  });

  it('keeps pending to move and Mark as transferred', async () => {
    renderPaused({ prompts: [{ weekStart: '2026-11-16', amount: 12, transferred: false }] });
    expect(await screen.findByText('Pending to move: 12 EUR')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /mark as transferred/i })).toBeInTheDocument();
  });
});

describe('RewardsBlock log today', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    discardAllPending();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12)); // Thursday
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function mockWith(rewards: ActiveReward[]) {
    const habits = [
      { id: 1, userId: 1, name: 'Running', type: 'workout', positive: true, color: '#4a6f54', createdAt: 'now', hasEntries: true, entryCount: 1, archived: false, paused: false },
      { id: 2, userId: 1, name: 'Alpha', type: 'custom', positive: true, color: '#d49f75', createdAt: 'now', hasEntries: false, entryCount: 0, archived: false, paused: false },
    ];
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
      if (path.startsWith('/rewards')) return rewards;
      if (path.startsWith('/habit-definitions')) return habits;
      if (path === '/settings') return { currency: 'EUR', locale: 'en' };
      return {};
    });
  }

  it('opens the log form with the Reward’s habit already chosen', async () => {
    mockWith([reward({ habitDefinitionId: 1, startDate: '2026-11-16' })]);
    const user = userEvent.setup();
    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: 'Log today' }));
    const dialog = await screen.findByRole('dialog');
    // "Alpha" sorts first, so only a preselection explains "Running".
    expect(within(dialog).getByRole('combobox', { name: 'Habit' })).toHaveTextContent('Running');
  });

  it('offers no "Log today" once today already counts', async () => {
    mockWith([reward({ habitDefinitionId: 1, startDate: '2026-11-16', earningDates: ['2026-11-26'] })]);
    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await screen.findByText('1 of 4 days');
    expect(screen.queryByRole('button', { name: 'Log today' })).not.toBeInTheDocument();
  });
});

describe('RewardsBlock with a Routine Reward', () => {
  // Thursday 2026-11-26. "Morning" needs Meditate (10), Stretch (11) and Journal (12).
  const habit = (id: number, name: string) => ({
    id, userId: 1, name, type: 'custom', positive: true, color: '#3b82f6', createdAt: '', hasEntries: false, entryCount: 0, archived: false, paused: false,
  });
  const habits = [habit(10, 'Meditate'), habit(11, 'Stretch'), habit(12, 'Journal')];

  function routineReward(habitEarningDates: Record<number, string[]>): ActiveReward {
    return {
      ...reward({
        habitDefinitionId: null,
        routineId: 5,
        name: 'Spa day',
        price: 100,
        tariff: 2,
        startDate: '2026-11-23',
      }),
      routine: { id: 5, name: 'Morning', habitDefinitionIds: [10, 11, 12], previousMembers: [] },
      habitEarningDates,
      earningDates: ['2026-11-23', '2026-11-24', '2026-11-25'],
    } as ActiveReward;
  }

  const doneBeforeToday = ['2026-11-23', '2026-11-24', '2026-11-25'];

  function mockRoutineApi(r: ActiveReward) {
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
      if (path === '/rewards/settle') return { achieved: [] };
      if (path.startsWith('/rewards')) return [r];
      if (path.startsWith('/habit-definitions')) return habits;
      if (path === '/settings') return { currency: 'EUR', locale: 'en' };
      return {};
    });
  }

  beforeEach(() => {
    apiFetchMock.mockReset();
    discardAllPending();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('names the card after the Routine and shows the Reward as for a habit', async () => {
    mockRoutineApi(
      routineReward({ 10: doneBeforeToday, 11: doneBeforeToday, 12: doneBeforeToday }),
    );

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await findProgress('Spa day', '0 of 100 EUR')).toBeInTheDocument();
    expect(screen.getByText('Morning')).toBeInTheDocument();
  });

  it('offers only the habits with no Entry today when logging from the card', async () => {
    mockRoutineApi(
      routineReward({
        10: [...doneBeforeToday, '2026-11-26'],
        11: [...doneBeforeToday, '2026-11-26'],
        12: doneBeforeToday,
      }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await user.click(await screen.findByRole('button', { name: 'Log today' }));
    const dialog = await screen.findByRole('dialog');

    // Radix mirrors the choices into a hidden native <select>.
    const choices = [...dialog.querySelectorAll('select option')].map((o) => o.textContent);
    expect(choices.filter((c) => c)).toEqual(['Journal']);
    expect(within(dialog).getByRole('combobox', { name: 'Habit' })).toHaveTextContent('Journal');
  });

  it('shows no Log today action once every member has an Entry today', async () => {
    const all = [...doneBeforeToday, '2026-11-26'];
    mockRoutineApi(routineReward({ 10: all, 11: all, 12: all }));

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    await findProgress('Spa day', '0 of 100 EUR');
    expect(screen.queryByRole('button', { name: 'Log today' })).not.toBeInTheDocument();
  });

  it('counts today before it syncs when the last missing habit is queued offline', async () => {
    mockRoutineApi(
      routineReward({
        10: [...doneBeforeToday, '2026-11-26'],
        11: [...doneBeforeToday, '2026-11-26'],
        12: doneBeforeToday,
      }),
    );
    addPendingEntryCreate({
      userId: 1,
      habitDefinitionId: 12,
      type: 'custom',
      date: '2026-11-26',
      data: {},
      recordedOn: '2026-11-26',
    });

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await screen.findByText('Includes changes not synced yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log today' })).not.toBeInTheDocument();
  });

  it('counts a queued deletion of the only Entry of a member against today', async () => {
    const all = [...doneBeforeToday, '2026-11-26'];
    mockRoutineApi(routineReward({ 10: all, 11: all, 12: all }));
    addPendingEntryDelete({
      entryId: 50,
      userId: 1,
      habitDefinitionId: 11,
      type: 'custom',
      date: '2026-11-26',
      data: {},
    });

    render(
      <TestProviders>
        <RewardsBlock />
      </TestProviders>,
    );

    expect(await screen.findByRole('button', { name: 'Log today' })).toBeInTheDocument();
  });
});
