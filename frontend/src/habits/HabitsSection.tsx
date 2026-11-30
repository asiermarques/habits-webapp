import { useState } from 'react';
import { Pencil, Trash2, Plus, Gift, Pause, Play } from 'lucide-react';
import {
  HABIT_TYPES,
  type HabitDefinition,
  type HabitType,
  type ActiveReward,
  type CurrencyCode,
} from '@habitsapp/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CollapsibleGroup } from '@/components/CollapsibleGroup';
import { useUserContext } from '@/users/UserContext';
import { t } from '@/lib/i18n';
import { formatCurrency } from '@/lib/currency';
import { useSettingsQuery } from '@/settings/queries';
import { useRewardsQuery } from '@/rewards/queries';
import { CreateRewardDialog } from '@/rewards/CreateRewardDialog';
import { EditRewardDialog } from '@/rewards/EditRewardDialog';
import { HabitForm } from './HabitForm';
import {
  useArchiveHabitDefinition,
  useArchivedHabitDefinitionsQuery,
  useCreateHabitDefinition,
  useDeleteHabitDefinition,
  useHabitDefinitionsQuery,
  usePauseHabitDefinition,
  useResumeHabitDefinition,
  useUpdateHabitDefinition,
} from './queries';

function getTypeLabels(): Record<HabitType, string> {
  return {
    workout: t('habitType.workout'),
    writing: t('habitType.writing'),
    custom: t('habitType.custom'),
  };
}

type DialogState =
  | { kind: 'closed' }
  | { kind: 'add' }
  | { kind: 'edit'; habit: HabitDefinition };

export function HabitsSection() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: habits = [], isLoading } = useHabitDefinitionsQuery(userId);
  const { data: archivedHabits = [] } = useArchivedHabitDefinitionsQuery(userId);
  const createHabit = useCreateHabitDefinition(userId);
  const updateHabit = useUpdateHabitDefinition(userId);
  const deleteHabit = useDeleteHabitDefinition(userId);
  const archiveHabit = useArchiveHabitDefinition(userId);
  const pauseHabit = usePauseHabitDefinition(userId);
  const resumeHabit = useResumeHabitDefinition(userId);
  const [pendingPause, setPendingPause] = useState<HabitDefinition | null>(null);
  const { data: rewards = [] } = useRewardsQuery(userId);
  const { data: settings } = useSettingsQuery();
  const [rewardTarget, setRewardTarget] = useState<HabitDefinition | null>(null);
  const [rewardBeingEdited, setRewardBeingEdited] = useState<ActiveReward | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ kind: 'closed' });
  const [pendingDelete, setPendingDelete] = useState<HabitDefinition | null>(null);

  const typeLabels = getTypeLabels();
  const grouped = HABIT_TYPES.map((type) => ({
    type,
    items: habits.filter((h) => h.type === type),
  }));

  const closeDialog = () => setDialog({ kind: 'closed' });

  if (!activeUser) {
    return (
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{t('settings.habits.title')}</h2>
        <p className="text-sm text-ink-soft">{t('settings.habits.noUser')}</p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{t('settings.habits.title')}</h2>
          <p className="text-sm text-ink-soft">
            {t('settings.habits.perUser')} <span className="font-medium">{activeUser.name}</span>. {t('settings.habits.perUserSuffix')}
          </p>
        </div>
        <Button size="sm" onClick={() => setDialog({ kind: 'add' })}>
          <Plus className="h-4 w-4" />
          {t('settings.habits.new')}
        </Button>
      </header>

      {isLoading && <p className="text-sm text-ink-soft">{t('settings.habits.loading')}</p>}

      {!isLoading && habits.length === 0 && (
        <p className="text-sm text-ink-soft">{t('settings.habits.empty')}</p>
      )}

      <div className="space-y-6">
        {grouped.map(({ type, items }) =>
          items.length === 0 ? null : (
            <div key={type}>
              <h3 className="mb-2 text-sm font-medium uppercase tracking-wide text-ink-soft">
                {typeLabels[type]}
              </h3>
              <ul className="divide-y divide-hairline rounded-md border border-hairline bg-card">
                {items.map((habit) => (
                  <HabitRow
                    key={habit.id}
                    habit={habit}
                    reward={rewards.find((r) => r.habitDefinitionId === habit.id)}
                    currency={settings?.currency}
                    onAddReward={() => setRewardTarget(habit)}
                    onEditReward={() => {
                      const r = rewards.find((r) => r.habitDefinitionId === habit.id);
                      if (r) setRewardBeingEdited(r);
                    }}
                    onEdit={() => setDialog({ kind: 'edit', habit })}
                    onDelete={() => setPendingDelete(habit)}
                    deletePending={deleteHabit.isPending}
                    onPause={() => setPendingPause(habit)}
                    onResume={() => resumeHabit.mutate(habit.id)}
                    pausePending={pauseHabit.isPending || resumeHabit.isPending}
                  />
                ))}
              </ul>
            </div>
          ),
        )}
      </div>

      {archivedHabits.length > 0 && (
        <CollapsibleGroup title={t('settings.habits.archived')} count={archivedHabits.length}>
          <ul className="divide-y divide-hairline rounded-md border border-hairline bg-card">
            {archivedHabits.map((habit) => (
              <ArchivedHabitRow
                key={habit.id}
                habit={habit}
                typeLabel={typeLabels[habit.type]}
                onDelete={() => setPendingDelete(habit)}
              />
            ))}
          </ul>
        </CollapsibleGroup>
      )}

      <Dialog open={dialog.kind !== 'closed'} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog.kind === 'edit' ? t('settings.habits.editTitle') : t('settings.habits.newTitle')}
            </DialogTitle>
            <DialogDescription>
              {dialog.kind === 'edit'
                ? t('settings.habits.editDescription')
                : `${t('settings.habits.newDescription')} ${activeUser.name}.`}
            </DialogDescription>
          </DialogHeader>

          {dialog.kind === 'add' && (
            <HabitForm
              submitLabel={t('settings.habits.addSubmit')}
              pending={createHabit.isPending}
              onSubmit={(values) => {
                createHabit.mutate(values, { onSuccess: closeDialog });
              }}
              onCancel={closeDialog}
            />
          )}

          {dialog.kind === 'edit' && (
            <HabitForm
              initial={dialog.habit}
              submitLabel={t('action.save')}
              typeLocked={dialog.habit.hasEntries}
              pending={updateHabit.isPending}
              onSubmit={(values) => {
                updateHabit.mutate(
                  { id: dialog.habit.id, ...values },
                  { onSuccess: closeDialog },
                );
              }}
              onCancel={closeDialog}
            />
          )}
        </DialogContent>
      </Dialog>

      <CreateRewardDialog habit={rewardTarget} onClose={() => setRewardTarget(null)} />
      <EditRewardDialog reward={rewardBeingEdited} onClose={() => setRewardBeingEdited(null)} />

      <AlertDialog open={!!pendingPause} onOpenChange={(o) => !o && setPendingPause(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.habits.pauseTitle', { name: pendingPause?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('settings.habits.pauseDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingPause) pauseHabit.mutate(pendingPause.id);
                setPendingPause(null);
              }}
            >
              {t('settings.habits.pause')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.habits.deleteTitle', { name: pendingDelete?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.hasEntries
                ? t(
                    pendingDelete.entryCount === 1
                      ? 'settings.habits.deleteWithEntries.one'
                      : 'settings.habits.deleteWithEntries.other',
                    { name: pendingDelete.name, count: String(pendingDelete.entryCount) },
                  )
                : t('action.cantUndo')}
            </AlertDialogDescription>
            {pendingDelete?.hasEntries && !pendingDelete.archived && (
              <p className="text-sm text-ink-soft">{t('settings.habits.archiveHint')}</p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            {pendingDelete?.hasEntries && !pendingDelete.archived && (
              <AlertDialogAction
                onClick={() => {
                  archiveHabit.mutate(pendingDelete.id);
                  setPendingDelete(null);
                }}
              >
                {t('settings.habits.archive')}
              </AlertDialogAction>
            )}
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) deleteHabit.mutate(pendingDelete.id);
                setPendingDelete(null);
              }}
              className="bg-ember hover:bg-ember/90"
            >
              {pendingDelete?.hasEntries ? t('settings.habits.deleteCompletely') : t('action.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

type HabitRowProps = {
  habit: HabitDefinition;
  reward?: ActiveReward;
  onEditReward: () => void;
  currency?: CurrencyCode;
  onAddReward: () => void;
  onEdit: () => void;
  onDelete: () => void;
  deletePending: boolean;
  onPause: () => void;
  onResume: () => void;
  pausePending: boolean;
};

function HabitRow({
  habit,
  reward,
  currency,
  onAddReward,
  onEditReward,
  onEdit,
  onDelete,
  deletePending,
  onPause,
  onResume,
  pausePending,
}: HabitRowProps) {
  return (
    <li className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className="inline-block h-3 w-3 shrink-0 rounded-full"
          style={{ backgroundColor: habit.color }}
        />
        <span className="min-w-0">
          <span className="block truncate">{habit.name}</span>
          {reward && (
            <button
              type="button"
              onClick={onEditReward}
              aria-label={t('rewards.edit.aria', {
                name: reward.kind === 'priced' ? reward.name : t('rewards.continuous'),
              })}
              className="flex items-baseline gap-2 text-xs text-ink-soft tabular-nums hover:text-ink"
            >
              <Gift aria-hidden className="h-3 w-3 shrink-0 self-center" />
              <span className="truncate">
                {reward.kind === 'priced' ? reward.name : t('rewards.continuous')}
              </span>
              <span className="shrink-0">
                {formatCurrency(reward.kind === 'priced' ? reward.price : reward.tariff, currency)}
              </span>
            </button>
          )}
        </span>
        {!habit.positive && (
          <span className="rounded-full bg-ember-tint px-2 py-0.5 text-xs font-medium text-ember">
            {t('settings.habits.negative')}
          </span>
        )}
        {habit.paused && (
          <span className="shrink-0 rounded-full bg-paper-deep px-2 py-0.5 text-xs font-medium text-ink-soft">
            {t('settings.habits.paused')}
          </span>
        )}
      </span>

      <div className="flex shrink-0 items-center gap-1">
        {/* A Paused Habit keeps the Reward it has, but gets no new one. */}
        {habit.positive && !habit.paused && !reward && (
          <Button
            size="icon"
            variant="ghost"
            onClick={onAddReward}
            aria-label={t('rewards.add.aria', { habit: habit.name })}
          >
            <Gift className="h-4 w-4" />
          </Button>
        )}
        {reward && (
          <Button
            size="icon"
            variant="ghost"
            className="text-primary hover:text-primary/80"
            onClick={onEditReward}
            aria-label={t('rewards.editFor.aria', { habit: habit.name })}
          >
            <Gift className="h-4 w-4" />
          </Button>
        )}
        {habit.paused ? (
          <Button
            size="icon"
            variant="ghost"
            onClick={onResume}
            disabled={pausePending}
            aria-label={t('settings.habits.resumeAria', { name: habit.name })}
          >
            <Play className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            size="icon"
            variant="ghost"
            onClick={onPause}
            disabled={pausePending}
            aria-label={t('settings.habits.pauseAria', { name: habit.name })}
          >
            <Pause className="h-4 w-4" />
          </Button>
        )}
        <Button size="icon" variant="ghost" onClick={onEdit} aria-label={`${t('settings.habits.edit')} ${habit.name}`}>
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={onDelete}
          disabled={deletePending}
          aria-label={`${t('action.delete')} ${habit.name}`}
          className="text-ember hover:text-ember/80"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
}

type ArchivedHabitRowProps = {
  habit: HabitDefinition;
  typeLabel: string;
  onDelete: () => void;
};

// An Archived Habit is read-only: no edit, Reward or reorder, only the way out.
function ArchivedHabitRow({ habit, typeLabel, onDelete }: ArchivedHabitRowProps) {
  return (
    <li className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className="inline-block h-3 w-3 shrink-0 rounded-full"
          style={{ backgroundColor: habit.color }}
        />
        <span className="min-w-0">
          <span className="block truncate">{habit.name}</span>
          <span className="block text-xs text-ink-soft">{typeLabel}</span>
        </span>
      </span>
      <Button
        size="icon"
        variant="ghost"
        onClick={onDelete}
        aria-label={t('settings.habits.deleteCompletelyAria', { name: habit.name })}
        className="text-ember hover:text-ember/80"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}
