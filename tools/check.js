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
  'ar|اكتب الحروف', 'ar|اكتب الكلمات', 'isl|اكتب كلمات إسلامية', 'math|Write Numbers', 'math|Speed Race',
  'lv4|Printable book'
]);

// ---------- 1. The game script loads ----------
const html = read('index.html');
const js = [read('exam-math.js'), read('mock-exam.js'), read('islamic.js'), ...[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1])].join('\n');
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
      } else if (q.type === 'exam') {
        if (!Array.isArray(q.expected) || !q.expected.length ||
            !vm.runInContext('examIsCorrect', ctx)(q, q.expected)) fail(`${name}: invalid worked answer`);
      } else fail(`${name}: unknown question type ${q.type}`);
    }
  }
}
if (games < 50) fail(`only ${games} quiz games found — has the menu changed?`);

// Exam answers are checked independently against arithmetic and the reference's ranges.
for (const [title, , generate] of vm.runInContext('EXAM_MATH_MODES', ctx)) {
  for (let i = 0; i < 100; i++) {
    const q = generate(i), f = q.facts || {}, answers = q.type === 'num' ? [q.numAns] :
      q.type === 'mc' ? [q.opts[q.answer]] : q.expected;
    const same = expected => JSON.stringify([...answers]) === JSON.stringify(expected);
    if (title === 'Number Square to 110' && (!same([...f.hidden]) ||
        !Array.from({ length: 10 }, (_, k) => k + 101).every(n => answers.includes(n)))) fail('Exam number square misses the 101–110 extension');
    if (title === 'Compare Two Numbers' && (!same([String(Math.max(f.a, f.b))]) ||
        Math.min(f.a, f.b) < 10 || Math.max(f.a, f.b) > 99)) fail('Exam comparison answer or range');
    if (title === 'Order the Caterpillar' && (!same([...f.numbers].sort((a, b) => a - b)) ||
        new Set(f.numbers).size !== f.numbers.length)) fail('Exam ordering answer');
    if (['Peg Bonds to 10', 'Cube Bonds to 20'].includes(title) &&
        (!same([f.first, f.second]) || f.first + f.second !== f.total)) fail('Exam visual bond answer');
    if (title === 'Dot Cards to 10' && !same([10 - f.known, 10 - f.known])) fail('Exam dot-card answer or equation');
    if (title === 'Addition Facts to 10' && (f.a + f.b !== f.total || f.total > 10 ||
        !same([f.blank === 0 ? f.total - f.b : f.blank === 1 ? f.total - f.a : f.a + f.b]))) fail('Exam addition answer');
    if (title === 'Addition Table') {
      const sums = [];
      for (const row of f.rows) for (const column of f.columns) if (row + column <= 10) sums.push(row + column);
      if (!same(sums) || sums.length !== 15) fail('Exam table answers');
    }
    if (title === 'Missing Bonds to 20' && (f.a + f.b !== 20 ||
        !same([f.blankFirst ? 20 - f.b : 20 - f.a]))) fail('Exam bond-to-20 answer');
    if (title === 'Subtraction Bonds' && (f.whole > 10 || f.whole - f.take !== f.left ||
        !same([f.blank === 0 ? f.take + f.left : f.blank === 1 ? f.whole - f.left : f.whole - f.take]))) fail('Exam subtraction answer');
    if (title === 'Double the Cubes' && (f.number < 5 || f.number > 15 || !same([2 * f.number]))) fail('Exam doubles answer');
  }
}
const acceptsExam = vm.runInContext('examIsCorrect', ctx), thinkExam = vm.runInContext('examThink', ctx);
if (!acceptsExam(thinkExam(2), [1, 11]) || acceptsExam(thinkExam(2), [20, 29])) fail('Nine-between challenge accepts a wrong gap');
if (!acceptsExam(thinkExam(4), [2, 3, 5]) || acceptsExam(thinkExam(4), [2, 2, 6])) fail('Three cards must be distinct and total ten');
if (acceptsExam(thinkExam(3), [3, 7, 4, 6, 2, 8, 5, 5])) fail('New pairs challenge accepts already-used pairs');
if (!acceptsExam(thinkExam(8), [10, 5]) || acceptsExam(thinkExam(8), [8, 2])) fail('Create a subtraction must have answer five');
const higherQuestion = thinkExam(0);
if (!acceptsExam(higherQuestion, [99]) || acceptsExam(higherQuestion, [higherQuestion.facts.n])) fail('Higher-number challenge validation');

// Every paper covers all ten pages, and a new paper avoids the last paper's questions.
const makePaper = vm.runInContext('makeMockPaper', ctx);
const gradePaper = vm.runInContext('gradeMockPaper', ctx);
const validateMock = vm.runInContext('isMockExamRecord', ctx);
for (const length of [15, 30, 50]) {
  const paper = makePaper(length), keys = new Set(paper.map(item => item.key));
  const retake = makePaper(length, [...keys]);
  const pages = new Set(paper.map(item => item.question.sourcePage));
  if (paper.length !== length || pages.size !== 10 || keys.size !== length ||
      retake.some(item => keys.has(item.key))) fail('Mock exam coverage or repetition at length ' + length);
  const drafts = paper.map(({ question: q }) => {
    const draft = { fields: [], chosen: [], dots: [], choice: q.answer };
    if (q.type === 'num') draft.fields = [String(q.numAns)];
    else if (q.kind === 'dots') {
      draft.dots = Array.from({ length: q.expected[0] }, (_, i) => i + 1);
      draft.fields = [String(q.expected[1])];
    } else if (q.kind === 'order') draft.chosen = q.expected;
    else if (q.type === 'exam') draft.fields = q.expected.map(String);
    return draft;
  });
  drafts[1] = null;
  const results = gradePaper(paper, drafts, 23);
  if (!validateMock(JSON.parse(JSON.stringify(results))) ||
      results.misses.length !== 1 || results.misses[0].number !== 2 ||
      results.topics.reduce((sum, item) => sum + item.correct, 0) !== length - 1) fail('Mock exam scoring or saved result');
}

const allMathTopics = vm.runInContext('ALL_MATH_TOPICS', ctx);
const expandedPaper = makePaper(15, [], allMathTopics);
if (new Set(expandedPaper.map(item => item.topic)).size !== 15 ||
    !expandedPaper.filter(item => item.topic >= 10).every(({ question }) =>
      question.type === 'mc' ? Number.isInteger(question.answer) && question.answer < question.opts.length :
      question.type === 'num' && Number.isInteger(question.numAns) && question.numAns >= 0 && question.numAns < 100)) {
  fail('Expanded mock exam does not cover all topics with valid responses');
}
if (!validateMock(JSON.parse(JSON.stringify(gradePaper(expandedPaper, []))))) fail('Expanded exam results cannot be reloaded');
const workbookPaper = makePaper(15);
const olderResult = gradePaper(workbookPaper, []);
olderResult.topics = olderResult.topics.slice(0, 10);
if (!validateMock(olderResult)) fail('Existing ten-topic exam records are no longer accepted');
const narrowPaper = makePaper(50, [], [9]);
if (narrowPaper.length !== 50 || narrowPaper.some((item, index) =>
  item.topic !== 9 || item.key === narrowPaper[index - 1]?.key)) fail('Single-topic long exam repeats consecutive questions');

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
