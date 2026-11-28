import { Check, Circle } from 'lucide-react';
import { useHabitDefinitionsQuery } from '@/habits/queries';
import { usePendingEntries, usePendingOps } from '@/entries/queries';
import { todayIso } from '@/entries/date';
import { useUserContext } from '@/users/UserContext';
import { t } from '@/lib/i18n';
import { overlayRoutineToday } from './pendingOverlay';
import { useRoutinesTodayQuery } from './queries';

// Home block under the Rewards: each Routine as complete or not complete today,
// with the habits already done and the ones still missing. Renders nothing for a
// User with no Routines. It states what is so, never a target to hit.
export function RoutinesBlock() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: routines = [] } = useRoutinesTodayQuery(userId);
  const { data: habitsData } = useHabitDefinitionsQuery(userId);
  const pendingCreates = usePendingEntries(userId);
  const pendingOps = usePendingOps(userId);
  const today = todayIso();
  const habits = Array.isArray(habitsData) ? habitsData : [];

  if (!Array.isArray(routines) || routines.length === 0) return null;

  const nameOf = (id: number) => habits.find((h) => h.id === id)?.name ?? '';

  return (
    <section className="space-y-3">
      <div className="flex items-baseline gap-3">
        <span className="eyebrow">{t('routines.home.eyebrow')}</span>
        <div className="h-px flex-1 bg-hairline" />
        <h2 className="font-display text-2xl tracking-tight">{t('routines.home.title')}</h2>
      </div>
      <ul className="space-y-3">
        {routines.map((routine) => {
          const r = overlayRoutineToday(routine, pendingCreates, pendingOps, today);
          return (
            <li
              key={r.routineId}
              className="space-y-3 rounded-lg border border-hairline bg-card p-4"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-display text-lg leading-snug">{r.name}</span>
                <span
                  className={
                    r.complete
                      ? 'text-sm font-medium text-moss-deep'
                      : 'text-sm text-ink-soft'
                  }
                >
                  {r.complete ? t('routines.status.complete') : t('routines.status.incomplete')}
                </span>
              </div>
              <ul className="space-y-1">
                {[...r.missing.map((id) => ({ id, done: false })), ...r.done.map((id) => ({ id, done: true }))].map(
                  ({ id, done }) => (
                    <li key={id} className="flex items-center gap-2 text-sm">
                      {done ? (
                        <Check aria-hidden className="h-4 w-4 text-moss-deep" />
                      ) : (
                        <Circle aria-hidden className="h-4 w-4 text-ink-soft" />
                      )}
                      <span className={done ? 'text-ink-soft' : ''}>{nameOf(id)}</span>
                      <span className="ml-auto text-xs text-ink-soft">
                        {done ? t('routines.habit.done') : t('routines.habit.missing')}
                      </span>
                    </li>
                  ),
                )}
              </ul>
              {r.pending && <p className="text-xs text-ink-soft">{t('rewards.pendingHint')}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
