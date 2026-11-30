import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { HabitDefinition, RoutineToday } from '@habitsapp/shared';
import { RoutinesBlock } from '../RoutinesBlock';
import { apiFetch } from '@/lib/api';
import { addPendingEntryCreate, discardAllPending } from '@/entries/offlineStore';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const habit = (id: number, name: string): HabitDefinition => ({
  id,
  userId: 1,
  name,
  type: 'custom',
  positive: true,
  color: '#3b82f6',
  createdAt: '',
  hasEntries: false, entryCount: 0, archived: false, paused: false,
});

const habits = [habit(1, 'Meditate'), habit(2, 'Stretch'), habit(3, 'Journal')];

const morning: RoutineToday = {
  routineId: 1,
  name: 'Morning',
  complete: false,
  done: [1, 2],
  missing: [3],
  counts: { 1: 1, 2: 1, 3: 0 },
};

function mockApi(rows: RoutineToday[]) {
  apiFetchMock.mockImplementation(async (path: string) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path.startsWith('/routines/today')) return rows;
    if (path.startsWith('/habit-definitions')) return habits;
    return {};
  });
}

describe('RoutinesBlock', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    discardAllPending();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 28, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a Routine as not complete with the missing habit', async () => {
    mockApi([morning]);

    render(
      <TestProviders>
        <RoutinesBlock />
      </TestProviders>,
    );

    const card = (await screen.findByText('Morning')).closest('li')!;
    expect(within(card).getByText('Not complete today')).toBeInTheDocument();
    expect(within(card).getByText('Journal').closest('li')).toHaveTextContent('Missing');
    expect(within(card).getByText('Stretch').closest('li')).toHaveTextContent('Done');
  });

  it('shows a Routine as complete when every habit is done', async () => {
    mockApi([{ ...morning, complete: true, done: [1, 2, 3], missing: [], counts: { 1: 1, 2: 1, 3: 1 } }]);

    render(
      <TestProviders>
        <RoutinesBlock />
      </TestProviders>,
    );

    const card = (await screen.findByText('Morning')).closest('li')!;
    expect(within(card).getByText('Complete today')).toBeInTheDocument();
  });

  it('shows nothing when the User has no Routines', async () => {
    mockApi([]);

    const { container } = render(
      <TestProviders>
        <RoutinesBlock />
      </TestProviders>,
    );

    await vi.waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith(expect.stringContaining('/routines/today')),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the Routine complete before the last Entry syncs while offline', async () => {
    mockApi([morning]);
    addPendingEntryCreate({
      userId: 1,
      habitDefinitionId: 3,
      type: 'custom',
      date: '2026-11-28',
      data: {},
      recordedOn: '2026-11-28',
    });

    render(
      <TestProviders>
        <RoutinesBlock />
      </TestProviders>,
    );

    const card = (await screen.findByText('Morning')).closest('li')!;
    expect(await within(card).findByText('Complete today')).toBeInTheDocument();
  });
});
