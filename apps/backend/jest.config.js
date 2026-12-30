const { availableParallelism } = require('node:os');

/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  // jose and the QTI engine ship ES modules only: ts-jest turns them into CommonJS for the
  // tests. The built server needs nothing: Node loads them through require(esm).
  transform: {
    '^.+\\.ts$': 'ts-jest',
    '/(jose|@longsightgroup/qti3-core)/.+\\.js$': [
      'ts-jest',
      { tsconfig: { allowJs: true }, diagnostics: false },
    ],
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(\\.pnpm/(jose|@longsightgroup\\+qti3-core)@[^/]+/node_modules/)?(jose|@longsightgroup/qti3-core)/)',
  ],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  moduleNameMapper: {
    '^@quiz-dock/contracts$': '<rootDir>/../../../packages/contracts/src/index.ts',
  },
  collectCoverageFrom: ['**/*.(t|j)s'],
  coverageDirectory: '../coverage',
  // Les tests d'intégration ouvrent des sockets/Redis ; on force la sortie après
  // la fin des tests (le teardown best-effort peut laisser des handles ouverts).
  forceExit: true,
  testTimeout: 20000,
  // Another order each time, so that no test leans on the one before. A failure is replayed with
  // the seed the run prints: `jest --randomize --seed=<seed>`.
  randomize: true,
  // A database of their own for the integration tests (never the development one),
  // copied per worker, with a Redis database per worker: 15 at most (see the setup).
  globalSetup: '<rootDir>/../test/jest.global-setup.ts',
  setupFiles: ['<rootDir>/../test/jest.worker-env.ts'],
  maxWorkers: Math.min(Math.max(availableParallelism() - 1, 1), 15),
};
