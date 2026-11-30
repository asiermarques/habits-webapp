import { useMemo } from 'react';
import type { HabitDefinition, HabitHeatmap } from '@habitsapp/shared';
import { useUserContext } from '@/users/UserContext';
import { CollapsibleGroup } from '@/components/CollapsibleGroup';
import { useArchivedHabitDefinitionsQuery, useHabitDefinitionsQuery } from '@/habits/queries';
import { useHeatmapMetrics } from './queries';
import { t } from '@/lib/i18n';

// Negative habits and empty cells reference the design tokens (index.css).
// These are used only in inline `style` (CSS properties), so var() resolves.
const NEGATIVE_COLOR = 'var(--ember)';
const EMPTY_CELL = 'var(--paper-deep)';

// Opacity ramp by count bucket (0..4). The base color is the habit's color
// (or red for negative habits).
const INTENSITY_OPACITY = [0, 0.25, 0.5, 0.75, 1];

const WEEKDAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

export function HeatmapSection() {
  const { activeUser } = useUserContext();
  const { data: habits = [] } = useHabitDefinitionsQuery(activeUser?.id ?? 0);
  const { data: archivedHabits = [] } = useArchivedHabitDefinitionsQuery(activeUser?.id ?? 0);
  const { data: heatmap, isLoading } = useHeatmapMetrics(activeUser?.id ?? 0);

  const habitsById = useMemo(
    () => new Map([...habits, ...archivedHabits].map((h) => [h.id, h])),
    [habits, archivedHabits],
  );
  const known = (list: HabitHeatmap[] | undefined) =>
    (list ?? []).filter((h) => habitsById.has(h.habitDefinitionId));
  const archivedHeatmaps = known(heatmap?.archivedHabits);
  const pausedHeatmaps = known(heatmap?.pausedHabits);

  if (!activeUser) return null;

  return (
    <section className="space-y-5">
      <div className="flex items-baseline gap-3">
        <span className="eyebrow">{t('metrics.heatmaps.eyebrow')}</span>
        <div className="h-px flex-1 bg-hairline" />
        <h2 className="font-display text-2xl tracking-tight">{t('metrics.heatmaps')}</h2>
      </div>

      {isLoading || !heatmap ? (
        <p className="surface px-3 py-16 text-center text-sm text-ink-soft">
          {t('metrics.loading')}
        </p>
      ) : heatmap.habits.length === 0 ? (
        <p className="surface px-3 py-16 text-center text-sm text-ink-soft">
          {t('metrics.noHabits')}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {heatmap.habits.map((h) => {
            const def = habitsById.get(h.habitDefinitionId);
            if (!def) return null;
            return (
              <HabitHeatmapCard
                key={h.habitDefinitionId}
                habit={h}
                definition={def}
                rangeStart={heatmap.rangeStart}
              />
            );
          })}
        </div>
      )}

      {heatmap && pausedHeatmaps.length > 0 && (
        <SetApartGroup
          title={t('metrics.paused')}
          heatmaps={pausedHeatmaps}
          habitsById={habitsById}
          rangeStart={heatmap.rangeStart}
        />
      )}

      {heatmap && archivedHeatmaps.length > 0 && (
        <SetApartGroup
          title={t('metrics.archived')}
          heatmaps={archivedHeatmaps}
          habitsById={habitsById}
          rangeStart={heatmap.rangeStart}
        />
      )}
    </section>
  );
}

type SetApartGroupProps = {
  title: string;
  heatmaps: HabitHeatmap[];
  habitsById: Map<number, HabitDefinition>;
  rangeStart: string;
};

// Habits kept out of the main view (Paused, Archived), each in a collapsible
// group with the same heatmaps and no actions.
function SetApartGroup({ title, heatmaps, habitsById, rangeStart }: SetApartGroupProps) {
  return (
    <CollapsibleGroup title={title} count={heatmaps.length}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {heatmaps.map((h) => (
          <HabitHeatmapCard
            key={h.habitDefinitionId}
            habit={h}
            definition={habitsById.get(h.habitDefinitionId)!}
            rangeStart={rangeStart}
          />
        ))}
      </div>
    </CollapsibleGroup>
  );
}

type CardProps = {
  habit: HabitHeatmap;
  definition: HabitDefinition;
  rangeStart: string;
};

function HabitHeatmapCard({ habit, definition, rangeStart }: CardProps) {
  const baseColor = definition.positive ? definition.color : NEGATIVE_COLOR;
  const total = habit.days.reduce((s, d) => s + d.count, 0);

  const { weekColumns, max } = useMemo(
    () => buildGrid(habit.days, rangeStart),
    [habit.days, rangeStart],
  );

  // CSS grid: a label column on the left + one column per week, all weeks
  // sharing the remaining width equally (1fr). Cells stay square via
  // aspect-ratio so the grid grows/shrinks with the container.
  const gridStyle = {
    gridTemplateColumns: `auto repeat(${weekColumns.length}, minmax(0, 1fr))`,
    gridTemplateRows: 'repeat(7, auto)',
  } as const;

  return (
    <div className="surface p-4 sm:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="inline-block h-2 w-2 rounded-full ring-2 ring-offset-2 ring-offset-card"
            style={{ backgroundColor: baseColor, boxShadow: `0 0 0 1px ${baseColor}` }}
          />
          <h3 className="font-display text-lg tracking-tight">{definition.name}</h3>
        </div>
        <span className="font-mono text-[11px] tracking-wider text-ink-faint">
          {total} {t('metrics.entries')}
        </span>
      </div>

      <div
        className="grid gap-[3px] sm:gap-[5px]"
        style={gridStyle}
        role="grid"
        aria-label={`${definition.name} heatmap`}
      >
        {WEEKDAY_LABELS.map((label, i) => (
          <div
            key={`label-${i}`}
            className="flex items-center pr-2 font-mono text-[10px] leading-none tracking-wider text-ink-faint"
            style={{ gridRow: i + 1, gridColumn: 1 }}
            aria-hidden
          >
            {label}
          </div>
        ))}
        {weekColumns.map((col, w) =>
          col.cells.map((cell, d) => (
            <Cell
              key={cell.date}
              date={cell.date}
              count={cell.count}
              max={max}
              color={baseColor}
              gridRow={d + 1}
              gridColumn={w + 2}
            />
          )),
        )}
      </div>
    </div>
  );
}

type Cell = { date: string; count: number };
type WeekColumn = { weekStart: string; cells: Cell[] };

const WEEKS = 26;

function buildGrid(
  days: HabitHeatmap['days'],
  rangeStart: string,
): { weekColumns: WeekColumn[]; max: number } {
  const counts = new Map<string, number>();
  for (const d of days) counts.set(d.date, d.count);

  const weekColumns: WeekColumn[] = [];
  let cursor = rangeStart;
  let max = 0;

  for (let w = 0; w < WEEKS; w++) {
    const cells: Cell[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDaysIso(cursor, i);
      const count = counts.get(date) ?? 0;
      if (count > max) max = count;
      cells.push({ date, count });
    }
    weekColumns.push({ weekStart: cursor, cells });
    cursor = addDaysIso(cursor, 7);
  }

  return { weekColumns, max };
}

type CellProps = {
  date: string;
  count: number;
  max: number;
  color: string;
  gridRow: number;
  gridColumn: number;
};

function Cell({ date, count, max, color, gridRow, gridColumn }: CellProps) {
  const opacity = bucketOpacity(count, max);
  const fill = count === 0 ? EMPTY_CELL : color;

  return (
    <div
      role="gridcell"
      title={`${date}: ${count}`}
      aria-label={`${date}: ${count} ${t('metrics.entries').toLowerCase()}`}
      style={{
        gridRow,
        gridColumn,
        backgroundColor: fill,
        opacity: count === 0 ? 1 : opacity,
        borderRadius: 3,
        aspectRatio: '1 / 1',
        minWidth: 0,
      }}
    />
  );
}

function bucketOpacity(count: number, max: number): number {
  if (count <= 0 || max <= 0) return INTENSITY_OPACITY[0];
  // Map count into 4 buckets above zero.
  const ratio = count / max;
  const bucket = Math.min(4, Math.max(1, Math.ceil(ratio * 4)));
  return INTENSITY_OPACITY[bucket];
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}
