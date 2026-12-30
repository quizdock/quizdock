import {
  type MediaPosition,
  type SlideBackground,
  type SlideBlock,
  fillVariables,
  quizVariables,
} from '@quiz-dock/contracts';
import { cn } from '@/lib/utils';
import { VariablesContext } from '@/lib/variables';
import type { StoreEntryDto } from '../api/generated/model';
import { SlideStage } from '../game/slide-stage';
import { CommunityPicture } from './community-picture';
import type { CatalogueItem } from './store-catalogue';

/** What a quiz of the store looks like, on its card, its line, or in a selection's fan. */
export function StorePicture({ item }: { item: CatalogueItem }) {
  return item.kind === 'local' ? (
    <TemplateThumb entry={item.entry} />
  ) : (
    <CommunityPicture entryKey={item.entry.picture ? item.entry.key : null} />
  );
}

/**
 * Ce qu'on voit d'un modèle sur sa carte : sa couverture, à défaut sa première
 * diapositive dessinée comme à l'écran, à défaut l'image ou l'énoncé de la
 * première question. Une tuile vide ne dit rien d'un quiz.
 */
function TemplateThumb({ entry }: { entry: StoreEntryDto }) {
  const slide = entry.first?.slide;
  if (!entry.coverUrl && slide) {
    // The stage is a picture here: the whole card is the link.
    return <TemplateSlide slide={slide} entry={entry} />;
  }
  const image = entry.coverUrl ?? entry.first?.media ?? null;
  const gradient = entry.first?.gradient;
  const background = gradient
    ? { backgroundImage: `linear-gradient(${gradient.angle}deg, ${gradient.colors.join(', ')})` }
    : undefined;
  return (
    <span
      className="bg-muted flex aspect-video items-center justify-center overflow-hidden p-4"
      style={background}
    >
      {image ? (
        <img src={image} alt="" className="size-full object-cover" />
      ) : entry.first?.text ? (
        <span
          className={`line-clamp-3 text-center text-sm font-medium ${gradient ? 'text-white drop-shadow' : ''}`}
        >
          {fillVariables(entry.first.text, variablesOf(entry))}
        </span>
      ) : (
        <span className="text-muted-foreground text-3xl font-semibold">
          {entry.title.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}

/** What a template's variables (`{title}`…) read: the quiz's; the room's stay as written. */
function variablesOf(entry: StoreEntryDto) {
  return quizVariables({ ...entry, author: entry.author.name });
}

/** A slide of the catalogue, as the catalogue serves it. */
interface ServedSlide {
  blocks: unknown[];
  background: SlideBackground | null;
  textTone: 'light' | 'dark';
  textOutline: boolean;
  /** Its own picture, and where it sits against its blocks. */
  image: { url: string; alt: string | null } | null;
  position: MediaPosition;
}

/**
 * A slide of a template drawn as on the big screen — the same miniature as the
 * quiz preview. A picture, not a control: hidden from assistive tech, no clicks.
 */
function TemplateSlide({
  slide,
  entry,
  className,
}: {
  slide: ServedSlide;
  entry: StoreEntryDto;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn('pointer-events-none block', className)}>
      <VariablesContext.Provider value={variablesOf(entry)}>
        <SlideStage
          slide={{
            slideIndex: 0,
            questionIndex: 0,
            blocks: slide.blocks as SlideBlock[],
            background: slide.background,
            textTone: slide.textTone,
            textOutline: slide.textOutline,
            displayDelayS: null,
            image: slide.image,
            position: slide.position,
          }}
        />
      </VariablesContext.Provider>
    </span>
  );
}
