import type { ComponentType, SVGProps } from 'react';
import { NavLink } from 'react-router';
import { BarChart3, BookOpen, Gift, Plus, Sun } from 'lucide-react';
import { useUserContext } from '@/users/UserContext';
import { useUnpausedHabitDefinitionsQuery } from '@/habits/queries';
import { useLogEntryDialog } from '@/entries/LogEntryDialog';
import { useMoneyToMove } from '@/rewards/hooks';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

// The bottom navigation, in the thumb zone: the four destinations used by
// rhythm — Today, Journal, Rewards, Metrics — around the one primary action,
// logging an Entry. Settings is rare and lives in the header. It is the same
// surface as the header (docs/DESIGN.md §4) and stays flat.
export function TabBar() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: habits = [] } = useUnpausedHabitDefinitionsQuery(userId);
  const { openLog } = useLogEntryDialog();
  const canLog = !!activeUser && habits.length > 0;
  const toMove = useMoneyToMove(userId) > 0;

  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline/80 bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
    >
      <div className="mx-auto flex h-16 max-w-lg items-center px-1.5">
        <Tab to="/" end icon={Sun} label={t('nav.today')} />
        <Tab to="/journal" icon={BookOpen} label={t('nav.journal')} />
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={openLog}
            disabled={!canLog}
            aria-label={t('header.logEntry')}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-moss-deep text-primary-foreground transition hover:bg-moss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:bg-paper-deep disabled:text-ink-faint"
          >
            <Plus className="h-[22px] w-[22px]" strokeWidth={2.2} />
          </button>
        </div>
        <Tab
          to="/rewards"
          icon={Gift}
          label={t('nav.rewards')}
          ariaLabel={toMove ? t('nav.rewardsToMove') : undefined}
          dot={toMove}
        />
        <Tab to="/metrics" icon={BarChart3} label={t('nav.metrics')} />
      </div>
    </nav>
  );
}

type TabProps = {
  to: string;
  end?: boolean;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  ariaLabel?: string;
  // A clay marker on the icon: money waiting on the User (DESIGN.md: clay
  // means money waiting, and only that).
  dot?: boolean;
};

function Tab({ to, end, icon: Icon, label, ariaLabel, dot = false }: TabProps) {
  return (
    <NavLink
      to={to}
      end={end}
      aria-label={ariaLabel}
      className={({ isActive }) =>
        cn(
          'flex h-14 flex-1 flex-col items-center justify-center gap-[3px] rounded-md text-[11px] font-medium tracking-[0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
          isActive ? 'text-moss-deep' : 'text-ink-soft hover:text-moss-deep',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className="relative flex">
            <Icon aria-hidden className="h-5 w-5" />
            {dot && (
              <span
                aria-hidden
                className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full border-[1.5px] border-card bg-clay"
              />
            )}
          </span>
          <span>{label}</span>
          <span
            aria-hidden
            className={cn('h-1 w-1 rounded-full', isActive ? 'bg-moss' : 'bg-transparent')}
          />
        </>
      )}
    </NavLink>
  );
}
