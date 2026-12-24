import { capabilitiesOf } from '@quiz-dock/contracts';
import { CircleHelp, type LucideProps } from 'lucide-react';
import { interactionScreens, type TypeLook } from '../interactions/screens';

/** How a type of question looks, as its interaction says it. */
const lookOf = (type: string) =>
  interactionScreens(capabilitiesOf(type).interaction).looks[type] as TypeLook | undefined;

/**
 * A question type's colour: its icon's, and its blocks' faint ground. Its hue is its own, the
 * rest is one tone for all, light or dark (`--question-tone`, index.css).
 */
export function questionTypeColor(type: string): string {
  const look = lookOf(type);
  return look ? `oklch(var(--question-tone) ${look.hue})` : 'var(--muted-foreground)';
}

/** A question type's icon. */
export function QuestionTypeIcon({ type, ...props }: { type: string } & LucideProps) {
  const Icon = lookOf(type)?.icon ?? CircleHelp;
  return <Icon {...props} />;
}
