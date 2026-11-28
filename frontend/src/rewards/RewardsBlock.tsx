import { firstWeekMinimum } from '@habitsapp/shared/pot';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { usePendingEntries, usePendingOps } from '@/entries/queries';
import { useUserContext } from '@/users/UserContext';
import { useSettingsQuery } from '@/settings/queries';
import { formatCurrency } from '@/lib/currency';
import { t } from '@/lib/i18n';
import { todayIso } from '@/entries/date';
import { overlayPendingPot, totalToMove, totalTransferred } from './pendingOverlay';
import { TransferPrompts } from './TransferPrompts';
import { settleRewards, useRewardsQuery } from './queries';

// Home block above the weekly chart: each active Reward as progress toward its
// price, always as money. The Pot is 0 until accrual lands (US-002).
export function RewardsBlock() {
  const { activeUser } = useUserContext();
  const { data: rewards = [] } = useRewardsQuery(activeUser?.id ?? 0);
  const { data: settings } = useSettingsQuery();
  const qc = useQueryClient();
  const today = todayIso();
  const userId = activeUser?.id ?? 0;
  const pendingCreates = usePendingEntries(userId);
  const pendingOps = usePendingOps(userId);

  // A Pot capped at its price means a settlement reached it: ask the server to
  // record the achievement, which moves the Reward out of this block.
  const reachedKey = rewards
    .filter((r) => r.pot >= r.price)
    .map((r) => r.id)
    .join(',');
  useEffect(() => {
    if (reachedKey !== '' && userId > 0) void settleRewards(qc, userId, today);
  }, [reachedKey, userId, today, qc]);

  if (rewards.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="eyebrow">{t('rewards.home.eyebrow')}</span>
        <div className="h-px flex-1 bg-hairline" />
      </div>
      <ul className="space-y-2">
        {rewards.map((reward) => {
          // Queued offline Entries count optimistically; the server's figure is
          // restored as soon as the queue drains.
          const { pot, pending, prompts } = overlayPendingPot(reward, pendingCreates, pendingOps, today);
          return (
          <li
            key={reward.id}
            className="rounded-md border border-hairline bg-card px-3 py-2 tabular-nums"
          >
            <p>
              {t('rewards.progress', {
                name: reward.name,
                pot: String(pot),
                price: formatCurrency(reward.price, settings?.currency),
              })}
            </p>
            {totalToMove(prompts) > 0 && (
              <p className="text-sm font-medium tabular-nums">
                {t('rewards.pendingToMove', {
                  amount: formatCurrency(totalToMove(prompts), settings?.currency),
                })}
              </p>
            )}
            {totalTransferred(prompts) > 0 && (
              <p className="text-xs text-ink-soft tabular-nums">
                {t('rewards.transferred', {
                  amount: formatCurrency(totalTransferred(prompts), settings?.currency),
                })}
              </p>
            )}
            <TransferPrompts
              rewardId={reward.id}
              prompts={prompts}
              currency={settings?.currency}
              disabled={pending}
            />
            {pending && <p className="text-xs text-ink-soft">{t('rewards.pendingHint')}</p>}
            {isInPartialFirstWeek(reward.startDate, today) && (
              <p className="text-xs text-ink-soft">
                {t('rewards.firstWeekMinimum', { days: String(firstWeekMinimum(reward.startDate)) })}
              </p>
            )}
          </li>
          );
        })}
      </ul>
      <p className="text-xs text-ink-soft">{t('rewards.settlesMonday')}</p>
    </section>
  );
}

// True while `today` is still inside the week the Reward started in, and that
// week is a partial one (the Reward did not start on a Monday).
function isInPartialFirstWeek(startDate: string, today: string): boolean {
  const start = new Date(`${startDate}T00:00:00Z`);
  const isMonday = start.getUTCDay() === 1;
  if (isMonday) return false;
  const daysToNextMonday = (8 - start.getUTCDay()) % 7 || 7;
  const nextMonday = new Date(start.getTime() + daysToNextMonday * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return today < nextMonday;
}
