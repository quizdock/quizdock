import { type GameContext, bootGameApp } from '../../test/game-harness';
import { archiveTests } from '../../test/game/archive';
import { lobbyTests } from '../../test/game/lobby';
import { mediaTests } from '../../test/game/media';
import { questionLoopTests } from '../../test/game/question-loop';
import { resilienceTests } from '../../test/game/resilience';
import { roomTests } from '../../test/game/room';
import { sharedPlayTests } from '../../test/game/shared-play';
import { selectionTests } from '../../test/game/selection';
import { slideMediaTests } from '../../test/game/slide-media';
import { soloTests } from '../../test/game/solo';
import { timingTests } from '../../test/game/timing';

// The head start of every question, a second and a half in a real room: short, as the other
// delays of these tests (`GAME_TEST_ENV`), it is a constant and no setting.
jest.mock('./game.keys', () => ({ ...jest.requireActual('./game.keys'), MEDIA_LEAD_MS: 200 }));

/**
 * Test d'INTÉGRATION : vraie connexion socket.io-client → gateway /game.
 * Requiert Postgres + Redis joignables (dev compose / services CI) ; la base est
 * `<db>_test_<worker>`, copiée par le global setup de Jest.
 *
 * One entry file, one app, one domain per module in test/game/. The domains share
 * the host seat and the worker's Redis database, so they must run serially: a single spec
 * file guarantees it, whatever the number of Jest workers. Run one domain with
 * `npx jest src/game/game.gateway.spec.ts -t lobby`.
 */
describe('GameGateway (intégration socket)', () => {
  const ctx = {} as GameContext;

  beforeAll(async () => {
    ctx.h = await bootGameApp();
    ctx.quizId = (await ctx.h.seedQuiz({ description: 'Quiz de démonstration' })).id;
  }, 30_000);

  afterAll(() => ctx.h?.close());

  describe('lobby', () => lobbyTests(ctx));
  describe('question loop', () => questionLoopTests(ctx));
  describe('timing', () => timingTests(ctx));
  describe('media', () => mediaTests(ctx));
  describe('resilience', () => resilienceTests(ctx));
  describe('archive', () => archiveTests(ctx));
  describe('room', () => roomTests(ctx));
  describe('shared play', () => sharedPlayTests(ctx));
  describe('selection', () => selectionTests(ctx));
  describe('slide media', () => slideMediaTests(ctx));
  describe('solo', () => soloTests(ctx));
});
