import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ActiveReward } from '@habitsapp/shared';
import { todayIso } from '@/entries/date';
import { totalToMove } from './pendingOverlay';
import { settleRewards, useRewardHistoryQuery, useRewardsQuery } from './queries';

// A Pot capped at its price means a settlement reached it: ask the server to
// record the achievement, which moves the Reward out of the active list. Runs
// wherever active Rewards are shown (Today and Rewards).
export function useSettleReachedRewards(rewards: readonly ActiveReward[], userId: number) {
  const qc = useQueryClient();
  const today = todayIso();
  const reachedKey = rewards
    .filter((r) => r.kind === 'priced' && r.pot >= r.price)
    .map((r) => r.id)
    .join(',');
  useEffect(() => {
    if (reachedKey !== '' && userId > 0) void settleRewards(qc, userId, today);
  }, [reachedKey, userId, today, qc]);
}

// Money the User still has to move across every Reward, active or closed: the
// sum of the unmarked weekly prompts, as the server last reported them. Drives
// the strip on Today and the clay dot on the Rewards tab.
export function useMoneyToMove(userId: number): number {
  const { data: rewards } = useRewardsQuery(userId);
  const { data: history } = useRewardHistoryQuery(userId);
  const active = Array.isArray(rewards) ? rewards : [];
  const closed = Array.isArray(history) ? history : [];
  return [...active, ...closed].reduce((sum, r) => sum + totalToMove(r.prompts ?? []), 0);
}
