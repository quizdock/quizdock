import { textField } from '@quiz-dock/contracts';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MarkdownEditor } from '@/components/markdown-editor';
import type { InteractionEditor } from '../editor';
import { optionsToSend } from '../editor-parts';
import { type OptionPart, OptionRows, type OptionWords } from '../option-rows';
import { matchKey } from './match-key';

/** A pair is written on an option's row: its first side is the option's text, its second a field of its own. */
const PAIR_WORDS: OptionWords = {
  legend: 'questionForm.pairsLegend',
  label: 'questionForm.pairLeftAriaLabel',
  placeholder: 'questionForm.pairLeftPlaceholder',
  add: 'questionForm.addPair',
  addMax: 'questionForm.addPairMax',
  hint: 'questionForm.pairsHint',
};

/** The other side of a pair, a part of the row the preview can point at. */
const PairSide: OptionPart = ({ option, index, onChange }) => {
  const { t } = useTranslation('editor');
  return (
    <div
      data-sortable-id={matchKey(option.key)}
      className="flex min-w-32 flex-[1.25] items-center gap-2"
    >
      <ArrowRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <MarkdownEditor
        profile="inline"
        aria-label={t('questionForm.pairRightAriaLabel', { index: index + 1 })}
        className="min-w-0 flex-1"
        value={textField(option.fields, 'match')}
        onChange={(match) => onChange({ ...option.fields, match })}
        placeholder={t('questionForm.pairRightPlaceholder')}
      />
    </div>
  );
};

/** Two lists whose items go in pairs, one pair a row. */
export const match: InteractionEditor = {
  payload: (v, caps, struck) => optionsToSend(v, caps, struck),
  Fields: (props) => <OptionRows {...props} words={PAIR_WORDS} Part={PairSide} />,
};
