import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HabitDefinition } from '@habitsapp/shared';
import { HabitsSection } from '../HabitsSection';
import { apiFetch } from '@/lib/api';
import { setActiveLocale } from '@/lib/i18n';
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
  entryCount: 0,
  archived: false,
  paused: false,
  ...overrides,
});

function mockApi(habits: HabitDefinition[]) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path.startsWith('/habit-definitions?')) return habits;
    if (path.startsWith('/rewards')) return [];
    return undefined;
  });
}

const posts = () =>
  apiFetchMock.mock.calls.filter(([, opts]) => (opts as { method?: string } | undefined)?.method === 'POST');

function renderSection() {
  render(
    <TestProviders>
      <HabitsSection />
    </TestProviders>,
  );
}

describe('HabitsSection pause / resume', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });
  afterEach(() => setActiveLocale('en'));

  it('pauses a habit after a confirmation that says it can be resumed', async () => {
    mockApi([habit({ id: 1, name: 'Running' })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Pause Running' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/resume it whenever you like/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Pause' }));

    expect(posts()).toEqual([
      ['/habit-definitions/1/pause', { method: 'POST', body: { userId: 1, today: todayIso() } }],
    ]);
  });

  it('marks a Paused Habit and keeps its edit and delete actions', async () => {
    mockApi([habit({ id: 1, name: 'Running', paused: true })]);
    renderSection();

    const row = (await screen.findByText('Running')).closest('li')!;
    expect(within(row).getByText('Paused')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Edit Running' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Delete Running' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Pause Running' })).not.toBeInTheDocument();
  });

  it('resumes a Paused Habit without asking', async () => {
    mockApi([habit({ id: 1, name: 'Running', paused: true })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Resume Running' }));

    expect(posts()).toEqual([
      ['/habit-definitions/1/resume', { method: 'POST', body: { userId: 1, today: todayIso() } }],
    ]);
  });

  it('does not offer Pause or Resume on an unpaused habit marker', async () => {
    mockApi([habit({ id: 1, name: 'Running' })]);
    renderSection();

    const row = (await screen.findByText('Running')).closest('li')!;
    expect(within(row).queryByText('Paused')).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Resume Running' })).not.toBeInTheDocument();
  });

  it('offers no gift button to add a Reward to a Paused Habit', async () => {
    mockApi([habit({ id: 1, name: 'Running', paused: true }), habit({ id: 2, name: 'Rowing' })]);
    renderSection();

    expect(await screen.findByRole('button', { name: 'Add reward to Rowing' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add reward to Running' })).not.toBeInTheDocument();
  });

  it('speaks Spanish', async () => {
    setActiveLocale('es');
    mockApi([habit({ id: 1, name: 'Running', paused: true }), habit({ id: 2, name: 'Rowing' })]);
    renderSection();

    expect(await screen.findByText('Pausado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reanudar Running' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pausar Rowing' })).toBeInTheDocument();
  });
});
