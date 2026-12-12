#!/usr/bin/env node
/* Quick safety check for the game. Runs before every `git push` (see README) and by hand:
     node tools/check.js
   Exits with code 1 and lists the problems if anything is wrong. Needs Node.js only. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const problems = [];
const fail = msg => problems.push(msg);
const QUESTIONS_PER_GAME = 300;
// Each exception is an explicit non-quiz screen. A broken quiz must never silently disappear.
const NON_QUIZ_MODES = new Set([
  'en|Write BIG letters', 'en|Write small letters', 'en|Write words', 'en|Read, Say & Write',
  'ar|اكتب الحروف', 'ar|اكتب الكلمات', 'math|Write Numbers', 'math|Speed Race',
  'lv4|Printable book'
]);

// ---------- 1. The game script loads ----------
const html = read('index.html');
const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
// A do-nothing stand-in for the browser, enough for the game to start without a screen.
const stub = new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : stub,
  apply: () => stub, construct: () => stub, set: () => true
});
const ctx = {
  console, Math, JSON, Date, Set, Map, Object, Array, String, Number, Promise,
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  document: stub, navigator: {}, speechSynthesis: stub, Audio: function () { return stub; },
  localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, scrollTo() {},
  matchMedia: () => ({ matches: true }), requestAnimationFrame() {}, performance: { now: () => 0 },
  innerWidth: 800, innerHeight: 600, location: { protocol: 'file:' },
  MutationObserver: function () { return { observe() {}, disconnect() {} }; }
};
ctx.self = ctx; ctx.window = ctx;
vm.createContext(ctx);
try {
  vm.runInContext(js + '\n;globalThis.__worlds = WORLDS; runQuiz = cfg => { globalThis.__cfg = cfg; };', ctx);
} catch (e) {
  console.error('❌ The game script does not load: ' + e.message);
  process.exit(1);
}

// ---------- 2. Every quiz game makes valid questions ----------
const bad = s => s !== undefined && /undefined|NaN|\[object /.test(String(s));
let games = 0, questions = 0;
for (const [world, w] of Object.entries(ctx.__worlds)) {
  for (const mode of w.modes) {
    ctx.__cfg = null;
    const id = world + '|' + vm.runInContext('modeId', ctx)(mode);
    if (NON_QUIZ_MODES.has(id)) continue;
    try { mode.run(() => {}); } catch (e) { fail(id + ': launch failed (' + e.message + ')'); continue; }
    const cfg = ctx.__cfg;
    if (!cfg) { fail(id + ': did not start a quiz; register an intended non-quiz mode explicitly'); continue; }
    const gen = cfg.makeGen ? cfg.makeGen() : cfg.gen, name = `${world} / ${mode.t}`;
    games++;
    for (let r = 0; r < QUESTIONS_PER_GAME; r++) {
      let q;
      try { q = gen(r % (cfg.rounds || 10)); } catch (e) { fail(`${name}: crashes (${e.message})`); break; }
      questions++;
      if (bad(q.text) || bad(q.vis) || bad(q.say)) fail(`${name}: text shows undefined/NaN: ${q.text}`);
      if (q.type === 'mc') {
        if (!(q.answer >= 0 && q.answer < q.opts.length)) fail(`${name}: correct answer missing from the choices`);
        if (q.opts.length < 2) fail(`${name}: fewer than 2 choices`);
        if (new Set(q.opts.map(String)).size !== q.opts.length) fail(`${name}: repeated choice ${JSON.stringify(q.opts)}`);
        if (q.opts.some(bad)) fail(`${name}: a choice shows undefined/NaN`);
      } else if (q.type === 'num') {
        // The number pad takes at most 2 digits.
        if (!Number.isInteger(q.numAns) || q.numAns < 0 || q.numAns > 99) fail(`${name}: answer ${q.numAns} cannot be typed (0-99)`);
      } else if (q.type === 'build') {
        if (!Array.isArray(q.letters) || !q.letters.length) fail(`${name}: word to build is missing`);
      } else fail(`${name}: unknown question type ${q.type}`);
    }
  }
}
if (games < 50) fail(`only ${games} quiz games found — has the menu changed?`);

// ---------- 3. Rules for specific games ----------
// Middle Sound: no wrong choice may spell another real word, and there must be at least 2 wrong choices.
const cvcWords = vm.runInContext("CVC_WORDS", ctx);
for (const [word] of vm.runInContext("MIDDLE_SOUNDS", ctx)) {
  const wrong = ['a', 'e', 'i', 'o', 'u'].filter(v => v !== word[1] && !cvcWords.has(word[0] + v + word[2]));
  if (wrong.length < 2) fail(`Middle Sound: "${word}" has only ${wrong.length} wrong choice(s)`);
}
// First, Next, Last: the steps must never be shown already in the right order.
const steps = vm.runInContext('FIRST_NEXT_LAST', ctx);
for (let r = 0; r < 300; r++) {
  const q = vm.runInContext('genFirstNextLast', ctx)(r);
  if (steps.some(s => q.vis.includes(s.join(' ')))) { fail('First, Next, Last: steps shown in the right order'); break; }
}

// ---------- 3b. Saved results stay linked to their game ----------
// Results are saved under "world|id" (the title unless the game sets `id`). tools/game-ids.json lists the
// ids that devices may already have results for. An id that disappears means a game was renamed or removed.
// After an intended change, run:  node tools/check.js --accept-ids   (then commit tools/game-ids.json)
const ID_FILE = path.join(ROOT, 'tools', 'game-ids.json');
const modeId = vm.runInContext('modeId', ctx);
const ids = Object.entries(ctx.__worlds).flatMap(([world, w]) => w.modes.map(m => `${world}|${modeId(m)}`));
ids.filter((id, k) => ids.indexOf(id) !== k).forEach(id => fail(`two games share the results id "${id}"`));
if (process.argv.includes('--accept-ids')) {
  fs.writeFileSync(ID_FILE, JSON.stringify([...new Set(ids)].sort(), null, 1) + '\n');
  console.log(`Saved ${new Set(ids).size} game ids to tools/game-ids.json — commit it.`);
} else if (!fs.existsSync(ID_FILE)) {
  fail('tools/game-ids.json is missing: run node tools/check.js --accept-ids');
} else {
  const known = JSON.parse(fs.readFileSync(ID_FILE, 'utf8'));
  known.filter(id => !ids.includes(id)).forEach(id => fail(
    `results id "${id}" no longer matches a game. If you renamed it, add  id: '${id.split('|').slice(1).join('|')}'  to the game ` +
    `so its past results stay linked. If you removed it on purpose, run --accept-ids.`));
  const added = ids.filter(id => !known.includes(id));
  if (added.length) console.log(`ℹ️ New games not yet in tools/game-ids.json (run --accept-ids): ${added.join(', ')}`);
}

// ---------- 4. Offline files ----------
const sw = read('sw.js');
try { new vm.Script(sw); } catch (e) { fail('sw.js does not load: ' + e.message); }
const version = (sw.match(/const VERSION = `\$\{CACHE_PREFIX\}(v\d+)`/) || [])[1];
if (!version) fail('sw.js: VERSION not found');
const swCtx = { self: {}, importScripts: f => vm.runInNewContext(read(f), swCtx), addEventListener() {}, caches: {}, location: {} };
swCtx.self = swCtx;
try {
  vm.runInNewContext(sw + '\n;self.__files = FILES;', swCtx);
  for (const f of swCtx.__files) {
    const p = f === './' ? 'index.html' : f.replace(/^\.\//, '');
    if (!fs.existsSync(path.join(ROOT, p))) fail(`sw.js lists ${f}, but the file is missing (the app would not install)`);
  }
} catch (e) { fail('sw.js file list could not be read: ' + e.message); }
for (const [, f] of html.matchAll(/window\.open\('([^']+)'/g)) {
  if (!fs.existsSync(path.join(ROOT, f))) fail(`index.html opens ${f}, but the file is missing`);
}

// ---------- 5. VERSION changed since the last push ----------
// Installed copies only fetch a new game when VERSION changes.
try {
  const upstream = execSync('git rev-parse --abbrev-ref --symbolic-full-name @{u}', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  const changed = execSync(`git diff --name-only ${upstream} -- . ":!tools" ":!README.md"`, { cwd: ROOT }).toString().trim();
  const before = (execSync(`git show ${upstream}:sw.js`, { cwd: ROOT }).toString().match(/\$\{CACHE_PREFIX\}(v\d+)/) || [])[1];
  if (changed && before === version) fail(`game files changed since ${upstream}, but VERSION in sw.js is still ${version}`);
} catch (e) { /* no upstream yet: skip */ }

// ---------- Result ----------
// Saved data must remain usable across old versions and malformed browser storage.
function savedFixture(raw, blockWrites = false) {
  const writes = [];
  const storage = {
    getItem: () => raw,
    setItem: (key, value) => { if (blockWrites) throw Error('Storage full'); writes.push([key, value]); }
  };
  const fixture = { ...ctx, localStorage: storage };
  vm.createContext(fixture);
  vm.runInContext(js + '\n;globalThis.saved = S; save();', fixture);
  return { saved: fixture.saved, writes };
}
const legacy = JSON.stringify({ name: 'Lina', stars: 12, stickers: ['🐱'], best: { speed: 4 },
  stats: { 'en|Middle Sound': { n: 1, ok: 4, q: 6 } } });
const oldSave = savedFixture(legacy);
if (oldSave.saved.stars !== 12 || oldSave.saved.stats['en|Middle Sound'].q !== 6 ||
    oldSave.writes.some(([key]) => key.includes('_recovery_'))) fail('valid legacy progress was changed');
for (const raw of ['{broken', '[]', JSON.stringify({ stars: 5, stickers: null, best: 3,
  stats: { broken: null, good: { n: 1, ok: 2, q: 3 } } })]) {
  const recovered = savedFixture(raw);
  if (!Array.isArray(recovered.saved.stickers) || !recovered.saved.best ||
      !recovered.writes.some(([key, value]) => key.includes('_recovery_') && value === raw)) {
    fail('damaged progress was not safely recovered');
  }
  if (raw.includes('"stars"') && (recovered.saved.stars !== 5 || recovered.saved.stats.good.q !== 3)) {
    fail('valid fields were lost during recovery');
  }
}
if (savedFixture('{broken', true).writes.length) fail('recovery overwrote an unprotected original');

if (problems.length) {
  console.error(`❌ ${problems.length} problem(s):`);
  [...new Set(problems)].forEach(p => console.error('  - ' + p));
  process.exit(1);
}
console.log(`✅ OK: ${games} quiz games, ${questions} questions checked, offline files present, VERSION ${version}.`);
