import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolveStable } from './resolve-stable.mjs';

const details = (error) => error.stderr || error.stdout || error.message;

// npm can unwrap a single selected field to a string, or wrap a single result.
export function normalizeManifest(value, spec) {
  if (Array.isArray(value) && value.length === 1) value = value[0];
  if (typeof value === 'string') return { version: value };
  if (value && typeof value === 'object' && !Array.isArray(value) && typeof value.version === 'string') return value;
  throw new Error(`Invalid npm manifest response for ${spec}`);
}

export async function updateStable({ directory = process.cwd(), run = promisify(execFile), log = console.log } = {}) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const packagePath = join(directory, 'package.json');
  const lockPath = join(directory, 'package-lock.json');
  const before = await readFile(packagePath, 'utf8');
  const lock = await readFile(lockPath, 'utf8');
  const manifest = JSON.parse(before);
  const view = async (spec, fields) => {
    const { stdout } = await run(npm, ['view', spec, ...fields, '--json', '--fetch-retries=0', '--fetch-timeout=10000'], { cwd: directory, timeout: 20000 });
    return JSON.parse(stdout);
  };
  try {
    const names = [...new Set([...Object.keys(manifest.dependencies || {}), ...Object.keys(manifest.devDependencies || {})])];
    const resolved = await resolveStable(names,
      async (name, version) => {
        const spec = `${name}@${version}`;
        // Read the whole manifest: omitted peerDependencies must not change the result shape.
        return normalizeManifest(await view(spec, []), spec);
      },
      (name, range) => view(`${name}@${range}`, ['version']));
    for (const group of ['dependencies', 'devDependencies']) {
      for (const name of Object.keys(manifest[group] || {})) {
        const result = resolved[name];
        manifest[group][name] = result.version;
        log(`${name}: ${result.version}`);
        if (result.version !== result.latest) {
          log(`  Latest ${result.latest} cannot be selected with the current peer constraints: ${result.requiredBy.join('; ')}`);
        }
      }
    }
  } catch (error) {
    throw new Error(`Stable version resolution failed. Manifests were not modified.\n${details(error)}`, { cause: error });
  }
  const staging = await mkdtemp(join(tmpdir(), 'portfolio-dependencies-'));
  let stagedLock;
  const serializedManifest = JSON.stringify(manifest, null, 2) + '\n';
  const flags = ['--strict-peer-deps', '--ignore-scripts', '--no-audit', '--no-fund', '--fetch-retries=0', '--fetch-timeout=10000'];
  try {
    await writeFile(join(staging, 'package.json'), serializedManifest);
    log('Resolving a clean dependency tree without the old lockfile or node_modules...');
    await run(npm, ['install', '--package-lock-only', ...flags], { cwd: staging, timeout: 300000 });
    stagedLock = await readFile(join(staging, 'package-lock.json'), 'utf8');
    validateStagedLock(manifest, JSON.parse(stagedLock));
  } catch (error) {
    throw new Error(`Clean dependency resolution failed. Manifests were not modified.\n${details(error)}`, { cause: error });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  try {
    await writeFile(packagePath, serializedManifest);
    await writeFile(lockPath, stagedLock);
    log('Installing the validated lockfile with npm ci...');
    await run(npm, ['ci', ...flags], { cwd: directory, timeout: 300000 });
  } catch (error) {
    await writeFile(packagePath, before);
    await writeFile(lockPath, lock);
    throw new Error(`Installation failed; package.json and package-lock.json restored. node_modules may need npm ci.\n${details(error)}`, { cause: error });
  }
  log('Compatible stable versions installed. Run npm run validate and npm run test:browser before publishing.');
}

export function validateStagedLock(manifest, lock) {
  const root = lock?.packages?.[''];
  if (!root || !Number.isInteger(lock.lockfileVersion) || lock.lockfileVersion < 2) {
    throw new Error('npm did not produce a valid lockfile');
  }
  const entries = (value) => JSON.stringify(Object.entries(value || {}).sort(([a], [b]) => a.localeCompare(b)));
  for (const group of ['dependencies', 'devDependencies']) {
    if (entries(root[group]) !== entries(manifest[group])) throw new Error(`Staged lockfile does not match ${group}`);
  }
}
