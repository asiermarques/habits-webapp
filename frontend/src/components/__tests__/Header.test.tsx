import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from '@habitsapp/shared';
import { Header } from '../Header';
import { addPendingEntryCreate } from '@/entries/offlineStore';
import { recordDrainFailure, recordDrainSuccess } from '@/entries/syncStatus';
import { TestProviders } from '@/test/test-utils';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const aUser: User = { id: 1, name: 'Alice', isDefault: true, createdAt: 'now' };
const bUser: User = { id: 2, name: 'Bob', isDefault: false, createdAt: 'now' };

function stubFetch({ users, habits }: { users: User[]; habits: unknown[] }) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((input: string) => {
      if (input.endsWith('/users')) return Promise.resolve(jsonResponse(users));
      if (input.includes('/habit-definitions')) return Promise.resolve(jsonResponse(habits));
      return Promise.resolve(jsonResponse([]));
    }),
  );
}

describe('Header', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    stubFetch({ users: [], habits: [] });
    recordDrainSuccess(); // reset any failure streak left over from a previous test
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
  });

  it('shows the app title and the settings gear, and leaves navigation to the tab bar', () => {
    render(
      <TestProviders initialPath="/">
        <Header />
      </TestProviders>,
    );

    expect(screen.getByText('Habits')).toBeInTheDocument();
    expect(screen.getByLabelText('Settings')).toHaveAttribute('href', '/settings');
    expect(screen.queryByLabelText('Log entry')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Back to settings')).not.toBeInTheDocument();
  });

  it('marks the gear as the current page on the Settings index', () => {
    render(
      <TestProviders initialPath="/settings">
        <Header />
      </TestProviders>,
    );

    expect(screen.getByLabelText('Settings')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Habits')).toBeInTheDocument();
  });

  it('offers the way back to the Settings index from a Settings page', () => {
    render(
      <TestProviders initialPath="/settings/habits">
        <Header />
      </TestProviders>,
    );

    expect(screen.getByLabelText('Back to settings')).toHaveAttribute('href', '/settings');
    expect(screen.queryByText('Habits')).not.toBeInTheDocument();
  });

  it('hides the user switcher when there are zero or one users', async () => {
    stubFetch({ users: [aUser], habits: [] });

    render(
      <TestProviders initialPath="/">
        <Header />
      </TestProviders>,
    );

    await waitFor(() => expect(screen.queryByLabelText('Switch user')).not.toBeInTheDocument());
  });

  it('shows the user switcher when there are multiple users', async () => {
    stubFetch({ users: [aUser, bUser], habits: [] });

    render(
      <TestProviders initialPath="/">
        <Header />
      </TestProviders>,
    );

    await waitFor(() => expect(screen.getByLabelText('Switch user')).toBeInTheDocument());
    expect(screen.getByText('Alice')).toBeInTheDocument();
  });

  it('shows no pending indicator when nothing is pending', () => {
    render(
      <TestProviders initialPath="/">
        <Header />
      </TestProviders>,
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows how many changes are pending, also on a Settings page', async () => {
    addPendingEntryCreate({ userId: 1, habitDefinitionId: 10, type: 'custom', date: '2026-08-01', data: {} });
    addPendingEntryCreate({ userId: 1, habitDefinitionId: 10, type: 'custom', date: '2026-08-02', data: {} });
    addPendingEntryCreate({ userId: 1, habitDefinitionId: 10, type: 'custom', date: '2026-08-03', data: {} });

    render(
      <TestProviders initialPath="/settings/habits">
        <Header />
      </TestProviders>,
    );

    expect(screen.getByRole('status')).toHaveTextContent('3');
    // Doesn't crowd out the way back to the Settings index.
    expect(screen.getByLabelText('Back to settings')).toBeInTheDocument();
  });

  it('shows a failing state with a manual retry once sync has failed repeatedly (US-007)', () => {
    addPendingEntryCreate({ userId: 1, habitDefinitionId: 10, type: 'custom', date: '2026-08-01', data: {} });
    recordDrainFailure();
    recordDrainFailure();
    recordDrainFailure();

    render(
      <TestProviders initialPath="/">
        <Header />
      </TestProviders>,
    );

    expect(screen.getByRole('status')).toHaveTextContent(/failing|couldn't sync/i);
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('stays in the neutral pending state while offline, even if sync was failing before connectivity dropped (US-007)', () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    addPendingEntryCreate({ userId: 1, habitDefinitionId: 10, type: 'custom', date: '2026-08-01', data: {} });
    recordDrainFailure();
    recordDrainFailure();
    recordDrainFailure();

    render(
      <TestProviders initialPath="/">
        <Header />
      </TestProviders>,
    );

    expect(screen.getByRole('status')).not.toHaveTextContent(/failing|couldn't sync/i);
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('re-triggers a drain when the manual retry is clicked', async () => {
    addPendingEntryCreate({ userId: 1, habitDefinitionId: 10, type: 'custom', date: '2026-08-01', data: {} });
    recordDrainFailure();
    recordDrainFailure();
    recordDrainFailure();
    const user = userEvent.setup();
    const fetchSpy = vi.mocked(window.fetch);

    render(
      <TestProviders initialPath="/">
        <Header />
      </TestProviders>,
    );

    fetchSpy.mockClear();
    await user.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() =>
      expect(fetchSpy.mock.calls.some(([input]) => String(input).includes('/entries'))).toBe(true),
    );
  });
});
