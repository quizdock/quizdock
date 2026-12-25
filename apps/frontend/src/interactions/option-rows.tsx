import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { type FieldValues, OPTIONS_MAX } from '@quiz-dock/contracts';
import { type ComponentType, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, EllipsisVertical, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MarkdownEditor } from '@/components/markdown-editor';
import { Select } from '@/components/ui/select';
import { COLOR_BG, OPTION_BG_FALLBACK } from '@/lib/option-style';
import { SortableRow } from '@/components/sortable-row';
import { cn } from '@/lib/utils';
import { FieldMessage } from '@/components/ui/field-message';
import { issuesFor } from '@/lib/question-issues';
import { ShapeIcon } from '@/components/shape-icon';
import { CorrectToggle } from '@/components/ui/correct-toggle';
import { MenuItem } from '@/components/ui/menu-item';
import { Popover } from '@/components/ui/popover';
import type { AnswerFieldsProps } from './editor';
import { newOption, type OptionValue, swapPlace } from './option-values';

/** Legend of a primary section of the form; secondary groups fold in a `Disclosure`. */
export const SECTION_LEGEND =
  'text-muted-foreground mb-2 text-xs font-semibold tracking-wider uppercase';

/** Sortable option row: grip handle on the left, keyboard-sortable too. */
function SortableOption({ id, children }: { id: string; children: ReactNode }) {
  const { t } = useTranslation('editor');
  return (
    <SortableRow
      as="div"
      id={id}
      handleLabel={t('questionForm.dragOption')}
      handleClassName=""
      className="flex flex-wrap items-center gap-2 rounded-md"
    >
      {(handle) => (
        <>
          {handle}
          {children}
        </>
      )}
    </SortableRow>
  );
}

/** What a list of options is called, by the keys of its words. */
export interface OptionWords {
  legend: string;
  label: string;
  placeholder: string;
  add: string;
  addMax: string;
  /** Said under the list. */
  hint?: string;
}
const OPTION_WORDS: OptionWords = {
  legend: 'questionForm.optionsLegend',
  label: 'questionForm.optionAriaLabel',
  placeholder: 'questionForm.optionPlaceholder',
  add: 'questionForm.addOption',
  addMax: 'questionForm.addOptionMax',
};

/** What an interaction adds to an option's row, for the fields it alone has. */
export type OptionPart = ComponentType<{
  option: OptionValue;
  index: number;
  onChange: (fields: FieldValues) => void;
}>;

/**
 * Options written as texts, one row each: sortable, with what says the right ones. For any
 * interaction answered by such a list; `Part` holds the fields one alone has.
 */
export function OptionRows({
  caps,
  options,
  setOptions,
  setCorrect,
  onRemoveAsked,
  sensors,
  issues: all,
  ranked = false,
  words = OPTION_WORDS,
  Part,
}: AnswerFieldsProps & {
  /** Each option has its place in the right order. */
  ranked?: boolean;
  words?: OptionWords;
  /** Beside each option's text. */
  Part?: OptionPart;
}) {
  const { t } = useTranslation(['editor', 'common']);
  if (!caps.options) return null;
  const issues = issuesFor(all, 'options');
  const max = caps.maxOptions ?? OPTIONS_MAX;
  const onOptionDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = options.findIndex((o) => o.key === active.id);
    const to = options.findIndex((o) => o.key === over.id);
    if (from >= 0 && to >= 0) setOptions(arrayMove(options, from, to));
  };

  return (
    <fieldset id="qf-options" className="flex flex-col gap-2">
      <legend className={SECTION_LEGEND}>{t(words.legend)}</legend>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onOptionDragEnd}>
        <SortableContext items={options.map((o) => o.key)} strategy={verticalListSortingStrategy}>
          {options.map((opt, i) => (
            <SortableOption key={opt.key} id={opt.key}>
              <span
                aria-hidden
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-md text-lg text-white',
                  COLOR_BG[opt.color] ?? OPTION_BG_FALLBACK,
                )}
              >
                <ShapeIcon shape={opt.shape} slot={opt.color} index={i} />
              </span>
              {/* Side by side, or one under the other where they do not fit: the row's
                  menu stays at its end. */}
              <div
                className={cn(
                  'flex min-w-0 flex-1 flex-wrap items-center gap-2',
                  !Part && 'min-w-48',
                )}
              >
                <MarkdownEditor
                  profile="inline"
                  aria-label={t(words.label, { index: i + 1 })}
                  className="min-w-32 flex-1"
                  value={opt.text}
                  onChange={(text) =>
                    setOptions(options.map((o, idx) => (idx === i ? { ...o, text } : o)))
                  }
                  placeholder={t(words.placeholder, { index: i + 1 })}
                />
                {Part ? (
                  <Part
                    option={opt}
                    index={i}
                    onChange={(fields) =>
                      setOptions(options.map((o, idx) => (idx === i ? { ...o, fields } : o)))
                    }
                  />
                ) : null}
              </div>

              {ranked ? (
                // Its place in the right order, from 1: taking a place swaps with its holder.
                <Select
                  aria-label={t('questionForm.orderAriaLabel', {
                    index: i + 1,
                  })}
                  className="w-24"
                  value={opt.correctOrderIndex}
                  onChange={(e) => setOptions(swapPlace(options, i, Number(e.target.value)))}
                >
                  {options.map((_, place) => (
                    <option key={place} value={place}>
                      {t('questionForm.place', {
                        count: place + 1,
                        ordinal: true,
                      })}
                    </option>
                  ))}
                </Select>
              ) : !caps.fields.has('isCorrect') ? null : (
                <CorrectToggle
                  single={!caps.severalRight}
                  checked={opt.isCorrect}
                  label={t('questionForm.correct')}
                  onChange={(checked) => setCorrect(i, checked)}
                />
              )}

              {/* Moving and removing, in reach without a mouse or a hover. */}
              <Popover
                align="end"
                trigger={({ open, toggle }) => (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground size-8"
                    aria-label={t('questionForm.optionActions', {
                      index: i + 1,
                    })}
                    aria-expanded={open}
                    onClick={toggle}
                  >
                    <EllipsisVertical className="size-4" />
                  </Button>
                )}
              >
                {(close) => (
                  <div className="flex w-44 flex-col gap-0.5">
                    <MenuItem
                      disabled={i === 0}
                      onClick={() => {
                        close();
                        setOptions(arrayMove(options, i, i - 1));
                      }}
                    >
                      <ArrowUp className="size-4" />
                      {t('questions.moveUp')}
                    </MenuItem>
                    <MenuItem
                      disabled={i === options.length - 1}
                      onClick={() => {
                        close();
                        setOptions(arrayMove(options, i, i + 1));
                      }}
                    >
                      <ArrowDown className="size-4" />
                      {t('questions.moveDown')}
                    </MenuItem>
                    {caps.fixedOptions === null ? (
                      <MenuItem
                        destructive
                        disabled={options.length <= 2}
                        onClick={() => {
                          close();
                          // An empty option goes without asking; a typed one is worth a confirmation.
                          if ([opt.text, ...Object.values(opt.fields)].join('').trim())
                            onRemoveAsked(i);
                          else setOptions(options.filter((_, idx) => idx !== i));
                        }}
                      >
                        <Trash2 className="size-4" />
                        {t('questionForm.removeOptionShort')}
                      </MenuItem>
                    ) : null}
                  </div>
                )}
              </Popover>
            </SortableOption>
          ))}
        </SortableContext>
      </DndContext>
      <FieldMessage issues={issues} />
      {caps.fixedOptions === null && (
        // At the limit the button stays, and says it.
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={options.length >= max}
          onClick={() => setOptions([...options, newOption(options.length)])}
        >
          <Plus className="size-4" />
          {options.length >= max ? t(words.addMax, { max }) : t(words.add)}
        </Button>
      )}
      {words.hint ? <p className="text-muted-foreground text-xs">{t(words.hint)}</p> : null}
    </fieldset>
  );
}
