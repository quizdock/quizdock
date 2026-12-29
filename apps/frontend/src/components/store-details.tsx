import {
  QUIZ_LICENSES,
  QUIZ_TAGS_TO_GIVE,
  audienceOf,
  difficultyOf,
  domainOf,
  isQuizLicense,
  toTag,
} from '@quiz-dock/contracts';
import { X } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { LICENSE_KEYS } from '@/lib/licenses';
import { useStoreTerms } from '@/lib/store-terms';
import type { UpdateQuizDto } from '../api/generated/model';

/** What a store asks of a quiz besides its language. */
export interface StoreDetails {
  license: string | null;
  domain: string | null;
  audience: string | null;
  difficulty: string | null;
  tags: string[];
}

/**
 * The terms a quiz is published under, the same in its settings and in the window that
 * asks for what is missing: a licence, a category, an audience and a difficulty, each from a
 * closed list, and tags for those who want some.
 */
export function StoreDetailsFields({
  value,
  disabled = false,
  onChange,
}: {
  value: StoreDetails;
  disabled?: boolean;
  onChange: (patch: Pick<UpdateQuizDto, keyof StoreDetails>) => void;
}) {
  const { t } = useTranslation(['editor', 'store']);
  const terms = useStoreTerms();
  return (
    <div className="flex flex-col gap-4 text-[1em]">
      <Field label={t('settings.licenseLabel')} help={t('settings.licenseHelp')}>
        {(aria) => (
          <Select
            {...aria}
            data-detail="license"
            value={value.license ?? ''}
            disabled={disabled}
            onChange={(e) => {
              const license = e.target.value;
              if (license === '' || isQuizLicense(license)) onChange({ license: license || null });
            }}
          >
            <option value="">{t('publish.choose')}</option>
            {QUIZ_LICENSES.map((license) => (
              <option key={license} value={license}>
                {t(`settings.license.${LICENSE_KEYS[license]}`)}
              </option>
            ))}
            {/* An imported quiz may carry a licence no longer offered: shown, not lost. */}
            {value.license && !isQuizLicense(value.license) ? (
              <option value={value.license} disabled>
                {value.license}
              </option>
            ) : null}
          </Select>
        )}
      </Field>
      <Field label={t('store:categoryLabel')}>
        {(aria) => (
          <Select
            {...aria}
            data-detail="domain"
            // A category not in the list reads as the catch-all, and stays as it is until changed.
            value={domainOf(value.domain) ?? ''}
            disabled={disabled}
            onChange={(e) =>
              onChange({ domain: (e.target.value || null) as UpdateQuizDto['domain'] })
            }
          >
            <option value="">{t('publish.choose')}</option>
            {terms.categories.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Pick
        detail="audience"
        label={t('store:audienceLabel')}
        value={audienceOf(value.audience)}
        options={terms.audiences}
        onChange={(audience) => onChange({ audience })}
      />
      <Pick
        detail="difficulty"
        label={t('store:difficultyLabel')}
        value={difficultyOf(value.difficulty)}
        options={terms.difficulties}
        onChange={(difficulty) => onChange({ difficulty })}
      />
      <TagsField value={value.tags} disabled={disabled} onSave={(tags) => onChange({ tags })} />
    </div>
  );
}

function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: (aria: { id: string; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children({ id, 'aria-describedby': help ? `${id}-help` : undefined })}
      {help ? (
        <p id={`${id}-help`} className="text-muted-foreground text-sm">
          {help}
        </p>
      ) : null}
    </div>
  );
}

function Pick<T extends string>({
  detail,
  label,
  value,
  options,
  onChange,
}: {
  detail: string;
  label: string;
  value: T | null;
  options: { code: T; name: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1" data-detail={detail}>
      <span className="font-medium" aria-hidden>
        {label}
      </span>
      <Segmented<string>
        className="w-fit max-w-full flex-wrap"
        label={label}
        value={value ?? ''}
        onChange={(next) => onChange(next as T)}
        options={options.map(({ code, name }) => ({ value: code, label: name }))}
      />
    </div>
  );
}

/**
 * The quiz's tags, as chips: Enter or a comma adds what was typed, turned into
 * a tag ("Pop Culture" → pop-culture); Backspace in the empty field removes the
 * last one. Saved as soon as the list changes.
 */
function TagsField({
  value,
  disabled,
  onSave,
}: {
  value: string[];
  disabled: boolean;
  onSave: (tags: string[]) => void;
}) {
  const { t } = useTranslation('editor');
  const [draft, setDraft] = useState('');
  const id = useId();
  // An older quiz may hold more: kept, none added.
  const full = value.length >= QUIZ_TAGS_TO_GIVE;
  const add = () => {
    const tag = toTag(draft);
    setDraft('');
    if (tag && !value.includes(tag) && !full) onSave([...value, tag]);
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {t('settings.tagsLabel')}{' '}
        <span className="text-muted-foreground text-sm font-normal">{t('publish.optional')}</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {value.map((tag) => (
          <Badge key={tag} variant="muted" className="gap-1 pr-1">
            {tag}
            <button
              type="button"
              className="hover:text-foreground rounded-sm"
              aria-label={t('settings.removeTag', { tag })}
              disabled={disabled}
              onClick={() => onSave(value.filter((it) => it !== tag))}
            >
              <X className="size-3" />
            </button>
          </Badge>
        ))}
        {full ? null : (
          <Input
            id={id}
            aria-describedby={`${id}-help`}
            className="h-8 w-40"
            placeholder={t('settings.tagsPlaceholder')}
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                add();
              } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
                onSave(value.slice(0, -1));
              }
            }}
          />
        )}
      </div>
      <p id={`${id}-help`} className="text-muted-foreground text-sm">
        {t('settings.tagsHelp')}
      </p>
    </div>
  );
}
