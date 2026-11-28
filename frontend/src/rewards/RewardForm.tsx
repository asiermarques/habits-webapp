import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/lib/i18n';

export type RewardFormValues =
  | { kind: 'priced'; name: string; price: number; tariff: number }
  | { kind: 'continuous'; tariff: number };

type RewardFormProps = {
  initial?: RewardFormValues;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: RewardFormValues) => void;
  onCancel: () => void;
  // Creating: lets the User choose between a Reward with a price and a Continuous one.
  kindChoice?: boolean;
  // Editing a Continuous Reward: offers to give it a name and a price.
  canGivePrice?: boolean;
  // Extra controls rendered at the start of the button row (e.g. Abandon).
  leading?: ReactNode;
};

export function RewardForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
  kindChoice = false,
  canGivePrice = false,
  leading,
}: RewardFormProps) {
  const [kind, setKind] = useState<'priced' | 'continuous'>(initial?.kind ?? 'priced');
  const [name, setName] = useState(initial?.kind === 'priced' ? initial.name : '');
  const [price, setPrice] = useState(initial?.kind === 'priced' ? String(initial.price) : '');
  const [tariff, setTariff] = useState(initial ? String(initial.tariff) : '');

  const trimmed = name.trim();
  const priceValue = Number(price);
  const tariffValue = Number(tariff);
  const valid = tariffValue > 0 && (kind === 'continuous' || (trimmed !== '' && priceValue > 0));
  const showPricing = kind === 'priced';
  // A Continuous Reward being edited can be given a name and price; once the
  // User asks for it, the pricing inputs appear and saving makes it a priced one.
  const offerPricing = canGivePrice && kind === 'continuous';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSubmit(
      kind === 'priced'
        ? { kind, name: trimmed, price: priceValue, tariff: tariffValue }
        : { kind, tariff: tariffValue },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {kindChoice && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">{t('rewards.form.kind')}</legend>
          <div className="flex flex-wrap gap-4">
            {(['priced', 'continuous'] as const).map((option) => (
              <label key={option} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="reward-kind"
                  checked={kind === option}
                  onChange={() => setKind(option)}
                />
                {t(`rewards.form.kind.${option}`)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {showPricing && (
        <div className="space-y-1.5">
          <Label htmlFor="reward-name">{t('rewards.form.name')}</Label>
          <Input
            id="reward-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('rewards.form.namePlaceholder')}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {showPricing && (
          <div className="space-y-1.5">
            <Label htmlFor="reward-price">{t('rewards.form.price')}</Label>
            <Input
              id="reward-price"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="reward-tariff">{t('rewards.form.tariff')}</Label>
          <Input
            id="reward-tariff"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={tariff}
            onChange={(e) => setTariff(e.target.value)}
          />
        </div>
      </div>
      {offerPricing && (
        <Button type="button" variant="outline" size="sm" onClick={() => setKind('priced')}>
          {t('rewards.givePrice')}
        </Button>
      )}
      <p className="text-xs text-ink-soft">
        {t(kind === 'continuous' ? 'rewards.form.help.continuous' : 'rewards.form.help')}
      </p>
      <div className="flex items-center justify-between gap-2">
        <div>{leading}</div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" disabled={!valid || pending}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
