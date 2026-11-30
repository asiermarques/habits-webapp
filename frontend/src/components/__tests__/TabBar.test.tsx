import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HabitDefinition, User } from '@habitsapp/shared';
import { TabBar } from '../TabBar';
import { TestProviders } from '@/test/test-utils';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const aUser: User = { id: 1, name: 'Alice', isDefault: true, createdAt: 'now' };
const aHabit: HabitDefinition = {
  id: 10, userId: 1, name: 'Reading', type: 'custom', positive: true,
  color: '#3b82f6', createdAt: 'now', hasEntries: false, entryCount: 0, archived: false, paused: false,
};

type Stub = { users?: User[]; habits?: HabitDefinition[]; rewards?: unknown[]; history?: unknown[] };

function stubFetch({ users = [], habits = [], rewards = [], history = [] }: Stub) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((input: string) => {
      if (input.endsWith('/users')) return Promise.resolve(jsonResponse(users));
      if (input.includes('/habit-definitions')) return Promise.resolve(jsonResponse(habits));
      if (input.includes('/rewards/history')) return Promise.resolve(jsonResponse(history));
      if (input.includes('/rewards')) return Promise.resolve(jsonResponse(rewards));
      return Promise.resolve(jsonResponse([]));
    }),
  );
}

function renderAt(path = '/') {
  return render(
    <TestProviders initialPath={path}>
      <TabBar />
    </TestProviders>,
  );
}

describe('TabBar', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    stubFetch({});
  });

  it('links the four destinations', () => {
    renderAt();

    expect(screen.getByRole('link', { name: 'Today' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Journal' })).toHaveAttribute('href', '/journal');
    expect(screen.getByRole('link', { name: 'Rewards' })).toHaveAttribute('href', '/rewards');
    expect(screen.getByRole('link', { name: 'Metrics' })).toHaveAttribute('href', '/metrics');
  });

  it('marks only the current destination', () => {
    renderAt('/journal');

    expect(screen.getByRole('link', { name: 'Journal' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current');
  });

  it('marks no destination on Settings', () => {
    renderAt('/settings/habits');

    for (const name of ['Today', 'Journal', 'Rewards', 'Metrics']) {
      expect(screen.getByRole('link', { name })).not.toHaveAttribute('aria-current');
    }
  });

  it('disables logging when there is no active user', () => {
    stubFetch({ habits: [aHabit] });
    renderAt();

    expect(screen.getByLabelText('Log entry')).toBeDisabled();
  });

  it('disables logging when the user has no habits', async () => {
    stubFetch({ users: [aUser] });
    renderAt();

    await waitFor(() => expect(screen.getByLabelText('Log entry')).toBeDisabled());
  });

  it('does not offer a Paused Habit in the log picker', async () => {
    stubFetch({
      users: [aUser],
      habits: [aHabit, { ...aHabit, id: 11, name: 'Running', paused: true }],
    });
    const user = userEvent.setup();
    renderAt();

    await waitFor(() => expect(screen.getByLabelText('Log entry')).not.toBeDisabled());
    await user.click(screen.getByLabelText('Log entry'));
    await user.click(await screen.findByRole('combobox', { name: /habit/i }));

    expect(await screen.findByRole('option', { name: /Reading/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Running/ })).not.toBeInTheDocument();
  });

  it('opens the log dialog from the centre button', async () => {
    stubFetch({ users: [aUser], habits: [aHabit] });
    const user = userEvent.setup();
    renderAt();

    await waitFor(() => expect(screen.getByLabelText('Log entry')).not.toBeDisabled());
    await user.click(screen.getByLabelText('Log entry'));

    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Log entry'));
  });

  it('says on the Rewards tab when there is money to move', async () => {
    stubFetch({
      users: [aUser],
      habits: [aHabit],
      rewards: [{ id: 1, prompts: [{ weekStart: '2026-11-16', amount: 7.5, transferred: false }] }],
    });
    renderAt();

    expect(await screen.findByRole('link', { name: 'Rewards, money to move' })).toHaveAttribute(
      'href',
      '/rewards',
    );
  });

  it('counts closed Rewards with prompts still to move, and not marked ones', async () => {
    stubFetch({
      users: [aUser],
      habits: [aHabit],
      rewards: [{ id: 1, prompts: [{ weekStart: '2026-11-16', amount: 7.5, transferred: true }] }],
      history: [{ id: 2, prompts: [{ weekStart: '2026-11-09', amount: 4, transferred: false }] }],
    });
    renderAt();

    expect(await screen.findByRole('link', { name: 'Rewards, money to move' })).toBeInTheDocument();
  });

  it('shows a plain Rewards tab when nothing is left to move', async () => {
    stubFetch({
      users: [aUser],
      habits: [aHabit],
      rewards: [{ id: 1, prompts: [{ weekStart: '2026-11-16', amount: 7.5, transferred: true }] }],
    });
    renderAt();

    await waitFor(() => expect(screen.getByLabelText('Log entry')).not.toBeDisabled());
    expect(screen.getByRole('link', { name: 'Rewards' })).toBeInTheDocument();
  });
});
