import { useState } from "react";
import type { ActiveReward } from "@habitsapp/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useUserContext } from "@/users/UserContext";
import { t } from "@/lib/i18n";
import { RewardForm } from "./RewardForm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useAbandonReward,
  useSwitchToContinuous,
  useUpdateReward,
} from "./queries";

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
  const switchToContinuous = useSwitchToContinuous(userId);
  const [confirmingAbandon, setConfirmingAbandon] = useState(false);
  const [switchTariff, setSwitchTariff] = useState<string | null>(null);
  const label =
    reward?.kind === "priced" ? reward.name : t("rewards.continuous");

  return (
    <>
      <Dialog
        open={reward !== null}
        onOpenChange={(open) => !open && onClose()}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("rewards.edit.title")}</DialogTitle>
            <DialogDescription>
              {t(
                reward?.kind === "continuous"
                  ? "rewards.edit.descriptionContinuous"
                  : "rewards.edit.description",
              )}
            </DialogDescription>
          </DialogHeader>
          {reward && (
            <RewardForm
              canGivePrice={reward.kind === "continuous"}
              initial={
                reward.kind === "priced"
                  ? {
                      kind: "priced",
                      name: reward.name,
                      price: reward.price,
                      tariff: reward.tariff,
                    }
                  : { kind: "continuous", tariff: reward.tariff }
              }
              submitLabel={t("rewards.edit.submit")}
              pending={updateReward.isPending}
              onCancel={onClose}
              onSubmit={(values) =>
                updateReward.mutate(
                  {
                    id: reward.id,
                    tariff: values.tariff,
                    ...(values.kind === "priced" && {
                      name: values.name,
                      price: values.price,
                    }),
                  } as Parameters<typeof updateReward.mutate>[0],
                  { onSuccess: onClose },
                )
              }
              leading={
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-ember hover:text-ember/80"
                    onClick={() => setConfirmingAbandon(true)}
                  >
                    {t("rewards.abandon")}
                  </Button>
                  {reward.kind === "priced" && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setSwitchTariff(String(reward.tariff))}
                    >
                      {t("rewards.switch")}
                    </Button>
                  )}
                </div>
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmingAbandon} onOpenChange={setConfirmingAbandon}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("rewards.abandon.title", { name: label })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("rewards.abandon.description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("action.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-ember hover:bg-ember/90"
              onClick={() => {
                if (reward)
                  abandonReward.mutate(reward.id, { onSuccess: onClose });
                setConfirmingAbandon(false);
              }}
            >
              {t("rewards.abandon.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={switchTariff !== null}
        onOpenChange={(open) => !open && setSwitchTariff(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("rewards.switch.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("rewards.switch.description", { name: label })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="switch-tariff">{t("rewards.switch.tariff")}</Label>
            <Input
              id="switch-tariff"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={switchTariff ?? ""}
              onChange={(e) => setSwitchTariff(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("rewards.switch.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!(Number(switchTariff) > 0)}
              onClick={() => {
                if (reward) {
                  switchToContinuous.mutate(
                    { id: reward.id, tariff: Number(switchTariff) },
                    { onSuccess: onClose },
                  );
                }
                setSwitchTariff(null);
              }}
            >
              {t("rewards.switch.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
