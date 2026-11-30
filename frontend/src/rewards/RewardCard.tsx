import { currentWeek, firstWeekMinimum, isPausedDay, type CurrentWeek } from '@habitsapp/shared/pot';
import { Pencil } from 'lucide-react';
import type { ActiveReward, CurrencyCode, HabitDefinition } from '@habitsapp/shared';
import { Button } from '@/components/ui/button';
import { useLogEntryDialog } from '@/entries/LogEntryDialog';
import { formatCurrency } from '@/lib/currency';
import { t } from '@/lib/i18n';
import type { OverlaidPot } from './pendingOverlay';
import { totalToMove, totalTransferred } from './pendingOverlay';
import { TransferPrompts } from './TransferPrompts';
import { WeekTrack } from './WeekTrack';

// The Reward's current, unsettled week (with queued offline changes applied)
// and the shortest path to make today count: the log form with the Reward's
// habit chosen, or, for a Routine, only the habits it still misses today.
// A Reward whose habit is paused today offers no way to log: it accepts none.
// Shared by the full card on Rewards and the compact one on Today.
export function useRewardWeek(reward: ActiveReward, overlaid: OverlaidPot, today: string) {
  const { openLogFor, openLogForHabits } = useLogEntryDialog();
  const { earningDates, habitEarningDates } = overlaid;
  const habitId = reward.habitDefinitionId;
  const week = currentWeek(
    reward,
    earningDates.map((date) => ({ date, recordedOn: date })),
    today,
  );
  const paused = isPausedDay(reward, today);
  const missingToday = reward.routine
    ? reward.routine.habitDefinitionIds.filter((id) => !habitEarningDates?.[id]?.includes(today))
    : [];
  const logToday = reward.routine
    ? missingToday.length > 0
      ? () => openLogForHabits(missingToday)
      : undefined
    : habitId != null
      ? () => openLogFor(habitId)
      : undefined;
  return { week, onLogToday: paused ? undefined : logToday, paused };
}

// The quiet marker a Reward card carries while its habit is paused.
export function PausedMarker() {
  return (
    <span className="shrink-0 rounded-full bg-paper-deep px-2 py-0.5 text-[0.6875rem] font-medium text-ink-soft">
      {t('rewards.paused')}
    </span>
  );
}

export function rewardTitle(reward: ActiveReward): string {
  return reward.kind === 'priced' ? reward.name : t('rewards.continuous');
}

type RewardCardProps = {
  reward: ActiveReward;
  // The Pot with the changes queued offline applied (see `overlayPendingPot`).
  overlaid: OverlaidPot;
  habit: HabitDefinition | undefined;
  currency?: CurrencyCode;
  today: string;
  onEdit: () => void;
};

// One active Reward on Home: what it is for, how far the Pot has come, and the
// week that is earning right now — so a logged day visibly moves something.
export function RewardCard({ reward, overlaid, habit, currency, today, onEdit }: RewardCardProps) {
  const { pot, pending, prompts, lastWeekEarned } = overlaid;
  const { week, onLogToday, paused } = useRewardWeek(reward, overlaid, today);
  const title = rewardTitle(reward);
  const toMove = totalToMove(prompts);
  const transferred = totalTransferred(prompts);
  const money = (amount: number) => formatCurrency(amount, currency);

  return (
    <li className="surface p-4 tabular-nums">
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
        <Button
          size="icon-sm"
          variant="ghost"
          className="-my-1 -mr-1 shrink-0 text-ink-soft hover:text-ink"
          onClick={onEdit}
          aria-label={t('rewards.edit.aria', { name: title })}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      </div>

      <h3 className="mt-1 font-display text-xl leading-tight tracking-tight">{title}</h3>

      {reward.kind === 'priced' ? (
        <PricedProgress name={reward.name} pot={pot} price={reward.price} week={week} currency={currency} />
      ) : (
        <p className="mt-2 text-xl font-semibold">
          {t('rewards.continuous.lastWeek', { amount: money(lastWeekEarned ?? 0) })}
        </p>
      )}

      {transferred > 0 && (
        <p className="mt-1 text-xs text-ink-soft">
          {t('rewards.transferred', { amount: money(transferred) })}
        </p>
      )}

      <div className="mt-4 border-t border-hairline pt-3">
        <WeekTrack
          week={week}
          today={today}
          message={paused ? pausedMessage(habit) : weekMessage(reward, pot, week, currency)}
          onLogToday={onLogToday}
        />
      </div>

      {toMove > 0 && (
        <div className="mt-4 space-y-2 rounded-md bg-paper-deep/70 p-3">
          <p className="flex items-center gap-2 text-sm font-medium">
            <span aria-hidden className="inline-block h-2 w-2 shrink-0 rounded-full bg-clay" />
            <span>{t('rewards.pendingToMove', { amount: money(toMove) })}</span>
          </p>
          <TransferPrompts
            rewardId={reward.id}
            prompts={prompts}
            currency={currency}
            disabled={pending}
          />
        </div>
      )}

      {(pending || isInPartialFirstWeek(reward.startDate, today)) && (
        <div className="mt-3 space-y-0.5 text-xs text-ink-soft">
          {pending && <p>{t('rewards.pendingHint')}</p>}
          {isInPartialFirstWeek(reward.startDate, today) && (
            <p>
              {t('rewards.firstWeekMinimum', { days: String(firstWeekMinimum(reward.startDate)) })}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

type PricedProgressProps = {
  name: string;
  pot: number;
  price: number;
  week: CurrentWeek;
  currency?: CurrencyCode;
};

// The Pot as a bar toward the price. A paler segment ahead of it previews what
// the current week adds when it settles on Monday, as the week stands now.
function PricedProgress({ name, pot, price, week, currency }: PricedProgressProps) {
  const ahead = Math.min(week.earning, Math.max(0, price - pot));
  const filled = percent(pot, price);
  const projected = percent(pot + ahead, price);
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold leading-none">{formatCurrency(pot, currency)}</span>
        <span className="text-sm text-ink-soft">
          {t('rewards.progress.of', { price: formatCurrency(price, currency) })}
        </span>
        <span className="ml-auto font-mono text-xs text-ink-faint">{Math.floor(filled)}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={price}
        aria-valuenow={pot}
        aria-valuetext={t('rewards.progress.value', {
          pot: String(pot),
          price: formatCurrency(price, currency),
        })}
        className="relative h-2 overflow-hidden rounded-full bg-paper-deep"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-moss/25 transition-[width] duration-500"
          style={{ width: `${projected}%` }}
        />
        <div
          className="fill-in absolute inset-y-0 left-0 rounded-full bg-moss-deep transition-[width] duration-500"
          style={{ width: `${filled}%` }}
        />
      </div>
    </div>
  );
}

// What the week says while the habit is paused: why it is not earning, with no
// blame and no ask.
export function pausedMessage(habit: HabitDefinition | undefined): string {
  return t('rewards.week.paused', { habit: habit?.name ?? '' });
}

// What the current week is on course for, in one encouraging line. A week that
// can no longer reach its minimum is said plainly, without blame.
export function weekMessage(
  reward: ActiveReward,
  pot: number,
  week: CurrentWeek,
  currency?: CurrencyCode,
): string {
  const money = (amount: number) => formatCurrency(amount, currency);
  // A Priced Reward never earns past its price.
  const capped = (amount: number) =>
    reward.kind === 'priced' ? Math.min(amount, Math.max(0, reward.price - pot)) : amount;

  if (reward.kind === 'priced' && pot + week.earning >= reward.price) {
    return t('rewards.week.finish', { name: reward.name });
  }
  const need = week.minimum - week.completeDays;
  if (need > 0) {
    if (need > week.openDays) {
      return t('rewards.week.out', { minimum: String(week.minimum) });
    }
    const amount = money(capped(week.tariff * week.minimum));
    return need === 1
      ? t('rewards.week.need.one', { amount })
      : t('rewards.week.need.other', { days: String(need), amount });
  }
  const earning = money(capped(week.earning));
  return week.openDays > 0
    ? t('rewards.week.earning', { amount: earning, tariff: money(week.tariff) })
    : t('rewards.week.earned', { amount: earning });
}

function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, (part / whole) * 100));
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
