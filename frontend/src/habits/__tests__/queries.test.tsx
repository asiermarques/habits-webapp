import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { useArchiveHabitDefinition, useDeleteHabitDefinition, useUpdateHabitDefinition } from '../queries';
import { makeQueryClient } from '@/test/test-utils';
import { apiFetch } from '@/lib/api';

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

const apiFetchMock = vi.mocked(apiFetch);

function setup() {
  const qc = makeQueryClient();
  const invalidate = vi.spyOn(qc, 'invalidateQueries');
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { invalidate, wrapper };
}

const invalidatedRoots = (spy: ReturnType<typeof setup>['invalidate']) =>
  spy.mock.calls.map((c) => (c[0]?.queryKey as string[])[0]);

describe('habit definition mutations and Rewards', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    apiFetchMock.mockResolvedValue({});
  });

  // A habit that turns negative or is deleted abandons its Reward server-side,
  // so the Rewards the screen holds are stale the moment the mutation succeeds.
  it('refreshes Rewards after a habit is updated', async () => {
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useUpdateHabitDefinition(1), { wrapper });

    result.current.mutate({ id: 5, positive: false });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidatedRoots(invalidate)).toContain('rewards');
  });

  it('refreshes Rewards after a habit is deleted', async () => {
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useDeleteHabitDefinition(1), { wrapper });

    result.current.mutate(5);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidatedRoots(invalidate)).toContain('rewards');
  });

  // Deleting completely removes Entries, which feed the log, the metrics, the Pot
  // and today's Routine completion; archiving hides them from the same places.
  type RetireHook = () => { mutate: (id: number) => void; isSuccess: boolean };
  it.each<[string, RetireHook]>([
    ['deleted completely', () => useDeleteHabitDefinition(1)],
    ['archived', () => useArchiveHabitDefinition(1)],
  ])('refreshes everything derived from Entries after a habit is %s', async (_label, hook) => {
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(hook, { wrapper });

    result.current.mutate(5);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const roots = invalidatedRoots(invalidate);
    for (const root of ['habit-definitions', 'entries', 'metrics', 'rewards', 'routines']) {
      expect(roots).toContain(root);
    }
  });

  it('posts to the archive endpoint', async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useArchiveHabitDefinition(1), { wrapper });

    result.current.mutate(5);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiFetchMock).toHaveBeenCalledWith('/habit-definitions/5/archive', { method: 'POST' });
  });
});
