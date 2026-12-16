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
  const fixtures = Array.from({ length: 6 }, (_, n) => ({ id: n + 1, name: n === 5 ? 'distributed-order-processing-service-with-long-repository-name' : `project-${n}`, html_url: `https://github.com/gabrielfranh/project-${n}`, description: n === 0 ? '<img src=x onerror=alert(1)>' : 'A project', language: n % 2 ? 'C#' : 'TypeScript' }));
  await page('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.clear(); localStorage.setItem('i18nextLng', 'en');
    window.testCaptchaResets = 0;
    window.grecaptcha = {
      render(target, options) { target.textContent = 'Mock CAPTCHA'; target.style.width = options.size === 'compact' ? '164px' : '304px'; target.style.height = options.size === 'compact' ? '144px' : '78px'; window.testCaptcha = options; return 0; },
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
  await check('language filter and accessible project grid', async () => {
    await evaluate(`[...document.querySelectorAll('.lang-filter-btn')].find(el=>el.textContent.includes('TypeScript')).click()`);
    await until(`document.querySelectorAll('.project-card').length === 3`);
    await evaluate(`document.querySelector('.lang-filter-btn').click()`);
    await until(`document.querySelectorAll('.project-card').length === 6`);
    assert.equal(await evaluate(`document.querySelector('.lang-filter-btn').getAttribute('aria-pressed')`), 'true');
  });
  await check('keyboard navigation and architecture controls', async () => {
    await page('Page.navigate', { url: server.url });
    await until(`document.querySelectorAll('.project-card').length === 6`);
    await page('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await page('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.equal(await evaluate(`document.activeElement.className`), 'skip-link');
    await page('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
    await page('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.equal(await evaluate(`document.activeElement.id`), 'main-content');
    await evaluate(`document.querySelector('.architecture-node').focus()`);
    await page('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
    await page('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await until(`document.querySelector('.architecture-node').getAttribute('aria-pressed') === 'true'`);
    assert.equal(await evaluate(`document.querySelectorAll('h1').length`), 1);
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= window.innerWidth`), true);
  });
  await check('PT/EN switching translates every workflow stage and skill category', async () => {
    const switchLanguage = async (language, heading) => {
      await evaluate(`[...document.querySelectorAll('.sidebar-lang-btn')].find(el=>el.textContent.trim()===${JSON.stringify(language)}).click()`);
      await until(`document.querySelector('#contact h2').textContent === ${JSON.stringify(heading)}`);
    };
    const checkStages = async language => {
      const locale = await (await fetch(server.url + `/locales/${language}.json`)).json();
      for (const [index, key] of ['application','data','infrastructure','delivery'].entries()) {
        await evaluate(`document.querySelectorAll('.architecture-node')[${index}].click()`);
        await until(`document.querySelector('.architecture-detail p').textContent === ${JSON.stringify(locale.design.layers[key].description)}`);
        assert.equal(await evaluate(`document.querySelectorAll('.architecture-node strong')[${index}].textContent`), locale.design.layers[key].title);
      }
      assert.equal(await evaluate(`document.querySelector('.architecture-detail .eyebrow').textContent`), locale.design.detail);
      assert.equal(await evaluate(`document.querySelector('.panel-top').textContent.includes(${JSON.stringify(locale.design.overview)})`), true);
      assert.equal(await evaluate(`document.querySelector('#hero-title span').textContent`), locale.design.headlineAccent);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.skill-group-title')].map(el=>el.textContent)`), Object.values(locale.skills.categories));
      assert.equal(await evaluate(`document.documentElement.lang`), language);
      assert.equal(await evaluate(`document.querySelectorAll('.architecture-node[aria-pressed="true"]').length`), 1);
    };
    await switchLanguage('PT', 'Contato');
    await checkStages('pt');
    await switchLanguage('EN', 'Contact');
    await checkStages('en');
  });
  const fill = values => evaluate(`(() => { for (const [id,value] of Object.entries(${JSON.stringify(values)})) { const el=document.getElementById(id); Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,value); el.dispatchEvent(new Event('input',{bubbles:true})); } })()`);
  const submit = () => evaluate(`document.querySelector('.compose-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))`);
  await check('invalid form does not send email', async () => {
    await submit(); await until(`document.querySelectorAll('.form-error[id]').length === 3`);
    assert.equal(await evaluate('window.testEmailCalls'), 0);
  });
  await check('visible validation errors follow PT/EN switching', async () => {
    for (const [language,index] of [['pt',1],['en',0]]) {
      const locale=await (await fetch(server.url+`/locales/${language}.json`)).json();
      await evaluate(`document.querySelectorAll('.sidebar-lang-btn')[${index}].click()`);
      await until(`document.getElementById('user_name-error').textContent.includes(${JSON.stringify(locale.contact.errors.nameEmpty)})`);
      for(const [id,key] of [['user_email-error','emailEmpty'],['message-error','messageEmpty']]) {
        assert.equal(await evaluate(`document.getElementById('${id}').textContent.trim()`),locale.contact.errors[key]);
      }
    }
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
    await page('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await evaluate(`window.scrollTo({top:0,behavior:'instant'})`);
    const { data } = await page('Page.captureScreenshot', { captureBeyondViewport: true });
    await writeFile('test-results/desktop.png', Buffer.from(data, 'base64'));
  });
  await check('mobile layout and navigation drawer', async () => {
    await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate(`document.getElementById('menu-toggle').click()`);
    await until(`document.querySelector('.header-nav.is-open')`);
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= window.innerWidth`), true);
    await page('Input.dispatchKeyEvent', {type:'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27});
    await until(`document.getElementById('menu-toggle').getAttribute('aria-expanded') === 'false'`);
    const { data } = await page('Page.captureScreenshot', { captureBeyondViewport: true });
    await writeFile('test-results/mobile.png', Buffer.from(data, 'base64'));
  });
  const responsiveReport = [];
  const sizes = [[320,568],[360,800],[375,812],[390,844],[414,896],[600,960],[640,900],[768,1024],[800,1000],[801,1000],[900,1000],[901,1000],[1000,900],[1001,900],[1024,768],[1280,800],[1440,900],[1920,1080],[2560,1440],[844,390],[390,360]];
  await page('Emulation.setEmulatedMedia', { features: [{name:'prefers-reduced-motion',value:'reduce'}] });
  await page('Page.navigate', {url:server.url});
  await until(`document.querySelectorAll('.project-card').length === 6`);
  await evaluate(`document.fonts.ready`);
  await mkdir('test-results/responsive', {recursive:true});
  for (const language of ['pt','en']) {
    await evaluate(`document.querySelectorAll('.sidebar-lang-btn')[${language === 'pt' ? 1 : 0}].click()`);
    await until(`document.documentElement.lang === '${language}'`);
    for (const [width,height] of sizes) {
      await page('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:width<=600});
      await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
      const layout = await evaluate(`(() => {
        const problems=[];
        if(document.documentElement.scrollWidth>innerWidth) problems.push('Page overflow '+document.documentElement.scrollWidth+'/'+innerWidth);
        for(const el of document.querySelectorAll('main *,header *,footer *')) {
          if(!(el instanceof HTMLElement)||!el.getClientRects().length) continue;
          const rect=el.getBoundingClientRect();
          if(rect.width===0 || rect.height===0) continue;
          if(rect.left < -1 || rect.right > innerWidth+1) problems.push('Outside viewport: '+el.tagName+'.'+el.className+' '+Math.round(rect.left)+'..'+Math.round(rect.right));
          if(el.clientWidth>0 && el.scrollWidth > el.clientWidth+2) problems.push('Content clipped: '+el.tagName+'.'+el.className+' '+el.scrollWidth+'/'+el.clientWidth);
        }
        const sectionIds=[...document.querySelectorAll('main>section')].map(el=>el.id);
        if(sectionIds.join(',')!=='home,about,projects,skills,contact') problems.push('Section order');
        for(const el of document.querySelectorAll('main>section:not(#home)')) {
          const style=getComputedStyle(el);
          if(style.paddingTop!=='40px'||style.paddingBottom!=='40px') problems.push('Section spacing '+el.id);
        }
        return [...new Set(problems)];
      })()`);
      if(width<=800) {
        await evaluate(`document.getElementById('menu-toggle').click()`);
        assert.equal(await evaluate(`document.getElementById('menu-toggle').getAttribute('aria-expanded')`),'true');
        assert.equal(await evaluate(`document.querySelector('.header-nav').getBoundingClientRect().right<=innerWidth`),true);
        await evaluate(`document.querySelector('.header-nav a').click()`);
        assert.equal(await evaluate(`document.getElementById('menu-toggle').getAttribute('aria-expanded')`),'false');
      }
      responsiveReport.push({language,width,height,problems:layout});
      console.log(layout.length ? 'FAIL' : 'PASS', 'responsive',language,width+'x'+height,layout.join('; '));
      if(language==='pt' && [320,801,1440].includes(width)) {
        await evaluate(`(async()=>{for(const image of document.querySelectorAll('img')){image.loading='eager';}await Promise.all([...document.images].map(image=>image.decode().catch(()=>{})));window.scrollTo({top:0,behavior:'instant'});})()`);
        const {data}=await page('Page.captureScreenshot',{captureBeyondViewport:true});
        await writeFile('test-results/responsive/'+language+'-'+width+'.png',Buffer.from(data,'base64'));
      }
    }
  }
  await check('touch controls, short viewport, large-text inputs and reduced motion', async () => {
    await page('Emulation.setDeviceMetricsOverride', {width:390,height:360,deviceScaleFactor:2,mobile:true});
    await page('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:1});
    const tap = async selector => {
      const point = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'center',behavior:'instant'}); const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
      await page('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await page('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    };
    await tap('#menu-toggle');
    await until(`document.getElementById('menu-toggle').getAttribute('aria-expanded') === 'true'`);
    await tap('.header-nav a');
    await until(`document.getElementById('menu-toggle').getAttribute('aria-expanded') === 'false'`);
    await tap('.architecture-node:last-child');
    await until(`document.querySelector('.architecture-node:last-child').getAttribute('aria-pressed') === 'true'`);
    await tap('.lang-filter-btn:last-child');
    await until(`document.querySelectorAll('.project-card').length === 3`);
    await tap('.lang-filter-btn');
    await until(`document.querySelectorAll('.project-card').length === 6`);
    assert.equal(await evaluate(`getComputedStyle(document.documentElement).scrollBehavior`),'auto');
    assert.equal(await evaluate(`[...document.querySelectorAll('.form-input')].every(el=>parseFloat(getComputedStyle(el).fontSize)>=16)`),true);
    assert.equal(await evaluate(`[...document.querySelectorAll('.sidebar-lang-btn,.menu-toggle,.lang-filter-btn')].every(el=>{const r=el.getBoundingClientRect();return r.width>=44 && r.height>=44})`),true);
    await tap('#user_email');
    assert.equal(await evaluate(`document.activeElement.id`),'user_email');
    assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);
  });
  await writeFile('test-results/responsive/report.json', JSON.stringify(responsiveReport,null,2));
  assert.deepEqual(responsiveReport.filter(result=>result.problems.length), [], 'Responsive layout problems');
  results.push(`${responsiveReport.length} responsive viewport/language combinations`);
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
