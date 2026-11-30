import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Home } from '../Home';
import { apiFetch } from '@/lib/api';
import { discardAllPending } from '@/entries/offlineStore';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const prompt = (weekStart: string, amount: number, transferred = false) => ({ weekStart, amount, transferred });

function mockApi({ rewards = [] as unknown[], history = [] as unknown[] } = {}) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path === '/settings') return { currency: 'EUR', locale: 'en' };
    if (path.startsWith('/habit-definitions')) return [];
    if (path.startsWith('/entries')) return { items: [], nextCursor: null };
    if (path.startsWith('/rewards/history')) return history;
    if (path === '/rewards/settle') return { achieved: [] };
    if (path.startsWith('/rewards')) return rewards;
    if (path.startsWith('/routines')) return [];
    return {};
  });
}

const renderHome = () =>
  render(
    <TestProviders>
      <Home />
    </TestProviders>,
  );

describe('Home (Today)', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    discardAllPending();
    localStorage.clear();
  });

  it('greets the active User', async () => {
    mockApi();
    renderHome();

    expect(await screen.findByRole('heading', { name: /Hello, Alice/ })).toBeInTheDocument();
  });

  it('sums the money still to move across active and closed Rewards, linking to Rewards', async () => {
    mockApi({
      rewards: [
        {
          id: 1, userId: 1, habitDefinitionId: 5, kind: 'continuous', tariff: 2.5, status: 'active',
          startDate: '2026-11-02', pot: 10.5, lastWeekEarned: 7.5, earningDates: [], previousTariffs: [],
    pauses: [],
          prompts: [prompt('2026-11-16', 7.5), prompt('2026-11-09', 3, true)], createdAt: 'now',
        },
      ],
      history: [{ id: 2, prompts: [prompt('2026-11-02', 10.5)] }],
    });
    renderHome();

    const strip = await screen.findByRole('link', { name: /18 EUR to move/ });
    expect(strip).toHaveAttribute('href', '/rewards');
  });

  it('shows no money strip when nothing is left to move', async () => {
    mockApi({ history: [{ id: 2, prompts: [prompt('2026-11-02', 10.5, true)] }] });
    renderHome();

    await screen.findByText('Nothing marked today yet.');
    expect(screen.queryByRole('link', { name: /to move/ })).not.toBeInTheDocument();
  });

  it('links to the full Journal from what was marked today', async () => {
    mockApi();
    renderHome();

    expect(await screen.findByRole('link', { name: 'See the full journal →' })).toHaveAttribute('href', '/journal');
  });
});
