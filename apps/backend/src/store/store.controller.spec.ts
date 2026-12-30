import type { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthProvider } from '../auth/auth-provider';
import type { UsersService } from '../users/users.service';
import { InstalledSelectionsService } from './installed-selections.service';
import { InstalledService } from './installed.service';
import { LocalSelectionsService } from './local-selections.service';
import { StoreController } from './store.controller';
import { StoreService } from './store.service';

describe('Who the store’s selections are for', () => {
  let app: INestApplication;
  const mine = {
    install: jest.fn().mockResolvedValue({ selectionId: 's', missing: [] }),
    update: jest.fn().mockResolvedValue({ selectionId: 's', missing: [] }),
    copies: jest.fn().mockResolvedValue([]),
  };
  const here = {
    list: jest.fn().mockResolvedValue([]),
    readPicture: jest.fn().mockResolvedValue({ bytes: Buffer.from('w'), mime: 'image/webp' }),
    withdraw: jest.fn(),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [StoreController],
      providers: [
        { provide: StoreService, useValue: {} },
        { provide: InstalledService, useValue: {} },
        { provide: InstalledSelectionsService, useValue: mine },
        { provide: LocalSelectionsService, useValue: here },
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
  const send = (method: 'get' | 'post' | 'delete', path: string, role?: string) => {
    const req = request(app.getHttpServer())[method](`/store/selections${path}`);
    return role ? req.set('X-Test-Role', role) : req;
  };

  it('a host lists, installs and updates them, for themselves', async () => {
    await send('get', '', 'host').expect(200, []);
    await send('get', '/key/copies', 'host').expect(200, []);
    await send('post', '/key/update', 'host').expect(201);
    await send('post', '/key/install', 'host').send({ another: true }).expect(201);
    expect(mine.install).toHaveBeenCalledWith('user', 'key', true);
    expect(mine.update).toHaveBeenCalledWith('user', 'key');
  });

  it('nobody else does; an administrator may take one out', async () => {
    mine.install.mockClear();
    await send('get', '', 'player').expect(403);
    await send('get', '', 'admin').expect(200);
    for (const role of ['player', 'admin']) await send('post', '/key/install', role).expect(403);
    expect(mine.install).not.toHaveBeenCalled();
    await send('delete', '/key', 'player').expect(403);
    await send('delete', '/key', 'admin').expect(200);
    expect(here.withdraw).toHaveBeenCalledWith(expect.objectContaining({ id: 'user' }), 'key');
  });

  it('a picture is read without signing in: an <img> cannot', async () => {
    await send('get', '/key/picture').expect(200).expect('Content-Type', 'image/webp');
  });
});
