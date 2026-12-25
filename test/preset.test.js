// Copyright (c) 2026 KhulnaSoft, Ltd.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vite-plus/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const oxlint = fileURLToPath(new URL('bin/oxlint', import.meta.resolve('oxlint/package.json')));
const vp = fileURLToPath(new URL('bin/vp', import.meta.resolve('vite-plus/package.json')));

const detachedMethod = `
  class Counter {
    value = 0;
    read() {
      return this.value;
    }
  }
  export const read = new Counter().read;
`;

const fixtures = {
  'assertion.ts': `
    export function read(value: unknown): string {
      return (value as { text: string }).text;
    }
  `,
  'eval.js': 'eval("1 + 2");',
  'globals.js': 'export const location = window.location.href + process.cwd();',
  'method.test.ts': detachedMethod,
  'method.ts': detachedMethod,
  'nullish.ts': `
    export const loose = (value: number | null | undefined) => value == null;
    export const strict = (value: number | null | undefined) =>
      value === null || value === undefined;
  `,
  'promises.ts': `
    declare function load(): Promise<string>;
    declare function onClick(handler: () => void): void;
    onClick(async () => {
      await load();
    });
    export async function plainReturn() {
      return await load();
    }
    export async function catchRejection() {
      try {
        return load();
      } catch (error: unknown) {
        return String(error);
      }
    }
    export function forgotAwait() {
      load();
    }
  `,
  'self.ts': `
    import { value as importedValue } from './self';

    export const value = 42;
    export function read() {
      return importedValue;
    }
  `,
  'server/src/app.tsx': 'console.log("debug");',
  'throw.js': 'export function fail() { throw "failure"; }',
  'throw.test.ts': 'export function fail(): never { throw "fixture"; }',
  'throw.ts': 'export function fail(): never { throw "failure"; }',
  'tsconfig.json': JSON.stringify({
    compilerOptions: { noEmit: true, strict: true, types: [] },
    include: ['*.ts', 'server/src/*.tsx'],
  }),
};

const sourceFiles = Object.keys(fixtures).filter((name) => !name.endsWith('.json'));

const expectedFindings = [
  'assertion.ts typescript(no-unsafe-type-assertion) error',
  'eval.js eslint(no-eval) error',
  'method.ts typescript(unbound-method) error',
  'nullish.ts eslint(eqeqeq) error',
  'promises.ts typescript(no-floating-promises) error',
  'promises.ts typescript(no-misused-promises) error',
  'promises.ts typescript(return-await) error',
  'self.ts import(no-self-import) error',
  'server/src/app.tsx eslint(no-console) error',
  'throw.js eslint(no-throw-literal) error',
  'throw.ts typescript(only-throw-error) error',
];

async function createConsumer(onTestFinished, configFile) {
  const project = await mkdtemp(join(root, '.consumer-'));
  onTestFinished(() => rm(project, { force: true, recursive: true }));
  await mkdir(join(project, 'server', 'src'), { recursive: true });
  await Promise.all(
    Object.entries({ ...fixtures, [configFile.name]: configFile.source }).map(([name, source]) =>
      writeFile(join(project, name), source),
    ),
  );
  return project;
}

function expectFindings(stdout) {
  const { diagnostics } = JSON.parse(stdout);
  const findings = diagnostics.map(({ code, filename, severity }) =>
    [filename, code, severity].join(' '),
  );
  expect(findings.sort()).toEqual(expectedFindings);
}

test('a consumer can load the preset with its lint rules and file overrides', async ({
  onTestFinished,
}) => {
  const project = await createConsumer(onTestFinished, {
    name: 'oxlint.config.ts',
    source: `
      import khulnasoft from '@khulnasoft/oxlint-config';
      import { defineConfig } from 'oxlint';

      export default defineConfig({ ...khulnasoft });
    `,
  });

  // Test standalone Oxlint config discovery outside Vite+ mode.
  const result = spawnSync(
    process.execPath,
    [oxlint, '--format=json', '--no-ignore', ...sourceFiles],
    { cwd: project, encoding: 'utf8', env: { ...process.env, VP_VERSION: undefined } },
  );
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr || result.stdout).toBe(1);
  expect(result.stdout, result.stderr || result.stdout).toMatch(/^\s*\{/);

  expectFindings(result.stdout);
}, 60_000);

test('a Vite+ consumer can extend the preset from vite.config.ts', async ({ onTestFinished }) => {
  const project = await createConsumer(onTestFinished, {
    name: 'vite.config.ts',
    source: `
      import khulnasoft from '@khulnasoft/oxlint-config/vite-plus';
      import { defineConfig } from 'vite-plus';

      export default defineConfig({
        lint: {
          extends: [khulnasoft],
          options: { typeAware: true },
        },
      });
    `,
  });

  const result = spawnSync(
    process.execPath,
    [vp, 'lint', '--format=json', '--type-aware', '--no-ignore', ...sourceFiles],
    { cwd: project, encoding: 'utf8' },
  );
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr || result.stdout).toBe(1);
  expect(result.stdout, result.stderr || result.stdout).toMatch(/^\s*\{/);

  expectFindings(result.stdout);
}, 60_000);
