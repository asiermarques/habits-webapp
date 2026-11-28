import type { HabitDefinition } from '@habitsapp/shared';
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
  habit: HabitDefinition | null;
  onClose: () => void;
};

export function CreateRewardDialog({ habit, onClose }: CreateRewardDialogProps) {
  const { activeUser } = useUserContext();
  const createReward = useCreateReward(activeUser?.id ?? 0);

  return (
    <Dialog open={habit !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('rewards.new.title')}</DialogTitle>
          <DialogDescription>
            {t('rewards.new.description', { habit: habit?.name ?? '' })}
          </DialogDescription>
        </DialogHeader>
        {habit && (
          <RewardForm
            kindChoice
            submitLabel={t('rewards.form.submit')}
            pending={createReward.isPending}
            onCancel={onClose}
            onSubmit={(values) =>
              createReward.mutate(
                { habitDefinitionId: habit.id, startDate: todayIso(), ...values },
                { onSuccess: onClose },
              )
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
