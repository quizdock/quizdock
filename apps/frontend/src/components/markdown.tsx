import { fillVariables } from '@quiz-dock/contracts';
import { type ComponentProps, type HTMLAttributes, useContext } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { cn } from '@/lib/utils';
import { MEDIA_PATH, useMediaUrl } from '@/lib/media-url';
import { VariablesContext } from '@/lib/variables';

/**
 * **Restricted** Markdown rendering for text fields typed in the builder (#4).
 * Two profiles:
 * - `block` (description, prompt, explanation, slide body): paragraphs, bold,
 *   italic, lists, inline/block code, images served by this app. No links (content is shown live on a projected
 *   screen or a phone mid-answer).
 * - `inline` (option label): bold, italic, inline code only — no link (the
 *   label is clickable) and no block element.
 * - `notes` (a release's notes, written by the project): as `block`, with headings
 *   and links, which open in another tab.
 *
 * Security: react-markdown emits React elements (never innerHTML), raw HTML is
 * dropped (`skipHtml`) and `javascript:`/`data:` URLs are neutralised by the
 * default `urlTransform`. Any element outside the allowlist is unwrapped
 * (`unwrapDisallowed`): its text stays, its formatting goes.
 */
export type MarkdownProfile = 'block' | 'inline' | 'notes';

const BLOCK = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'code', 'pre', 'br'];
const ALLOWED: Record<MarkdownProfile, string[]> = {
  block: [...BLOCK, 'img'],
  notes: [...BLOCK, 'a', 'h1', 'h2', 'h3', 'h4'],
  inline: ['strong', 'em', 'code'],
};

/** react-markdown passes the hast node as a prop; keep it off the DOM. */
function dom<T extends { node?: unknown }>(props: T): Omit<T, 'node'> {
  const { node, ...rest } = props;
  void node;
  return rest;
}

/** A media of the app, served where the surrounding resolver says (a template: its catalogue). */
function MediaImage({ id, alt, ...rest }: ComponentProps<'img'> & { id: string }) {
  const url = useMediaUrl();
  return (
    <img {...rest} src={url(id)} alt={alt ?? ''} className="mx-auto max-h-[60vh] rounded-lg" />
  );
}

const MEDIA_ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

const COMPONENTS: Components = {
  // Only media served by this app: no third-party images (tracking pixels, hotlinking).
  // The rest must be a media id (a ULID): `../` would reach other routes, cookies sent.
  img: (p) =>
    typeof p.src === 'string' &&
    MEDIA_ID.test(p.src.slice(MEDIA_PATH.length)) &&
    p.src.startsWith(MEDIA_PATH) ? (
      <MediaImage {...dom(p)} id={p.src.slice(MEDIA_PATH.length)} />
    ) : null,
  a: (p) => (
    <a
      {...dom(p)}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-4"
    />
  ),
  // The page's own headings come first: a release's stand under them.
  h1: (p) => <h3 {...dom(p)} className="pt-2 font-medium" />,
  h2: (p) => <h3 {...dom(p)} className="pt-2 font-medium" />,
  h3: (p) => <h4 {...dom(p)} className="pt-2 font-medium" />,
  h4: (p) => <h5 {...dom(p)} className="pt-2 font-medium" />,
  ul: (p) => <ul {...dom(p)} className="list-disc pl-6 text-left" />,
  ol: (p) => <ol {...dom(p)} className="list-decimal pl-6 text-left" />,
  code: (p) => (
    <code {...dom(p)} className="rounded bg-foreground/10 px-1 font-mono text-[0.9em]" />
  ),
  pre: (p) => (
    <pre
      {...dom(p)}
      className="overflow-x-auto rounded bg-foreground/10 p-3 text-left text-[0.85em]"
    />
  ),
};

export interface MarkdownProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  children: string | null | undefined;
  profile?: MarkdownProfile;
}

/**
 * `block` renders a `<div>` (spaced paragraphs); `inline` a `<span>`. A
 * semantic heading is set with `role="heading"` + `aria-level` on the wrapper:
 * an `<h1>` cannot contain the `<p>` elements the `block` profile emits.
 * The variables the surrounding `VariablesContext` knows are filled in.
 */
export function Markdown({ children, profile = 'block', className, ...rest }: MarkdownProps) {
  const variables = useContext(VariablesContext);
  if (!children) return null;
  const content = (
    <ReactMarkdown
      allowedElements={ALLOWED[profile]}
      unwrapDisallowed
      skipHtml
      components={COMPONENTS}
    >
      {fillVariables(children, variables)}
    </ReactMarkdown>
  );
  return profile === 'inline' ? (
    <span className={className} {...rest}>
      {content}
    </span>
  ) : (
    <div className={cn('space-y-2', className)} {...rest}>
      {content}
    </div>
  );
}
