import {
  FONT_LICENSES,
  THEME_FONTS,
  type ThemeOverrides,
  TYPOGRAPHY_RANGES,
  TYPOGRAPHY_SETTINGS,
  type Typography,
  type TypographySetting,
} from '@quiz-dock/contracts';
import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { Select } from '@/components/ui/select';
import { formatNumber, formatPercent } from '@/lib/format';
import { Range } from './background-style';

/**
 * A font and how it is set, for a quiz theme and for the instance's look: a shipped one
 * (OFL), or an imported woff2 with its licence; then its size in its line, its lines, its
 * letters and its weights, back to `base` in one click.
 */
export function FontSection({
  font,
  typography,
  base,
  onTypography,
  origin,
  onChange,
  onUpload,
  rememberAs = 'theme-font',
}: {
  font: ThemeOverrides['font'] & object;
  typography: Typography;
  /** What it is without a change: the default, or the parent theme's. */
  base: Typography;
  /** One setting changed; null: all of them back. */
  onTypography: (change: Partial<Typography> | null) => void;
  origin?: ReactNode;
  rememberAs?: string;
  onChange: (f: NonNullable<ThemeOverrides['font']>) => void;
  onUpload: (file: File, license: (typeof FONT_LICENSES)[number]) => void;
}) {
  const { t } = useTranslation('themes');
  const [license, setLicense] = useState<(typeof FONT_LICENSES)[number]>('OFL-1.1');
  const fileRef = useRef<HTMLInputElement>(null);
  const current = 'builtin' in font ? font.builtin : 'own';
  const changed = TYPOGRAPHY_SETTINGS.some((s) => typography[s] !== base[s]);
  return (
    <Disclosure
      title={t('editor.font')}
      rememberAs={rememberAs}
      value={current === 'own' ? t('editor.ownFont') : t(`font.${current}`)}
    >
      {origin}
      <label className="flex items-center gap-2 text-sm">
        <span className="font-medium">{t('editor.font')}</span>
        <Select
          className="h-8 w-auto"
          value={current}
          onChange={(e) =>
            e.target.value !== 'own' &&
            onChange({ builtin: e.target.value as (typeof THEME_FONTS)[number] })
          }
        >
          {THEME_FONTS.map((f) => (
            <option key={f} value={f}>
              {t(`font.${f}`)}
            </option>
          ))}
          {current === 'own' ? <option value="own">{t('editor.ownFont')}</option> : null}
        </Select>
      </label>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input
          ref={fileRef}
          type="file"
          accept=".woff2,font/woff2"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUpload(f, license);
            e.target.value = '';
          }}
        />
        <Select
          className="h-8 w-auto"
          value={license}
          aria-label={t('editor.fontLicense')}
          onChange={(e) => setLicense(e.target.value as (typeof FONT_LICENSES)[number])}
        >
          {FONT_LICENSES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </Select>
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          {t('editor.fontUpload')}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">{t('editor.fontHint')}</p>
      {TYPOGRAPHY_SETTINGS.map((setting) =>
        // The device's own font has no file to set the size of.
        setting === 'sizeAdjust' && current === 'system' ? null : (
          <Range
            key={setting}
            label={t(`editor.typography.${setting}`)}
            {...TYPOGRAPHY_RANGES[setting]}
            value={typography[setting]}
            format={(v) => written(setting, v)}
            onChange={(v) => onTypography({ [setting]: v })}
          />
        ),
      )}
      {changed ? (
        <button
          type="button"
          onClick={() => onTypography(null)}
          className="text-link w-fit text-xs hover:underline"
        >
          {t('editor.typography.reset')}
        </button>
      ) : null}
    </Disclosure>
  );
}

/** A setting's value as it is read: a share, a space in the text's own size, a weight. */
function written(setting: TypographySetting, value: number): string {
  if (setting === 'sizeAdjust' || setting === 'leading') return formatPercent(value / 100);
  if (setting === 'tracking') return `${formatNumber(value / 100)} em`;
  return String(value);
}
