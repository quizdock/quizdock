import type { ReactElement } from 'react';
import type { CandidateInteraction, CandidateItem } from './qti-runtime.js';

/**
 * QuizDock's own React components, fed by the candidate-safe view only: one per QTI
 * interaction, as the phone would draw them (registered by interaction, SPEC §4).
 */

function Choice({ i }: { i: CandidateInteraction }) {
  return (
    <ul data-kind="choice" data-several={i.maxChoices !== 1}>
      {i.choices.map((c) => (
        <li key={c.id}>
          <button type="button" data-id={c.id}>
            {c.text}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Order({ i }: { i: CandidateInteraction }) {
  return (
    <ol data-kind="order">
      {i.choices.map((c) => (
        <li key={c.id} draggable data-id={c.id}>
          {c.text}
        </li>
      ))}
    </ol>
  );
}

function Match({ i }: { i: CandidateInteraction }) {
  const side = (set: 0 | 1) => (
    <ul>
      {i.choices
        .filter((c) => c.set === set)
        .map((c) => (
          <li key={c.id} data-id={c.id}>
            {c.text}
          </li>
        ))}
    </ul>
  );
  return (
    <div data-kind="match">
      {side(0)}
      {side(1)}
    </div>
  );
}

function Hotspot({ i }: { i: CandidateInteraction }) {
  const p = i.picture;
  if (!p) return null;
  return (
    <svg data-kind="hotspot" viewBox={`0 0 ${p.width} ${p.height}`} role="img" aria-label={p.alt}>
      <image href={p.src} width={p.width} height={p.height} />
      {i.choices.map((c) => {
        const k = c.area?.coords ?? [];
        if (c.area?.shape === 'circle')
          return <circle key={c.id} data-id={c.id} cx={k[0]} cy={k[1]} r={k[2]} />;
        if (c.area?.shape === 'rect')
          return (
            <rect
              key={c.id}
              data-id={c.id}
              x={k[0]}
              y={k[1]}
              width={k[2] - k[0]}
              height={k[3] - k[1]}
            />
          );
        return <polygon key={c.id} data-id={c.id} points={k.join(',')} />;
      })}
    </svg>
  );
}

const BY_KIND: Record<string, (p: { i: CandidateInteraction }) => ReactElement | null> = {
  choice: Choice,
  order: Order,
  match: Match,
  hotspot: Hotspot,
};

export function Item({ item }: { item: CandidateItem }) {
  return (
    <section data-item={item.id}>
      {item.interactions.map((i) => {
        const Control = BY_KIND[i.kind];
        return (
          <div key={i.responseId}>
            <p>{i.prompt}</p>
            {Control ? <Control i={i} /> : <p data-unsupported={i.kind}>Not available</p>}
          </div>
        );
      })}
    </section>
  );
}
