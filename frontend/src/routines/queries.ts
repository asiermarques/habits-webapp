import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateRoutineBody,
  Routine,
  RoutineToday,
  UpdateRoutineBody,
} from '@habitsapp/shared';
import { apiFetch } from '@/lib/api';
import { todayIso } from '@/entries/date';

export const routinesKey = (userId: number) => ['routines', 'list', userId] as const;

// Today's standing is windowed against the User's local day, so the day is part
// of the cache identity (as for rewards): a session left open across midnight
// rolls over instead of serving yesterday's completion.
export const routinesTodayKey = (userId: number, today: string = todayIso()) =>
  ['routines', 'today', userId, today] as const;

export function useRoutinesQuery(userId: number) {
  return useQuery({
    queryKey: routinesKey(userId),
    enabled: userId > 0,
    queryFn: () => apiFetch<Routine[]>(`/routines?userId=${userId}`),
  });
}

// Refreshed with the `entries` invalidation path and by DataVersionSync, which
// invalidates the `routines` prefix.
export function useRoutinesTodayQuery(userId: number) {
  const today = todayIso();
  return useQuery({
    queryKey: routinesTodayKey(userId, today),
    enabled: userId > 0,
    queryFn: () => apiFetch<RoutineToday[]>(`/routines/today?userId=${userId}&today=${today}`),
  });
}

// Routine management needs a connection, like Habit Definitions: apiFetch throws
// an OfflineError that the global handler turns into the "you're offline" toast,
// and nothing is queued.
export function useCreateRoutine(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<CreateRoutineBody, 'userId'>) =>
      apiFetch<Routine>('/routines', { method: 'POST', body: { userId, ...body } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['routines'] }),
  });
}

export function useUpdateRoutine(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Omit<UpdateRoutineBody, 'userId'> & { id: number }) =>
      // `today` tells the server which weeks have settled: a membership change
      // reaches only the ones that have not (BR-005).
      apiFetch<Routine>(`/routines/${id}`, {
        method: 'PUT',
        body: { userId, ...body, today: todayIso() },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['routines'] });
      // A rewarded Routine's Pot is judged with its members.
      qc.invalidateQueries({ queryKey: ['rewards'] });
    },
  });
}

export function useDeleteRoutine(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<void>(`/routines/${id}?userId=${userId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['routines'] });
      // Deleting a Routine abandons its Reward server-side.
      qc.invalidateQueries({ queryKey: ['rewards'] });
    },
  });
}
