import { useState } from 'react';
import { Gift, Pencil, Plus, Trash2 } from 'lucide-react';
import type { ActiveReward, Routine } from '@habitsapp/shared';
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
import { useHabitDefinitionsQuery, useUnpausedHabitDefinitionsQuery } from '@/habits/queries';
import { useUserContext } from '@/users/UserContext';
import { t } from '@/lib/i18n';
import { formatCurrency } from '@/lib/currency';
import { useSettingsQuery } from '@/settings/queries';
import { useRewardsQuery } from '@/rewards/queries';
import { CreateRewardDialog } from '@/rewards/CreateRewardDialog';
import { EditRewardDialog } from '@/rewards/EditRewardDialog';
import { RoutineForm } from './RoutineForm';
import {
  useCreateRoutine,
  useDeleteRoutine,
  useRoutinesQuery,
  useUpdateRoutine,
} from './queries';

type DialogState = { kind: 'closed' } | { kind: 'add' } | { kind: 'edit'; routine: Routine };

// Settings section, next to Habit Definitions. Needs a connection (ASM-001).
export function RoutinesSection() {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const { data: routines = [], isLoading } = useRoutinesQuery(userId);
  const { data: habits = [] } = useHabitDefinitionsQuery(userId);
  // A Paused Habit cannot join a Routine (BR-007).
  const { data: joinable = [] } = useUnpausedHabitDefinitionsQuery(userId);
  const createRoutine = useCreateRoutine(userId);
  const updateRoutine = useUpdateRoutine(userId);
  const deleteRoutine = useDeleteRoutine(userId);
  const [dialog, setDialog] = useState<DialogState>({ kind: 'closed' });
  const [pendingDelete, setPendingDelete] = useState<Routine | null>(null);
  const { data: rewards = [] } = useRewardsQuery(userId);
  const { data: settings } = useSettingsQuery();
  const [rewardTarget, setRewardTarget] = useState<Routine | null>(null);
  const [rewardBeingEdited, setRewardBeingEdited] = useState<ActiveReward | null>(null);
  const rewardOf = (routine: Routine) => rewards.find((r) => r.routineId === routine.id);

  if (!activeUser) return null;

  const closeDialog = () => setDialog({ kind: 'closed' });
  const nameOf = (id: number) => habits.find((h) => h.id === id)?.name ?? '';

  return (
    <section className="space-y-4">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{t('settings.routines.title')}</h2>
          <p className="text-sm text-ink-soft">{t('settings.routines.subtitle')}</p>
        </div>
        <Button size="sm" onClick={() => setDialog({ kind: 'add' })}>
          <Plus className="h-4 w-4" />
          {t('settings.routines.new')}
        </Button>
      </header>

      {isLoading && <p className="text-sm text-ink-soft">{t('settings.habits.loading')}</p>}
      {!isLoading && routines.length === 0 && (
        <p className="text-sm text-ink-soft">{t('settings.routines.empty')}</p>
      )}

      {routines.length > 0 && (
        <ul className="divide-y divide-hairline rounded-md border border-hairline bg-card">
          {routines.map((routine) => {
            const reward = rewardOf(routine);
            return (
            <li key={routine.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate">{routine.name}</span>
                <span className="block truncate text-xs text-ink-soft">
                  {routine.habitDefinitionIds.map(nameOf).join(', ')}
                </span>
                {reward && (
                  <button
                    type="button"
                    onClick={() => setRewardBeingEdited(reward)}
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
                      {formatCurrency(reward.kind === 'priced' ? reward.price : reward.tariff, settings?.currency)}
                    </span>
                  </button>
                )}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                {reward ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-primary hover:text-primary/80"
                    onClick={() => setRewardBeingEdited(reward)}
                    aria-label={t('rewards.editFor.aria', { habit: routine.name })}
                  >
                    <Gift className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setRewardTarget(routine)}
                    aria-label={t('rewards.add.aria', { habit: routine.name })}
                  >
                    <Gift className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setDialog({ kind: 'edit', routine })}
                  aria-label={t('settings.routines.edit.aria', { name: routine.name })}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setPendingDelete(routine)}
                  aria-label={t('settings.routines.delete.aria', { name: routine.name })}
                  className="text-ember hover:text-ember/80"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
            );
          })}
        </ul>
      )}

      <Dialog open={dialog.kind !== 'closed'} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog.kind === 'edit' ? t('settings.routines.editTitle') : t('settings.routines.newTitle')}
            </DialogTitle>
            <DialogDescription>{t('settings.routines.formDescription')}</DialogDescription>
          </DialogHeader>
          {dialog.kind === 'add' && (
            <RoutineForm
              habits={joinable}
              submitLabel={t('settings.routines.addSubmit')}
              pending={createRoutine.isPending}
              onSubmit={(values) => createRoutine.mutate(values, { onSuccess: closeDialog })}
              onCancel={closeDialog}
            />
          )}
          {dialog.kind === 'edit' && (
            <RoutineForm
              initial={dialog.routine}
              habits={joinable}
              submitLabel={t('action.save')}
              pending={updateRoutine.isPending}
              onSubmit={(values) =>
                updateRoutine.mutate({ id: dialog.routine.id, ...values }, { onSuccess: closeDialog })
              }
              onCancel={closeDialog}
            />
          )}
        </DialogContent>
      </Dialog>

      <CreateRewardDialog routine={rewardTarget} onClose={() => setRewardTarget(null)} />
      <EditRewardDialog reward={rewardBeingEdited} onClose={() => setRewardBeingEdited(null)} />

      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.routines.deleteTitle', { name: pendingDelete?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete && rewardOf(pendingDelete)
                ? t('settings.routines.deleteBodyRewarded')
                : t('settings.routines.deleteBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) deleteRoutine.mutate(pendingDelete.id);
                setPendingDelete(null);
              }}
              className="bg-ember hover:bg-ember/90"
            >
              {t('action.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
