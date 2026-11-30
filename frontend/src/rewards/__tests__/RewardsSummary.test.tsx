import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActivePricedReward, ActiveReward, HabitDefinition } from '@habitsapp/shared';
import { RewardsSummary } from '../RewardsSummary';
import { apiFetch } from '@/lib/api';
import { discardAllPending } from '@/entries/offlineStore';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const running: HabitDefinition = {
  id: 1, userId: 1, name: 'Running', type: 'workout', positive: true,
  color: '#3b82f6', createdAt: 'now', hasEntries: true, entryCount: 3, archived: false, paused: false,
};

function reward(overrides: Partial<ActivePricedReward> = {}): ActiveReward {
  return {
    id: 1,
    userId: 1,
    habitDefinitionId: 1,
    kind: 'priced',
    name: 'New trainers',
    price: 120,
    tariff: 3,
    status: 'active',
    startDate: '2026-11-16',
    pot: 45,
    earningDates: ['2026-11-23', '2026-11-24'],
    previousTariffs: [],
    pauses: [],
    prompts: [{ weekStart: '2026-11-16', amount: 12, transferred: false }],
    createdAt: '2026-11-16 10:00:00',
    ...overrides,
  };
}

function mockApi({ rewards, habits = [running] }: { rewards: ActiveReward[]; habits?: HabitDefinition[] }) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path.startsWith('/habit-definitions')) return habits;
    if (path === '/rewards/settle') return { achieved: [] };
    if (path.startsWith('/rewards')) return rewards;
    if (path === '/settings') return { currency: 'EUR', locale: 'en' };
    return {};
  });
}

const renderSummary = () =>
  render(
    <TestProviders>
      <RewardsSummary />
    </TestProviders>,
  );

describe('RewardsSummary', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    discardAllPending();
    localStorage.clear();
    // Thursday 2026-11-26. Only Date is faked so Query's timers stay real.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('links each Reward to the Rewards page by its name', async () => {
    mockApi({ rewards: [reward()] });
    renderSummary();

    expect(await screen.findByRole('link', { name: 'New trainers' })).toHaveAttribute('href', '/rewards');
  });

  it('shows the Pot against the price', async () => {
    mockApi({ rewards: [reward()] });
    renderSummary();

    expect(await screen.findByText('45 EUR')).toBeInTheDocument();
    expect(screen.getByText(/of 120 EUR/)).toBeInTheDocument();
  });

  it('shows the week the Reward is earning, with what it still needs', async () => {
    mockApi({ rewards: [reward()] });
    renderSummary();

    expect(await screen.findByText('2 more days and this week earns 12 EUR.')).toBeInTheDocument();
  });

  it('opens the log form for the Reward’s habit from "Log today"', async () => {
    mockApi({ rewards: [reward()] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderSummary();

    await user.click(await screen.findByRole('button', { name: 'Log today' }));

    expect(await screen.findByRole('dialog')).toHaveTextContent('Running');
  });

  it('marks the compact card of a paused habit as Paused, without Log today', async () => {
    mockApi({
      rewards: [reward({ pauses: [{ pausedOn: '2026-11-25', resumedOn: null }] })],
      habits: [{ ...running, paused: true }],
    });
    renderSummary();

    const item = (await screen.findByRole('link', { name: 'New trainers' })).closest('li')!;
    expect(within(item).getByText('Paused')).toBeInTheDocument();
    expect(within(item).queryByRole('button', { name: /log today/i })).not.toBeInTheDocument();
  });

  it('leaves the transfer prompts and editing to the Rewards page', async () => {
    mockApi({ rewards: [reward()] });
    renderSummary();

    await screen.findByRole('link', { name: 'New trainers' });
    expect(screen.queryByRole('button', { name: /mark as transferred/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit reward/i })).not.toBeInTheDocument();
  });

  it('invites the User to add a Reward when a positive habit has none', async () => {
    mockApi({ rewards: [] });
    renderSummary();

    expect(await screen.findByRole('link', { name: /What are your habits for/ })).toHaveAttribute(
      'href',
      '/settings/habits',
    );
  });

  it('renders nothing with no Reward and no positive habit', async () => {
    mockApi({ rewards: [], habits: [{ ...running, positive: false }] });
    const { container } = renderSummary();

    await vi.waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(expect.stringMatching(/^\/habit-definitions/)));
    expect(container).toBeEmptyDOMElement();
  });
});
