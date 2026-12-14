import {
  elementKinds,
  elementRefusal,
  type MediaPosition,
  type MediaStyle,
  mediaPositionRefusal,
  stepFacts,
  type WaveformSize,
} from '@quiz-dock/contracts';
import { focusField } from '@/lib/question-issues';
import { type RefObject, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckboxField } from '@/components/ui/checkbox-field';
import { cn } from '@/lib/utils';
import { MediaDetailsFields, MediaUpload } from './media-upload';
import { PictureStyleEditor } from './picture-style-fields';
import { WaveformSizeField } from './sound-fields';
import { StepTimeline, type TimelineSelection, useAssetDurationMs } from './step-timeline';
import {
  type AddChoice,
  AddElementModal,
  ElementPanel,
  type LayoutChoice,
  LayoutModal,
} from './step-timeline-editing';
import { slideTimeline } from './step-timeline-model';
import { useStepView } from './use-step-view';
import { StepDrawer, revealDrawer } from './step-form';
import { useStepLayout } from './step-layout';

/** Where a slide's media goes: above or below its blocks, beside them, behind them, or alone. */
const SLIDE_PLACEMENTS = ['top', 'bottom', 'left', 'right', 'behind', 'alone'] as const;

export interface SlideMediaValue {
  /** Its picture, placed as a question's; never with a video (SPECIFICATIONS-STEP-EDITOR). */
  imageMediaId: string | null;
  videoMediaId: string | null;
  /** Where its picture or video sits against its blocks; behind them by default. */
  mediaPosition: MediaPosition;
  /** How its picture or video is framed; empty = as its file is (no reveal on a slide). */
  mediaStyle: MediaStyle;
  videoLoop: boolean;
  videoSound: boolean;
  audioMediaId: string | null;
  waveformSize: WaveformSize;
  displayDelayS: number | null;
}

/**
 * A slide's timeline (#125, SPECIFICATIONS-STEP-EDITOR), as a question's: a picture or a
 * video, placed against its blocks by the same layouts (behind them by default, as a slide's
 * video always was) and framed by the same options; a video with its sound on excludes the
 * sound, muted it goes with one. The time row opens the display time.
 */
export function SlideTimelineSection({
  value,
  onChange,
  peaks,
  onPeaks,
  defaultS,
  mediaTailS,
  place,
  onPlace,
  places,
  openRef,
  onShown,
}: {
  value: SlideMediaValue;
  onChange: (patch: Partial<SlideMediaValue>) => void;
  /** The sound's waveform when known (a sound picked here). */
  peaks: number[] | null;
  onPeaks: (peaks: number[] | null) => void;
  /** The instance's display time, for a slide that keeps the default. */
  defaultS: number;
  /** The quiz's pause after a media. */
  mediaTailS: number;
  /** Where the media sits now, its media block read (SPECIFICATIONS-SLIDE-LAYOUTS). */
  place: (typeof SLIDE_PLACEMENTS)[number];
  /** Another place picked: the form moves the media block or sets the position. */
  onPlace: (place: (typeof SLIDE_PLACEMENTS)[number]) => void;
  /** The places offered, when not the six of a slide written with blocks. */
  places?: LayoutChoice<(typeof SLIDE_PLACEMENTS)[number]>[];
  /** Where the form finds how to open the media's drawer: the preview's media clicked. */
  openRef?: RefObject<(() => void) | null>;
  /** Whether a media's drawer is open: the part of the preview being written. */
  onShown?: (media: boolean) => void;
}) {
  const { t } = useTranslation('editor');
  const { columns, showElement } = useStepLayout();
  const [selected, setSelected] = useState<TimelineSelection | null>(null);
  const [adding, setAdding] = useState(false);
  const [layingOut, setLayingOut] = useState(false);
  const [view, setView] = useStepView();
  const { imageMediaId, videoMediaId, videoSound, audioMediaId } = value;
  const visual = imageMediaId ? 'image' : videoMediaId ? 'video' : null;
  // The media is its visual, or its sound when it has no visual.
  useEffect(() => {
    if (!openRef) return;
    openRef.current = () => {
      const kind = visual ?? (audioMediaId ? 'audio' : null);
      if (!kind) return;
      setSelected(kind);
      // The one already picked too: its tab comes forward.
      showElement();
      // Its section brought into sight, out of any fold it is in.
      revealDrawer('qf-audioMediaId');
    };
    return () => {
      openRef.current = null;
    };
  }, [openRef, visual, audioMediaId, showElement]);
  useEffect(() => {
    onShown?.(!!selected && elementKinds.get(selected)?.zone === 'media');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- told on a change of drawer only
  }, [selected]);
  const videoTakesSound = !!videoMediaId && videoSound;
  const videoMs = useAssetDurationMs(videoMediaId);
  const audioMs = useAssetDurationMs(audioMediaId);
  const close = () => setSelected(null);

  // What the rules read of the slide: its media, its video's own sound.
  const facts = stepFacts({
    step: 'slide',
    type: 'slide',
    elements: [visual, !!audioMediaId && 'audio'],
    videoSound: videoTakesSound,
  });
  const refusal = (code: string | null) =>
    code ? t(`timeline.${code}` as 'timeline.layoutNeedsVisual') : null;
  const choices: AddChoice[] = (['image', 'video', 'audio'] as const).map((kind) => ({
    kind,
    refused: refusal(elementRefusal(kind, facts)),
  }));

  return (
    // In columns, down to the column's foot.
    <div className={cn('flex flex-col gap-1.5', columns && 'min-h-0 flex-1')}>
      <StepTimeline
        fill={columns}
        model={slideTimeline({
          displayDelayS: value.displayDelayS,
          defaultS,
          image: !!imageMediaId,
          video: videoMediaId
            ? { lengthMs: videoMs, loop: value.videoLoop, sound: videoSound }
            : null,
          audio: audioMediaId && !videoTakesSound ? { lengthMs: audioMs, peaks } : null,
          tailS: mediaTailS,
        })}
        edit={{
          selected,
          // The time is the slide's flow, among its fields: no drawer.
          onSelect: (s) => {
            if (s === 'time') return focusField('flow');
            setSelected(s);
            showElement();
          },
          onAdd: () => setAdding(true),
          view: { value: view, onChange: setView },
          layout: {
            open: () => setLayingOut(true),
            refused: refusal(mediaPositionRefusal(facts)),
          },
          reset:
            visual || audioMediaId || value.displayDelayS !== null
              ? {
                  type: t('timeline.slideKind'),
                  seconds: defaultS,
                  run: () => {
                    onChange({
                      imageMediaId: null,
                      videoMediaId: null,
                      audioMediaId: null,
                      displayDelayS: null,
                      mediaPosition: 'behind',
                      mediaStyle: {},
                    });
                    onPeaks(null);
                    close();
                  },
                }
              : null,
          onClear:
            visual || audioMediaId
              ? () => {
                  onChange({ imageMediaId: null, videoMediaId: null, audioMediaId: null });
                  onPeaks(null);
                  close();
                }
              : null,
        }}
      />
      <LayoutModal
        open={layingOut}
        // The same places as the Layouts' (SPECIFICATIONS-SLIDE-LAYOUTS).
        value={place}
        choices={
          places ??
          SLIDE_PLACEMENTS.map((position) => ({
            value: position,
            label: t(`questionForm.mediaPosition.${position}`),
            description: t(`timeline.slideLayoutDescription.${position}`),
          }))
        }
        onApply={(position) => {
          if (position !== place) onPlace(position);
          setLayingOut(false);
        }}
        onClose={() => setLayingOut(false)}
      />
      <AddElementModal
        open={adding}
        choices={choices}
        onPick={(kind) => {
          setAdding(false);
          setSelected(kind);
        }}
        onClose={() => setAdding(false)}
      />
      <StepDrawer shown={selected}>
        {selected === 'image' ? (
          <ElementPanel
            title={t('timeline.choice.image')}
            onClose={close}
            onRemove={
              imageMediaId
                ? () => {
                    onChange({ imageMediaId: null });
                    close();
                  }
                : undefined
            }
          >
            {/* The preview on the left, how it is shown on the right; its texts below. */}
            <div className={cn('grid items-start gap-4', imageMediaId && '@xl:grid-cols-2')}>
              <MediaUpload
                value={imageMediaId}
                onChange={(id) => {
                  onChange({ imageMediaId: id });
                  if (!id) close();
                }}
                kind="image"
                label={t('media.addImage')}
                withDetails={!imageMediaId}
                removable={false}
              />
              {imageMediaId ? (
                <PictureStyleEditor
                  value={value.mediaStyle}
                  onChange={(mediaStyle) => onChange({ mediaStyle })}
                  reveal={null}
                  behind={value.mediaPosition === 'behind'}
                />
              ) : null}
            </div>
            {imageMediaId ? <MediaDetailsFields mediaId={imageMediaId} withAlt /> : null}
          </ElementPanel>
        ) : selected === 'video' ? (
          <ElementPanel
            title={t('timeline.choice.video')}
            onClose={close}
            onRemove={
              videoMediaId
                ? () => {
                    onChange({ videoMediaId: null });
                    close();
                  }
                : undefined
            }
          >
            <MediaUpload
              value={videoMediaId}
              // Picked next to a sound, it comes muted: one sound at a time.
              onChange={(id) => {
                onChange({
                  videoMediaId: id,
                  ...(id && audioMediaId ? { videoSound: false } : {}),
                });
                if (!id) close();
              }}
              kind="video"
              label={t('media.addVideo')}
              removable={false}
            />
            {videoMediaId ? (
              <>
                {value.mediaPosition === 'behind' ? (
                  <p className="text-muted-foreground text-xs">{t('slideForm.videoCover')}</p>
                ) : null}
                <CheckboxField
                  checked={value.videoLoop}
                  onChange={(v) => onChange({ videoLoop: v })}
                  label={t('slideForm.videoLoop')}
                  hint={t('slideForm.videoLoopHint')}
                />
                <CheckboxField
                  checked={videoSound}
                  // Its own sound needs the slide's to go; the builder asks before, as for a question.
                  disabled={!!audioMediaId && !videoSound}
                  onChange={(v) => onChange({ videoSound: v })}
                  label={t('slideForm.videoSound')}
                  hint={
                    !!audioMediaId && !videoSound
                      ? t('slideForm.audioExcludesVideoSound')
                      : t('slideForm.videoSoundHint')
                  }
                />
                <PictureStyleEditor
                  value={value.mediaStyle}
                  onChange={(mediaStyle) => onChange({ mediaStyle })}
                  reveal={null}
                  behind={value.mediaPosition === 'behind'}
                />
              </>
            ) : null}
          </ElementPanel>
        ) : selected === 'audio' ? (
          <ElementPanel
            title={t('timeline.choice.audio')}
            onClose={close}
            onRemove={
              audioMediaId
                ? () => {
                    onChange({ audioMediaId: null });
                    onPeaks(null);
                    close();
                  }
                : undefined
            }
          >
            <MediaUpload
              value={audioMediaId}
              onChange={(id, uploaded) => {
                onChange({ audioMediaId: id });
                onPeaks(id ? (uploaded?.peaks ?? null) : null);
                if (!id) close();
              }}
              kind="audio"
              label={t('media.addAudio')}
              removable={false}
            />
            {audioMediaId ? (
              <>
                <WaveformSizeField
                  value={value.waveformSize}
                  onChange={(waveformSize) => onChange({ waveformSize })}
                  peaks={peaks}
                />
              </>
            ) : null}
          </ElementPanel>
        ) : null}
      </StepDrawer>
    </div>
  );
}
