import { storeDetailsMissing } from '@quiz-dock/contracts';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguagePicker } from '@/components/language-picker';
import { type StoreDetails, StoreDetailsFields } from '@/components/store-details';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Notice } from '@/components/ui/notice';
import { Switch } from '@/components/ui/switch';
import { PLACES, type Place, type Places } from '@/lib/places';
import { languageName } from '@/i18n/languages';
import { type LanguageCheck, checkLanguage, wordsOf } from '@/lib/text-language';
import { cn } from '@/lib/utils';
import type { PublicationReportDto, QuizDetailDto, UpdateQuizDto } from '../api/generated/model';
import { apiErrorText } from '../api/http';

/** The frame of the publish windows: a title, a line under it, the content, the buttons. */
export function PublishWindow({
  title,
  intro,
  children,
  actions,
  onClose,
}: {
  title: string;
  intro: string;
  children: ReactNode;
  actions: ReactNode;
  onClose: () => void;
}) {
  const id = useId();
  return (
    <Modal
      onClose={onClose}
      aria-labelledby={id}
      className="max-h-[calc(100dvh-2rem)] max-w-xl open:flex open:flex-col"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
        <div className="flex flex-col gap-1">
          {/* Focused first: a field would open its list over what the window has to say. */}
          <h2 id={id} tabIndex={-1} data-autofocus className="text-lg font-semibold outline-none">
            {title}
          </h2>
          <p className="text-muted-foreground text-sm">{intro}</p>
        </div>
        {children}
        <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>
      </div>
    </Modal>
  );
}

/** The places something can be found, a quiz or a selection: one switch each. */
export function PlaceList({
  available,
  on,
  locked,
  help,
  note,
  onChange,
  children,
}: {
  available: Places;
  on: (place: Place) => boolean;
  /** Whether its switch cannot be moved, as it stands. */
  locked: (place: Place, on: boolean) => boolean;
  help: (place: Place) => string;
  /** What is to be known of it there, now. */
  note: (place: Place) => string | null;
  onChange: (place: Place, on: boolean) => void;
  /** Under a place's own line. */
  children?: (place: Place, on: boolean) => ReactNode;
}) {
  const { t } = useTranslation('editor');
  const id = useId();
  return (
    <ul className="flex flex-col">
      {PLACES.filter((p) => available[p]).map((p) => {
        const here = on(p);
        const said = note(p);
        return (
          <li
            key={p}
            className={cn(
              'flex flex-col gap-2 border-t py-3 first:border-t-0',
              p === 'community' && 'bg-primary/5 border-primary/40 mt-2 rounded-lg border px-4',
            )}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p id={`${id}-${p}`} className="font-medium">
                  {t(`publish.place.${p}`)}
                </p>
                <p id={`${id}-${p}-help`} className="text-muted-foreground text-sm">
                  {help(p)}
                </p>
                {said ? <p className="text-warning-text text-sm">{said}</p> : null}
              </div>
              <Switch
                className="mt-0.5"
                checked={here}
                disabled={locked(p, here)}
                aria-labelledby={`${id}-${p}`}
                aria-describedby={`${id}-${p}-help`}
                onCheckedChange={(next) => onChange(p, next)}
              />
            </div>
            {children?.(p, here)}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Where a quiz can be found: one switch a place. Nothing is sent before "Done", which
 * applies what changed; the window is closed by then.
 */
export function PublishDialog({
  title,
  ready,
  available,
  live,
  outdated,
  report,
  onDone,
  onClose,
}: {
  title: string;
  /** A quiz that is not ready can only leave a place. */
  ready: boolean;
  available: Places;
  live: Places;
  outdated: Partial<Places>;
  report: PublicationReportDto | undefined;
  onDone: (changes: Partial<Places>) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation(['editor', 'common']);
  // Only what was switched: a place read late, or changed elsewhere, is not undone.
  const [wanted, setWanted] = useState<Partial<Places>>({});
  const [busy, setBusy] = useState(false);
  const tooLarge = Boolean(report?.issues.some((issue) => issue.code === 'too_large'));
  const done = async () => {
    setBusy(true);
    await onDone(
      Object.fromEntries(Object.entries(wanted).filter(([p, on]) => on !== live[p as Place])),
    );
    setBusy(false);
  };
  return (
    <PublishWindow
      title={t('publish.title', { title })}
      intro={t('publish.where')}
      onClose={onClose}
      actions={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="button" disabled={busy} onClick={() => void done()}>
            {t('publish.done')}
          </Button>
        </>
      }
    >
      {ready ? null : <Notice tone="info">{t('publish.notReady')}</Notice>}
      <PlaceList
        available={available}
        on={(p) => wanted[p] ?? live[p]}
        locked={(p, on) => !on && (!ready || (p === 'community' && tooLarge))}
        help={(p) => t(`publish.help.${p}`)}
        note={(p) => (outdated[p] ? t('publish.changed') : null)}
        onChange={(p, next) => setWanted((all) => ({ ...all, [p]: next }))}
      >
        {(p, on) =>
          p === 'community' && report ? (
            <MediaNotes report={report} tooLarge={tooLarge} going={on && !live.community} />
          ) : null
        }
      </PlaceList>
    </PublishWindow>
  );
}

/** What the community store refuses or its author answers for: a quiz too large, media without a credit. */
function MediaNotes({
  report,
  tooLarge,
  going,
}: {
  report: PublicationReportDto;
  tooLarge: boolean;
  going: boolean;
}) {
  const { t, i18n } = useTranslation('editor');
  // In the unit the limit is set in (`PUBLICATION_MAX_MB`), so that it reads as set.
  const megabytes = new Intl.NumberFormat(i18n.language, {
    style: 'unit',
    unit: 'megabyte',
    unitDisplay: 'short',
    maximumFractionDigits: 1,
  });
  const size = (bytes: number) => megabytes.format(bytes / (1024 * 1024));
  const name = (m: PublicationReportDto['heaviest'][number]) =>
    m.name ?? t(`publish.kind.${m.kind}`);
  if (tooLarge)
    return (
      <Notice>
        {t('publish.tooLarge', { size: size(report.estimatedBytes), max: size(report.maxBytes) })}
        <ul className="mt-1 list-disc pl-5">
          {report.heaviest.map((m) => (
            <li key={m.id}>
              {name(m)} — {size(m.sizeBytes)}
            </li>
          ))}
        </ul>
      </Notice>
    );
  if (!going || report.uncredited.length === 0) return null;
  return (
    <Notice>
      <p className="font-medium">{t('publish.uncredited', { count: report.uncredited.length })}</p>
      {t('publish.credit')}
      <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5">
        {report.uncredited.map((m) => (
          <li key={m.id}>{name(m)}</li>
        ))}
      </ul>
    </Notice>
  );
}

/** What a store needs and the quiz does not say yet, asked once: the quiz keeps it. */
export function StoreDetailsDialog({
  quiz,
  check: firstCheck,
  onSave,
  onDone,
  onLater,
  onClose,
}: {
  quiz: QuizDetailDto;
  /** What the quiz's text says of its language, as the window opens. */
  check: LanguageCheck;
  onSave: (details: UpdateQuizDto) => Promise<void>;
  onDone: () => void;
  /** Publishes elsewhere, and leaves the store aside. */
  onLater: () => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(['editor', 'store']);
  const fields = useRef<HTMLDivElement>(null);
  const [language, setLanguage] = useState(quiz.language);
  const [patch, setPatch] = useState<UpdateQuizDto>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const details = { ...quiz, tags: quiz.tags ?? [], ...patch } as StoreDetails;
  const missing = storeDetailsMissing(details);

  const [check, setCheck] = useState(firstCheck);
  useEffect(() => {
    if (language === quiz.language) return setCheck(firstCheck);
    let current = true;
    void checkLanguage(wordsOf(quiz), language)
      .catch((): LanguageCheck => ({ state: 'unsure' }))
      .then((next) => current && setCheck(next));
    return () => {
      current = false;
    };
  }, [language, quiz, firstCheck]);

  const labels = {
    license: t('settings.licenseLabel'),
    domain: t('store:categoryLabel'),
    audience: t('store:audienceLabel'),
    difficulty: t('store:difficultyLabel'),
  };
  const save = async (then: () => void) => {
    setSaving(true);
    setError(null);
    try {
      const all = language === quiz.language ? patch : { ...patch, language };
      if (Object.keys(all).length > 0) await onSave(all);
      then();
    } catch (e) {
      setError(apiErrorText(e, t('settings.saveError')));
      setSaving(false);
    }
  };
  const done = () => {
    if (missing.length === 0) return void save(onDone);
    const field = fields.current?.querySelector<HTMLElement>(`[data-detail=${missing[0]}]`);
    (field?.querySelector('button') ?? field)?.focus();
  };
  return (
    <PublishWindow
      title={t('publish.details.title')}
      intro={t('publish.details.intro')}
      onClose={onClose}
      actions={
        <>
          <p className="text-warning-text mr-auto text-sm" role="status">
            {missing.length > 0
              ? t('publish.details.missing', {
                  list: missing.map((code) => labels[code]).join(', '),
                })
              : null}
          </p>
          {/* What was filled in is kept all the same. */}
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => void save(onLater)}
          >
            {t('publish.details.later')}
          </Button>
          <Button type="button" disabled={saving} onClick={done}>
            {t('publish.done')}
          </Button>
        </>
      }
    >
      <div ref={fields} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1 text-[1em]">
          <span className="font-medium" aria-hidden>
            {t('settings.languageLabel')}
          </span>
          <LanguagePicker value={language} onChange={setLanguage} />
          <LanguageNote check={check} uiLanguage={i18n.language} onSwitch={setLanguage} />
        </div>
        <StoreDetailsFields
          value={details}
          disabled={saving}
          onChange={(next) => setPatch((all) => ({ ...all, ...next }))}
        />
      </div>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </PublishWindow>
  );
}

/** Whether the text reads as the language said: nothing when it does. */
function LanguageNote({
  check,
  uiLanguage,
  onSwitch,
}: {
  check: LanguageCheck;
  uiLanguage: string;
  onSwitch: (language: string) => void;
}) {
  const { t } = useTranslation('editor');
  if (check.state === 'same') return null;
  if (check.state === 'unsure')
    return <p className="text-muted-foreground text-sm">{t('language.confirm')}</p>;
  if (check.state === 'wrong') return <Notice role="status">{t('language.wrong')}</Notice>;
  const language = languageName(check.language, uiLanguage);
  return (
    <Notice role="status">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{t('language.other', { language })}</span>
        <Button
          type="button"
          size="sm"
          variant="outline" // The languages, if open, close on the click and not before it: the button would move.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            (document.activeElement as HTMLElement | null)?.blur();
            onSwitch(check.language);
          }}
        >
          {t('language.switch', { language })}
        </Button>
      </div>
    </Notice>
  );
}
