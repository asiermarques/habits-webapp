import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { HabitDefinition, SummaryMetrics, User } from '@habitsapp/shared';
import { SummaryCards } from '../SummaryCards';
import { TestProviders } from '@/test/test-utils';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const users: User[] = [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];

const habit = (id: number, name: string, paused = false): HabitDefinition => ({
  id, userId: 1, name, type: 'custom', positive: true, color: '#3b82f6', createdAt: 'now',
  hasEntries: true, entryCount: 1, archived: false, paused,
});

const summary: SummaryMetrics = {
  rangeStart: '2026-10-31',
  rangeEnd: '2026-11-29',
  mostRegistered: { habitDefinitionId: 1, count: 3 },
  leastRegistered: { habitDefinitionId: 2, count: 1 },
  badHabitsTotalCost: 0,
  activeHabitsCount: 2,
};

describe('SummaryCards', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('counts only the habits that are not paused in "of N total"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: string) => {
        if (input.endsWith('/users')) return Promise.resolve(jsonResponse(users));
        if (input.includes('/habit-definitions'))
          return Promise.resolve(
            jsonResponse([habit(1, 'Reading'), habit(2, 'Cooking'), habit(3, 'Running', true)]),
          );
        if (input.includes('/metrics/summary')) return Promise.resolve(jsonResponse(summary));
        return Promise.resolve(jsonResponse({}));
      }),
    );

    render(
      <TestProviders>
        <SummaryCards />
      </TestProviders>,
    );

    expect(await screen.findByText('of 2')).toBeInTheDocument();
  });
});
