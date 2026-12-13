import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, access, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolveStable } from '../scripts/resolve-stable.mjs';
import { normalizeManifest, updateStable, validateStagedLock } from '../scripts/apply-stable-update.mjs';

async function fixtureLock(directory) {
  const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  await writeFile(join(directory, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { '': {
    dependencies: manifest.dependencies, devDependencies: manifest.devDependencies,
  } } }));
}

function registry(packages, ranges = {}) {
  return {
    manifest: async (name, version) => {
      const result = packages[name]?.[version];
      if (!result) throw Error(`Missing fixture ${name}@${version}`);
      return result;
    },
    versions: async (name, range) => {
      const result = ranges[`${name}@${range}`];
      if (!result) throw Error(`Missing range fixture ${name}@${range}`);
      return result;
    },
  };
}
test('unconstrained dependencies retain their latest stable versions', async () => {
  const r = registry({ a: { latest: { version: '2.0.0' } } });
  assert.equal((await resolveStable(['a'], r.manifest, r.versions)).a.version, '2.0.0');
});
test('TypeScript 7 is replaced by the newest version supported by the ESLint integration', async () => {
  const r = registry({
    typescript: { latest: { version: '7.0.2' }, '6.0.3': { version: '6.0.3' } },
    'typescript-eslint': { latest: { version: '8.75.0', peerDependencies: { typescript: '>=4.8.4 <6.1.0' } } },
  }, { 'typescript@>=4.8.4 <6.1.0': ['5.9.3', '6.0.3', '6.1.0-beta.1'] });
  const result = await resolveStable(['typescript', 'typescript-eslint'], r.manifest, r.versions);
  assert.equal(result.typescript.version, '6.0.3');
  assert.equal(result.typescript.latest, '7.0.2');
  assert.match(result.typescript.requiredBy[0], /typescript-eslint@8.75.0/);
});
test('all peer constraints are intersected, including npm-evaluated unions', async () => {
  const r = registry({
    compiler: { latest: { version: '7.0.0' }, '5.10.0': { version: '5.10.0' } },
    a: { latest: { version: '1.0.0', peerDependencies: { compiler: '^5 || ^6' } } },
    b: { latest: { version: '1.0.0', peerDependencies: { compiler: '<6' } } },
  }, { 'compiler@^5 || ^6': ['5.9.0', '5.10.0', '6.0.0'], 'compiler@<6': ['4.0.0', '5.9.0', '5.10.0'] });
  const result = await resolveStable(['compiler', 'a', 'b'], r.manifest, r.versions);
  assert.equal(result.compiler.version, '5.10.0');
});
test('constraints are re-evaluated after selecting an older package', async () => {
  const r = registry({
    a: { latest: { version: '2.0.0', peerDependencies: { b: '<2' } } },
    b: { latest: { version: '2.0.0' }, '1.0.0': { version: '1.0.0', peerDependencies: { c: '<2' } } },
    c: { latest: { version: '2.0.0' }, '1.0.0': { version: '1.0.0' } },
  }, { 'b@<2': ['1.0.0'], 'c@<2': ['1.0.0'] });
  const result = await resolveStable(['a', 'b', 'c'], r.manifest, r.versions);
  assert.equal(result.b.version, '1.0.0');
  assert.equal(result.c.version, '1.0.0');
});
test('conflicting peers fail with actionable diagnostics', async () => {
  const r = registry({
    a: { latest: { version: '1.0.0', peerDependencies: { c: '^1' } } },
    b: { latest: { version: '1.0.0', peerDependencies: { c: '^2' } } },
    c: { latest: { version: '2.0.0' } },
  }, { 'c@^1': ['1.0.0'], 'c@^2': ['2.0.0'] });
  await assert.rejects(resolveStable(['a', 'b', 'c'], r.manifest, r.versions), /No compatible stable version of c: a@1.0.0 requires \^1; b@1.0.0 requires \^2/);
});
test('prerelease latest tags are rejected', async () => {
  const r = registry({ a: { latest: { version: '2.0.0-rc.1' } } });
  await assert.rejects(resolveStable(['a'], r.manifest, r.versions), /Non-stable/);
});
test('an absent direct peer is left to npm installation checks', async () => {
  const r = registry({ a: { latest: { version: '1.0.0', peerDependencies: { external: '^2' } } } });
  assert.equal((await resolveStable(['a'], r.manifest, r.versions)).a.version, '1.0.0');
});
test('cyclic incompatible selections stop instead of looping or forcing installation', async () => {
  const r = registry({
    a: { latest: { version: '2.0.0', peerDependencies: { b: '1' } }, '1.0.0': { version: '1.0.0', peerDependencies: { b: '2' } }, '2.0.0': { version: '2.0.0', peerDependencies: { b: '1' } } },
    b: { latest: { version: '2.0.0', peerDependencies: { a: '2' } }, '1.0.0': { version: '1.0.0', peerDependencies: { a: '1' } }, '2.0.0': { version: '2.0.0', peerDependencies: { a: '2' } } },
  }, { 'a@1': ['1.0.0'], 'a@2': ['2.0.0'], 'b@1': ['1.0.0'], 'b@2': ['2.0.0'] });
  await assert.rejects(resolveStable(['a', 'b'], r.manifest, r.versions), /did not converge/);
});

for (const failure of ['resolution', 'staging', 'installation']) {
  test(`update command preserves both manifests after ${failure} failure`, async () => {
    const directory = await mkdtemp(join(tmpdir(), 'portfolio-update-'));
    try {
      const before = '{"dependencies":{"a":"1.0.0"}}\n';
      const lock = '{"lockfileVersion":3}\n';
      await writeFile(join(directory, 'package.json'), before);
      await writeFile(join(directory, 'package-lock.json'), lock);
      const run = async (_command, args, options) => {
        if (args[0] === 'view') {
          if (failure === 'resolution') throw Error('Fixture registry unavailable');
          return { stdout: JSON.stringify({ version: '2.0.0' }) };
        }
        if (args[0] === 'install') {
          assert.notEqual(options.cwd, directory);
          assert.ok(args.includes('--package-lock-only'));
          assert.equal(await readFile(join(directory, 'package.json'), 'utf8'), before);
          assert.equal(await readFile(join(directory, 'package-lock.json'), 'utf8'), lock);
          if (failure === 'staging') throw Error('Fixture transitive peer conflict');
          await fixtureLock(options.cwd);
          return { stdout: '' };
        }
        assert.equal(args[0], 'ci');
        assert.ok(args.includes('--strict-peer-deps'));
        assert.ok(!args.includes('--force') && !args.includes('--legacy-peer-deps'));
        await writeFile(join(directory, 'package-lock.json'), 'partially changed fixture');
        throw Error('Fixture ERESOLVE');
      };
      await assert.rejects(updateStable({ directory, run, log: () => {} }), failure !== 'installation' ? /Manifests were not modified/ : /restored/);
      assert.equal(await readFile(join(directory, 'package.json'), 'utf8'), before);
      assert.equal(await readFile(join(directory, 'package-lock.json'), 'utf8'), lock);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
}

test('successful installation saves exact compatible versions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-update-'));
  try {
    await writeFile(join(directory, 'package.json'), JSON.stringify({ dependencies: { a: '^1.0.0' }, scripts: { build: 'unchanged' } }));
    await writeFile(join(directory, 'package-lock.json'), '{}');
    await mkdir(join(directory, 'node_modules'));
    await writeFile(join(directory, 'node_modules', 'old-tree'), 'fixture');
    let installed = false;
    let staging;
    await updateStable({ directory, log: () => {}, run: async (_command, args, options) => {
      if (args[0] === 'view') return { stdout: JSON.stringify({ version: '2.0.0' }) };
      if (args[0] === 'install') {
        staging = options.cwd;
        assert.notEqual(staging, directory);
        await assert.rejects(access(join(staging, 'node_modules')));
        await assert.rejects(access(join(staging, 'package-lock.json')));
        await fixtureLock(staging);
        return { stdout: '' };
      }
      assert.equal(options.cwd, directory);
      assert.equal(args[0], 'ci'); installed = true;
      await writeFile(join(directory, 'package-lock.json'), '{"fixture":"installed"}');
      return { stdout: '' };
    } });
    const result = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
    assert.equal(result.dependencies.a, '2.0.0');
    assert.equal(result.scripts.build, 'unchanged');
    assert.equal(installed, true);
    if (staging) await assert.rejects(access(staging));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('npm manifest responses support strings, objects and singleton wrappers', () => {
  assert.deepEqual(normalizeManifest('5.0.3', '@emailjs/browser@latest'), { version: '5.0.3' });
  assert.deepEqual(normalizeManifest(['5.0.3'], '@emailjs/browser@latest'), { version: '5.0.3' });
  const manifest = { version: '8.75.0', peerDependencies: { typescript: '>=4.8.4 <6.1.0' } };
  assert.deepEqual(normalizeManifest(manifest, 'typescript-eslint@latest'), manifest);
  assert.deepEqual(normalizeManifest([manifest], 'typescript-eslint@latest'), manifest);
});
test('malformed or ambiguous npm manifest responses fail before installation', () => {
  for (const value of [undefined, null, {}, [], ['1.0.0', '2.0.0'], { error: 'registry failed' }]) {
    assert.throws(() => normalizeManifest(value, 'a@latest'), /Invalid npm manifest response/);
  }
});
test('real-world scalar EmailJS response and object peer metadata work together through the CLI adapter', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-update-'));
  try {
    await writeFile(join(directory, 'package.json'), JSON.stringify({
      dependencies: { '@emailjs/browser': '^4.4.1' },
      devDependencies: { typescript: '~5.7.2', 'typescript-eslint': '^8.24.1' },
    }));
    await writeFile(join(directory, 'package-lock.json'), '{}');
    let installed = false;
    await updateStable({ directory, log: () => {}, run: async (_command, args, options) => {
      if (args[0] === 'install') { await fixtureLock(options.cwd); return { stdout: '' }; }
      if (args[0] === 'ci') { installed = true; return { stdout: '' }; }
      assert.equal(args[0], 'view');
      const spec = args[1];
      let value;
      if (args.includes('version')) {
        assert.equal(spec, 'typescript@>=4.8.4 <6.1.0');
        value = ['5.9.3', '6.0.3'];
      } else {
        assert.ok(!args.includes('peerDependencies'), 'metadata must be queried as a complete manifest');
        const responses = {
          '@emailjs/browser@latest': '5.0.3',
          'typescript@latest': { version: '7.0.2' },
          'typescript-eslint@latest': { version: '8.75.0', peerDependencies: { typescript: '>=4.8.4 <6.1.0' } },
          'typescript@6.0.3': { version: '6.0.3' },
        };
        value = responses[spec];
        assert.notEqual(value, undefined, `Unexpected query: ${spec}`);
      }
      return { stdout: JSON.stringify(value) };
    } });
    const result = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
    assert.equal(result.dependencies['@emailjs/browser'], '5.0.3');
    assert.equal(result.devDependencies.typescript, '6.0.3');
    assert.equal(installed, true);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('staged lockfile must agree with the selected direct dependencies', () => {
  const manifest = { dependencies: { eslint: '10.17.0', '@eslint/js': '10.0.1' } };
  assert.doesNotThrow(() => validateStagedLock(manifest, { lockfileVersion: 3, packages: { '': manifest } }));
  assert.throws(() => validateStagedLock(manifest, {}), /valid lockfile/);
  assert.throws(() => validateStagedLock(manifest, { lockfileVersion: 3, packages: { '': { dependencies: { eslint: '9.36.0' } } } }), /does not match/);
});
