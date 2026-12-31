#!/usr/bin/env node
/**
 * Weblate's captures: what a translator sees beside a text. Each picture replaces the one of its
 * name, and is linked to the texts it shows, by their keys (keys.json, which run.sh writes with
 * KEYS=1). A capture belongs to one component: a page that shows texts of two has one in each.
 *
 *   docker run --rm -v ~/.weblate-key:/key:ro -v <the captures>:/out:ro -v "$PWD/tools/screenshots:/shots:ro" \
 *     node:24 node /shots/weblate.mjs look          what it would do
 *   … node /shots/weblate.mjs one "Selection"      a single one, read back
 *   … node /shots/weblate.mjs all
 */
import { readFileSync } from 'node:fs';

const API = 'https://hosted.weblate.org/api';
const PROJECT = 'quizdock';
const OUT = process.env.OUT ?? '/out';
const TOKEN = readFileSync(process.env.WEBLATE_KEY ?? '/key', 'utf8').replace(/\s/g, '');

/** Component, name, file. */
const SHOTS = [
  ['admin', 'Administration — quizzes', 'admin-quizzes'],
  ['admin', 'Administration — interface', 'admin-interface'],
  ['admin', 'Administration — settings', 'admin-settings'],
  ['admin', 'Administration — statistics', 'admin-statistics'],
  ['auth', 'Home page', 'home'],
  ['auth', 'Profile and preferences', 'preferences'],
  ['dashboard', 'My quizzes', 'my-quizzes'],
  ['dashboard', 'Media library — instance', 'media-library-global'],
  ['dashboard', 'Administration — media', 'admin-media'],
  ['dashboard', 'Administration — media preview', 'admin-media-preview'],
  ['editor', 'Editor', 'editor'],
  ['editor', 'Editor — hint', 'editor-hint'],
  ['editor', 'Editor — image choice', 'editor-image-choice'],
  ['editor', 'Editor — slide', 'editor-slide'],
  ['editor', 'Editor — slide layouts', 'editor-slide-layouts'],
  ['editor', 'Editor — slide variables', 'editor-slide-variables'],
  ['editor', 'Editor — timeline', 'editor-timeline'],
  ['editor', 'Media library', 'media-library'],
  ['editor', 'Publish a selection', 'publish-selection'],
  ['join', 'Home page', 'home'],
  ['live', 'Console — lobby', 'console-lobby'],
  ['live', 'Console — hint', 'console-hint'],
  ['live', 'Console — lobby access', 'console-lobby-access'],
  ['live', 'Console — question', 'console-question'],
  ['live', 'Console — reveal', 'console-reveal'],
  ['live', 'Console — slide', 'console-slide'],
  ['live', 'Phone — participant', 'player-play'],
  ['live', 'Phone — hint', 'player-hint'],
  ['live', 'Phone — the points of an answer', 'player-image-choice'],
  ['live', 'Projection — hint', 'projection-hint'],
  ['live', 'Projection — lobby', 'projection-lobby'],
  ['live', 'Projection — media', 'projection-media'],
  ['live', 'Projection — podium', 'projection-podium'],
  ['live', 'Projection — question', 'projection-question'],
  ['live', 'Projection — reveal', 'projection-reveal'],
  ['live', 'Projection — slide', 'projection-slide'],
  ['selections', 'My selections', 'my-selections'],
  ['selections', 'Publish a selection', 'publish-selection'],
  ['selections', 'Selection', 'selection'],
  ['sessions', 'History', 'history'],
  ['sessions', 'The results of a session', 'session'],
  ['store', 'A selection in the store', 'store-selection'],
  ['store', 'Templates', 'templates'],
  ['themes', 'Themes', 'themes'],
  ['themes', 'Theme editor', 'theme-editor'],
];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body) {
  for (let tries = 0; ; tries++) {
    await wait(1100);
    const form = body instanceof FormData;
    const res = await fetch(path.startsWith('http') ? path : `${API}/${path}`, {
      method,
      headers: {
        Authorization: `Token ${TOKEN}`,
        'User-Agent': 'l10n-script',
        ...(body && !form ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body && !form ? JSON.stringify(body) : body,
    });
    const text = await res.text();
    if (res.ok) return text ? JSON.parse(text) : null;
    if (tries >= 3 || (res.status < 500 && res.status !== 429))
      throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 200)}`);
    await wait(20_000);
  }
}

/** Each key's unit in the source language: a plural has one, under its key without the ending. */
async function unitsOf(component) {
  const units = new Map();
  for (let next = `translations/${PROJECT}/${component}/en/units/?page_size=500`; next; ) {
    const page = await call('GET', next);
    for (const { context, url } of page.results) units.set(context, url);
    next = page.next;
  }
  return units;
}
const idOf = (url) => Number(url.split('/').filter(Boolean).at(-1));

const [mode, only] = process.argv.slice(2);
if (!['look', 'one', 'all'].includes(mode)) {
  console.error('usage: weblate.mjs look | one <name> | all');
  process.exit(2);
}
const keys = JSON.parse(readFileSync(`${OUT}/keys.json`, 'utf8'));
const todo = SHOTS.filter(([, name]) => mode !== 'one' || name === only).slice(
  0,
  mode === 'one' ? 1 : undefined,
);
for (const component of [...new Set(todo.map(([c]) => c))]) {
  const units = await unitsOf(component);
  const captures = async () =>
    (await call('GET', `components/${PROJECT}/${component}/screenshots/?page_size=200`)).results;
  const there = await captures();
  // A text is linked to one capture, the first to show it: ten of the editor would help nobody.
  const linked = new Set(there.flatMap((s) => s.units.map(idOf)));
  for (const [, name, file] of todo.filter(([c]) => c === component)) {
    const shown = (keys[file] ?? [])
      .filter((key) => key.startsWith(`${component}:`))
      .flatMap((key) => units.get(key.slice(component.length + 1)) ?? []);
    const old = there.find((s) => s.name === name);
    const missing = [...new Set(shown.map(idOf))].filter((id) => !linked.has(id));
    missing.forEach((id) => linked.add(id));
    console.log(
      `${component} · ${name}: ${old ? 'replaced' : 'new'}, ${old?.units.length ?? 0} texts, ${missing.length} more`,
    );
    if (mode === 'look') continue;
    const form = new FormData();
    form.set(
      'image',
      new Blob([readFileSync(`${OUT}/${file}.png`)], { type: 'image/png' }),
      `${file}.png`,
    );
    let at = old;
    if (old) await call('POST', `screenshots/${old.id}/file/`, form);
    else {
      form.set('name', name);
      form.set('project_slug', PROJECT);
      form.set('component_slug', component);
      form.set('language_code', 'en');
      await call('POST', 'screenshots/', form);
      at = (await captures()).find((s) => s.name === name);
    }
    for (const unit_id of missing) await call('POST', `screenshots/${at.id}/units/`, { unit_id });
    if (mode === 'one') {
      const { id, name: said, units: texts, file_url } = await call('GET', `screenshots/${at.id}/`);
      console.log({ id, name: said, texts: texts.length, file_url });
    }
  }
}
