import { useMemo, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PageHero } from '@/components/PageHero';
import { useUserContext } from '@/users/UserContext';
import { useHabitDefinitionsQuery } from '@/habits/queries';
import { EntriesList } from '@/entries/EntriesList';
import { useLogEntryDialog } from '@/entries/LogEntryDialog';
import { WeekChartSection } from '@/metrics/WeekChartSection';
import { useByHabitMetrics } from '@/metrics/queries';
import { t } from '@/lib/i18n';

const ALL_HABITS = 'all';

// Everything that was marked: this week's chart and every Entry, newest first,
// both narrowed by one habit filter. The place to look back and correct.
export function Journal() {
  const { activeUser } = useUserContext();
  const { data: habits = [] } = useHabitDefinitionsQuery(activeUser?.id ?? 0);
  const { data: byHabit } = useByHabitMetrics(activeUser?.id ?? 0);
  const { openEdit } = useLogEntryDialog();
  const [filter, setFilter] = useState<string>(ALL_HABITS);

  // Most active over the last 13 weeks first, so the habits that matter now
  // are at the top of the filter.
  const sortedHabits = useMemo(() => {
    const counts = new Map<number, number>();
    for (const week of byHabit?.weeks ?? []) {
      for (const h of week.habits) {
        counts.set(h.habitDefinitionId, (counts.get(h.habitDefinitionId) ?? 0) + h.count);
      }
    }
    return [...habits].sort((a, b) => {
      const diff = (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
  }, [habits, byHabit]);
  const habitDefinitionId = filter === ALL_HABITS ? undefined : Number(filter);

  return (
    <div className="mx-auto max-w-2xl space-y-9 py-8 rise">
      <PageHero eyebrow={t('journal.eyebrow')} title={t('journal.title')} />

      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow">{t('home.thisWeek')}</span>
        <div className="h-px flex-1 bg-hairline" />
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger
            className="h-9 w-auto min-w-[10rem] rounded-full border-hairline text-sm shadow-none"
            aria-label={t('home.filter.aria')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_HABITS}>{t('home.filter.all')}</SelectItem>
            {sortedHabits.map((h) => (
              <SelectItem key={h.id} value={String(h.id)}>
                {h.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <WeekChartSection habitDefinitionId={habitDefinitionId} />

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="eyebrow">{t('home.recentEntries')}</span>
          <div className="h-px flex-1 bg-hairline" />
        </div>
        <EntriesList habitDefinitionId={habitDefinitionId} onEdit={openEdit} />
      </section>
    </div>
  );
}
