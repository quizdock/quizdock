import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Disclosure } from '@/components/ui/disclosure';
import { useStepLayout } from './step-layout';
import { formatSeconds } from '@/lib/format';

/**
 * Auto-mode display time, the drawer of a slide's time row: null = engine default,
 * 0 = manual override, N = custom seconds.
 */
export function DisplayTimeFields({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  const { t } = useTranslation('editor');
  const mode = value === null ? 'default' : value === 0 ? 'manual' : 'custom';
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label={t('slideForm.displayLegend')}
          className="w-56"
          value={mode}
          onChange={(e) =>
            onChange(e.target.value === 'default' ? null : e.target.value === 'manual' ? 0 : 10)
          }
        >
          <option value="default">{t('slideForm.display.default')}</option>
          <option value="manual">{t('slideForm.display.manual')}</option>
          <option value="custom">{t('slideForm.display.custom')}</option>
        </Select>
        {mode === 'custom' ? (
          <Input
            type="number"
            aria-label={t('slideForm.displayDelayLabel')}
            min={1}
            max={600}
            className="w-24"
            value={value ?? ''}
            onChange={(e) => onChange(Math.min(600, Math.max(1, Number(e.target.value) || 1)))}
          />
        ) : null}
      </div>
      <p className="text-muted-foreground text-xs">{t('slideForm.displayHint')}</p>
    </div>
  );
}

/**
 * The slide's flow, among its fields, folded like those around it (a property of its own:
 * no drawer). The timeline's time leads here.
 */
export function SlideFlowSection({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  const { t } = useTranslation('editor');
  const { roomy } = useStepLayout();
  const mode = value === null ? 'default' : value === 0 ? 'manual' : 'custom';
  return (
    <div id="qf-flow">
      <Disclosure
        defaultOpen={roomy}
        title={t('timeline.slideSettings')}
        value={
          mode === 'custom' && value !== null
            ? formatSeconds(value)
            : t(`slideForm.display.${mode}`)
        }
      >
        <DisplayTimeFields value={value} onChange={onChange} />
      </Disclosure>
    </div>
  );
}
