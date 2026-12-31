#!/usr/bin/env node
/**
 * Every screenshot of docs/screenshots and the frames of the demo GIF, taken on
 * the dev stack (local mode) by run.sh; assemble.mjs then puts the phones side by
 * side and makes the GIF.
 *
 *   node shoot.mjs setup   the host takes the seat (the account exists after it)
 *   node shoot.mjs shoot   the rest: an administrator host by then (run.sh grants it)
 *   node shoot.mjs film    only the GIF's frames
 *   node shoot.mjs matching   only the matching question, which no sample quiz has
 *
 * The content is the shipped sample quizzes, taken from the template catalogue into
 * the bank of a host of its own (Mei), emptied first; the seat is let go at the end.
 * A game is played for real: the host drives it through its own socket, a few
 * simulated players answer, two phones join through the page. Each shot waits for
 * the page to settle (network idle, pictures decoded), so a run gives the same
 * pictures from one release to the next, give or take a clock.
 */
/* global document -- in page.evaluate, the page's own */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { io } from 'socket.io-client';

const URL = process.env.URL ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? '/out';
const HOST = 'Mei';
const BOTS = ['Ana', 'Ben', 'Chloé', 'Dev', 'Emre', 'Farah'];
/** GAME_READ_DELAY_MS of the stack: a question's options come after it. */
const READ_DELAY_MS = Number(process.env.READ_DELAY_MS ?? 3000);
const DESKTOP = { width: 1456, height: 860 };
const SCREEN = { width: 1400, height: 788 };
const PHONE = { width: 390, height: 780 };
/** ADMIN_TOKEN of the demo stack (compose.yml): the administration may change things. */
const ADMIN_TOKEN = 'demo-stack-admin-token-not-a-secret';
/** Pieces for assemble.mjs: the phones to put side by side, the GIF's frames. */
const WORK = `${OUT}/.work`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function api(method, path, body) {
  const res = await fetch(`${URL}/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-local-user': HOST },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ── Pictures ────────────────────────────────────────────────────────────────

/** Network idle, every picture decoded, fonts ready, then a beat for transitions. */
async function settle(page, ms = 600) {
  // What the page asks for once it is drawn (the lists' first steps) has started by then.
  await sleep(700);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page
    .evaluate(async () => {
      await document.fonts?.ready;
      // A picture that fails loads no more: its error ends the wait too, and nothing waits past 10 s.
      const pictures = Promise.all(
        [...document.images].map((img) =>
          img.complete
            ? null
            : new Promise((r) => {
                img.addEventListener('load', r, { once: true });
                img.addEventListener('error', r, { once: true });
              }),
        ),
      );
      await Promise.race([pictures, new Promise((r) => setTimeout(r, 10_000))]);
    })
    .catch(() => undefined);
  await sleep(ms);
}

/**
 * The texts a page shows, by their keys (`store:install`), for Weblate's captures: i18next's `cimode`
 * writes each key in the place of its text. The dev server's page gives the application's own i18next.
 */
const keys = {};
async function keysOf(page, within = 'body') {
  return page.evaluate(async (selector) => {
    const { default: i18n } = await import('/src/i18n/index.ts');
    const language = i18n.language;
    i18n.options.supportedLngs = [...i18n.options.supportedLngs, 'cimode'];
    i18n.options.appendNamespaceToCIMode = true;
    await i18n.changeLanguage('cimode');
    await new Promise((r) => setTimeout(r, 300));
    const root = document.querySelector(selector) ?? document.body;
    const said = [root.innerText];
    for (const el of root.querySelectorAll('[aria-label],[placeholder],[title]'))
      said.push(el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.title);
    await i18n.changeLanguage(language);
    return [...new Set(said.join('\n').match(/\b[a-z]+:[A-Za-z]\w*(?:\.\w+)*/g) ?? [])];
  }, within);
}

const failed = [];
/** A step that may fail without stopping the others: it is reported at the end. */
async function attempt(name, fn) {
  try {
    await fn();
  } catch (err) {
    failed.push(name);
    log('FAILED', name, String(err).split('\n')[0]);
  }
}
/** A live screen (the projection, a participant's page) is never dark: one shot is enough. */
const isLiveScreen = (url) =>
  /\/session\/[^/]+\/projection|\/join(\/|$|\?)/.test(new globalThis.URL(url).pathname);

async function shot(page, name, { locator, clip, settleMs, piece = false, within } = {}) {
  try {
    await settle(page, settleMs);
    const path = `${piece ? WORK : OUT}/${name}.png`;
    const take = (to) =>
      locator ? locator.screenshot({ path: to }) : page.screenshot({ path: to, clip });
    await take(path);
    if (process.env.KEYS) keys[name] = await keysOf(page, within).catch(() => []);
    // The interface again in dark (`<name>.dark.png`): the app follows the system live.
    if (!piece && !isLiveScreen(page.url())) {
      await page.emulateMedia({ colorScheme: 'dark' });
      await sleep(400);
      await take(`${OUT}/${name}.dark.png`);
      await page.emulateMedia({ colorScheme: 'light' });
      await sleep(200);
    }
    log('shot', name);
    return path;
  } catch (err) {
    failed.push(name);
    log('FAILED', name, String(err).split('\n')[0]);
    return null;
  }
}

/** A podium told to its end: its steps one by one, the winner waited for, then the others. */
const PODIUM_MS = 9000;

/** Phones to put side by side (assemble.mjs): the pieces are kept under .work/. */
const composites = [];
function beside(name, ...paths) {
  if (paths.some((p) => !p)) return failed.push(name);
  composites.push({ name, parts: paths });
  // The texts of the picture they make are those of its pieces.
  const pieces = paths.map((path) =>
    path
      .split('/')
      .at(-1)
      .replace(/\.png$/, ''),
  );
  keys[name] = [...new Set(pieces.flatMap((piece) => keys[piece] ?? []))];
}

// ── The room ────────────────────────────────────────────────────────────────

function socket(auth) {
  return io(`${URL}/game`, { transports: ['websocket'], auth, forceNew: true });
}

/** The host's own control, beside its console: drives the game step by step. */
function hostControl(pin) {
  const s = socket({ localUser: HOST });
  let state = null;
  const waiters = [];
  s.on('game:state', (p) => {
    state = p;
    for (const w of [...waiters]) {
      if (!w.test(p)) continue;
      waiters.splice(waiters.indexOf(w), 1);
      w.done(p);
    }
  });
  s.on('connect', () => s.emit('host:attach', { pin }));
  return {
    state: () => state,
    emit: (event) => s.emit(event, { pin }),
    emitWith: (event, payload) => s.emit(event, { pin, ...payload }),
    until: (test, timeoutMs = 60_000) =>
      state && test(state)
        ? Promise.resolve(state)
        : new Promise((done, fail) => {
            const w = { test, done };
            waiters.push(w);
            setTimeout(
              () => fail(new Error(`state not reached (now ${JSON.stringify(state)})`)),
              timeoutMs,
            );
          }),
    close: () => s.disconnect(),
  };
}

/** Simulated players: they join, say they are ready, and answer each question. */
async function bots(pin) {
  const all = [];
  for (const [i, nickname] of BOTS.entries()) {
    const s = socket({});
    await new Promise((r) => s.on('connect', r));
    await s.emitWithAck('player:join', { pin, nickname, presence: 'room' });
    await s.emitWithAck('player:ready', { pin, ready: true });
    s.on('question:start', (q) => {
      const delay = Math.max(0, q.startedAt - Date.now()) + 1500 + i * 700;
      setTimeout(
        () =>
          s.emit('player:submit', { pin, questionIndex: q.questionIndex, answer: answerTo(q, i) }),
        delay,
      );
    });
    all.push(s);
  }
  return () => all.forEach((s) => s.disconnect());
}

/** A plausible answer: mostly right-looking, never all the same. */
function answerTo(q, i) {
  const ids = q.interaction.choices.map((c) => c.id);
  switch (q.type) {
    case 'numeric':
      return [330, 324, 300, 350, 5137, 5000, 101][i % 7];
    case 'text_input':
      return ['Cannes', 'cannes', 'Nice', 'Cannes', 'Taroko', 'İstanbul'][i % 6];
    case 'multiple_choice':
      return ids.filter((_, k) => (k + i) % 3 !== 1);
    case 'matching': {
      // Right for most; one player in three swaps two pairs.
      const idOf = (text) => q.interaction.choices.find((c) => c.text === text).id;
      const mates = PAIRS.map(([, match]) => idOf(match));
      if (i % 3 === 1) [mates[0], mates[1]] = [mates[1], mates[0]];
      return PAIRS.map(([text], k) => `${idOf(text)} ${mates[k]}`);
    }
    case 'ordering':
      return [...ids].sort(() => ((i * 7919) % 3) - 1);
    default:
      return ids[(i * 5 + 1) % ids.length];
  }
}

// ── Phases ──────────────────────────────────────────────────────────────────

async function setup() {
  // A run cut short leaves the seat with Mei: holding it already is fine.
  await api('POST', '/auth/host-seat/claim', { expiresInMinutes: null }).catch((err) => {
    if (!String(err).includes('already_host')) throw err;
  });
  log('seat held by', HOST);
}

async function takeSamples() {
  // A run cut short may leave its room open, which holds its quiz.
  for (const game of await api('GET', '/games/mine')) {
    await api('POST', `/games/${game.pin}/end`).catch(() => undefined);
  }
  for (const selection of (await api('GET', '/selections')).filter((s) => s.editable))
    await api('DELETE', `/selections/${selection.id}`);
  // An administrator lists every host's quizzes: only Mei's own are emptied.
  for (const quiz of (await api('GET', '/quizzes')).filter((q) => q.editable)) {
    if (quiz.status === 'ready')
      await api('PATCH', `/quizzes/${quiz.id}/status`, { status: 'draft' }).catch(() => undefined);
    await api('DELETE', `/quizzes/${quiz.id}`);
  }
  const entries = await api('GET', '/store');
  const quizzes = {};
  for (const e of [...entries].sort((a, b) => a.sharedAt.localeCompare(b.sharedAt))) {
    const quiz = await api('POST', `/store/${e.id}/take`);
    await api('PATCH', `/quizzes/${quiz.id}/status`, { status: 'ready' });
    quizzes[e.title.includes('Türkiye') ? 'turkiye' : e.title.split(' ').at(-1).toLowerCase()] =
      quiz.id;
  }
  log('quizzes', JSON.stringify(quizzes));
  return quizzes;
}

// A step opened from the quiz's flow, whose boxes name every step whatever the list shows.
async function openStep(page, name) {
  await page
    .getByRole('region', { name: "The quiz's flow" })
    .getByRole('button', { name })
    .first()
    .click();
}

async function authoring(browser, quizzes) {
  const context = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });
  await context.addInitScript((user) => localStorage.setItem('live.localUser', user), HOST);
  await context.addInitScript(
    (token) => sessionStorage.setItem('qd-admin-token', token),
    ADMIN_TOKEN,
  );
  // The editor's preview opens pinned: unpinned here, it scrolls away and leaves each
  // shot's field (timeline, hint…) in view rather than under it.
  await context.addInitScript(() => sessionStorage.setItem('editor:preview-pinned', 'false'));
  const page = await context.newPage();

  await page.goto(`${URL}/quizzes`);
  await shot(page, 'my-quizzes');
  await page.goto(`${URL}/templates`);
  await shot(page, 'templates');

  await selections(page, quizzes);

  await page.goto(`${URL}/quizzes/${quizzes.france}`);
  await openStep(page, /How tall is the Eiffel Tower/);
  await shot(page, 'editor');
  // The library opens from a question without a picture yet, through its timeline.
  await attempt('media-library', async () => {
    await openStep(page, /France shares a land border/);
    await page.getByRole('button', { name: 'Add an element' }).first().click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Picture/ })
      .click();
    await page.getByRole('button', { name: 'My images' }).first().click();
    await shot(page, 'media-library');
    await page.getByRole('tab', { name: 'Global media' }).click();
    await shot(page, 'media-library-global');
    await page.keyboard.press('Escape');
  });

  // A question's timeline: its sound, its explanation, the flow drawn to scale.
  await attempt('editor-timeline', async () => {
    await openStep(page, /Which anthem is this\?/);
    await page
      .getByRole('region', { name: 'Timeline' })
      .first()
      .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(page, 'editor-timeline');
  });

  // A question's hint (the sample quizzes carry a few): its fields, under its timeline.
  await attempt('editor-hint', async () => {
    await openStep(page, /How tall is the Eiffel Tower/);
    const timeline = page.getByRole('region', { name: 'Timeline' }).first();
    await timeline.getByRole('button', { name: /Hint/ }).first().click();
    await timeline.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await shot(page, 'editor-hint');
  });

  await attempt('editor-image-choice', async () => {
    await openStep(page, /Which of these is the Mont-Saint-Michel\?/);
    await shot(page, 'editor-image-choice');
  });
  await attempt('editor-slide', async () => {
    await openStep(page, /Lavender season/);
    await shot(page, 'editor-slide');
  });
  // A text's variables: the quiz's with what they read, the lobby's described.
  await attempt('editor-slide-variables', async () => {
    await page.getByRole('button', { name: 'Insert a variable' }).last().click();
    await shot(page, 'editor-slide-variables');
    await page.keyboard.press('Escape');
  });
  // The slide's layouts, another one picked (not applied).
  await attempt('editor-slide-layouts', async () => {
    await page.getByRole('button', { name: 'Change', exact: true }).first().click();
    const modal = page.getByRole('dialog', { name: 'Slide layouts' });
    await modal.getByRole('button', { name: 'Title, two columns', exact: true }).click();
    await shot(page, 'editor-slide-layouts');
    await page.keyboard.press('Escape');
  });

  await page.goto(`${URL}/profile`);
  await shot(page, 'preferences');
  await page.goto(`${URL}/admin/media`);
  await shot(page, 'admin-media');
  // A file chosen in the list shows beside it.
  await attempt('admin-media-preview', async () => {
    await page.getByRole('searchbox', { name: 'Search by file name' }).fill('marseillaise');
    await page
      .getByRole('button', { name: /marseillaise/i })
      .first()
      .click();
    await shot(page, 'admin-media-preview');
  });
  await page.goto(`${URL}/admin/settings`);
  await shot(page, 'admin-settings');
  await page.goto(`${URL}/admin/quizzes`);
  await shot(page, 'admin-quizzes');

  // Every question type and slide, as the big screen shows them (the preview).
  await page.setViewportSize({ width: 1760, height: 1240 });
  await page.goto(`${URL}/quizzes/${quizzes.france}/preview`);
  const stage = page.locator('div.aspect-video').first();
  const types = [
    ['types/slide-intro', 'Discover France', false],
    ['types/single-choice', 'What is the capital of France?', false],
    ['types/true-false', 'France shares a land border', false],
    ['types/multiple-choice', 'Which of these rivers', false],
    ['types/reveal-multiple-choice', 'Which of these rivers', true],
    ['types/numeric', 'How tall is the Eiffel Tower', false],
    ['types/reveal-numeric', 'How tall is the Eiffel Tower', true],
    ['types/image-choice', 'Which of these is the Mont-Saint-Michel?', false],
    ['types/reveal-image-choice', 'Which of these is the Mont-Saint-Michel?', true],
    ['types/text-input', 'film festival', false],
    ['types/slide-gradient', 'Lavender season', false],
    ['types/ordering', 'Order these French cities', false],
    ['types/reveal-ordering', 'Order these French cities', true],
    ['types/single-choice-sound', 'Which anthem is this?', false],
    ['types/poll', 'Which French region', false],
  ];
  const answer = page.getByRole('switch', { name: 'Show the answer' });
  for (const [name, step, reveal] of types) {
    try {
      await page
        .getByRole('button', { name: new RegExp(step) })
        .first()
        .click();
      if ((await answer.count()) && (await answer.isChecked()) !== reveal) await answer.click();
      await shot(page, name, { locator: (await stage.count()) ? stage : undefined });
    } catch (err) {
      failed.push(name);
      log('FAILED', name, String(err).split('\n')[0]);
    }
  }
  await context.close();
}

/**
 * The selections: one of the store before it is installed, the host's own list, one of theirs, and
 * the window that publishes it, with a quiz of theirs that goes along.
 */
async function selections(page, quizzes) {
  await attempt('store-selection', async () => {
    // Some of its quizzes to install, some already there: what installing it brings.
    for (const name of ['portugal', 'spain', 'germany'])
      await api('DELETE', `/quizzes/${quizzes[name]}`);
    for (const name of ['Around the world', 'A tour of Europe']) {
      await page.goto(`${URL}/templates`);
      await page.locator('select:has(option[value="selections"])').selectOption('selections');
      await page.getByRole('link', { name }).click();
      await page.getByRole('heading', { level: 1, name }).waitFor();
      if (name === 'A tour of Europe') await shot(page, 'store-selection');
      await page.getByRole('button', { name: 'Install', exact: true }).click();
      await page.getByRole('link', { name: 'Open', exact: true }).waitFor({ timeout: 60_000 });
    }
  });
  await attempt('my-selections', async () => {
    const warmUp = await api('POST', `/quizzes/${quizzes.taiwan}/duplicate`);
    await api('PUT', `/quizzes/${warmUp.id}`, {
      title: 'Friday warm-up',
      license: 'CC-BY-4.0',
      domain: 'geography',
      audience: 'everyone',
      difficulty: 'easy',
    });
    await api('PATCH', `/quizzes/${warmUp.id}/status`, { status: 'ready' });
    const own = await api('POST', '/selections', {
      name: 'Friday quiz night',
      description: 'A warm-up, then two countries.',
    });
    await api('PUT', `/selections/${own.id}`, {
      items: [warmUp.id, quizzes.france, quizzes.turkiye].map((quizId) => ({ quizId })),
    });
    await page.goto(`${URL}/selections`);
    await shot(page, 'my-selections');
    await page.goto(`${URL}/selections/${own.id}`);
    await shot(page, 'selection');
    await page.getByRole('button', { name: 'More', exact: true }).first().click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('switch', { name: 'Local store' }).click();
    await dialog.getByText('Will be published here with it').waitFor();
    await shot(page, 'publish-selection', { within: 'dialog[open]' });
    await page.keyboard.press('Escape');
  });
}

/** The home page, as someone without an account sees it: a lobby to join, quizzes to play alone. */
async function home(browser) {
  const context = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });
  const page = await context.newPage();
  await page.goto(URL);
  await shot(page, 'home');
  await context.close();
}

async function live(browser, quizzes) {
  const desk = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });
  await desk.addInitScript((user) => localStorage.setItem('live.localUser', user), HOST);
  await desk.addInitScript((token) => sessionStorage.setItem('qd-admin-token', token), ADMIN_TOKEN);
  const consolePage = await desk.newPage();

  // Present: the access dialog, open access, then the console.
  await consolePage.goto(`${URL}/quizzes/${quizzes.france}`);
  await consolePage.getByRole('button', { name: 'Present' }).first().click();
  const open = consolePage.getByRole('radio', { name: /Open access/ });
  if (await open.count()) {
    await open.click();
    await shot(consolePage, 'participant-access', { locator: consolePage.getByRole('dialog') });
    await consolePage.getByRole('button', { name: 'Start' }).click();
  }
  await consolePage.waitForURL(/\/session\/\d{6}\/console/);
  const pin = consolePage.url().match(/session\/(\d{6})/)[1];
  log('room', pin);

  const screenContext = await browser.newContext({ viewport: SCREEN, locale: 'en-US' });
  await screenContext.addInitScript((user) => localStorage.setItem('live.localUser', user), HOST);
  const screen = await screenContext.newPage();
  await screen.goto(`${URL}/session/${pin}/projection`);
  // The browser keeps the sound off until a click: the room's one click.
  await settle(screen);
  await screen.mouse.click(SCREEN.width / 2, SCREEN.height / 2);

  const host = hostControl(pin);
  const stopBots = await bots(pin);

  // Two phones: one in the room, one remote (the big screen comes to it).
  const phone = async (nickname, presence) => {
    const ctx = await browser.newContext({
      viewport: PHONE,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'en-US',
    });
    const p = await ctx.newPage();
    await p.goto(`${URL}/join/${pin}`);
    await p.getByLabel('Nickname').fill(nickname);
    await p
      .getByRole('radio', { name: presence })
      .click()
      .catch(() => undefined);
    return p;
  };
  const lea = await phone('Léa', /On site/);
  const joinForm = await shot(lea, 'join-form', { piece: true });
  await lea.getByRole('button', { name: 'Join the lobby' }).click();
  await lea.getByRole('button', { name: "I'm ready" }).click();
  const joinLobby = await shot(lea, 'join-lobby', { piece: true });
  beside('join', joinForm, joinLobby);
  const tom = await phone('Tom', /Remote/);
  await tom.getByRole('button', { name: 'Join the lobby' }).click();
  await tom.getByRole('button', { name: "I'm ready" }).click();

  await shot(consolePage, 'console-lobby');
  await shot(screen, 'projection-lobby');
  host.emitWith('host:lock', { locked: true });
  await shot(consolePage, 'console-lobby-access');
  host.emitWith('host:lock', { locked: false });

  // Step by step: the intro slide, then each question to its reveal. The steps between
  // (the quiz's standings after a reveal, a slide, a media wait) are passed through.
  const PASSED = new Set(['LEADERBOARD', 'SLIDE_SHOW', 'MEDIA_LOADING']);
  const next = async (test) => {
    for (let presses = 0; presses < 6; presses++) {
      const from = host.state();
      host.emit('host:next');
      const s = await host.until((st) => test(st) || (st !== from && PASSED.has(st.state)), 30_000);
      if (test(s)) return s;
    }
    throw new Error(`step not reached (now ${JSON.stringify(host.state())})`);
  };
  host.emit('host:start');
  await host.until((s) => s.state === 'SLIDE_SHOW');
  await sleep(2500);
  await shot(screen, 'projection-slide');
  await shot(consolePage, 'console-slide');

  const question = (i) => (s) => s.questionIndex === i && s.state === 'ANSWERING';
  const reveal = (i) => (s) => s.questionIndex === i && s.state === 'REVEAL';

  // Q1: the capital, with its picture.
  await next(question(0));
  await lea
    .locator('.qd-answer')
    .first()
    .waitFor({ timeout: 15_000 })
    .catch(() => undefined);
  await sleep(1200);
  await shot(screen, 'projection-media');
  const leaQuestion = await shot(lea, 'player-question', { piece: true });
  await shot(tom, 'player-big-screen');
  await lea
    .locator('.qd-answer')
    .nth(1)
    .click()
    .catch(() => undefined);
  await tom
    .locator('.qd-answer')
    .nth(0)
    .click()
    .catch(() => undefined);
  // Everyone answered: the room reveals by itself.
  await host.until(reveal(0), 20_000).catch(() => host.emit('host:reveal'));
  await host.until(reveal(0));
  await sleep(2500);
  await shot(screen, 'projection-reveal');
  await shot(consolePage, 'console-reveal');
  const leaReveal = await shot(lea, 'player-reveal', { piece: true });
  beside('player-play', leaQuestion, leaReveal);

  // Through to the image choice (Q5), the multiple choice shown on the console on the way.
  for (let i = 1; i <= 4; i++) {
    await next(question(i));
    if (i === 2) {
      await sleep(1200);
      await shot(screen, 'projection-question');
      await shot(consolePage, 'console-question');
    }
    // The Eiffel Tower's hint comes halfway through its 30 s: the room, the console, a phone.
    if (i === 3) {
      await attempt('hint', async () => {
        await screen
          .getByText('tallest structure in the world', { exact: false })
          .first()
          .waitFor({ timeout: 40_000 });
        await sleep(1200);
        await shot(screen, 'projection-hint');
        await shot(consolePage, 'console-hint');
        await shot(lea, 'player-hint');
      });
    }
    if (i === 4) {
      await lea
        .locator('.qd-answer')
        .first()
        .waitFor({ timeout: 15_000 })
        .catch(() => undefined);
      await sleep(1500);
      const pick = await shot(lea, 'player-image-pick', { piece: true });
      await lea
        .locator('.qd-answer')
        .nth(1)
        .click()
        .catch(() => undefined);
      await tom
        .locator('.qd-answer')
        .nth(2)
        .click()
        .catch(() => undefined);
      await host.until(reveal(i), 20_000).catch(() => host.emit('host:reveal'));
      await host.until(reveal(i));
      await sleep(1500);
      beside('player-image-choice', pick, await shot(lea, 'player-image-reveal', { piece: true }));
      continue;
    }
    await sleep(READ_DELAY_MS + 2500); // a few answers come in first
    host.emit('host:reveal');
    await host.until(reveal(i));
    await sleep(1500);
  }

  // The rest, the ordering on the phone, then the podium and the rating.
  let ordering = null;
  for (let i = 5; ; i++) {
    const s = await next(
      (st) => st.state === 'PODIUM' || (st.questionIndex === i && st.state === 'ANSWERING'),
    ).catch(() => null);
    if (!s || s.state === 'PODIUM') break;
    if (i === 7 && !ordering) {
      await sleep(READ_DELAY_MS + 1000); // the phone shows the options once the reading time is over
      ordering = await shot(lea, 'player-ordering', { piece: true });
    }
    host.emit('host:reveal');
    await host.until(reveal(i)).catch(() => undefined);
  }
  if (host.state()?.state !== 'PODIUM') await next((s) => s.state === 'PODIUM');
  await sleep(PODIUM_MS);
  await shot(screen, 'projection-podium');
  beside('player-end', ordering, await shot(lea, 'player-rate', { piece: true }));
  // The administration's home while the game is still on: what is played right now.
  const stats = await desk.newPage();
  await stats.goto(`${URL}/admin/statistics`);
  // Down to the instance's figures: the bank emptied at each run leaves no history to show.
  const months = await stats.getByText('Over the last 12 months').boundingBox();
  await shot(stats, 'admin-statistics', {
    clip: months ? { x: 0, y: 0, width: DESKTOP.width, height: months.y - 16 } : undefined,
  });

  // Kept: the history and the results are photographed next.
  host.emitWith('host:end', { archive: true });
  await sleep(1500);
  host.close();
  stopBots();
  await desk.close();
  await screenContext.close();
}

/** The quiz themes, one of Mei's own with its font open, and the instance's look the same way. */
async function looks(browser) {
  const context = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });
  await context.addInitScript((user) => localStorage.setItem('live.localUser', user), HOST);
  await context.addInitScript(
    (token) => sessionStorage.setItem('qd-admin-token', token),
    ADMIN_TOKEN,
  );
  const page = await context.newPage();
  const openFont = async () => {
    const font = page.locator('details', { has: page.locator('summary', { hasText: /^Font/ }) });
    await font.first().waitFor();
    if (!(await font.first().evaluate((el) => el.open)))
      await font.first().locator('summary').click();
  };
  await attempt('themes', async () => {
    const theme = await api('POST', '/themes', { name: 'Harbour lights', parent: 'night' });
    try {
      await page.goto(`${URL}/themes`);
      await shot(page, 'themes');
      await page.goto(`${URL}/themes/${theme.id}`);
      await openFont();
      await shot(page, 'theme-editor');
    } finally {
      await api('DELETE', `/themes/${theme.id}`);
    }
  });
  await attempt('admin-interface', async () => {
    await page.goto(`${URL}/admin/interface`);
    await openFont();
    await shot(page, 'admin-interface');
  });
  await context.close();
}

/** What the game just played left: the lobbies' history, and the results of its quiz. */
async function records(browser, quizzes) {
  const context = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });
  await context.addInitScript((user) => localStorage.setItem('live.localUser', user), HOST);
  const page = await context.newPage();
  await attempt('history', async () => {
    await page.goto(`${URL}/history`);
    await shot(page, 'history');
  });
  await attempt('session', async () => {
    await page.goto(`${URL}/quizzes/${quizzes.france}/history`);
    await page.locator('main a[href*="/history/"]').first().click();
    await page.waitForURL(/\/history\/[^/]+$/);
    await shot(page, 'session');
  });
  await context.close();
}

/** Present: the access dialog when it shows, open access, then the console. Gives the PIN. */
async function present(consolePage, quizId) {
  await consolePage.goto(`${URL}/quizzes/${quizId}`);
  await consolePage.getByRole('button', { name: 'Present' }).first().click();
  const open = consolePage.getByRole('radio', { name: /Open access/ });
  if (await open.count()) {
    await open.click();
    await consolePage.getByRole('button', { name: 'Start' }).click();
  }
  await consolePage.waitForURL(/\/session\/\d{6}\/console/);
  return consolePage.url().match(/session\/(\d{6})/)[1];
}

// ── Matching ────────────────────────────────────────────────────────────────

/** The one question type no sample quiz has: a quiz of its own, made after the bank's shots. */
const PAIRS = [
  ['Japan', 'Tokyo'],
  ['Brazil', 'Brasília'],
  ['Morocco', 'Rabat'],
  ['Canada', 'Ottawa'],
];
/** The colour and shape the editor gives the first options (contracts' OPTION_ORDER). */
const MARKS = [
  { color: 'green', shape: 'square' },
  { color: 'red', shape: 'triangle' },
  { color: 'blue', shape: 'diamond' },
  { color: 'yellow', shape: 'circle' },
];

async function matching(browser) {
  const quiz = await api('POST', '/quizzes', { title: 'Countries and capitals', language: 'en' });
  // The draft opens on an intro slide and a question to complete: only the matching stays.
  const draft = await api('GET', `/quizzes/${quiz.id}`);
  for (const s of draft.slides) await api('DELETE', `/slides/${s.id}`);
  for (const q of draft.questions) await api('DELETE', `/questions/${q.id}`);
  await api('POST', `/quizzes/${quiz.id}/questions`, {
    type: 'matching',
    prompt: 'Match each country with its capital',
    timeLimitS: 45,
    scoring: 'partial',
    options: PAIRS.map(([text, match], i) => ({ text, fields: { match }, ...MARKS[i] })),
  });
  await api('PATCH', `/quizzes/${quiz.id}/status`, { status: 'ready' });

  const desk = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });
  await desk.addInitScript((user) => localStorage.setItem('live.localUser', user), HOST);
  const consolePage = await desk.newPage();
  const pin = await present(consolePage, quiz.id);
  const host = hostControl(pin);
  const screen = await desk.newPage();
  await screen.setViewportSize(SCREEN);
  await screen.goto(`${URL}/session/${pin}/projection`);
  await settle(screen);
  await screen.mouse.click(SCREEN.width / 2, SCREEN.height / 2);
  const stopBots = await bots(pin);
  const ctx = await browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
  });
  const phone = await ctx.newPage();
  await phone.goto(`${URL}/join/${pin}`);
  await phone.getByLabel('Nickname').fill('Léa');
  await phone.getByRole('button', { name: 'Join the lobby' }).click();
  await phone.getByRole('button', { name: "I'm ready" }).click();

  host.emit('host:start');
  await host.until((s) => s.state === 'ANSWERING');
  const tile = (text) => phone.locator('button.qd-answer').filter({ hasText: text });
  await tile('Japan').waitFor({ timeout: 15_000 });
  await shot(screen, 'types/matching');
  // Two pairs, the third item held: the lists as they fill.
  await tile('Japan').tap();
  await tile('Tokyo').tap();
  await tile('Brazil').tap();
  await tile('Brasília').tap();
  const pairing = await shot(phone, 'player-pairing', { piece: true });
  await tile('Morocco').tap();
  await tile('Rabat').tap();
  await tile('Canada').tap();
  await tile('Ottawa').tap();
  await phone.getByRole('button', { name: 'Submit my answer' }).tap();
  await host.until((s) => s.state === 'REVEAL', 12_000).catch(() => host.emit('host:reveal'));
  await host.until((s) => s.state === 'REVEAL');
  await sleep(2500);
  await shot(screen, 'types/reveal-matching');
  beside('player-matching', pairing, await shot(phone, 'player-paired', { piece: true }));

  host.emit('host:end');
  await sleep(500);
  host.close();
  stopBots();
  await ctx.close();
  await desk.close();
}

// ── The film ────────────────────────────────────────────────────────────────

/**
 * The demo GIF: a room of its own, filmed on the big screen, the host's console and
 * Léa's phone at once. Players arrive in the lobby, Léa joins from her phone, answers first and
 * right, the reveal, the standings, then her podium. The rest of the quiz is played
 * off camera, nobody answering: Léa keeps her lead. The pages are photographed
 * together, tick by tick, while the camera rolls (a recorded video drifts from one
 * page to the other); assemble.mjs puts them together.
 */
async function film(browser, quizzes) {
  const desk = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });
  await desk.addInitScript((user) => localStorage.setItem('live.localUser', user), HOST);
  const consolePage = await desk.newPage();
  const pin = await present(consolePage, quizzes.france);
  const host = hostControl(pin);
  log('film room', pin);

  const filmed = async (options, user) => {
    const ctx = await browser.newContext({ ...options, locale: 'en-US' });
    if (user) await ctx.addInitScript((u) => localStorage.setItem('live.localUser', u), user);
    return { ctx, page: await ctx.newPage() };
  };
  const screen = await filmed({ viewport: SCREEN }, HOST);
  const phone = await filmed({
    viewport: PHONE,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await screen.page.goto(`${URL}/session/${pin}/projection`);
  await settle(screen.page);
  await screen.page.mouse.click(SCREEN.width / 2, SCREEN.height / 2);
  await phone.page.goto(`${URL}/join/${pin}`);
  await settle(phone.page);

  // The camera: every page at each tick while it rolls; a cut starts a new shot.
  mkdirSync(`${WORK}/film`, { recursive: true });
  const frames = [];
  let rolling = false;
  let shooting = true;
  let shotNo = 0;
  const camera = (async () => {
    while (shooting) {
      if (!rolling) {
        await sleep(30);
        continue;
      }
      const n = String(frames.length).padStart(4, '0');
      const t = Date.now();
      await Promise.all([
        screen.page.screenshot({ path: `${WORK}/film/screen-${n}.png` }),
        phone.page.screenshot({ path: `${WORK}/film/phone-${n}.png`, scale: 'css' }),
        consolePage.screenshot({ path: `${WORK}/film/console-${n}.png` }),
      ]).catch(() => undefined);
      frames.push({ n, t, shot: shotNo });
    }
  })();
  const cut = {
    in: () => (rolling = true),
    out: async () => {
      rolling = false;
      shotNo++;
      await sleep(250); // the tick under way ends
    },
  };

  // The players arrive, one by one; Léa joins from her phone among them.
  let quiet = false;
  const players = [];
  const arrive = async (i) => {
    const s = socket({});
    await new Promise((r) => s.on('connect', r));
    await s.emitWithAck('player:join', { pin, nickname: BOTS[i], presence: 'room' });
    await s.emitWithAck('player:ready', { pin, ready: true });
    s.on('question:start', (q) => {
      if (quiet) return;
      const delay = Math.max(0, q.startedAt - Date.now()) + 2600 + i * 550;
      setTimeout(
        () =>
          s.emit('player:submit', { pin, questionIndex: q.questionIndex, answer: answerTo(q, i) }),
        delay,
      );
    });
    players.push(s);
  };
  cut.in();
  await sleep(500);
  for (const i of [0, 1, 2]) {
    await arrive(i);
    await sleep(400);
  }
  await phone.page.getByLabel('Nickname').pressSequentially('Léa', { delay: 140 });
  await phone.page
    .getByRole('radio', { name: /On site/ })
    .click()
    .catch(() => undefined);
  await sleep(300);
  await phone.page.getByRole('button', { name: 'Join the lobby' }).click();
  await sleep(900);
  await phone.page.getByRole('button', { name: "I'm ready" }).click();
  for (const i of [3, 4, 5]) {
    await arrive(i);
    await sleep(400);
  }
  await sleep(800);
  await cut.out();

  // Q1: the question, its options, Léa taps Paris first; everyone in, the reveal.
  host.emit('host:start');
  await host.until((s) => s.state === 'SLIDE_SHOW');
  host.emit('host:next');
  await host.until((s) => s.questionIndex === 0 && s.state === 'ANSWERING');
  await sleep(900); // past the slide's fade
  cut.in();
  await sleep(1600);
  await cut.out();
  const tiles = phone.page.locator('.qd-answer');
  await tiles.first().waitFor({ timeout: 15_000 });
  cut.in();
  await sleep(1500); // the room reads the options
  await tiles.nth(1).tap();
  await host.until((s) => s.state === 'REVEAL', 20_000).catch(() => host.emit('host:reveal'));
  await host.until((s) => s.state === 'REVEAL');
  await sleep(3500);
  await cut.out();

  // The standings, then the rest played off camera, to the podium.
  quiet = true;
  host.emit('host:next');
  await host
    .until((s) => s.state === 'LEADERBOARD', 10_000)
    .then(async () => {
      await sleep(400);
      cut.in();
      await sleep(3600);
      await cut.out();
    })
    .catch(() => undefined);
  for (let presses = 0; presses < 80 && host.state()?.state !== 'PODIUM'; presses++) {
    const st = host.state();
    host.emit(st.state === 'ANSWERING' ? 'host:reveal' : 'host:next');
    await host.until((s) => s !== st, 10_000).catch(() => undefined);
  }
  await sleep(200);
  cut.in();
  await sleep(PODIUM_MS);
  await cut.out();

  host.emit('host:end');
  await sleep(500);
  host.close();
  players.forEach((s) => s.disconnect());
  shooting = false;
  await camera;
  await screen.ctx.close();
  await phone.ctx.close();
  await desk.close();
  // Each frame lasts until the next of its shot; a shot's last one, a tick.
  const film = frames.map((f, i) => {
    const next = frames[i + 1];
    const d = next && next.shot === f.shot ? next.t - f.t : 250;
    return { n: f.n, d: Math.min(d, 1000) / 1000 };
  });
  log('film', film.length, 'frames', shotNo, 'shots');
  return film;
}

// ── Main ────────────────────────────────────────────────────────────────────

const mode = process.argv[2];
if (mode === 'setup') {
  await setup();
} else if (['shoot', 'film', 'matching'].includes(mode)) {
  mkdirSync(`${OUT}/types`, { recursive: true });
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const quizzes = await takeSamples();
  const browser = await chromium.launch();
  try {
    if (mode === 'shoot') {
      await home(browser);
      await authoring(browser, quizzes);
      await live(browser, quizzes);
      await records(browser, quizzes);
      await looks(browser);
    }
    if (mode !== 'film') await attempt('matching', () => matching(browser));
    const frames = mode === 'matching' ? [] : await film(browser, quizzes);
    if (process.env.KEYS) writeFileSync(`${OUT}/keys.json`, JSON.stringify(keys, null, 2));
    writeFileSync(`${WORK}/assemble.json`, JSON.stringify({ composites, frames }, null, 2));
  } finally {
    await browser.close();
    await api('POST', '/auth/host-seat/release').catch(() => undefined);
  }
  if (failed.length) {
    console.error(`Not taken: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
} else {
  console.error('usage: shoot.mjs setup|shoot|film|matching');
  process.exitCode = 2;
}
