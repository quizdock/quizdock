import {
  type ReactNode,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useHotkeys } from 'react-hotkeys-hook';
import { DraftNotice } from '@/components/draft-notice';
import { FormActionBar } from '@/components/form-action-bar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MediaEditsContext, useMediaEdits } from '@/lib/media-edits';
import { type FieldIssue, REVEAL_EVENT, revealInForm } from '@/lib/question-issues';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

/**
 * What every step's form does the same, a question's or a slide's (SPECIFICATIONS-STEP-
 * EDITOR): the media's alt and credit saved with the step and counted as changes, the
 * changes told to the page, Cmd+S (Ctrl+S) from any field, and the save the page asks
 * for before switching step. `submit` saves and says whether it did.
 */
export function useStepForm({
  formDirty,
  onDirtyChange,
  submit,
  busy,
  saveRef,
}: {
  /** The form's own values differ from what was loaded. */
  formDirty: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  submit: () => Promise<boolean>;
  busy: boolean;
  /** Filled with the step's save, for the page to save before switching (#195). */
  saveRef?: RefObject<(() => Promise<boolean>) | null>;
}) {
  // Alt texts and credits typed here wait for the Save, and count as changes.
  const mediaEdits = useMediaEdits();
  const dirty = formDirty || mediaEdits.dirty;
  useEffect(() => {
    if (mediaEdits.dirty) onDirtyChange?.(true);
  }, [mediaEdits.dirty, onDirtyChange]);
  // Just saved, nothing changed since: the bar says so.
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (dirty) setSaved(false);
  }, [dirty]);

  // Cmd+S (macOS) or Ctrl+S saves the step, from any of its fields, instead of the
  // browser saving the page; not under a dialog, and once at a time.
  const formRef = useRef<HTMLFormElement>(null);
  const latest = useRef({ dirty, busy, submit });
  latest.current = { dirty, busy, submit };
  useHotkeys(
    'mod+s',
    () => {
      if (latest.current.dirty && !latest.current.busy) void latest.current.submit();
    },
    {
      enableOnFormTags: true,
      enableOnContentEditable: true,
      preventDefault: true,
      // A dialog over the form (its own confirms, another one) keeps the keys; the
      // sheet the form sits in on a phone is a dialog too, and does not.
      ignoreEventWhen: () => {
        const formEl = formRef.current;
        return (
          !formEl || [...document.querySelectorAll('dialog[open]')].some((d) => !d.contains(formEl))
        );
      },
    },
  );
  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = () => latest.current.submit();
    return () => {
      saveRef.current = null;
    };
  }, [saveRef]);

  return { mediaEdits, dirty, saved, setSaved, formRef };
}

/**
 * How a step's form is laid out. From `xl`, in columns: the preview and the timeline held
 * in sight in the middle, the fields beside them, an element's drawer on top of the
 * fields. Below, one column: the preview, the timeline and its drawer, the fields.
 */
interface StepLayout {
  columns: boolean;
  /** Where an element's drawer goes, in columns. */
  drawer: HTMLElement | null;
  /** Room enough (`3xl`): the fields' folds start open. */
  roomy: boolean;
  /** Brings the Element tab forward, in columns. */
  showElement: () => void;
}

const StepLayoutContext = createContext<StepLayout>({
  columns: false,
  drawer: null,
  roomy: false,
  showElement: () => undefined,
});

export const useStepLayout = () => useContext(StepLayoutContext);

/** The width from which a step's form is laid out in columns (Tailwind's `xl`). */
export const STEP_COLUMNS_QUERY = '(min-width: 80rem)';

/** The width from which there is room to keep everything open (Tailwind's `3xl`). */
export const ROOMY_QUERY = '(min-width: 120rem)';

/**
 * An element's settings, opened from the timeline or the preview (`shown`, the element):
 * in columns, the Element tab beside the step's, which it brings forward; under its
 * timeline otherwise. Nothing to show, nothing drawn.
 */
export function StepDrawer({ shown, children }: { shown: string | null; children: ReactNode }) {
  const { drawer, showElement } = useStepLayout();
  useEffect(() => {
    if (shown) showElement();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on another element only
  }, [shown]);
  if (children == null || children === false) return null;
  const box = (
    <div data-step-drawer className="@container flex flex-col gap-1.5 empty:hidden">
      {children}
    </div>
  );
  return drawer ? createPortal(box, drawer) : box;
}

/** Brings a timeline's section (`sectionId`) into sight, out of any fold, where its drawer opens. */
export function revealDrawer(sectionId: string) {
  requestAnimationFrame(() => {
    // Drawn beside the fields, it brings itself into sight (ElementPanel).
    if (document.querySelector('[data-step-centre]')) return;
    const section = document.getElementById(sectionId);
    if (section) revealInForm(section);
  });
}

/**
 * The frame of a step's form: the sticky bar (what is edited, its issues, Save), the
 * restored-draft notice, the step's preview and its timeline, its fields, and the question
 * a published quiz asks before saving a step left unfinished.
 */
export function StepFormFrame({
  step,
  title,
  submitLabel,
  busy,
  error,
  issues,
  onIssue,
  onCancel,
  onSubmit,
  restored,
  onDiscardDraft,
  kind,
  preview,
  timeline,
  onFocusIn,
  askDraft,
  className,
  children,
}: {
  step: ReturnType<typeof useStepForm>;
  title: string;
  submitLabel: string;
  /** Saving: the bar's button waits. */
  busy: boolean;
  /** The save's refusal, said by the bar (a form that says it elsewhere leaves it out). */
  error?: string | null;
  issues: FieldIssue[];
  onIssue: (field: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
  /** A draft of this step was restored from the browser. */
  restored: boolean;
  onDiscardDraft: () => void;
  /** What the step is: its tab's name, beside the Element tab. */
  kind: 'question' | 'slide';
  preview: ReactNode;
  /** The step's timeline, under its preview. */
  timeline?: ReactNode;
  /** The focus come into the form: the form says which part of the preview it writes. */
  onFocusIn?: (el: Element) => void;
  askDraft: {
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    cancelLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
  };
  className?: string;
  children: ReactNode;
}) {
  const columns = useMediaQuery(STEP_COLUMNS_QUERY);
  const roomy = useMediaQuery(ROOMY_QUERY);
  const [drawer, setDrawer] = useState<HTMLElement | null>(null);
  // In columns, as in Gutenberg: the step's own properties, or the element picked's.
  const [tab, setTab] = useState<'step' | 'element'>('step');
  const { t } = useTranslation('editor');
  // A field about to be shown (an issue, a part of the preview clicked): its tab first.
  const formEl = step.formRef;
  useEffect(() => {
    const form = formEl.current;
    if (!form || !columns) return;
    const reveal = (e: Event) => {
      const panel = (e.target as Element).closest('[data-step-panel]');
      const next = panel?.getAttribute('data-step-panel');
      if (next === 'step' || next === 'element') flushSync(() => setTab(next));
    };
    form.addEventListener(REVEAL_EVENT, reveal);
    return () => form.removeEventListener(REVEAL_EVENT, reveal);
  }, [formEl, columns]);
  // In columns, the tabs stand in the bar, in place of its title.
  const tabs = (
    <div role="tablist" className="flex gap-1 self-end">
      {(['step', 'element'] as const).map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={tab === id}
          onClick={() => setTab(id)}
          className={cn(
            '-mb-px border-b-2 px-2 py-2 text-sm font-medium transition-colors',
            tab === id
              ? 'border-primary text-foreground'
              : 'text-muted-foreground hover:text-foreground border-transparent',
          )}
        >
          {id === 'element'
            ? t('timeline.list.element')
            : kind === 'slide'
              ? t('slides.formTitle')
              : t('questions.formTitle')}
        </button>
      ))}
    </div>
  );
  // Save sits on top, sticky: a long step pushed it out of reach, and nobody should have
  // to look for how to keep what they just wrote. In columns, the head of the fields' card.
  const bar = (
    <>
      <FormActionBar
        title={title}
        error={error}
        dirty={step.dirty}
        saved={step.saved && !step.dirty}
        busy={busy}
        submitLabel={submitLabel}
        issues={issues}
        onIssue={onIssue}
        onCancel={onCancel}
        header={columns}
        lead={columns ? tabs : undefined}
      />
      {restored ? <DraftNotice onDiscard={onDiscardDraft} /> : null}
    </>
  );
  return (
    <MediaEditsContext.Provider value={step.mediaEdits.edits}>
      <StepLayoutContext.Provider
        value={{
          columns,
          drawer: columns ? drawer : null,
          roomy,
          showElement: () => setTab('element'),
        }}
      >
        <form
          ref={step.formRef}
          className={
            columns
              ? 'grid grid-cols-[minmax(0,1fr)_28rem] items-start gap-6 3xl:grid-cols-[minmax(0,1fr)_32rem]'
              : className
          }
          onFocusCapture={onFocusIn ? (e) => onFocusIn(e.target) : undefined}
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {columns ? (
            <>
              {/* What the room sees and when, held in sight while the fields scroll. */}
              <div data-step-centre className="sticky top-0 flex h-dvh min-h-0 flex-col gap-3 py-3">
                {preview}
                {timeline}
              </div>
              {/* The fields: a card of the screen's height, its head held, its body scrolled. */}
              <div className="sticky top-0 flex h-dvh min-w-0 flex-col py-3">
                <div className="bg-card flex min-h-0 flex-1 flex-col rounded-xl border">
                  {bar}
                  <div className="min-h-0 flex-1 overflow-y-auto p-3">
                    <div
                      role="tabpanel"
                      data-step-panel="step"
                      hidden={tab !== 'step'}
                      className={className}
                    >
                      {children}
                    </div>
                    {/* The element picked on the timeline, or in the preview: its settings. */}
                    <div role="tabpanel" data-step-panel="element" hidden={tab !== 'element'}>
                      <div ref={setDrawer} className="peer contents" />
                      <p className="text-muted-foreground hidden py-6 text-center text-sm peer-empty:block">
                        {t('stepTabs.noElement')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {bar}
              {preview}
              {timeline}
              {children}
            </>
          )}
          <ConfirmDialog {...askDraft} />
        </form>
      </StepLayoutContext.Provider>
    </MediaEditsContext.Provider>
  );
}
