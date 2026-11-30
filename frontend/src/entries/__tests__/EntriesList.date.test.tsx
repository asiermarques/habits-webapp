import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Entry, HabitDefinition, User } from '@habitsapp/shared';
import { EntriesList } from '../EntriesList';
import { addPendingEntryCreate, discardAllPending } from '../offlineStore';
import { TestProviders } from '@/test/test-utils';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const users: User[] = [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];

const running: HabitDefinition = {
  id: 11, userId: 1, name: 'Running', type: 'workout', positive: true,
  color: '#22c55e', createdAt: 'now', hasEntries: true, entryCount: 2, archived: false, paused: false,
};

const entry = (id: number, date: string, duration: number): Entry => ({
  id, habitDefinitionId: 11, userId: 1, date, createdAt: 'now', type: 'workout', data: { duration },
});

function stubFetch(items: Entry[], nextCursor: string | null = null) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((input: string) => {
      if (input.endsWith('/users')) return Promise.resolve(jsonResponse(users));
      if (input.includes('/habit-definitions')) return Promise.resolve(jsonResponse([running]));
      if (input.includes('/entries')) return Promise.resolve(jsonResponse({ items, nextCursor }));
      return Promise.resolve(jsonResponse({}));
    }),
  );
}

const renderList = () =>
  render(
    <TestProviders>
      <EntriesList date="2026-11-29" onEdit={vi.fn()} />
    </TestProviders>,
  );

describe('EntriesList for one day', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    discardAllPending();
    localStorage.clear();
  });

  it('shows only the Entries dated that day', async () => {
    stubFetch([entry(2, '2026-11-29', 28), entry(1, '2026-11-28', 41)]);
    renderList();

    expect(await screen.findByText(/28 min/)).toBeInTheDocument();
    expect(screen.queryByText(/41 min/)).not.toBeInTheDocument();
  });

  it('includes an Entry of that day queued offline', async () => {
    addPendingEntryCreate({
      userId: 1, habitDefinitionId: 11, type: 'workout', date: '2026-11-29', data: { duration: 12 },
    });
    stubFetch([]);
    renderList();

    expect(await screen.findByText(/12 min/)).toBeInTheDocument();
  });

  it('says nothing was marked that day when there is no Entry', async () => {
    stubFetch([entry(1, '2026-11-28', 41)]);
    renderList();

    expect(await screen.findByText('Nothing marked today yet.')).toBeInTheDocument();
  });

  it('offers no "see more", even when older pages exist', async () => {
    stubFetch([entry(2, '2026-11-29', 28)], 'next-cursor');
    renderList();

    await screen.findByText(/28 min/);
    expect(screen.queryByRole('button', { name: /see more/i })).not.toBeInTheDocument();
  });
});
