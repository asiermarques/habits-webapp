import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type {
  ActiveReward,
  CreateRewardInput,
  Reward,
  RewardHistoryItem,
  TransferPromptStatus,
} from '@habitsapp/shared';
import { apiFetch } from '@/lib/api';
import { todayIso } from '@/entries/date';

// The Pot is windowed against the User's local day, so that day is part of the
// identity of the cached value (as for metrics): a session left open across
// midnight rolls to the new day instead of serving yesterday's Pot.
export const rewardsKey = (userId: number, today: string = todayIso()) =>
  ['rewards', userId, today] as const;

// Active Rewards of one User, each with its derived Pot. Changes through the mutation below or on another
// device, where DataVersionSync invalidates the `rewards` prefix.
export function useRewardsQuery(userId: number) {
  const today = todayIso();
  return useQuery({
    queryKey: rewardsKey(userId, today),
    enabled: userId > 0,
    queryFn: () => apiFetch<ActiveReward[]>(`/rewards?userId=${userId}&today=${today}`),
  });
}

export function useCreateReward(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<CreateRewardInput, 'userId'>) =>
      apiFetch<Reward>('/rewards', { method: 'POST', body: { userId, ...body } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rewards'] }),
  });
}

export function useUpdateReward(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...fields
    }: {
      id: number;
    } & ({ name: string; price: number; tariff: number } | { tariff: number })) =>
      apiFetch<Reward>(`/rewards/${id}`, {
        method: 'PUT',
        body: { userId, today: todayIso(), ...fields },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rewards'] }),
  });
}

// Priced -> continuous: closes the Priced Reward and starts a Continuous one.
export function useSwitchToContinuous(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, tariff }: { id: number; tariff: number }) =>
      apiFetch<Reward>(`/rewards/${id}/switch-to-continuous`, {
        method: 'POST',
        body: { userId, today: todayIso(), tariff },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rewards'] }),
  });
}

export function useAbandonReward(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<Reward>(`/rewards/${id}/abandon`, {
        method: 'POST',
        body: { userId, today: todayIso() },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rewards'] }),
  });
}

// Records that the money for one weekly prompt was moved, for its full amount.
// Needs a connection, like the rest of Reward management.
export function useMarkTransferred(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rewardId, weekStart }: { rewardId: number; weekStart: string }) =>
      apiFetch<TransferPromptStatus>(`/rewards/${rewardId}/transfers`, {
        method: 'POST',
        body: { userId, weekStart, today: todayIso() },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rewards'] }),
  });
}

export const rewardHistoryKey = (userId: number) => ['rewards', 'history', userId] as const;

// Achieved and abandoned Rewards, with the Pot they ended at.
export function useRewardHistoryQuery(userId: number) {
  return useQuery({
    queryKey: rewardHistoryKey(userId),
    enabled: userId > 0,
    queryFn: () => apiFetch<RewardHistoryItem[]>(`/rewards/history?userId=${userId}&today=${todayIso()}`),
  });
}

// Asks the server to record the active -> achieved transition for every Reward
// whose Pot has reached its price. Idempotent on the server. Uses apiFetch
// directly rather than a mutation: it is a background signal whose failure
// (typically offline) must stay silent — the next visit retries it.
export async function settleRewards(
  qc: QueryClient,
  userId: number,
  today: string,
): Promise<void> {
  try {
    const { achieved } = await apiFetch<{ achieved: number[] }>('/rewards/settle', {
      method: 'POST',
      body: { userId, today },
    });
    if (achieved.length > 0) await qc.invalidateQueries({ queryKey: ['rewards'] });
  } catch {
    // Offline or transient: nothing is lost, the Reward is still derived as capped.
  }
}
