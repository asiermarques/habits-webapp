import { useState } from 'react';
import type { ActiveReward } from '@habitsapp/shared';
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
import { useUserContext } from '@/users/UserContext';
import { t } from '@/lib/i18n';
import { RewardForm } from './RewardForm';
import { useAbandonReward, useUpdateReward } from './queries';

type EditRewardDialogProps = {
  // The active Reward being edited; null keeps the dialog closed.
  reward: ActiveReward | null;
  onClose: () => void;
};

export function EditRewardDialog({ reward, onClose }: EditRewardDialogProps) {
  const { activeUser } = useUserContext();
  const userId = activeUser?.id ?? 0;
  const updateReward = useUpdateReward(userId);
  const abandonReward = useAbandonReward(userId);
  const [confirmingAbandon, setConfirmingAbandon] = useState(false);

  return (
    <>
      <Dialog open={reward !== null} onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('rewards.edit.title')}</DialogTitle>
            <DialogDescription>{t('rewards.edit.description')}</DialogDescription>
          </DialogHeader>
          {reward && (
            <RewardForm
              initial={{ name: reward.name, price: reward.price, tariff: reward.tariff }}
              submitLabel={t('rewards.edit.submit')}
              pending={updateReward.isPending}
              onCancel={onClose}
              onSubmit={(values) =>
                updateReward.mutate({ id: reward.id, ...values }, { onSuccess: onClose })
              }
              leading={
                <Button
                  type="button"
                  variant="ghost"
                  className="text-ember hover:text-ember/80"
                  onClick={() => setConfirmingAbandon(true)}
                >
                  {t('rewards.abandon')}
                </Button>
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmingAbandon} onOpenChange={setConfirmingAbandon}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('rewards.abandon.title', { name: reward?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('rewards.abandon.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-ember hover:bg-ember/90"
              onClick={() => {
                if (reward) abandonReward.mutate(reward.id, { onSuccess: onClose });
                setConfirmingAbandon(false);
              }}
            >
              {t('rewards.abandon.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
