/* Local browser regression check. Needs Node 22+ and Chrome.
   Run: node tools/browser-check.cjs
   Set CHROME_PATH if Chrome is installed elsewhere. Uses an isolated temporary profile. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fun-planet-check-'));
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.webmanifest': 'application/manifest+json',
  '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (error, bytes) => {
    res.writeHead(error ? 404 : 200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(error ? 'Missing file' : bytes);
  });
});
let chrome, socket;
async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  chrome = spawn(chromePath, ['--headless', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true });
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(Error('Chrome debugging endpoint timed out')), 15000);
    chrome.once('error', error => { clearTimeout(timer); reject(error); });
    chrome.stderr.on('data', bytes => {
      output += bytes;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let nextId = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const result = JSON.parse(event.data), request = pending.get(result.id);
    if (!request) return;
    pending.delete(result.id); clearTimeout(request.timer);
    if (result.error) request.reject(Error(result.error.message));
    else request.resolve(result.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await send('Target.createTarget', { url: origin });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text + ': ' + result.exceptionDetails.exception?.description);
    return result.result.value;
  };
  const ready = async () => {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await evaluate("document.readyState === 'complete' && typeof WORLDS === 'object'")) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Game did not load');
  };
  await ready();
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(`(() => {
    S.sound = false; S.calm = true; S.autoNext = false; save();
    const original = renderQuestion;
    renderQuestion = (question, ...args) => { window.testQuestion = question; return original(question, ...args); };
    const check = (value, message) => { if (!value) throw Error(message); };
    const routes = [['ar', 'الحرف الأول'], ['en', 'Letter Sound Safari'], ['math', 'Tens & Ones']];
    for (const [world, title] of routes) {
      worldMenu(world);
      const tile = [...document.querySelectorAll('.mode')].find(button => button.querySelector('.mode-t').textContent === title);
      check(tile, 'Missing mode ' + title); tile.click();
      let rounds = 0;
      while (document.querySelector('#qc')) {
        check(++rounds <= 10, 'Quiz failed to finish');
        const q = window.testQuestion;
        if (q.type === 'mc') document.querySelector('#ansArea [data-k="' + q.answer + '"]').click();
        else if (q.type === 'num') {
          for (const digit of String(q.numAns)) document.querySelector('[data-d="' + digit + '"]').click();
          document.querySelector('[data-d="ok"]').click();
        } else throw Error('Unexpected question type');
        check(document.querySelector('#nextQ'), 'Next button missing');
        document.querySelector('#nextQ').click();
      }
      check(document.querySelector('.score').textContent === '10 / 10', 'Wrong result');
      const card = document.querySelector('#practice-card'), replay = document.querySelector('#again');
      check(card && card.tagName === 'SECTION', 'Family task is hidden');
      check(card.compareDocumentPosition(replay) & Node.DOCUMENT_POSITION_FOLLOWING, 'Task follows replay');
      replay.click(); check(document.querySelector('#qc'), 'Replay failed'); BACK();
    }
    check(Object.keys(S.stats).length === 3, 'Missing saved round');
    check(document.documentElement.scrollWidth <= innerWidth, 'Page overflows phone viewport');
    return true;
  })()`);
  console.log('PASS: three pilot menu routes, answers, Next, scores, visible family tasks, replay and progress.');
  await evaluate('navigator.serviceWorker.ready.then(() => true)');
  await call('Page.reload');
  await ready();
  assert.equal(await evaluate('Object.keys(S.stats).length'), 3);
  assert.equal(await evaluate('!!navigator.serviceWorker.controller'), true);
  await call('Network.enable');
  await call('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await call('Page.reload');
  await ready();
  assert.equal(await evaluate('Object.keys(S.stats).length'), 3);
  assert.equal(await evaluate("fetch('printables/Grade1_English_Read_Say_Write.pdf').then(r => r.ok)"), true);
  console.log('PASS: saved progress survives reload; game and Grade 1 PDF reopen offline.');
  await call('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await evaluate("localStorage.setItem(SAVE, JSON.stringify({name:'Lina', stars:5, stickers:null, best:null}))");
  await call('Page.reload');
  await ready();
  assert.equal(await evaluate("S.name === 'Lina' && S.stars === 5 && Array.isArray(S.stickers)"), true);
  assert.equal(await evaluate("Object.keys(localStorage).some(key => key.startsWith(SAVE + '_recovery_'))"), true);
  console.log('PASS: malformed save recovers while preserving valid fields and the original data.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (socket) socket.close();
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill();
    await exited;
  }
  server.close();
  // This path was created by mkdtemp above and is always inside the OS temp directory.
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
