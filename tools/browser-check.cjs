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
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fun-planet-check-'));
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json',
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
    S.sound = false; S.calm = true; S.autoNext = false; S.stickers = [...STICKERS]; applyCalm(); save();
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
  const examCount = await evaluate('WORLDS.exam.modes.length');
  const screenshotDir = process.env.EXAM_SCREENSHOT_DIR;
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });
  for (let mode = 0; mode < examCount; mode++) {
    await evaluate(`(() => {
      streak = 0;
      home();
      document.querySelector('#start-exam').click();
      document.querySelector('.mode[data-j="${mode}"]').click();
      if (!document.querySelector('#qc')) throw Error('Exam route did not open');
      if (innerWidth !== 390) throw Error('Phone viewport expanded');
      if (document.querySelector('.exam-square') && getComputedStyle(document.querySelector('.exam-square')).display !== 'grid') throw Error('Exam stylesheet failed to load');
    })()`);
    if (screenshotDir) {
      const shot = await call('Page.captureScreenshot', { captureBeyondViewport: true });
      fs.writeFileSync(path.join(screenshotDir, 'exam-' + mode + '.png'), Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`(() => {
      const check = (value, message) => { if (!value) throw Error(message); };
      let rounds = 0;
      while (document.querySelector('#qc')) {
        const q = window.testQuestion;
        check(++rounds < 15, 'Exam round did not end');
        if (q.type === 'mc') document.querySelector('#ansArea [data-k="' + q.answer + '"]').click();
        else if (q.type === 'num') {
          for (const digit of String(q.numAns)) document.querySelector('[data-d="' + digit + '"]').click();
          document.querySelector('[data-d="ok"]').click();
        } else {
          // Empty input must stay on the current question and give feedback.
          if (q.kind !== 'dots') {
            document.querySelector('#exam-check').click();
            check(!document.querySelector('#nextQ'), 'Empty exam answer accepted');
          }
          if (q.kind === 'order' || q.kind === 'cards') {
            document.querySelector('[data-number="' + q.expected[0] + '"]').click();
            document.querySelector('[data-slot="0"]').click();
            check(!document.querySelector('[data-number="' + q.expected[0] + '"]').disabled, 'Cannot undo a number choice');
            for (const number of q.expected) document.querySelector('[data-number="' + number + '"]').click();
          } else if (q.kind === 'dots') {
            document.querySelector('[data-dot="1"]').click();
            document.querySelector('[data-dot="1"]').click();
            for (let dot = 1; dot <= q.expected[0]; dot++) document.querySelector('[data-dot="' + dot + '"]').click();
            document.querySelector('[data-exam-field="0"]').value = q.expected[1];
          } else {
            q.expected.forEach((answer, i) => { document.querySelector('[data-exam-field="' + i + '"]').value = answer; });
          }
          document.querySelector('#exam-check').click();
        }
        check(document.querySelector('#nextQ'), 'Exam correct answer rejected');
        check(document.documentElement.scrollWidth <= innerWidth, 'Exam overflows phone viewport');
        document.querySelector('#nextQ').click();
      }
      check(document.querySelector('.score').textContent === rounds + ' / ' + rounds, 'Exam result is wrong');
      document.querySelector('#again').click();
      check(document.querySelector('#qc'), 'Exam replay failed'); BACK();
    })()`);
  }
  // A zero is a real answer. Two wrong submissions reveal the correct answer and unlock Next.
  await evaluate(`(() => {
    const q = examDotBond(0); q.known = 10; q.expected = [0, 0];
    go(); main.innerHTML = '<div class="card" id="qc"></div>';
    renderQuestion(q, document.querySelector('#qc'), () => {});
    document.querySelector('[data-exam-field="0"]').value = '0';
    document.querySelector('#exam-check').click();
    if (!document.querySelector('#nextQ')) throw Error('Zero dots were rejected');
    go(); main.innerHTML = '<div class="card" id="qc"></div>';
    renderQuestion(examPegs(), document.querySelector('#qc'), () => {});
    document.querySelectorAll('[data-exam-field]').forEach(input => { input.value = '1'; });
    document.querySelector('#exam-check').click();
    if (document.querySelector('#nextQ')) throw Error('Wrong answer advanced too soon');
    document.querySelector('#exam-check').click();
    if (!document.querySelector('#nextQ') || !document.querySelector('#exam-check').disabled) throw Error('Wrong-answer recovery failed');
    home();
  })()`);
  console.log('PASS: all 12 exam modes, all response types, replay, zero answers, mistakes and phone layout.');
  await evaluate(`(() => {
    const check = (value, message) => { if (!value) throw Error(message); };
    document.querySelector('#start-exam').click();
    document.querySelector('#mock-menu').click();
    check(!document.querySelector('#mock-timed').checked, 'Timer should be off by default');
    for (const size of [30, 50]) {
      document.querySelector('[data-mock-length="' + size + '"]').click();
      check(document.querySelector('h1').textContent === 'Question 1 of ' + size, 'Mock exam length is wrong');
      document.querySelector('#mock-review').click();
      check(document.querySelectorAll('[data-mock-edit]').length === size, 'Review omitted questions');
      BACK();
    }
    document.querySelector('#mock-timed').click();
    let paper;
    const generate = makeMockPaper;
    makeMockPaper = (...args) => { paper = generate(...args); return paper; };
    document.querySelector('[data-mock-length="15"]').click();
    check(paper.length === 15 && document.querySelector('#mock-clock'), 'Quick exam/timer did not open');
    const write = (q, wrong = false) => {
      if (q.type === 'mc') document.querySelector('[data-mock-choice="' + (wrong ? 1 - q.answer : q.answer) + '"]').click();
      else if (q.type === 'num') document.querySelector('[data-exam-field="0"]').value = wrong ? q.numAns + 1 : q.numAns;
      else if (q.kind === 'order') {
        const values = wrong ? q.expected.slice().reverse() : q.expected;
        values.forEach(n => document.querySelector('[data-number="' + n + '"]').click());
      } else if (q.kind === 'dots') {
        for (let i = 1; i <= q.expected[0]; i++) document.querySelector('[data-dot="' + i + '"]').click();
        document.querySelector('[data-exam-field="0"]').value = wrong ? q.expected[1] + 1 : q.expected[1];
      } else q.expected.forEach((n, i) => {
        document.querySelector('[data-exam-field="' + i + '"]').value = wrong ? (n === q.max ? n - 1 : n + 1) : n;
      });
    };
    for (const [index, { question }] of paper.entries()) {
      if (index !== 1) write(question, index === 0 || index === 2);
      check(!document.querySelector('#reveal, #exam-check, #hintb, .right, .wrong'), 'Answer or hint leaked');
      check(document.documentElement.scrollWidth <= innerWidth, 'Mock exam overflows phone viewport');
      document.querySelector('#mock-next').click();
    }
    check(document.querySelector('[data-mock-edit="0"]').textContent.includes('✓'), 'Written answer not recorded');
    check(document.querySelector('[data-mock-edit="1"]').getAttribute('aria-label').endsWith('unanswered'), 'Skipped answer not editable');
    document.querySelector('[data-mock-edit="0"]').click();
    const first = paper[0].question;
    const previousField = document.querySelector('[data-exam-field]');
    const previousSelection = document.querySelector('[aria-pressed="true"]');
    const previousSlot = document.querySelector('[data-slot="0"]');
    check((previousField && previousField.value !== '') || previousSelection ||
      (previousSlot && previousSlot.textContent !== '?'), 'Saved response disappeared while reviewing');
    if (first.kind === 'order') document.querySelectorAll('[data-slot]').forEach(() => document.querySelector('[data-slot="0"]').click());
    if (first.kind === 'dots') document.querySelectorAll('[data-dot].filled').forEach(button => button.click());
    write(first);
    document.querySelector('#mock-review').click();
    document.querySelector('#mock-submit').click();
    check(S.mockExam.misses.length === 2 && S.mockExam.misses.some(m => !m.submitted), 'Mock grading or skipped answer incorrect');
    check(document.querySelector('.mock-review') && document.querySelector('#mock-retry'), 'No explanations or retry');
    check(S.mockExam.elapsed !== null && isMockExamRecord(S.mockExam), 'Mock result is not saveable');
    const missed = S.mockExam.misses[0], prior = paper[missed.number - 1].question;
    document.querySelector('#mock-retry').click();
    check(window.testQuestion.sourcePage === prior.sourcePage, 'Retry changed the topic');
    check(qKey(window.testQuestion) !== qKey(prior), 'Retry reused original question');
    parentPanel();
    check(document.querySelector('.mock-progress')?.textContent.includes('13 / 15'), 'Parent Zone shows wrong result');
    home();
  })()`);
  console.log('PASS: mock exam hides marking, keeps edits, grades skipped answers, explains mistakes and retries with new numbers.');
  await evaluate(`(() => {
    const check = (value, message) => { if (!value) throw Error(message); };
    let paper;
    const generate = makeMockPaper;
    makeMockPaper = (...args) => { paper = generate(...args); return paper; };
    const choose = value => {
      const picker = document.querySelector('#mock-topic-set');
      picker.value = value;
      picker.dispatchEvent(new Event('change'));
    };
    showMockExamMenu();
    choose('all');
    document.querySelector('[data-mock-length="15"]').click();
    check(new Set(paper.map(entry => entry.topic)).size === 15, 'All maths exam omitted topics');
    BACK();
    showMockResults(S.mockExam);
    document.querySelector('#mock-practise-topics').click();
    check(document.querySelector('#mock-topic-set').value === 'custom' &&
      document.querySelectorAll('#mock-custom-topics input:checked').length === 10, 'Practice did not inherit exam topics');
    document.querySelector('#mock-select-none').click();
    check(document.querySelector('[data-mock-length="10"]').disabled, 'An empty topic set can start');
    document.querySelector('#mock-custom-topics input[value="10"]').click();
    document.querySelector('#mock-custom-topics input[value="13"]').click();
    check(document.documentElement.scrollWidth <= innerWidth, 'Topic picker overflows the phone view');
    document.querySelector('[data-mock-length="10"]').click();
    check(paper.length === 10 && new Set(paper.map(entry => entry.topic)).size === 2 &&
      paper.every(entry => [10, 13].includes(entry.topic)), 'Mixed practice used unselected topics');
    for (const entry of paper) {
      const q = entry.question;
      check(window.testQuestion === q, 'Different question rendered');
      if (q.type === 'mc') document.querySelector('#ansArea [data-k="' + q.answer + '"]').click();
      else {
        for (const digit of String(q.numAns)) document.querySelector('[data-d="' + digit + '"]').click();
        document.querySelector('[data-d="ok"]').click();
      }
      check(document.querySelector('#nextQ'), 'Practice did not give immediate feedback');
      document.querySelector('#nextQ').click();
    }
    check(document.querySelector('.score').textContent === '10 / 10', 'Practice score is wrong');
    check(S.stats['math|Number Train'].lastQ === 5 && S.stats['math|Clock Time'].lastQ === 5, 'Practice did not save per topic');
    const used = new Set(paper.map(entry => entry.key));
    document.querySelector('#again').click();
    check(paper.every(entry => !used.has(entry.key)), 'Practice replay reused its last round');
    makeMockPaper = generate;
    home();
  })()`);
  console.log('PASS: all-maths exams, custom topic selection, practice from results, instant feedback and fresh practice replays.');
  if (screenshotDir) {
    await evaluate('showMockExamMenu()');
    const menu = await call('Page.captureScreenshot', { captureBeyondViewport: true });
    fs.writeFileSync(path.join(screenshotDir, 'mock-menu.png'), Buffer.from(menu.data, 'base64'));
    await evaluate('showMockResults(S.mockExam)');
    const results = await call('Page.captureScreenshot', { captureBeyondViewport: true });
    fs.writeFileSync(path.join(screenshotDir, 'mock-results.png'), Buffer.from(results.data, 'base64'));
    await evaluate('home()');
  }
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("worldMenu('exam'); document.querySelector('.mode[data-j=\"0\"]').click()");
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  if (screenshotDir) {
    const shot = await call('Page.captureScreenshot', { captureBeyondViewport: true });
    fs.writeFileSync(path.join(screenshotDir, 'exam-desktop.png'), Buffer.from(shot.data, 'base64'));
  }
  await evaluate('home()');
  await evaluate('navigator.serviceWorker.ready.then(() => true)');
  await call('Page.reload');
  await ready();
  assert.equal(await evaluate('Object.keys(S.stats).length'), 5 + examCount);
  assert.equal(await evaluate('S.mockExam.size'), 15);
  assert.equal(await evaluate('!!navigator.serviceWorker.controller'), true);
  await call('Network.enable');
  await call('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await call('Page.reload');
  await ready();
  assert.equal(await evaluate('Object.keys(S.stats).length'), 5 + examCount);
  assert.equal(await evaluate("typeof examNumberSquare === 'function' && !!document.querySelector('#start-exam')"), true);
  assert.equal(await evaluate("fetch('exam-math.css').then(r => r.ok)"), true);
  assert.equal(await evaluate("S.mockExam.size === 15 && typeof startMockExam === 'function'"), true);
  await evaluate(`document.querySelector('#start-exam').click(); document.querySelector('#mock-menu').click(); document.querySelector('[data-mock-length="15"]').click()`);
  assert.equal(await evaluate("document.querySelector('h1').textContent"), 'Question 1 of 15');
  assert.equal(await evaluate("fetch('printables/Grade1_English_Read_Say_Write.pdf').then(r => r.ok)"), true);
  console.log('PASS: saved progress survives reload; game and Grade 1 PDF reopen offline.');
  await call('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await evaluate("localStorage.setItem(SAVE, JSON.stringify({name:'Lina', stars:5, stickers:null, best:null}))");
  await call('Page.reload');
  await ready();
  assert.equal(await evaluate("S.name === 'Lina' && S.stars === 5 && Array.isArray(S.stickers)"), true);
  assert.equal(await evaluate("Object.keys(localStorage).some(key => key.startsWith(SAVE + '_recovery_'))"), true);
  console.log('PASS: malformed save recovers while preserving valid fields and the original data.');
  await call('Page.navigate', { url: pathToFileURL(path.join(root, 'index.html')).href });
  await ready();
  await evaluate("document.querySelector('#start-exam').click(); document.querySelector('.mode[data-j=\"0\"]').click()");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.exam-square')).display"), 'grid');
  await evaluate("document.querySelector('[data-exam-field=\"6\"]').focus()");
  await call('Input.insertText', { text: '101' });
  assert.equal(await evaluate("document.querySelector('[data-exam-field=\"6\"]').value"), '101');
  console.log('PASS: double-click/file entry point loads exam scripts and styles, and accepts three-digit chart answers.');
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
