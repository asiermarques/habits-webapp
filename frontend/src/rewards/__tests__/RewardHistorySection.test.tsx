import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { formatDate } from '@/entries/date';
import type { RewardHistoryItem } from '@habitsapp/shared';
import { RewardHistorySection } from '../RewardHistorySection';
import { apiFetch } from '@/lib/api';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const achieved: RewardHistoryItem = {
  id: 4,
  userId: 1,
  habitDefinitionId: 1,
  kind: 'priced',
  name: 'New trainers',
  price: 120,
  tariff: 3,
  status: 'achieved',
  startDate: '2026-10-05',
  pot: 120,
  habitName: 'Running',
  prompts: [],
  createdAt: '2026-10-05 10:00:00',
};

function mockApi(history: RewardHistoryItem[]) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path.startsWith('/rewards/history')) return history;
    if (path === '/settings') return { currency: 'EUR', locale: 'en' };
    return [];
  });
}

describe('RewardHistorySection', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });

  it('lists achieved Rewards with the final Pot', async () => {
    mockApi([achieved]);

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    expect(await screen.findByText('Reward history')).toBeInTheDocument();
    expect(screen.getByText('New trainers')).toBeInTheDocument();
    expect(screen.getByText('120 EUR')).toBeInTheDocument();
    expect(screen.getByText('Achieved · Running')).toBeInTheDocument();
  });

  it('labels an abandoned Reward with the Pot it had reached', async () => {
    mockApi([{ ...achieved, id: 5, name: 'Old plan', status: 'abandoned', pot: 40 }]);

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    expect(await screen.findByText('Old plan')).toBeInTheDocument();
    expect(screen.getByText('Abandoned · Running')).toBeInTheDocument();
    expect(screen.getByText('40 EUR')).toBeInTheDocument();
  });

  it('says which habit the Reward was for, even after that habit was deleted', async () => {
    mockApi([
      achieved,
      { ...achieved, id: 6, name: 'Gone', status: 'abandoned', habitDefinitionId: null, habitName: 'Reading' },
    ]);

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    expect(await screen.findByText(/Running/)).toBeInTheDocument();
    expect(screen.getByText(/Reading/)).toBeInTheDocument();
  });

  it('keeps showing what is still pending to move after the Reward is over', async () => {
    mockApi([{ ...achieved, status: 'abandoned', prompts: [{ weekStart: '2026-10-05', amount: 12, transferred: false }] }]);

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    expect(await screen.findByText('Pending to move: 12 EUR')).toBeInTheDocument();
  });

  it('lets the User mark the prompts of an abandoned Reward', async () => {
    mockApi([
      {
        ...achieved,
        id: 9,
        status: 'abandoned',
        prompts: [{ weekStart: '2026-10-05', amount: 12, transferred: false }],
      },
    ]);
    const user = userEvent.setup();

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    await user.click(
      await screen.findByRole('button', {
        name: `Mark as transferred, week of ${formatDate('2026-10-05')}`,
      }),
    );

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith('/rewards/9/transfers', {
        method: 'POST',
        body: expect.objectContaining({ userId: 1, weekStart: '2026-10-05' }),
      }),
    );
  });

  it('shows no pending to move when every week has been moved', async () => {
    mockApi([achieved]);

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    await screen.findByText('New trainers');
    expect(screen.queryByText(/Pending to move/)).not.toBeInTheDocument();
  });

  it('renders nothing when no Reward has been achieved', async () => {
    mockApi([]);

    const { container } = render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith(expect.stringContaining('/rewards/history?userId=1&today=')),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('labels a Continuous Reward with the total it earned and keeps its pending prompts markable', async () => {
    mockApi([
      {
        id: 9,
        userId: 1,
        habitDefinitionId: 1,
        kind: 'continuous',
        tariff: 3,
        status: 'abandoned',
        startDate: '2026-10-05',
        pot: 42,
        habitName: 'Running',
        prompts: [
          { weekStart: '2026-11-09', amount: 30, transferred: true },
          { weekStart: '2026-11-16', amount: 12, transferred: false },
        ],
        createdAt: '',
      },
    ]);

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    expect(await screen.findByText('Continuous reward')).toBeInTheDocument();
    expect(screen.getByText('Abandoned · Running')).toBeInTheDocument();
    expect(screen.getByText('42 EUR')).toBeInTheDocument();
    expect(screen.getByText('Pending to move: 12 EUR')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: `Mark as transferred, week of ${formatDate('2026-11-16')}` }),
    ).toBeInTheDocument();
  });

  it('names a Routine Reward after its Routine, even once the Routine is deleted', async () => {
    mockApi([
      {
        ...achieved,
        id: 9,
        habitDefinitionId: null,
        routineId: null,
        status: 'abandoned',
        name: 'Spa day',
        habitName: null,
        routineName: 'Morning',
      },
    ]);

    render(
      <TestProviders>
        <RewardHistorySection />
      </TestProviders>,
    );

    expect(await screen.findByText(/Morning/)).toBeInTheDocument();
    expect(screen.getByText('Spa day')).toBeInTheDocument();
  });
});
