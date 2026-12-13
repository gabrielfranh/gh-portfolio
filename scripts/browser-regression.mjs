// Real Chromium regression, using Node's built-in WebSocket and DevTools protocol.
// All GitHub and EmailJS responses are fixtures; this suite never sends email.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './test-server.mjs';

const server = await startServer();
const profile = await mkdtemp(join(tmpdir(), 'portfolio-browser-'));
const chrome = spawn(process.env.CHROME_BIN || 'chromium', ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
const results = [];
try {
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(Error('Chromium startup timeout')), 15000);
    chrome.once('error', reject);
    chrome.stderr.on('data', chunk => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  const errors = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (!message.id) return;
    const callback = pending.get(message.id);
    if (!callback) return;
    pending.delete(message.id);
    clearTimeout(callback.timer);
    if (message.error) callback.reject(Error(message.error.message)); else callback.resolve(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(`DevTools timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await page('Page.enable');
  await page('Runtime.enable');
  const evaluate = async expression => {
    const value = await page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (value.exceptionDetails) throw Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text);
    return value.result.value;
  };
  const until = expression => evaluate(`(async () => { const end = Date.now() + 10000; while (Date.now() < end) { if (${expression}) return true; await new Promise(r => setTimeout(r, 50)); } throw Error('Condition timeout'); })()`);
  const check = async (name, action) => { await action(); results.push(name); console.log(`PASS ${name}`); };
  const fixtures = Array.from({ length: 6 }, (_, n) => ({ id: n + 1, name: `project-${n}`, html_url: `https://github.com/gabrielfranh/project-${n}`, description: n === 0 ? '<img src=x onerror=alert(1)>' : 'A project', language: n % 2 ? 'C#' : 'TypeScript' }));
  await page('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.clear(); localStorage.setItem('i18nextLng', 'en');
    window.testCaptchaResets = 0;
    window.grecaptcha = {
      render(target, options) { target.textContent = 'Mock CAPTCHA'; window.testCaptcha = options; return 0; },
      reset() { window.testCaptchaResets++; }
    };
    window.testEmailCalls = 0; window.testEmailFailure = false; window.testRepoFailure = false;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, options) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith('https://api.github.com/')) return new Response(JSON.stringify(window.testRepoFailure ? {message:'Rate limit'} : ${JSON.stringify(fixtures)}), {status:window.testRepoFailure ? 403 : 200, headers:{'Content-Type':'application/json'}});
      if (url.startsWith('https://api.emailjs.com/')) { window.testEmailCalls++; window.testEmailPayload = JSON.parse(options.body); await new Promise(r=>setTimeout(r,100)); return new Response(window.testEmailFailure ? 'Unavailable' : 'OK', {status:window.testEmailFailure ? 500 : 200}); }
      return originalFetch(input, options);
    };` });
  await page('Page.navigate', { url: server.url });
  await until(`document.querySelectorAll('.project-card').length === 6 && document.querySelector('.home-links')`);
  await check('desktop sections, local icons and absence of CV links', async () => {
    assert.equal(await evaluate(`['home','about','skills','projects','contact'].every(id=>!!document.getElementById(id))`), true);
    assert.equal(await evaluate(`document.querySelectorAll('a[download], a[href$=".pdf"]').length`), 0);
    assert.equal(await evaluate(`[...document.querySelectorAll('svg.icon use')].every(el=>el.getAttribute('href').startsWith('/icons/sprite.svg#'))`), true);
  });
  await check('repository descriptions are rendered as text', async () => {
    assert.equal(await evaluate(`document.querySelector('.project-description').textContent.includes('<img')`), true);
    assert.equal(await evaluate(`document.querySelectorAll('.project-description img').length`), 0);
  });
  await check('language filter and carousel navigation', async () => {
    await evaluate(`[...document.querySelectorAll('.lang-filter-btn')].find(el=>el.textContent.includes('TypeScript')).click()`);
    await until(`document.querySelectorAll('.project-card').length === 3`);
    await evaluate(`document.querySelector('.lang-filter-btn').click()`);
    await until(`document.querySelectorAll('.project-card').length === 6`);
    await evaluate(`document.querySelector('.swiper-button-next').click()`);
    await until(`document.querySelector('.projects-swiper').swiper.activeIndex > 0`);
  });
  await check('PT/EN language switching', async () => {
    await evaluate(`[...document.querySelectorAll('.sidebar-lang-btn')].find(el=>el.textContent.trim()==='PT').click()`);
    await until(`document.querySelector('#contact h2').textContent === 'Contato'`);
    await evaluate(`[...document.querySelectorAll('.sidebar-lang-btn')].find(el=>el.textContent.trim()==='EN').click()`);
    await until(`document.querySelector('#contact h2').textContent === 'Contact'`);
  });
  const fill = values => evaluate(`(() => { for (const [id,value] of Object.entries(${JSON.stringify(values)})) { const el=document.getElementById(id); Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,value); el.dispatchEvent(new Event('input',{bubbles:true})); } })()`);
  const submit = () => evaluate(`document.querySelector('.compose-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))`);
  await check('invalid form does not send email', async () => {
    await submit(); await until(`document.querySelectorAll('.form-error[id]').length === 3`);
    assert.equal(await evaluate('window.testEmailCalls'), 0);
  });
  await fill({ user_name: 'Regression test', user_email: 'test@example.com', message: 'This is a mocked message.' });
  await check('honeypot blocks automated submissions', async () => {
    await fill({ website: 'spam.example' }); await submit();
    assert.equal(await evaluate('window.testEmailCalls'), 0);
    await fill({ website: '' });
  });
  await check('missing or expired CAPTCHA prevents email', async () => {
    await submit();
    assert.equal(await evaluate('window.testEmailCalls'), 0);
    await evaluate(`window.testCaptcha.callback('expired-mock-token'); window.testCaptcha['expired-callback']()`);
    await submit();
    assert.equal(await evaluate('window.testEmailCalls'), 0);
  });
  await check('CAPTCHA error is visible and retry renders a new widget', async () => {
    await evaluate(`window.testCaptcha['error-callback']()`);
    await until(`document.querySelector('.captcha-retry')`);
    await evaluate(`document.querySelector('.captcha-retry').click()`);
    await until(`!document.querySelector('.captcha-retry')`);
    await evaluate(`window.testCaptcha.callback('valid-mock-token')`);
  });
  await check('successful send, duplicate protection and reset', async () => {
    await submit(); await submit(); await until(`document.querySelector('.toast-success')`);
    assert.equal(await evaluate('window.testEmailCalls'), 1);
    assert.equal(await evaluate(`window.testEmailPayload.template_params['g-recaptcha-response']`), 'valid-mock-token');
    assert.ok(await evaluate('window.testCaptchaResets') > 0);
    assert.equal(await evaluate(`document.getElementById('message').value`), '');
  });
  await check('send failure is visible and preserves the message', async () => {
    await evaluate(`localStorage.clear(); window.testEmailFailure = true; window.testCaptcha.callback('failure-mock-token')`);
    await fill({ user_name: 'Regression test', user_email: 'test@example.com', message: 'Retain this message on failure.' });
    await submit(); await until(`document.querySelector('[role="alert"]')`);
    assert.equal(await evaluate(`document.getElementById('message').value`), 'Retain this message on failure.');
    assert.equal(await evaluate(`document.querySelector('.btn-send').disabled`), false);
  });
  await mkdir('test-results', { recursive: true });
  await check('desktop screenshot', async () => {
    const { data } = await page('Page.captureScreenshot', { captureBeyondViewport: true });
    await writeFile('test-results/desktop.png', Buffer.from(data, 'base64'));
  });
  await check('mobile layout and navigation drawer', async () => {
    await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate(`document.querySelector('button[aria-label="More"]').click()`);
    await until(`document.querySelector('.mobile-nav-drawer')`);
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= window.innerWidth`), true);
    const { data } = await page('Page.captureScreenshot', { captureBeyondViewport: true });
    await writeFile('test-results/mobile.png', Buffer.from(data, 'base64'));
  });
  await check('removed documents and private files return 404', async () => {
    for (const path of ['/documents/EN_Gabriel_Habermann.pdf', '/documents/PT_Gabriel_Habermann.pdf', '/.env', '/.git/config']) assert.equal((await fetch(server.url + path)).status, 404);
  });
  await check('security headers are present on test server', async () => {
    const response = await fetch(server.url);
    assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  });
  assert.deepEqual(errors, [], 'Unexpected browser exceptions');
  console.log(`${results.length} browser scenarios passed. External services were mocked.`);
} finally {
  socket?.close(); chrome.kill(); await server.close(); await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
