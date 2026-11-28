import type { HabitDefinition, Routine } from '@habitsapp/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useUserContext } from '@/users/UserContext';
import { todayIso } from '@/entries/date';
import { t } from '@/lib/i18n';
import { RewardForm } from './RewardForm';
import { useCreateReward } from './queries';

type CreateRewardDialogProps = {
  // The positive habit the Reward is for; null keeps the dialog closed.
  habit?: HabitDefinition | null;
  // Or the Routine it is for (requirement 003). Give one of the two.
  routine?: Routine | null;
  onClose: () => void;
};

export function CreateRewardDialog({ habit = null, routine = null, onClose }: CreateRewardDialogProps) {
  const { activeUser } = useUserContext();
  const createReward = useCreateReward(activeUser?.id ?? 0);

  return (
    <Dialog open={habit !== null || routine !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('rewards.new.title')}</DialogTitle>
          <DialogDescription>
            {t('rewards.new.description', { habit: habit?.name ?? routine?.name ?? '' })}
          </DialogDescription>
        </DialogHeader>
        {(habit || routine) && (
          <RewardForm
            kindChoice
            submitLabel={t('rewards.form.submit')}
            pending={createReward.isPending}
            onCancel={onClose}
            onSubmit={(values) =>
              createReward.mutate(
                {
                  ...(habit ? { habitDefinitionId: habit.id } : { routineId: routine!.id }),
                  startDate: todayIso(),
                  ...values,
                },
                { onSuccess: onClose },
              )
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
