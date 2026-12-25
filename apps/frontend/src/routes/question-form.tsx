import { KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { useMediaQuery } from '@/lib/use-media-query';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import {
  MEDIA_TAIL_DEFAULT_S,
  OPTIONS_MAX,
  TIME_LIMIT_BY_TYPE,
  type QuestionMedia,
  type QuestionCompletenessInput,
  type Scoring,
  questionContentSchema,
  questionIssues,
  scoringsFor,
} from '@quiz-dock/contracts';
import { useStore } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Disclosure } from '@/components/ui/disclosure';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useFormDraft } from '@/lib/use-form-draft';
import { clearDraft, formDraftKey, loadDraft } from '@/lib/draft-store';
import { MarkdownEditor } from '@/components/markdown-editor';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { FieldMessage } from '@/components/ui/field-message';
import {
  type FieldIssue,
  issuesAsErrors,
  issuesAsWarnings,
  focusField,
  issuesFor,
} from '@/lib/question-issues';
import { ApiError, apiErrorText, apiFieldErrors } from '../api/http';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { BackgroundField } from './background-field';
import { useContentT } from '../i18n/content-language';
import {
  useQuestionsControllerAdd,
  useQuestionsControllerUpdate,
} from '../api/generated/questions/questions';
import { getQuizzesControllerGetQueryKey } from '../api/generated/quizzes/quizzes';
import { Notice } from '@/components/ui/notice';
import {
  type FormValues,
  INCOMPLETE_IN_READY,
  type QType,
  buildPayload,
  initialValues,
  storedPointsMode,
  scoringOf,
  useQuestionFormApi,
  withDefaults,
} from './question-form-model';
import {
  QuestionTimelineSection,
  type TimelinePart,
  QuestionFlowSection,
} from './question-timeline-section';
import type { PreviewStep } from './step-view';
import { fixedOptionsOf, interactionEditor } from '../interactions/editor';
import { newOption, type OptionValue, PAIRS, rankPlaces } from '../interactions/option-values';
import { PromptImageNotice } from './prompt-image-notice';
import { LivePreview } from './question-live-preview';
import { StepFormFrame, useStepForm } from './step-form';
import { ROOMY_QUERY } from './step-layout';
import { QuestionLayoutField } from './question-layout-field';
import { capsOf, severalRightIsSet } from '@/steps/step-caps';
import { QuestionTypeIcon, questionTypeColor } from '@/lib/question-type-icon';
import { type StepPreset, StepTypeModal } from './step-type-modal';
import type { EditTarget } from '../game/editable';

/** The parts of the preview written in the timeline's drawers. */
const TIMELINE_PARTS = new Set<EditTarget>(['media', 'time', 'explanation', 'hint', 'fifty']);

export function QuestionForm({
  quizId,
  quizLanguage,
  question,
  mediaTailS = MEDIA_TAIL_DEFAULT_S,
  quizStatus = 'draft',
  position,
  onMoveToDraft,
  onClose,
  onCreated,
  saveRef,
  onDirtyChange,
  preset,
}: {
  quizId: string;
  /** The quiz's language (BCP 47): the True and False it starts with are written in it. */
  quizLanguage?: string;
  question?: QuizDetailDtoQuestionsItem;
  /** A published quiz only takes complete questions: an unfinished one sends it back to draft. */
  quizStatus?: string;
  /** Its place among the quiz's questions (0-based), for the preview's band. */
  position?: { index: number; total: number };
  onMoveToDraft?: () => Promise<void>;
  /** The quiz's pause after a media: a longer media stretches the question's time. */
  mediaTailS?: number;
  onClose: () => void;
  /** A new question saved: the parent opens it (without it, the form closes). */
  onCreated?: (questionId: string) => void;
  /** Where the parent finds this form's save, to save before switching (#195): true once saved. */
  saveRef?: RefObject<(() => Promise<boolean>) | null>;
  /** Reports unsaved edits so the parent can guard against losing them. */
  onDirtyChange?: (dirty: boolean) => void;
  /** A new question's start, picked in the step modal: its type, its layout, its first words. */
  preset?: Extract<StepPreset, { kind: 'question' }>;
}) {
  const { t } = useTranslation(['editor', 'common']);
  // Room enough: the folds start open (the frame's own, which this form renders).
  const roomy = useMediaQuery(ROOMY_QUERY);
  const contentT = useContentT(quizLanguage, 'editor');
  const queryClient = useQueryClient();
  const add = useQuestionsControllerAdd();
  const update = useQuestionsControllerUpdate();
  const [error, setError] = useState<string | null>(null);
  // What blocks the save, by field (the structure, or the server's refusal).
  const [errors, setErrors] = useState<FieldIssue[]>([]);
  // What is left to finish shows once the question was saved, or a save was tried.
  const [checked, setChecked] = useState(!!question);
  // A published quiz and an unfinished question: back to draft, or keep editing.
  const [askDraft, setAskDraft] = useState(false);
  // A type change took the right answers away: the author is told once.
  const [ticksCleared, setTicksCleared] = useState(false);
  // Computed once: option keys are generated, so a fresh copy per render would reset the form.
  // A save makes what was saved the new baseline: the editor stays open, clean (#195).
  const [initial, setInitial] = useState(() => initialValues(question));
  // "Saved" shows after a save, until the next change.
  // Whether the last submit got saved (a refusal, or the ready-to-draft question, did not).
  const savedOk = useRef(false);
  // Draft kept in localStorage until saved or discarded (survives reload / closed tab).
  const draftKey = formDraftKey(quizId, 'question', question?.id ?? null);
  // A draft saved before the media slots existed has no `media`: it is not restored.
  // A question started from the step modal starts from what was picked there.
  const [restored, setRestored] = useState(() => {
    if (preset) return null;
    const draft = loadDraft<FormValues>(draftKey);
    return draft && 'media' in draft ? withDefaults(draft) : null;
  });

  const form = useQuestionFormApi(restored ?? initial, async (value) => {
    savedOk.current = false;
    setError(null);
    setErrors([]);
    setChecked(true);
    const data = buildPayload(value);
    // The server's own schema: what no question may break is said here, not after a round trip.
    const parsed = questionContentSchema.safeParse(data);
    if (!parsed.success) {
      const found = issuesAsErrors(parsed.error.issues);
      setErrors(found);
      focusField(found[0].field);
      return;
    }
    if (quizStatus === 'ready' && questionIssues(parsed.data).length > 0) {
      setAskDraft(true);
      return;
    }
    await save(data, value);
  });
  const save = async (data: ReturnType<typeof buildPayload>, value: FormValues) => {
    try {
      // The media's alt and credit, edited here, are saved with the question.
      await step.mediaEdits.flush();
      let createdId: string | null = null;
      if (question) {
        await update.mutateAsync({ qid: question.id, data });
      } else {
        createdId = (await add.mutateAsync({ id: quizId, data })).data.id;
      }
      await queryClient.invalidateQueries({
        queryKey: getQuizzesControllerGetQueryKey(quizId),
      });
      clearDraft(draftKey);
      savedOk.current = true;
      if (createdId === null) {
        // What was typed meanwhile stays a change.
        setInitial(value);
        setRestored(null);
        step.setSaved(true);
      } else if (onCreated) onCreated(createdId);
      else onClose();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.data as { code?: string })?.code === INCOMPLETE_IN_READY
      ) {
        setAskDraft(true);
        return;
      }
      const found = apiFieldErrors(err).map(
        (e): FieldIssue => ({ field: e.field, text: e.message, tone: 'error' }),
      );
      setErrors(found);
      setError(apiErrorText(err, t('questionForm.invalidError')));
      if (found[0]) focusField(found[0].field);
    }
  };
  const moveToDraftAndSave = async () => {
    setAskDraft(false);
    try {
      await onMoveToDraft?.();
    } catch (err) {
      setError(apiErrorText(err));
      return;
    }
    const value = form.state.values;
    await save(buildPayload(value), value);
  };
  const values = useStore(form.store, (s) => s.values);
  // Dirty = values differ from what was loaded (a fresh question is dirty as soon as typed in).
  const formDirty = useFormDraft(draftKey, initial, values, onDirtyChange);
  // The frame every step's form shares: media edits, changes, Cmd+S, the page's save.
  const step = useStepForm({
    formDirty,
    onDirtyChange,
    busy: add.isPending || update.isPending,
    saveRef,
    submit: async () => {
      await form.handleSubmit();
      return savedOk.current;
    },
  });
  // Back to what was loaded: the draft goes with the changes.
  const discardDraft = () => {
    setRestored(null);
    form.reset(initial);
  };

  const type = useStore(form.store, (s) => s.values.type);
  const cancel = () => {
    clearDraft(draftKey);
    onClose();
  };
  const media = useStore(form.store, (s) => s.values.media);
  // Read on the folded line of the points.
  const pointsMode = useStore(form.store, (s) => s.values.pointsMode);
  const scoring = useStore(form.store, (s) => s.values.scoring);
  const multiSelect = useStore(form.store, (s) => s.values.multiSelect);
  // What the type offers, its settings read: the sections below follow it.
  const caps = capsOf({ type, multiSelect });
  const { Fields: AnswerFields } = interactionEditor(caps.interaction);
  const scorings = scoringsFor(type, multiSelect);
  const options = useStore(form.store, (s) => s.values.options);
  // Index of the option whose removal awaits confirmation.
  const [pendingRemoval, setPendingRemoval] = useState<number | null>(null);
  // Under each field: what blocks the save, then what is left to finish (the same check as
  // publishing). Errors stand until the next save.
  const issues = useMemo(
    () => [
      ...errors,
      ...(checked
        ? issuesAsWarnings(questionIssues(buildPayload(values) as QuestionCompletenessInput))
        : []),
    ],
    [errors, checked, values],
  );
  const issuesAt = (field: string) => issuesFor(issues, field);

  // Colour and shape are a pair fixed by position (`OPTION_ORDER`):
  // nothing to choose, and removing an option re-flows the ones after it.
  // The places in the right order stay 1 to n, whatever was added or removed.
  const setOptions = (next: OptionValue[]) => {
    const places = rankPlaces(next);
    form.setFieldValue(
      'options',
      next.map((o, i) => ({
        ...o,
        color: PAIRS[i % PAIRS.length].color,
        shape: PAIRS[i % PAIRS.length].shape,
        correctOrderIndex: places[i],
      })),
    );
  };
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // True or false starts with "True" ticked: the most common answer is one click away.
  // Both are written in the quiz's language, as any other answer: editable text.
  const onTypeChange = (next: QType) => {
    const now = capsOf({ type: next });
    const wasImages = capsOf({ type }).mediaOptions;
    // What was ticked is chosen again under the new rules: said, not silently lost.
    setTicksCleared(
      options.some((o) => o.isCorrect) && now.fields.has('isCorrect') && next !== type,
    );
    form.setFieldValue('type', next);
    // A time left at its type's default follows the new type's; one the author set stays.
    if (form.getFieldValue('timeLimitS') === TIME_LIMIT_BY_TYPE[type]) {
      form.setFieldValue('timeLimitS', TIME_LIMIT_BY_TYPE[next]);
    }
    // Its scoring starts as the type's does, where the one set is no choice of the author's.
    const scoring = form.getFieldValue('scoring');
    if (
      scoring === scoringOf(type) ||
      (scoring !== 'standard' && !scoringsFor(next, false).includes(scoring))
    ) {
      form.setFieldValue('scoring', scoringOf(next));
    }
    // What its interaction must not start without (a typed text: one line to fill).
    interactionEditor(now.interaction).starts?.(form, now);
    if (!severalRightIsSet(next)) form.setFieldValue('multiSelect', false);
    if (now.mediaOptions) {
      form.setFieldValue('media', {
        visual: null,
        audio: media.audio,
      } as QuestionMedia);
    }
    // A fixed list starts as its type writes it, in the quiz's language: editable text.
    const fixed = fixedOptionsOf(next);
    if (fixed) setOptions(fixed.map((o, i) => newOption(i, contentT(o.label), !!o.correct)));
    // Text answers make no pictures, and pictures no text: both start afresh.
    else if (now.mediaOptions || wasImages || options.length < 2) {
      setOptions(now.options ? [newOption(0), newOption(1)] : options);
    } else {
      // The texts stay; what was right under the old rules is chosen again under the new ones.
      // Those a type has no room for go.
      setOptions(
        options.slice(0, now.maxOptions ?? OPTIONS_MAX).map((o, i) => ({
          ...o,
          isCorrect: false,
          correctOrderIndex: i,
        })),
      );
    }
  };

  // What the step modal picked, put on once as a change of type would: the type and
  // the layout are where the question starts, only the words typed there are a change.
  const presetApplied = useRef(false);
  useEffect(() => {
    if (!preset || presetApplied.current) return;
    presetApplied.current = true;
    if (preset.type !== form.state.values.type) onTypeChange(preset.type);
    form.setFieldValue('mediaPosition', preset.mediaPosition);
    setInitial({ ...form.state.values });
    if (preset.prompt) form.setFieldValue('prompt', preset.prompt);
    if (preset.answerExplanation) {
      form.setFieldValue('answerExplanation', preset.answerExplanation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A part of the preview clicked: its field, or its element's drawer in the timeline.
  const openElement = useRef<((part: TimelinePart) => void) | null>(null);
  // The moment the preview shows, and the timeline's playhead with it.
  const [moment, setMoment] = useState<PreviewStep>('answers');
  // The part being written, outlined in the preview: the one clicked there, or the one
  // whose field has the focus here, or whose drawer is open.
  const [writing, setWriting] = useState<EditTarget | null>(null);
  const drawer = useRef<TimelinePart | null>(null);
  const writtenAt = (el: Element): EditTarget | null => {
    if (el.closest('#qf-prompt')) return 'prompt';
    const row = el.closest('#qf-options [data-sortable-id]');
    if (row) return `option:${row.getAttribute('data-sortable-id')}`;
    if (el.closest('#qf-backgroundGradient')) return 'background';
    if (el.closest('#qf-flow')) return 'time';
    if (el.closest('#qf-numericValue, #qf-numericTolerance, #qf-acceptedAnswers')) return 'answer';
    if (el.closest('#qf-media, [data-step-drawer]')) return drawer.current;
    return null;
  };
  const editFromPreview = (target: EditTarget) => {
    setWriting(target);
    if (target === 'prompt') focusField('prompt', '[data-markdown-editor]');
    else if (target === 'background') focusField('backgroundGradient');
    else if (target.startsWith('option:')) {
      focusField('options', `[data-sortable-id="${target.slice('option:'.length)}"]`);
    } else if (target === 'answer') {
      focusField(document.getElementById('qf-numericValue') ? 'numericValue' : 'acceptedAnswers');
    } else if (TIMELINE_PARTS.has(target)) openElement.current?.(target as TimelinePart);
  };
  // The type changes through the step modal, its own type marked.
  const [retyping, setRetyping] = useState(false);

  const setCorrect = (index: number, checked: boolean) => {
    setTicksCleared(false);
    setOptions(
      options.map((o, i) => {
        const isCorrect = !caps.severalRight ? i === index : i === index ? checked : o.isCorrect;
        // A right answer is never struck by the 50:50.
        return { ...o, isCorrect, struck: o.struck && !isCorrect };
      }),
    );
  };

  return (
    <StepFormFrame
      kind="question"
      step={step}
      className="flex flex-col gap-5"
      onSubmit={() => void form.handleSubmit()}
      title={question ? t('questionForm.titleEdit') : t('questionForm.titleAdd')}
      submitLabel={question ? t('questionForm.submitUpdate') : t('questionForm.submitAdd')}
      busy={add.isPending || update.isPending}
      issues={issues}
      onIssue={focusField}
      onCancel={cancel}
      restored={!!restored}
      onDiscardDraft={discardDraft}
      preview={
        <LivePreview
          values={values}
          position={position}
          onEdit={editFromPreview}
          writing={writing}
          moment={moment}
          onMoment={setMoment}
        />
      }
      timeline={
        <QuestionTimelineSection
          form={form}
          mediaTailS={mediaTailS}
          issues={issuesAt('media')}
          openRef={openElement}
          moment={moment}
          onMoment={setMoment}
          onShown={(part) => {
            drawer.current = part;
            if (part) setWriting(part);
            else setWriting((w) => (w && TIMELINE_PARTS.has(w) ? null : w));
          }}
        />
      }
      // The preview's own parts are not fields: a click there says itself what it writes.
      onFocusIn={(el) => {
        if (!el.closest('[data-edit]')) setWriting(writtenAt(el));
      }}
      askDraft={{
        open: askDraft,
        title: t('questionForm.moveToDraft.title'),
        description: t('questionForm.moveToDraft.description'),
        confirmLabel: t('questionForm.moveToDraft.confirmLabel'),
        cancelLabel: t('questionForm.moveToDraft.cancelLabel'),
        onCancel: () => setAskDraft(false),
        onConfirm: () => void moveToDraftAndSave(),
      }}
    >
      <div className="flex flex-col gap-1.5">
        <span id="qf-type" className="text-[1em] leading-none font-medium">
          {t('questionForm.typeLabel')}
        </span>
        <div className="flex items-center gap-2">
          <span
            aria-labelledby="qf-type"
            className="border-input flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border px-3 text-sm"
          >
            <QuestionTypeIcon
              type={type}
              className="size-4 shrink-0"
              style={{ color: questionTypeColor(type) }}
              aria-hidden
            />
            <span className="truncate">{t(`questionType.${type}`)}</span>
          </span>
          <Button type="button" variant="outline" onClick={() => setRetyping(true)}>
            {t('stepModal.change')}
          </Button>
        </div>
      </div>
      <StepTypeModal
        open={retyping}
        current={type}
        onChangeType={(next) => {
          setRetyping(false);
          onTypeChange(next);
        }}
        onClose={() => setRetyping(false)}
      />
      {/* What this type does on screen and how it scores — the rules are not obvious. */}
      <p className="text-muted-foreground -mt-3 text-xs leading-snug">
        {t(`questionTypeHelp.${type}`)}
      </p>
      {/* Where its media sits: a property of its own, beside its type. */}
      <QuestionLayoutField form={form} />
      {ticksCleared ? <Notice tone="info">{t('questionForm.ticksCleared')}</Notice> : null}

      <form.Field name="prompt">
        {(field) => (
          <div id="qf-prompt" className="flex flex-col gap-1.5">
            <span className="text-sm font-medium leading-none">
              {t('questionForm.promptLabel')}
            </span>
            <MarkdownEditor
              aria-label={t('questionForm.promptLabel')}
              value={field.state.value}
              onChange={field.handleChange}
              placeholder={t('questionForm.promptPlaceholder')}
              variables
            />
            <FieldMessage issues={issuesAt('prompt')} />
            {caps.mediaOptions ? null : (
              <PromptImageNotice
                prompt={field.state.value}
                media={media}
                onMove={(rest, next) => {
                  field.handleChange(rest);
                  form.setFieldValue('media', next);
                }}
              />
            )}
          </div>
        )}
      </form.Field>

      {/* Its answers, as its interaction has them filled: options, accepted texts, a number. */}
      <AnswerFields
        form={form}
        type={type}
        caps={caps}
        options={options}
        setOptions={setOptions}
        setCorrect={setCorrect}
        onRemoveAsked={setPendingRemoval}
        sensors={sensors}
        issues={issues}
        checked={checked}
      />

      {/* Le barème par défaut convient presque toujours : il se lit replié. */}
      {caps.graded && (
        <Disclosure
          defaultOpen={roomy}
          title={t('questionForm.pointsLegend')}
          value={[
            t(`questionForm.pointsMode.${pointsMode}`, {
              defaultValue: pointsMode,
            }),
            scorings.length > 0
              ? t(
                  `questionForm.scoring.${type}.${scorings.includes(scoring) ? scoring : 'standard'}`,
                )
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <form.Field name="pointsMode">
              {(field) => (
                <Label>
                  {t('questionForm.pointsLabel')}
                  <Select
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value as FormValues['pointsMode'])}
                  >
                    <option value="standard">{t('questionForm.pointsMode.standard')}</option>
                    <option value="double">{t('questionForm.pointsMode.double')}</option>
                    <option value="fixed">{t('questionForm.pointsMode.fixed')}</option>
                    {/* Offered only where it comes from: an imported question worth none. */}
                    {storedPointsMode(question) === 'none' ? (
                      <option value="none">{t('questionForm.pointsMode.none')}</option>
                    ) : null}
                  </Select>
                </Label>
              )}
            </form.Field>
            {scorings.length > 0 && (
              <form.Field name="scoring">
                {(field) => (
                  <Label>
                    {t('questionForm.scoringLabel')}
                    <Select
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value as Scoring)}
                    >
                      <option value="standard">{t(`questionForm.scoring.${type}.standard`)}</option>
                      {scorings.map((v) => (
                        <option key={v} value={v}>
                          {t(`questionForm.scoring.${type}.${v}`)}
                        </option>
                      ))}
                    </Select>
                  </Label>
                )}
              </form.Field>
            )}
          </div>
          {/* The rule chosen, in words, where the choice is made. */}
          {scorings.length > 0 ? (
            <p className="text-muted-foreground text-xs leading-snug">
              {t(
                `questionForm.scoringHelp.${type}.${scorings.includes(scoring) ? scoring : 'standard'}`,
              )}
            </p>
          ) : null}
        </Disclosure>
      )}

      {/* Its flow: how long it lasts, how long its answer shows; the timer leads here. */}
      <QuestionFlowSection form={form} mediaTailS={mediaTailS} />
      <form.Field name="background">
        {(field) => (
          <div id="qf-backgroundGradient" className="flex flex-col gap-1.5">
            <BackgroundField value={field.state.value} onChange={field.handleChange} />
            <FieldMessage issues={issuesAt('backgroundGradient')} />
          </div>
        )}
      </form.Field>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <ConfirmDialog
        open={pendingRemoval !== null}
        destructive
        title={t('questionForm.removeOptionConfirm.title')}
        description={t('questionForm.removeOptionConfirm.description', {
          label:
            pendingRemoval !== null
              ? options[pendingRemoval]?.text || `#${pendingRemoval + 1}`
              : '',
        })}
        confirmLabel={t('questionForm.removeOptionConfirm.confirmLabel')}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pendingRemoval !== null)
            setOptions(options.filter((_, idx) => idx !== pendingRemoval));
          setPendingRemoval(null);
        }}
      />
    </StepFormFrame>
  );
}
