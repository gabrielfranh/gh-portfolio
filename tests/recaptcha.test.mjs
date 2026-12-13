import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecaptchaLoader, RECAPTCHA_SITE_KEY, RECAPTCHA_SCRIPT_URL } from '../src/lib/recaptcha.ts';

const api = { render() { return 0; }, reset() {} };
function environment() {
  const scripts = [];
  const scope = {};
  const document = {
    createElement(tag) {
      assert.equal(tag, 'script');
      return { remove() { this.removed = true; } };
    },
    head: { append(script) { scripts.push(script); } },
  };
  return { scope, document, scripts };
}

test('uses the supplied public site key and HTTPS explicit-render script', () => {
  assert.equal(RECAPTCHA_SITE_KEY, '6LemT0YuAAAAAG21hTGUm4Sqhez7U5t93Wui7Nu2');
  assert.equal(new URL(RECAPTCHA_SCRIPT_URL).origin, 'https://www.google.com');
  assert.equal(new URL(RECAPTCHA_SCRIPT_URL).searchParams.get('render'), 'explicit');
});
test('existing ready API is reused without inserting a script', async () => {
  const env = environment(); env.scope.grecaptcha = api;
  assert.equal(await createRecaptchaLoader(env.scope, env.document)(), api);
  assert.equal(env.scripts.length, 0);
});
test('concurrent mounts share one script and resolve only after the Google callback', async () => {
  const env = environment();
  const load = createRecaptchaLoader(env.scope, env.document);
  const first = load(); const second = load();
  assert.equal(first, second);
  assert.equal(env.scripts.length, 1);
  assert.equal(env.scripts[0].src, RECAPTCHA_SCRIPT_URL);
  assert.equal(env.scripts[0].async, true);
  assert.equal(env.scripts[0].defer, true);
  env.scope.grecaptcha = api;
  env.scope.__portfolioRecaptchaLoaded();
  assert.equal(await first, api);
  assert.equal(env.scope.__portfolioRecaptchaLoaded, undefined);
});
test('network error rejects and permits a clean retry', async () => {
  const env = environment(); const load = createRecaptchaLoader(env.scope, env.document);
  const failure = assert.rejects(load(), /Unable to load/);
  env.scripts[0].onerror(); await failure;
  assert.equal(env.scripts[0].removed, true);
  const retry = load();
  assert.equal(env.scripts.length, 2);
  env.scope.grecaptcha = api; env.scope.__portfolioRecaptchaLoaded();
  assert.equal(await retry, api);
});
test('an obsolete error cannot clear a newer retry callback', async () => {
  const env = environment(); const load = createRecaptchaLoader(env.scope, env.document);
  const failure = assert.rejects(load()); env.scripts[0].onerror(); await failure;
  const retry = load(); const callback = env.scope.__portfolioRecaptchaLoaded;
  env.scripts[0].onerror();
  assert.equal(env.scope.__portfolioRecaptchaLoaded, callback);
  env.scope.grecaptcha = api; callback(); await retry;
});
test('callback without a usable API fails closed', async () => {
  const env = environment(); const load = createRecaptchaLoader(env.scope, env.document);
  const failure = assert.rejects(load());
  env.scope.__portfolioRecaptchaLoaded(); await failure;
  assert.equal(env.scripts[0].removed, true);
});
test('script load timeout rejects and cleans up', async () => {
  const env = environment(); const load = createRecaptchaLoader(env.scope, env.document, 5);
  await assert.rejects(load(), /Unable to load/);
  assert.equal(env.scripts[0].removed, true);
  assert.equal(env.scope.__portfolioRecaptchaLoaded, undefined);
});
