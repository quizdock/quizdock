import { describe, expect, it } from 'vitest';
import type { CommunityCatalogueDtoEntriesItem, StoreEntryDto } from '../api/generated/model';
import { catalogueOf } from './store-catalogue';
import { standingOf } from './store-install';

const JAPAN = 'github.com/quizdock/quizdock-store-samples/discover-japan';
const collection = (owner: string) =>
  `https://github.com/${owner}/collection/releases/download/quizzes/index.json`;
const local = (over: Partial<StoreEntryDto>) =>
  ({
    id: '01',
    canonicalId: null,
    title: 'A quiz',
    author: { name: 'Ada', subject: 'local:ada' },
    revision: 11,
    sharedAt: '2026-12-01T00:00:00.000Z',
    domain: null,
    audience: null,
    difficulty: null,
    ...over,
  }) as StoreEntryDto;
const shipped = local({
  id: '02',
  canonicalId: JAPAN,
  author: { name: 'fchaussin', subject: 'system:samples' },
  domain: 'geography',
  difficulty: 'easy',
});
const online = (over: Partial<CommunityCatalogueDtoEntriesItem>) =>
  ({
    key: 'k1',
    id: JAPAN,
    source: collection('quizdock'),
    author: 'quizdock',
    updatedAt: null,
    version: 'sha-1',
    revision: null,
    domain: null,
    audience: null,
    difficulty: 'hard',
    ...over,
  }) as CommunityCatalogueDtoEntriesItem;

describe('The store’s catalogue: each quiz once', () => {
  it('a shipped quiz is shown as the project publishes it, found under both origins', () => {
    const items = catalogueOf([local({}), shipped], [online({})]);
    expect(items.map((i) => [i.key, i.source, i.origins])).toEqual([
      ['local:01', 'local:01', ['here']],
      ['community:k1', JAPAN, ['community', 'builtin']],
    ]);
    // What the published one does not say, its shipped copy does; what it says wins.
    expect(items[1].entry).toMatchObject({ domain: 'geography', difficulty: 'hard' });
    expect(items[1].date).toBe(shipped.sharedAt);
  });

  it('the shipped one shows when it is known to be newer: a release ahead of the store', () => {
    const shown = (revision: number | null) =>
      catalogueOf([shipped], [online({ revision })]).map((i) => [i.kind, i.origins]);
    expect(shown(10)).toEqual([['local', ['builtin', 'community']]]);
    expect(shown(11)).toEqual([['community', ['community', 'builtin']]]);
    expect(shown(12)).toEqual([['community', ['community', 'builtin']]]);
    // An index that does not say it: as published.
    expect(shown(null)).toEqual([['community', ['community', 'builtin']]]);
  });

  it('the shipped one stands in when the community store is off or silent, the same quiz', () => {
    expect(catalogueOf([shipped], []).map((i) => [i.kind, i.source, i.origins])).toEqual([
      ['local', JAPAN, ['builtin']],
    ]);
  });

  it('another store cannot pass its quiz off as the project’s', () => {
    const items = catalogueOf([shipped], [online({ source: collection('mallory') })]);
    expect(items.map((i) => [i.kind, i.origins])).toEqual([['local', ['builtin']]]);
  });

  it('one quiz in two stores: the first store’s', () => {
    const atlas = { id: 'github.com/alice/atlas', source: collection('alice') };
    const items = catalogueOf([], [online(atlas), online({ ...atlas, key: 'k2' })]);
    expect(items.map((i) => i.key)).toEqual(['community:k1']);
  });

  it('a quiz of the project in its own collection and in a mirror listed first: its own', () => {
    const solar = { id: 'github.com/quizdock/quizdock-store-samples/solar-system' };
    const mirror = online({ ...solar, key: 'mirror', source: 'https://forge.example/index.json' });
    const shown = (...entries: CommunityCatalogueDtoEntriesItem[]) =>
      catalogueOf([], entries).map((i) => [i.key, i.origins]);
    expect(shown(mirror, online(solar))).toEqual([['community:k1', ['community']]]);
    expect(shown(mirror)).toEqual([['community:mirror', ['community']]]);
  });
});

describe('Whether the store holds a newer version', () => {
  it('never an older file, when both say their number; the same one published again is', () => {
    const newer = (revision: number | null) =>
      standingOf(
        { source: JAPAN, quizId: 'q', own: false, version: 'sha-1', revision: 2 },
        { version: 'sha-2', revision },
      ).newer;
    expect([1, 2, 3, null].map(newer)).toEqual([false, true, true, true]);
  });

  const at = (version: string | null) => ({
    source: JAPAN,
    quizId: 'q',
    own: false,
    version,
    revision: null,
  });
  const newer = (version: string | null, held: Parameters<typeof standingOf>[1]) =>
    standingOf(at(version), held).newer;

  it('a file against a file, a number against a number', () => {
    expect(newer('sha-1', { version: 'sha-1', revision: null })).toBe(false);
    expect(newer('sha-1', { version: 'sha-2', revision: null })).toBe(true);
    expect(newer('11', { revision: 11 })).toBe(false);
    expect(newer('11', { revision: 12 })).toBe(true);
    // The application gone back: no update the server would refuse.
    expect(newer('12', { revision: 11 })).toBe(false);
  });

  it('installed as shipped, shown as published: newer by its number alone, never by guess', () => {
    expect(newer('11', { version: 'sha-1', revision: null })).toBe(false);
    expect(newer('11', { version: 'sha-1', revision: 11 })).toBe(false);
    expect(newer('11', { version: 'sha-1', revision: 10 })).toBe(false);
    expect(newer('11', { version: 'sha-1', revision: 12 })).toBe(true);
    // And the other way round, the community store turned off since.
    expect(newer('sha-1', { revision: 12 })).toBe(false);
    expect(newer(null, { revision: 12 })).toBe(false);
  });
});
