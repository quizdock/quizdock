import type { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthGuard } from '../../auth/auth.guard';
import type { AuthProvider } from '../../auth/auth-provider';
import type { UsersService } from '../../users/users.service';
import { CommunityController } from './community.controller';
import { CommunityService } from './community.service';
import { LikesService } from './likes.service';
import { InstalledSelectionsService } from '../installed-selections.service';

describe('community host access', () => {
  let app: INestApplication;
  const selections = { install: jest.fn().mockResolvedValue({ selectionId: 's', missing: [] }) };
  const store = {
    readMedia: jest.fn().mockResolvedValue({ bytes: Buffer.from('image'), mime: 'image/png' }),
    readPicture: jest.fn().mockResolvedValue({ bytes: Buffer.from('image'), mime: 'image/webp' }),
    take: jest.fn().mockResolvedValue({ id: 'draft' }),
  };
  const likes = {
    list: jest.fn().mockResolvedValue({ enabled: true, entries: [], unavailable: [] }),
    preview: jest.fn().mockResolvedValue({ title: 'Quiz' }),
    like: jest.fn().mockResolvedValue({ count: 1, mine: true }),
    withdraw: jest.fn().mockResolvedValue({ count: 0, mine: false }),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [CommunityController],
      providers: [
        { provide: CommunityService, useValue: store },
        { provide: LikesService, useValue: likes },
        { provide: InstalledSelectionsService, useValue: selections },
      ],
    }).compile();
    app = module.createNestApplication();
    const provider: AuthProvider = {
      authenticate: async (req) => {
        const role = req.headers['x-test-role'];
        return typeof role === 'string'
          ? { sub: role, displayName: role, email: null, roles: [role] }
          : null;
      },
    };
    const users = {
      upsertFromPrincipal: async (p: { roles: string[] }) => ({ id: 'user', roles: p.roles }),
    };
    app.useGlobalGuards(new AuthGuard(provider, users as unknown as UsersService, new Reflector()));
    // Listening on 127.0.0.1, which supertest reuses (why: test/game-harness.ts).
    await app.listen(0, '127.0.0.1');
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    [...Object.values(store), ...Object.values(likes)].forEach((fn) => fn.mockClear());
  });
  it.each([
    ['', 401],
    ['player', 403],
    ['admin', 403],
    ['host', 200],
  ])('%s receives %s on listing, preview and preview media', async (role, status) => {
    for (const path of [
      '/community-store',
      '/community-store/key',
      '/community-store/key/media/image.png',
      '/community-store/key/picture',
    ]) {
      const call = request(app.getHttpServer()).get(path);
      if (role) call.set('X-Test-Role', role);
      await call.expect(status);
    }
    expect(likes.list).toHaveBeenCalledTimes(role === 'host' ? 1 : 0);
    expect(likes.preview).toHaveBeenCalledTimes(role === 'host' ? 1 : 0);
    expect(store.readMedia).toHaveBeenCalledTimes(role === 'host' ? 1 : 0);
  });
  it('keeps liking host-only too, as the caller', async () => {
    const send = (method: 'put' | 'delete', role: string) =>
      request(app.getHttpServer())[method]('/community-store/key/like').set('X-Test-Role', role);
    await send('put', 'player').expect(403);
    await send('delete', 'admin').expect(403);
    expect(likes.like).not.toHaveBeenCalled();
    await send('put', 'host').expect(200, { count: 1, mine: true });
    await send('delete', 'host').expect(200, { count: 0, mine: false });
    expect(likes.like).toHaveBeenCalledWith('user', 'key');
    expect(likes.withdraw).toHaveBeenCalledWith('user', 'key');
  });
  it('keeps taking a copy host-only too', async () => {
    await request(app.getHttpServer())
      .post('/community-store/take')
      .set('X-Test-Role', 'player')
      .send({ key: 'key' })
      .expect(403);
    expect(store.take).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .post('/community-store/take')
      .set('X-Test-Role', 'host')
      .send({ key: 'key' })
      .expect(201);
    expect(store.take).toHaveBeenCalledWith('user', 'key', undefined);
  });
  it('keeps installing a selection host-only, as the caller', async () => {
    const send = (role: string) =>
      request(app.getHttpServer())
        .post('/community-store/selections/key/install')
        .set('X-Test-Role', role)
        .send({ another: true });
    await send('player').expect(403);
    await send('admin').expect(403);
    expect(selections.install).not.toHaveBeenCalled();
    await send('host').expect(201, { selectionId: 's', missing: [] });
    expect(selections.install).toHaveBeenCalledWith('user', 'key', true);
  });
});
