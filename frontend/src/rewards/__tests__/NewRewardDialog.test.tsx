import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActiveReward, HabitDefinition, Routine } from '@habitsapp/shared';
import { NewRewardDialog } from '../NewRewardDialog';
import { apiFetch } from '@/lib/api';
import { TestProviders } from '@/test/test-utils';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

const habit = (id: number, name: string, positive = true): HabitDefinition => ({
  id, userId: 1, name, type: 'custom', positive, color: '#3b82f6', createdAt: 'now',
  hasEntries: false, entryCount: 0, archived: false, paused: false,
});

const routine = (id: number, name: string, habitDefinitionIds: number[]): Routine => ({
  id, userId: 1, name, habitDefinitionIds, createdAt: 'now',
});

// Running (1) has its own Reward; Reading (2) and Writing (3) are free; Fast
// food (4) is negative.
const habits = [habit(1, 'Running'), habit(2, 'Reading'), habit(3, 'Writing'), habit(4, 'Fast food', false)];
const runningReward = { id: 9, habitDefinitionId: 1, routine: undefined, prompts: [] } as unknown as ActiveReward;

function mockApi({ routines = [] as Routine[], rewards = [runningReward] } = {}) {
  apiFetchMock.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === '/users') return [{ id: 1, name: 'Alice', isDefault: true, createdAt: 'now' }];
    if (path.startsWith('/habit-definitions')) return habits;
    if (path.startsWith('/routines')) return routines;
    if (path === '/rewards' && init?.method === 'POST') return { id: 10 };
    if (path.startsWith('/rewards')) return rewards;
    return {};
  });
}

const renderDialog = (onClose = vi.fn()) =>
  render(
    <TestProviders>
      <NewRewardDialog open onClose={onClose} />
    </TestProviders>,
  );

async function openTargets(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('combobox', { name: 'What is it for?' }));
}

describe('NewRewardDialog', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    localStorage.clear();
  });

  it('offers the positive habits that have no Reward yet', async () => {
    mockApi();
    const user = userEvent.setup();
    renderDialog();

    await openTargets(user);

    expect(await screen.findByRole('option', { name: 'Reading' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Writing' })).toBeInTheDocument();
  });

  it('leaves out a habit that already has a Reward', async () => {
    mockApi();
    const user = userEvent.setup();
    renderDialog();

    await openTargets(user);

    await screen.findByRole('option', { name: 'Reading' });
    expect(screen.queryByRole('option', { name: 'Running' })).not.toBeInTheDocument();
  });

  it('leaves out negative habits', async () => {
    mockApi();
    const user = userEvent.setup();
    renderDialog();

    await openTargets(user);

    await screen.findByRole('option', { name: 'Reading' });
    expect(screen.queryByRole('option', { name: 'Fast food' })).not.toBeInTheDocument();
  });

  it('offers a Routine none of whose habits is covered', async () => {
    mockApi({ routines: [routine(5, 'Morning', [2, 3])] });
    const user = userEvent.setup();
    renderDialog();

    await openTargets(user);

    expect(await screen.findByRole('option', { name: 'Routine · Morning' })).toBeInTheDocument();
  });

  it('leaves out a Routine with a habit already covered by a Reward', async () => {
    mockApi({ routines: [routine(5, 'Morning', [2, 3]), routine(6, 'Training', [1, 3])] });
    const user = userEvent.setup();
    renderDialog();

    await openTargets(user);

    await screen.findByRole('option', { name: 'Routine · Morning' });
    expect(screen.queryByRole('option', { name: 'Routine · Training' })).not.toBeInTheDocument();
  });

  it('leaves out the habits of a rewarded Routine', async () => {
    const morningReward = {
      id: 8, habitDefinitionId: null, routine: { id: 5, name: 'Morning', habitDefinitionIds: [2, 3], previousMembers: [] }, prompts: [],
    } as unknown as ActiveReward;
    mockApi({ routines: [routine(5, 'Morning', [2, 3])], rewards: [morningReward] });
    renderDialog();

    expect(await screen.findByText('Every positive habit and routine already has a reward.')).toBeInTheDocument();
  });

  it('shows the reward form only once a target is chosen', async () => {
    mockApi();
    const user = userEvent.setup();
    renderDialog();

    await openTargets(user);
    expect(screen.queryByRole('button', { name: 'Create reward' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'Reading' }));

    expect(await screen.findByRole('button', { name: 'Create reward' })).toBeInTheDocument();
  });

  it('creates the Reward for the chosen habit', async () => {
    mockApi();
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderDialog(onClose);

    await openTargets(user);
    await user.click(await screen.findByRole('option', { name: 'Reading' }));
    await user.type(screen.getByLabelText('Name'), 'Books');
    await user.type(screen.getByLabelText('Price'), '30');
    await user.type(screen.getByLabelText('Per day'), '2');
    await user.click(screen.getByRole('button', { name: 'Create reward' }));

    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/rewards',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ userId: 1, habitDefinitionId: 2, kind: 'priced', name: 'Books', price: 30, tariff: 2 }),
      }),
    );
  });
});
