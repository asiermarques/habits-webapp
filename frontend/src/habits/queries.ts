import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  HabitDefinition,
  CreateHabitDefinitionBody,
  UpdateHabitDefinitionBody,
} from '@habitsapp/shared';
import { apiFetch } from '@/lib/api';
import { todayIso } from '@/entries/date';

export const habitDefinitionsKey = (userId: number) =>
  ['habit-definitions', userId] as const;

const activeOnly = (habits: HabitDefinition[]) => habits.filter((h) => !h.archived);
const archivedOnly = (habits: HabitDefinition[]) => habits.filter((h) => h.archived);
const unpausedOnly = (habits: HabitDefinition[]) => habits.filter((h) => !h.archived && !h.paused);
const pausedOnly = (habits: HabitDefinition[]) => habits.filter((h) => !h.archived && h.paused);

function useAllHabitDefinitionsQuery<T>(userId: number, select: (habits: HabitDefinition[]) => T) {
  return useQuery({
    queryKey: habitDefinitionsKey(userId),
    enabled: userId > 0,
    queryFn: () =>
      apiFetch<HabitDefinition[]>(`/habit-definitions?userId=${userId}`),
    select,
  });
}

// The habits the User still tracks: the log picker, Home, Settings and Metrics
// all read this, so an Archived Habit is out of every one of them. Changes
// through the mutations below (plus a backup import, which invalidates the same
// key) or on another device, where DataVersionSync picks them up.
export function useHabitDefinitionsQuery(userId: number) {
  return useAllHabitDefinitionsQuery(userId, activeOnly);
}

// The Archived Habits, for the Settings Archived group and the Metrics Archived section.
export function useArchivedHabitDefinitionsQuery(userId: number) {
  return useAllHabitDefinitionsQuery(userId, archivedOnly);
}

// The habits that can be logged now: the log picker and the Routine form read
// this, so a Paused Habit is offered in neither.
export function useUnpausedHabitDefinitionsQuery(userId: number) {
  return useAllHabitDefinitionsQuery(userId, unpausedOnly);
}

// The Paused Habits, for the Metrics Paused section.
export function usePausedHabitDefinitionsQuery(userId: number) {
  return useAllHabitDefinitionsQuery(userId, pausedOnly);
}

export function useCreateHabitDefinition(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<CreateHabitDefinitionBody, 'userId'>) =>
      apiFetch<HabitDefinition>('/habit-definitions', {
        method: 'POST',
        body: { userId, ...body },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: habitDefinitionsKey(userId) }),
  });
}


export function useUpdateHabitDefinition(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateHabitDefinitionBody & { id: number }) =>
      apiFetch<HabitDefinition>(`/habit-definitions/${id}`, { method: 'PUT', body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: habitDefinitionsKey(userId) });
      // A habit that turns negative abandons its Reward server-side.
      qc.invalidateQueries({ queryKey: ['rewards'] });
      // A habit that is deleted or turns negative leaves its Routines.
      qc.invalidateQueries({ queryKey: ['routines'] });
    },
  });
}

// Deleting a habit completely, or archiving it, both change what the Entries feed:
// the log, the metrics, the Pot of a Reward and Routine completion. The server
// also abandons the habit's Reward and takes it out of its Routines.
function invalidateAfterRetiring(qc: ReturnType<typeof useQueryClient>, userId: number) {
  qc.invalidateQueries({ queryKey: habitDefinitionsKey(userId) });
  qc.invalidateQueries({ queryKey: ['entries'] });
  qc.invalidateQueries({ queryKey: ['metrics'] });
  qc.invalidateQueries({ queryKey: ['rewards'] });
  qc.invalidateQueries({ queryKey: ['routines'] });
}

export function useDeleteHabitDefinition(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<void>(`/habit-definitions/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidateAfterRetiring(qc, userId),
  });
}

export function useArchiveHabitDefinition(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<HabitDefinition>(`/habit-definitions/${id}/archive`, { method: 'POST' }),
    onSuccess: () => invalidateAfterRetiring(qc, userId),
  });
}

// Pausing takes the habit out of its Routines (deleting a Routine left with one
// habit and abandoning its Reward) and out of the Metrics main view; resuming
// puts it back in Metrics and in its Reward's earning. Both are dated with the
// User's local day.
function usePauseToggle(userId: number, action: 'pause' | 'resume') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<HabitDefinition>(`/habit-definitions/${id}/${action}`, {
        method: 'POST',
        body: { userId, today: todayIso() },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: habitDefinitionsKey(userId) });
      qc.invalidateQueries({ queryKey: ['metrics'] });
      qc.invalidateQueries({ queryKey: ['rewards'] });
      qc.invalidateQueries({ queryKey: ['routines'] });
    },
  });
}

export function usePauseHabitDefinition(userId: number) {
  return usePauseToggle(userId, 'pause');
}

export function useResumeHabitDefinition(userId: number) {
  return usePauseToggle(userId, 'resume');
}
