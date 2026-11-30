import { Link } from 'react-router';
import type { ActiveReward, CurrencyCode, HabitDefinition } from '@habitsapp/shared';
import { usePendingEntries, usePendingOps } from '@/entries/queries';
import { useHabitDefinitionsQuery } from '@/habits/queries';
import { useUserContext } from '@/users/UserContext';
import { useSettingsQuery } from '@/settings/queries';
import { formatCurrency } from '@/lib/currency';
import { t } from '@/lib/i18n';
import { todayIso } from '@/entries/date';
import { overlayPendingPot, type OverlaidPot } from './pendingOverlay';
import { PausedMarker, pausedMessage, rewardTitle, useRewardWeek, weekMessage } from './RewardCard';
import { RewardInvite } from './RewardsBlock';
import { WeekTrack } from './WeekTrack';
import { useRewardsQuery } from './queries';
import { useSettleReachedRewards } from './hooks';

// Today's view of the active Rewards: only what today can change — the week
// that is earning and "Log today". The Pot in full, its transfers and editing
// live on the Rewards page, which each card's title links to.
export function RewardsSummary() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: rewards = [] } = useRewardsQuery(userId);
  const { data: habitsData } = useHabitDefinitionsQuery(userId);
  const { data: settings } = useSettingsQuery();
  const pendingCreates = usePendingEntries(userId);
  const pendingOps = usePendingOps(userId);
  const today = todayIso();
  const habits = Array.isArray(habitsData) ? habitsData : [];

  useSettleReachedRewards(rewards, userId);

  if (rewards.length === 0 && !habits.some((h) => h.positive)) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="eyebrow">{t('rewards.home.eyebrow')}</span>
        <div className="h-px flex-1 bg-hairline" />
      </div>
      {rewards.length === 0 ? (
        <RewardInvite />
      ) : (
        <ul className="surface divide-y divide-hairline">
          {rewards.map((reward) => (
            <SummaryItem
              key={reward.id}
              reward={reward}
              overlaid={overlayPendingPot(reward, pendingCreates, pendingOps, today)}
              habit={habits.find((h) => h.id === reward.habitDefinitionId)}
              currency={settings?.currency}
              today={today}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

type SummaryItemProps = {
  reward: ActiveReward;
  overlaid: OverlaidPot;
  habit: HabitDefinition | undefined;
  currency?: CurrencyCode;
  today: string;
};

function SummaryItem({ reward, overlaid, habit, currency, today }: SummaryItemProps) {
  const { week, onLogToday, paused } = useRewardWeek(reward, overlaid, today);
  const money = (amount: number) => formatCurrency(amount, currency);
  const title = rewardTitle(reward);

  return (
    <li className="space-y-3 p-4 tabular-nums">
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: reward.routine ? 'var(--moss)' : (habit?.color ?? 'var(--ink-faint)') }}
        />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">
          {reward.routine ? reward.routine.name : habit?.name}
        </span>
        {paused && <PausedMarker />}
      </div>
      <div className="-mt-1 flex items-baseline justify-between gap-3">
        <Link
          to="/rewards"
          className="min-w-0 truncate font-display text-lg leading-tight tracking-tight text-ink hover:text-moss-deep"
        >
          {title}
        </Link>
        <span className="shrink-0 text-sm text-ink-soft">
          {reward.kind === 'priced' ? (
            <>
              <span className="font-semibold text-ink">{money(overlaid.pot)}</span>{' '}
              {t('rewards.progress.of', { price: money(reward.price) })}
            </>
          ) : (
            t('rewards.continuous.lastWeek', { amount: money(overlaid.lastWeekEarned ?? 0) })
          )}
        </span>
      </div>
      <WeekTrack
        week={week}
        today={today}
        message={paused ? pausedMessage(habit) : weekMessage(reward, overlaid.pot, week, currency)}
        onLogToday={onLogToday}
      />
      {overlaid.pending && <p className="text-xs text-ink-soft">{t('rewards.pendingHint')}</p>}
    </li>
  );
}
