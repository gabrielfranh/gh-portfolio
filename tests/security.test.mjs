import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { validateContact, CONTACT_LIMITS } from '../src/lib/contact.ts';
import { parseRepositories } from '../src/lib/repositories.ts';

const valid = { name: 'Gabriel', email: 'person@example.com', message: 'A valid contact message.' };
const repo = { id: 1, name: 'portfolio', description: null, language: 'TypeScript', html_url: 'https://github.com/gabrielfranh/portfolio' };

test('valid contact, including whitespace, produces no errors', () => {
  assert.deepEqual(validateContact(valid), { name: '', email: '', message: '' });
  assert.deepEqual(validateContact({ ...valid, email: ' person@example.com ' }), { name: '', email: '', message: '' });
});
for (const field of ['name', 'email', 'message']) {
  for (const value of ['', '   ', '\n\t']) test(`${field}: rejects empty input ${JSON.stringify(value)}`, () => {
    assert.equal(validateContact({ ...valid, [field]: value })[field], `${field}Empty`);
  });
}
for (const email of ['x', 'a@b', 'a@b.', 'a b@example.com', 'a@example.com\r\nBcc: other@example.com', 'a'.repeat(255) + '@example.com']) {
  test(`rejects invalid email ${JSON.stringify(email.slice(0, 40))}`, () => assert.equal(validateContact({ ...valid, email }).email, 'emailInvalid'));
}
test('name limit is enforced independently of HTML maxLength', () => {
  assert.equal(validateContact({ ...valid, name: 'a'.repeat(CONTACT_LIMITS.name) }).name, '');
  assert.equal(validateContact({ ...valid, name: 'a'.repeat(CONTACT_LIMITS.name + 1) }).name, 'nameLong');
});
test('message minimum and maximum boundaries', () => {
  for (const [length, expected] of [[9, 'messageShort'], [10, ''], [5000, ''], [5001, 'messageLong']]) {
    assert.equal(validateContact({ ...valid, message: 'a'.repeat(length) }).message, expected);
  }
});
test('accepts GitHub repository data, nullable fields and an empty list', () => {
  assert.deepEqual(parseRepositories([repo]), [repo]);
  assert.deepEqual(parseRepositories([]), []);
});
for (const data of [null, {}, 'error', 123]) test(`rejects malformed API envelope ${JSON.stringify(data)}`, () => assert.throws(() => parseRepositories(data)));
for (const html_url of ['javascript:alert(1)', 'data:text/html,test', 'http://github.com/gabrielfranh/a', 'https://evil.test/gabrielfranh/a', 'https://github.com.evil.test/gabrielfranh/a', 'https://github.com@evil.test/gabrielfranh/a', 'https://user:pass@github.com/gabrielfranh/a', 'https://github.com/another/a', 'https://github.com/gabrielfranh/a?redirect=evil', 'https://github.com/gabrielfranh/a#x']) {
  test(`rejects unsafe repository URL ${html_url}`, () => assert.deepEqual(parseRepositories([{ ...repo, html_url }]), []));
}
test('rejects malformed and duplicate repositories without crashing', () => {
  assert.deepEqual(parseRepositories([null, {}, { ...repo, id: '1' }, { ...repo, language: {} }, repo, repo]), [repo]);
});
test('translations have identical keys and contain every validation message', async () => {
  const en = JSON.parse(await readFile('public/locales/en.json', 'utf8'));
  const pt = JSON.parse(await readFile('public/locales/pt.json', 'utf8'));
  const keys = (obj, prefix = '') => Object.entries(obj).flatMap(([key, value]) => typeof value === 'object' ? keys(value, `${prefix}${key}.`) : `${prefix}${key}`).sort();
  assert.deepEqual(keys(en), keys(pt));
  for (const lang of [en, pt]) for (const key of ['nameEmpty', 'nameLong', 'emailEmpty', 'emailInvalid', 'messageEmpty', 'messageShort', 'messageLong']) assert.ok(lang.contact.errors[key]);
});
test('public files contain no private documents, environment files, source maps or key material', async () => {
  for (const file of await readdir('public', { recursive: true })) {
    assert.doesNotMatch(file, /\.(pdf|pem|key|p12|pfx|map)$/i);
    assert.doesNotMatch(file, /(^|\/)\.env/);
  }
});
test('external executable icon kit is removed; SVG sprite is local and licensed', async () => {
  const html = await readFile('index.html', 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=["']https?:/i);
  const sprite = await readFile('public/icons/sprite.svg', 'utf8');
  assert.doesNotMatch(sprite, /<script|onload=|https?:\/\/(?!www.w3.org)/);
  assert.match(sprite, /id="github"/);
  assert.match(await readFile('public/icons/LICENSE.txt', 'utf8'), /Font Awesome/);
});
test('every requested icon is included in the local sprite', async () => {
  const sprite = await readFile('public/icons/sprite.svg', 'utf8');
  const components = await readdir('src/components', { recursive: true });
  const modifiers = ['solid', 'brands', 'regular', 'spin'];
  for (const file of components.filter(file => file.endsWith('.tsx'))) {
    const source = await readFile(`src/components/${file}`, 'utf8');
    for (const [, name] of source.matchAll(/\bfa-([a-z-]+)/g)) {
      if (!modifiers.includes(name)) assert.ok(sprite.includes(`id="${name}"`), `Missing icon ${name}`);
    }
  }
});
test('generated hosting headers match their source policy', async () => {
  const headers = JSON.parse(await readFile('security/headers.json', 'utf8'));
  const generated = await readFile('public/_headers', 'utf8');
  for (const [name, value] of Object.entries(headers)) assert.ok(generated.includes(`${name}: ${value}`));
});
