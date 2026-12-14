import {
  elementKinds,
  type Audio,
  effectiveTimeLimitS,
  elementAllowed,
  type ElementKindName,
  elementRefusal,
  TIME_LIMIT_BY_TYPE,
  type QuestionMedia,
} from '@quiz-dock/contracts';
import { useStore } from '@tanstack/react-form';
import { type RefObject, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldMessage } from '@/components/ui/field-message';
import { type FieldIssue, focusField } from '@/lib/question-issues';
import { drawerOf } from '@/steps/element-kind-ui';
import { cn } from '@/lib/utils';
import { appConfig } from '../config';
import { MediaDetailsFields, MediaUpload, type UploadedMedia } from './media-upload';
import { mediaHasSound, type QuestionFormApi, READ_DELAY_DEFAULT_MS } from './question-form-model';
import { PictureStyleFields } from './picture-style-fields';
import {
  carriedKinds,
  QUESTION_ELEMENT_EDITORS,
  questionElementEditor,
} from './question-element-editors';
import { WaveformSizeField } from './sound-fields';
import { QuestionTimingFields } from './question-timing-section';
import { StepTimeline, type TimelineSelection, useAssetDurationMs } from './step-timeline';
import { type AddChoice, AddElementModal, ElementPanel } from './step-timeline-editing';
import { questionTimeline } from './step-timeline-model';
import { useStepView } from './use-step-view';
import { useQuestionFacts } from './question-layout-field';
import { Disclosure } from '@/components/ui/disclosure';
import { StepDrawer, revealDrawer } from './step-form';
import { useStepLayout } from './step-layout';
import { type PreviewStep, previewSteps } from './step-view';
import { formatSeconds } from '@/lib/format';

/**
 * The question's timeline, where its media are added and its flow set
 * (SPECIFICATIONS-QUESTION-TIMELINE §4): the + offers what the format allows, an element
 * or the time row opens its drawer. The visual holds an image or a video; a video brings
 * its own sound, so it never goes with an audio.
 */
/** What of the preview the timeline's drawers write: the media, the time, or an element of its own. */
export type TimelinePart = 'media' | 'time' | 'explanation' | 'hint' | 'fifty';

export function QuestionTimelineSection({
  form,
  mediaTailS,
  issues,
  openRef,
  onShown,
  moment,
  onMoment,
}: {
  form: QuestionFormApi;
  /** The quiz's pause after a media. */
  mediaTailS: number;
  issues: FieldIssue[];
  /** Where the form finds how to open an element's drawer: the preview's media, its explanation. */
  openRef?: RefObject<((part: TimelinePart) => void) | null>;
  /** The drawer open, as the part of the preview it writes. */
  onShown?: (part: TimelinePart | null) => void;
  /** The preview's moment, which the playhead stands on; a click on the timeline sets it. */
  moment?: PreviewStep;
  onMoment?: (moment: PreviewStep) => void;
}) {
  const { t } = useTranslation('editor');
  const { columns, showElement } = useStepLayout();
  const type = useStore(form.store, (s) => s.values.type);
  const media = useStore(form.store, (s) => s.values.media);
  const timeLimitS = useStore(form.store, (s) => s.values.timeLimitS);
  const listenFirst = useStore(form.store, (s) => s.values.timerAfterMedia);
  const [selected, setSelected] = useState<TimelineSelection | null>(null);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useStepView();
  const mediaPosition = useStore(form.store, (s) => s.values.mediaPosition);
  const mediaStyle = useStore(form.store, (s) => s.values.mediaStyle);

  const mediaMs = useMediaDurationMs(media);
  const canListenFirst = mediaHasSound(media) && mediaMs !== null;
  // The selected element is the visual: its options sit beside its preview.
  const styled = (selected === 'image' || selected === 'video') && media.visual?.kind === selected;
  const { visual, audio } = media;
  const hasVideo = visual?.kind === 'video';
  // The media is its visual, or its sound when it has no visual.
  useEffect(() => {
    if (!openRef) return;
    openRef.current = (part) => {
      // The time is the step's flow, among its fields; the media is its visual, or its
      // sound; else its kind.
      if (part === 'time') return focusField('flow');
      const kind = part === 'media' ? (visual?.kind ?? (audio && 'audio')) : part;
      if (!kind) return;
      setSelected(drawerOf(kind));
      // The one already picked too: its tab comes forward.
      showElement();
      // Its section brought into sight, out of any fold it is in.
      revealDrawer('qf-media');
    };
    return () => {
      openRef.current = null;
    };
  }, [openRef, visual?.kind, audio, showElement]);

  // The drawer open is the part of the preview being written: its kind's zone says which.
  useEffect(() => {
    const zone = selected ? elementKinds.get(selected)?.zone : undefined;
    onShown?.(zone === 'media' ? 'media' : zone ? (selected as TimelinePart) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- told on a change of drawer only
  }, [selected]);

  const setMedia = (next: QuestionMedia) => {
    form.setFieldValue('media', next);
    // Taken away, its drawer goes with it.
    if (selected !== 'time' && !hasElement(next, selected)) setSelected(null);
  };
  const setImage = (id: string | null) =>
    setMedia({ visual: id ? { kind: 'image', assetId: id } : null, audio });
  const setVideo = (id: string | null) =>
    setMedia(
      id
        ? { visual: { kind: 'video', source: 'upload', assetId: id }, audio: null }
        : { visual: null, audio },
    );
  const setAudio = (id: string | null, uploaded?: UploadedMedia) => {
    const track: Audio | null =
      id && uploaded?.durationMs && uploaded.peaks
        ? { assetId: id, origin: 'upload', durationMs: uploaded.durationMs, peaks: uploaded.peaks }
        : null;
    setMedia({ visual: hasVideo ? null : visual, audio: track } as QuestionMedia);
  };
  const revealDelayS = useStore(form.store, (s) => s.values.revealDelayS);
  // The kinds it carries besides its media, each said by its editor.
  const carriedKey = useStore(form.store, (s) => carriedKinds(s.values).join(' '));
  const carried = carriedKey.split(' ').filter(Boolean) as ElementKindName[];
  const explains = carried.includes('explanation');
  const hint = useStore(form.store, (s) => s.values.hint);
  // Its sound's length (its own, or its video's), from the library: its place on the timeline.
  const hintSoundMs = useAssetDurationMs(hint?.audioMediaId ?? hint?.videoMediaId ?? null);
  const fifty = useStore(form.store, (s) => s.values.fifty);
  const facts = useQuestionFacts(form);
  const refusal = (code: string | null) =>
    code ? t(`timeline.${code}` as 'timeline.layoutNeedsVisual') : null;
  // Every kind taken away by its editor, with what goes with it (one left behind by a
  // change of type too); its content kept when asked.
  const removeElements = (keepContent: boolean) => {
    for (const editor of Object.values(QUESTION_ELEMENT_EDITORS)) {
      if (!(keepContent && editor.content)) editor.remove(form);
    }
  };
  const defaultS = TIME_LIMIT_BY_TYPE[type];
  // Already at its type's defaults: nothing to bring back.
  const atDefaults =
    !visual &&
    !audio &&
    timeLimitS === defaultS &&
    !listenFirst &&
    revealDelayS === null &&
    // Its content (an explanation) is not the timeline's to bring back.
    carried.every((kind) => questionElementEditor(kind)?.content) &&
    Object.keys(mediaStyle).length === 0;
  const reset = () => {
    removeElements(true);
    form.setFieldValue('media', { visual: null, audio: null });
    form.setFieldValue('mediaStyle', {});
    form.setFieldValue('timerAfterMedia', false);
    form.setFieldValue('timeLimitS', defaultS);
    form.setFieldValue('revealDelayS', null);
    setSelected(null);
  };
  // Every element off the timeline: its media and their reveal, the hint, the 50:50, the
  // explanation. Its time stays: that is the reset's.
  const clear = () => {
    removeElements(false);
    form.setFieldValue('media', { visual: null, audio: null });
    form.setFieldValue('mediaStyle', {});
    form.setFieldValue('timerAfterMedia', false);
    setSelected(null);
  };

  // The + modal offers every kind, each refused by the rules it breaks.
  const choices: AddChoice[] = (
    ['image', 'video', 'reveal', 'hint', 'fifty', 'explanation', 'audio'] as const
  ).map((kind) => ({ kind, refused: refusal(elementRefusal(kind, facts)) }));

  // The selected kind's own editor, and whether the question carries one.
  const editor = selected && selected !== 'time' ? questionElementEditor(selected) : undefined;
  const has = !!selected && (carried as string[]).includes(selected);

  const model = questionTimeline({
    timeLimitS,
    listenFirst: canListenFirst && listenFirst,
    visual: facts.capabilities.mediaOptions ? null : (visual?.kind ?? null),
    revealS: visual?.kind === 'image' ? (mediaStyle.revealS ?? null) : null,
    // In auto mode, the question's own time, else the instance's; without one, by hand.
    answerShownS: revealDelayS ?? appConfig.autoAdvanceS ?? null,
    explanation: explains,
    hint: hint
      ? {
          afterS: hint.afterS,
          visual: !!(hint.text.trim() || hint.imageMediaId || hint.videoMediaId),
          soundMs: hintSoundMs,
        }
      : null,
    fifty: fifty && elementAllowed('fifty', facts) ? { afterS: fifty.afterS } : null,
    audio: audio ? { peaks: audio.peaks } : null,
    mediaMs,
    tailS: mediaTailS,
    readMs: READ_DELAY_DEFAULT_MS,
  });
  // The preview's moments on the timeline: the playhead stands on the one shown, a click
  // there shows the moment it falls in.
  const steps = previewSteps({ hint: hint ?? null, fifty: fifty ?? null });
  const atS = (step: PreviewStep): number =>
    step === 'reading'
      ? 0
      : step === 'answers'
        ? model.milestones[0]
        : step === 'answer'
          ? model.milestones[1]
          : (model.elements.find((e) => e.kind === step)?.from ?? model.milestones[0]);
  const momentAt = (s: number): PreviewStep =>
    steps.reduce((found, step) => (atS(step) <= s + 0.001 ? step : found), steps[0]);
  const playhead =
    moment && onMoment
      ? {
          atS: atS(steps.includes(moment) ? moment : steps[1]),
          onSeek: (s: number) => onMoment(momentAt(s)),
        }
      : undefined;

  return (
    // In columns, down to the column's foot.
    <div id="qf-media" className={cn('flex flex-col gap-1.5', columns && 'min-h-0 flex-1')}>
      <StepTimeline
        fill={columns}
        model={model}
        playhead={playhead}
        edit={{
          selected,
          // A kind set in another's drawer opens that one (the reveal, its picture's).
          onSelect: (s) => {
            // The time is the step's flow, among its fields: no drawer.
            if (s === 'time') return focusField('flow');
            setSelected(drawerOf(s));
            showElement();
            const element = model.elements.find((e) => e.kind === s);
            if (!element || !playhead || !onMoment) return;
            const to = Math.max(element.visualTo ?? 0, element.audioTo ?? 0, element.from);
            if (playhead.atS < element.from || playhead.atS > to) onMoment(momentAt(element.from));
          },
          onAdd: () => setAdding(true),
          view: { value: view, onChange: setView },
          onClear: visual || audio || carried.length > 0 ? clear : null,
          reset: atDefaults
            ? null
            : { type: t(`questionType.${type}`), seconds: defaultS, run: reset },
        }}
      />
      <FieldMessage issues={issues} />
      <AddElementModal
        open={adding}
        choices={choices}
        onPick={(kind) => {
          setAdding(false);
          // Put on at its kind's starting values, when it has some; then its drawer.
          questionElementEditor(kind)?.add?.(form);
          setSelected(drawerOf(kind));
        }}
        onClose={() => setAdding(false)}
      />
      <StepDrawer shown={selected}>
        {editor?.Fields && (editor.opensEmpty || has) ? (
          <ElementPanel
            title={t(`timeline.choice.${selected as ElementKindName}`)}
            onClose={() => setSelected(null)}
            onRemove={
              has
                ? () => {
                    editor.remove(form);
                    setSelected(null);
                  }
                : undefined
            }
          >
            <editor.Fields form={form} timeLimitS={timeLimitS} />
          </ElementPanel>
        ) : selected === 'image' || selected === 'video' || selected === 'audio' ? (
          <ElementPanel
            title={t(`timeline.choice.${selected}`)}
            onClose={() => setSelected(null)}
            onRemove={
              selected === 'audio'
                ? audio
                  ? () => setAudio(null)
                  : undefined
                : visual?.kind === selected
                  ? () => (selected === 'image' ? setImage(null) : setVideo(null))
                  : undefined
            }
          >
            {/* The preview on the left, how it is shown on the right; its texts below, full width. */}
            <div className={cn('grid items-start gap-4', styled && '@xl:grid-cols-2')}>
              <div className="flex min-w-0 flex-col gap-3">
                {selected === 'image' ? (
                  <MediaUpload
                    value={visual?.kind === 'image' ? visual.assetId : null}
                    onChange={setImage}
                    kind="image"
                    label={t('media.addImage')}
                    withDetails={!styled}
                    removable={false}
                  />
                ) : selected === 'video' ? (
                  visual?.kind === 'video' && visual.source !== 'upload' ? (
                    // An embedded video (YouTube / Vimeo) comes with its own phase: only removed, below.
                    <p className="text-muted-foreground text-sm">{t('timeline.embeddedVideo')}</p>
                  ) : (
                    <MediaUpload
                      value={visual?.kind === 'video' ? visual.assetId : null}
                      onChange={setVideo}
                      kind="video"
                      label={t('media.addVideo')}
                      withDetails={!styled}
                      removable={false}
                    />
                  )
                ) : (
                  <MediaUpload
                    value={audio?.assetId ?? null}
                    onChange={setAudio}
                    kind="audio"
                    label={t('media.addAudio')}
                    removable={false}
                  />
                )}
                {selected === 'audio' && audio ? (
                  <PlaybackFields form={form} peaks={audio.peaks} />
                ) : null}
              </div>
              {styled && visual ? (
                <PictureStyleFields
                  form={form}
                  image={visual.kind === 'image'}
                  behind={mediaPosition === 'behind'}
                  timeLimitS={timeLimitS}
                />
              ) : null}
            </div>
            {styled && visual && 'assetId' in visual ? (
              <MediaDetailsFields mediaId={visual.assetId} withAlt={visual.kind === 'image'} />
            ) : null}
            {selected === 'video' && hasVideo ? <PlaybackFields form={form} peaks={null} /> : null}
          </ElementPanel>
        ) : null}
      </StepDrawer>
    </div>
  );
}

/**
 * The question's flow, among its fields (a property of its own, like its type: no drawer):
 * how long it lasts, how long its answer shows. The timeline's time and the screen's timer
 * lead here.
 */
export function QuestionFlowSection({
  form,
  mediaTailS,
}: {
  form: QuestionFormApi;
  mediaTailS: number;
}) {
  const { t } = useTranslation('editor');
  const media = useStore(form.store, (s) => s.values.media);
  const timeLimitS = useStore(form.store, (s) => s.values.timeLimitS);
  const listenFirst = useStore(form.store, (s) => s.values.timerAfterMedia);
  const mediaMs = useMediaDurationMs(media);
  const canListenFirst = mediaHasSound(media) && mediaMs !== null;
  const stretchedS =
    canListenFirst && listenFirst
      ? timeLimitS
      : effectiveTimeLimitS(timeLimitS, mediaMs, mediaTailS, READ_DELAY_DEFAULT_MS);
  const { roomy } = useStepLayout();
  // Folded like the fields around it, its length read on its line.
  return (
    <div id="qf-flow">
      <Disclosure
        defaultOpen={roomy}
        title={t('timeline.questionSettings')}
        value={formatSeconds(timeLimitS)}
      >
        <QuestionTimingFields
          form={form}
          stretchedS={stretchedS}
          canListenFirst={canListenFirst}
          mediaMs={mediaMs}
          mediaTailS={mediaTailS}
        />
      </Disclosure>
    </div>
  );
}

function hasElement(media: QuestionMedia, kind: TimelineSelection | null): boolean {
  if (kind === 'image' || kind === 'video') return media.visual?.kind === kind;
  if (kind === 'audio') return !!media.audio;
  return false;
}

/** How the sound plays: an audio's waveform, previewed at its size (who hears is the room's). */
function PlaybackFields({ form, peaks }: { form: QuestionFormApi; peaks: number[] | null }) {
  return (
    <>
      {peaks ? (
        <form.Field name="waveformSize">
          {(field) => (
            <WaveformSizeField
              value={field.state.value}
              onChange={field.handleChange}
              peaks={peaks}
            />
          )}
        </form.Field>
      ) : null}
    </>
  );
}

/** How long the question's media plays (ms): a sound says it itself, a video is asked of the library. */
function useMediaDurationMs(media: QuestionMedia): number | null {
  const videoId =
    media.visual?.kind === 'video' && media.visual.source === 'upload'
      ? media.visual.assetId
      : null;
  const videoMs = useAssetDurationMs(videoId);
  return media.audio ? media.audio.durationMs : videoMs;
}
