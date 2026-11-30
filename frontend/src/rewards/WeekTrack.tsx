import type { CurrentWeek, WeekDayState } from '@habitsapp/shared/pot';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/entries/date';
import { getLocale } from '@/lib/locale';
import { t, type TranslationKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type WeekTrackProps = {
  week: CurrentWeek;
  today: string;
  // The one line under the track saying what the week is on course for.
  message: string;
  // Opens the log form for the Reward's habit. Offered only while today can
  // still count, so the shortest path from "I did it" to the Pot is one tap.
  onLogToday?: () => void;
};

const CELL: Record<WeekDayState, string> = {
  complete: 'bg-moss',
  open: 'border border-hairline bg-card',
  closed: 'bg-paper-deep',
  inactive: 'border border-dashed border-hairline opacity-50',
  // Neither earned nor missed: a recessed well, quieter than a missed day.
  paused: 'border border-dashed border-ink-faint/40 bg-paper-deep/50',
};

const DAY_LABEL: Record<WeekDayState, TranslationKey> = {
  complete: 'rewards.week.day.complete',
  open: 'rewards.week.day.open',
  closed: 'rewards.week.day.closed',
  inactive: 'rewards.week.day.inactive',
  paused: 'rewards.week.day.paused',
};

// The current, unsettled week of a Reward, Monday to Sunday: which days already
// count, which can still count, and how close the week is to its minimum.
export function WeekTrack({ week, today, message, onLogToday }: WeekTrackProps) {
  const reached = week.completeDays >= week.minimum;
  const todayOpen = week.days.some((d) => d.date === today && d.state === 'open');
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="eyebrow">{t('rewards.week.label')}</span>
        <span
          className={cn(
            'font-mono text-[0.6875rem] tabular-nums',
            reached ? 'text-moss-deep' : 'text-ink-soft',
          )}
        >
          {t(week.minimum === 1 ? 'rewards.week.count.one' : 'rewards.week.count.other', {
            done: String(week.completeDays),
            minimum: String(week.minimum),
          })}
        </span>
      </div>
      <ol className="mt-2 grid grid-cols-7 gap-1.5" aria-label={t('rewards.week.label')}>
        {week.days.map((day) => {
          const isToday = day.date === today;
          return (
            <li
              key={day.date}
              aria-label={t(DAY_LABEL[day.state], { day: formatDate(day.date) })}
              aria-current={isToday ? 'date' : undefined}
              className="flex flex-col items-center gap-1"
            >
              <span
                aria-hidden
                className={cn(
                  'h-7 w-full rounded-sm transition-colors',
                  CELL[day.state],
                  isToday && day.state === 'open' && 'border-dashed border-moss',
                )}
              />
              <span
                aria-hidden
                className={cn(
                  'font-mono text-[0.625rem] uppercase',
                  isToday ? 'font-semibold text-ink' : 'text-ink-faint',
                )}
              >
                {weekdayInitial(day.date)}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-2 flex items-start justify-between gap-3">
        <p className="text-sm leading-snug text-ink-soft">{message}</p>
        {todayOpen && onLogToday && (
          <Button
            size="sm"
            variant="outline"
            className="-mt-0.5 h-8 shrink-0 border-moss/40 bg-card text-moss-deep shadow-none hover:bg-moss-tint hover:text-moss-deep"
            onClick={onLogToday}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {t('rewards.week.logToday')}
          </Button>
        )}
      </div>
    </div>
  );
}

function weekdayInitial(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' }).format(new Date(y, m - 1, d));
}
