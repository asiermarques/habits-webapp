import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HabitDefinition } from '@habitsapp/shared';
import { HabitsSection } from '../HabitsSection';
import { apiFetch } from '@/lib/api';
import { setActiveLocale } from '@/lib/i18n';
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
  archived: false, paused: false,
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

const callsTo = (method: string) =>
  apiFetchMock.mock.calls.filter(([, opts]) => (opts as { method?: string } | undefined)?.method === method);

function renderSection() {
  render(
    <TestProviders>
      <HabitsSection />
    </TestProviders>,
  );
}

describe('HabitsSection delete / archive', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });
  afterEach(() => setActiveLocale('en'));

  it('keeps the plain delete for a habit without Entries', async () => {
    mockApi([habit({ id: 1, name: 'Running' })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Delete Running' }));

    expect(screen.getByText('This action cannot be undone.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete completely' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(callsTo('DELETE')).toEqual([['/habit-definitions/1', { method: 'DELETE' }]]);
  });

  it('offers Archive and Delete completely for a habit with Entries, naming how many go', async () => {
    mockApi([habit({ id: 1, name: 'Running', hasEntries: true, entryCount: 12 })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Delete Running' }));

    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/Running and its 12 entries will be deleted permanently/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Delete completely' })).toBeInTheDocument();
  });

  it('uses the singular for exactly one Entry', async () => {
    mockApi([habit({ id: 1, name: 'Running', hasEntries: true, entryCount: 1 })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Delete Running' }));

    expect(screen.getByText(/Running and its 1 entry will be deleted permanently/)).toBeInTheDocument();
  });

  it('reads in Spanish with the plural and the button "Eliminar por completo"', async () => {
    setActiveLocale('es');
    mockApi([habit({ id: 1, name: 'Correr', hasEntries: true, entryCount: 3 })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Eliminar Correr' }));

    expect(screen.getByText(/3 entradas/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar por completo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archivar' })).toBeInTheDocument();
  });

  it('deletes completely on confirm', async () => {
    mockApi([habit({ id: 4, name: 'Running', hasEntries: true, entryCount: 2 })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Delete Running' }));
    await user.click(screen.getByRole('button', { name: 'Delete completely' }));

    expect(callsTo('DELETE')).toEqual([['/habit-definitions/4', { method: 'DELETE' }]]);
  });

  it('archives on confirm', async () => {
    mockApi([habit({ id: 4, name: 'Running', hasEntries: true, entryCount: 2 })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: 'Delete Running' }));
    await user.click(screen.getByRole('button', { name: 'Archive' }));

    expect(callsTo('POST')).toEqual([['/habit-definitions/4/archive', { method: 'POST' }]]);
  });
});

describe('HabitsSection Archived group', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });

  it('shows no Archived group without Archived Habits', async () => {
    mockApi([habit({ id: 1, name: 'Running' })]);
    renderSection();

    await screen.findByText('Running');
    expect(screen.queryByRole('button', { name: /Archived/ })).not.toBeInTheDocument();
  });

  it('lists Archived Habits apart from the active ones, collapsed until expanded', async () => {
    mockApi([
      habit({ id: 1, name: 'Running' }),
      habit({ id: 2, name: 'Old reading', type: 'custom', color: '#16a34a', hasEntries: true, entryCount: 5, archived: true, paused: false }),
      habit({ id: 3, name: 'Old rowing', hasEntries: true, entryCount: 2, archived: true, paused: false }),
    ]);
    const user = userEvent.setup();
    renderSection();

    await screen.findByText('Running');
    // Not in the active list, and the group is collapsed.
    expect(screen.queryByRole('button', { name: 'Delete Old reading' })).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /Archived/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Old reading')).not.toBeInTheDocument();

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Old reading')).toBeInTheDocument();
    expect(screen.getByText('Old rowing')).toBeInTheDocument();
  });

  it('offers only Delete completely on an Archived row, and confirms with the Entry count', async () => {
    mockApi([habit({ id: 2, name: 'Old reading', type: 'custom', hasEntries: true, entryCount: 12, archived: true, paused: false })]);
    const user = userEvent.setup();
    renderSection();

    await user.click(await screen.findByRole('button', { name: /Archived/ }));
    const row = screen.getByText('Old reading').closest('li')!;
    expect(within(row).getAllByRole('button')).toHaveLength(1);

    await user.click(within(row).getByRole('button', { name: 'Delete completely Old reading' }));

    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/Old reading and its 12 entries will be deleted permanently/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete completely' }));
    expect(callsTo('DELETE')).toEqual([['/habit-definitions/2', { method: 'DELETE' }]]);
  });
});
