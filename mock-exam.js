/* Mixed practice papers built from the existing exam generators. */
'use strict';

const MOCK_LENGTHS = [[15, 'Quick Exam'], [30, 'Standard Exam'], [50, 'Full Exam']];
const MOCK_TOPICS = [
  ['Missing numbers', 'Number Square to 110', i => examNumberSquare(i, true)],
  ['Comparing numbers', 'Compare Two Numbers', examCompare],
  ['Ordering numbers', 'Order the Caterpillar', examOrder],
  ['Peg bonds to 10', 'Peg Bonds to 10', examPegs],
  ['Dot cards to 10', 'Dot Cards to 10', examDotBond],
  ['Addition facts and table', 'Addition Facts to 10', i => i % 2 ? examAdditionTable(i, true) : examAddition(i / 2)],
  ['Cube bonds to 20', 'Cube Bonds to 20', () => examCubeBond(rnd(6))],
  ['Missing bonds to 20', 'Missing Bonds to 20', examTwenty],
  ['Subtraction bonds', 'Subtraction Bonds', i => examSubtract([2, 7, 0, 6, 8][i % 5])],
  ['Doubling', 'Double the Cubes', examDouble]
];

function mockQuestion(topic, variant, used) {
  const generate = MOCK_TOPICS[topic][2];
  let question, key;
  for (let attempt = 0; attempt < 200; attempt++) {
    question = generate(variant);
    key = JSON.stringify([topic, question.text, question.expected, question.numAns, question.opts?.slice().sort(),
      question.facts?.row, question.facts?.column]);
    if (!used.has(key)) break;
  }
  used.add(key);
  return { question, topic, variant, key };
}

function makeMockPaper(length, previousKeys = []) {
  // Keep a core question from every topic even in the quick paper.
  const topics = MOCK_TOPICS.map((_, i) => i), counts = topics.map(() => 0);
  // Include both chart and equation formats, and give extra space to bonds and subtraction in the quick paper.
  const priority = [0, 5, 7, 8];
  const order = [...topics, ...priority, ...shuffle(topics.filter(topic => !priority.includes(topic)))];
  while (order.length < length) order.push(...shuffle(topics));
  const used = new Set(previousKeys);
  const variants = [rnd(2), rnd(4), rnd(2), 0, rnd(2), rnd(2), 0, rnd(2), 0, 0];
  return shuffle(order.slice(0, length).map(topic => mockQuestion(topic, variants[topic] + counts[topic]++, used)));
}

function mockAnswerStatus(q, draft) {
  if (!draft) return { answers: [], complete: false };
  const answers = examDraftAnswers(q, draft);
  const count = q.type === 'exam' ? q.expected.length : 1;
  const max = q.type === 'exam' ? q.max : q.type === 'mc' ? q.opts.length - 1 : 99;
  return { answers, complete: answers.length === count &&
    answers.every(value => Number.isInteger(value) && value >= 0 && value <= max) };
}
function mockCorrect(q, answers) {
  if (q.type === 'mc') return answers[0] === q.answer;
  if (q.type === 'num') return answers[0] === q.numAns;
  return examIsCorrect(q, answers);
}
function mockAnswerText(q, answers) {
  if (q.kind === 'dots') return `${answers[0]} dots and ${answers[1]} in the equation`;
  return (q.type === 'mc' ? [q.opts[answers[0]]] : answers).join(', ');
}
function gradeMockPaper(paper, drafts, elapsed = null) {
  const topics = MOCK_TOPICS.map(() => ({ correct: 0, total: 0 })), misses = [];
  paper.forEach(({ question, topic, variant, key }, index) => {
    const { answers, complete } = mockAnswerStatus(question, drafts[index]);
    const right = complete && mockCorrect(question, answers);
    topics[topic].total++;
    if (right) { topics[topic].correct++; return; }
    const expected = question.type === 'exam' ? question.expected : [question.numAns ?? question.answer];
    let prompt = question.text.replace('[?]', '□');
    if (question.kind === 'order') prompt += ' ' + question.numbers.join(', ');
    if (question.type === 'mc') prompt += ' ' + question.opts.join(' or ') + '?';
    if (question.kind === 'dots') prompt += ` The given card has ${question.known} dots.`;
    misses.push({ topic, variant, key, number: index + 1, prompt, submitted: complete ? mockAnswerText(question, answers) : '',
      solution: mockAnswerText(question, expected), explanation: question.reveal || '' });
  });
  return { size: paper.length, topics, misses, elapsed, keys: paper.map(entry => entry.key) };
}

function isMockExamRecord(value) {
  return isRecord(value) && MOCK_LENGTHS.some(([size]) => size === value.size) &&
    (value.elapsed === null || isCount(value.elapsed)) &&
    Array.isArray(value.topics) && value.topics.length === MOCK_TOPICS.length &&
    value.topics.every(topic => isRecord(topic) && isCount(topic.total) && isCount(topic.correct) && topic.correct <= topic.total) &&
    value.topics.reduce((sum, topic) => sum + topic.total, 0) === value.size &&
    Array.isArray(value.keys) && value.keys.length === value.size && value.keys.every(key => typeof key === 'string') &&
    Array.isArray(value.misses) && value.misses.length === value.topics.reduce((sum, topic) => sum + topic.total - topic.correct, 0) &&
    value.misses.every(miss => isRecord(miss) && isCount(miss.topic) && miss.topic < MOCK_TOPICS.length &&
      isCount(miss.variant) && isCount(miss.number) && miss.number >= 1 && miss.number <= value.size &&
      ['key', 'prompt', 'submitted', 'solution', 'explanation'].every(field => typeof miss[field] === 'string'));
}

const mockEscape = value => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const mockTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
function mockExamSummary(result) {
  const topicRows = result.topics.map(({ correct, total }, index) => ({ correct, total, index })).filter(row => row.total);
  const score = topicRows.reduce((sum, row) => sum + row.correct, 0);
  const ranked = topicRows.slice().sort((a, b) => b.correct / b.total - a.correct / a.total);
  const revise = ranked.filter(row => row.correct < row.total).reverse().slice(0, 3);
  const strongest = ranked.filter(row => row.correct > 0 && row.correct / row.total === ranked[0].correct / ranked[0].total);
  const names = rows => rows.map(row => MOCK_TOPICS[row.index][0]).join(', ');
  return `<p class="lead"><strong>${score} / ${result.size}</strong> correct (${pct(score, result.size)})${result.elapsed === null ? '' : ` · ${mockTime(result.elapsed)} elapsed`}</p>
    <ul class="mock-topic-list">${topicRows.map(({ correct, total, index }) => `<li><span>${MOCK_TOPICS[index][0]}</span><strong>${correct} / ${total} (${pct(correct, total)})</strong></li>`).join('')}</ul>
    ${strongest.length && strongest.length < topicRows.length ? `<p>Highest score: ${names(strongest)}.</p>` : ''}
    ${revise.length ? `<p>Revise next: ${names(revise)}.</p>` : '<p>You answered every question correctly.</p>'}`;
}
function mockMistakeReview(result) {
  return result.misses.map(miss => `<details class="card mock-review">
    <summary>Question ${miss.number} · ${MOCK_TOPICS[miss.topic][0]}</summary>
    <p>${mockEscape(miss.prompt)}</p>
    <p>Your answer: ${mockEscape(miss.submitted || 'Skipped or incomplete')}</p>
    <p><strong>Answer: ${mockEscape(miss.solution)}</strong></p>
    <p>${mockEscape(miss.explanation)}</p></details>`).join('');
}
function mockParentProgress() {
  const practised = MOCK_TOPICS.filter(([, mode], index) =>
    S.stats?.['exam|' + mode]?.n > 0 || (index === 5 && S.stats?.['exam|Addition Table']?.n > 0)).length;
  if (!practised && !S.mockExam) return '';
  return `<section class="card mock-progress"><h2>Math exam progress</h2>
    <p>Practice completed in ${practised} of ${MOCK_TOPICS.length} topics.</p>
    ${S.mockExam ? '<h2>Latest mock exam</h2>' + mockExamSummary(S.mockExam) +
      (S.mockExam.misses.length ? '<details><summary>Review mistakes</summary>' + mockMistakeReview(S.mockExam) + '</details>' : '') :
      '<p>Complete a mock exam to see a score for each topic.</p>'}</section>`;
}

function showMockExamMenu() {
  go(); BACK = () => worldMenu('exam');
  main.innerHTML = `${topbar('🧮 Mock Exam', 'var(--math)')}<section class="card mock-progress">
    <p>Choose a length, then review your answers before submitting. You’ll see your score and explanations after you finish.</p>
    <label class="mock-timer"><input type="checkbox" id="mock-timed"> Show an elapsed timer</label>
    <div class="modes">${MOCK_LENGTHS.map(([length, name]) =>
      `<button class="mode" data-mock-length="${length}"><span class="mode-txt"><span class="mode-t">${name}</span><small>${length} questions</small></span></button>`).join('')}</div>
    ${S.mockExam ? '<div class="actions"><button class="btn" id="mock-last">Last exam results</button></div>' : ''}
  </section>`;
  main.querySelectorAll('[data-mock-length]').forEach(button => button.onclick = () => {
    startMockExam(+button.dataset.mockLength, $('#mock-timed').checked);
  });
  if (S.mockExam) $('#mock-last').onclick = () => showMockResults(S.mockExam);
}

function startMockExam(length, timed) {
  const paper = makeMockPaper(length, S.mockExam?.keys), drafts = [];
  const started = Date.now();
  const elapsed = () => Math.max(0, Math.floor((Date.now() - started) / 1000));
  let timer;
  function screen(title, body) {
    clearInterval(timer);
    go(); BACK = showMockExamMenu;
    main.innerHTML = topbar(title, 'var(--math)') + body;
    if (!timed) return;
    const tick = () => {
      const display = $('#mock-clock');
      if (display) display.textContent = mockTime(elapsed());
      else clearInterval(timer);
    };
    tick();
    timer = setInterval(tick, 1000);
  }
  const clock = timed ? '<p class="note">Elapsed time <span id="mock-clock"></span></p>' : '';
  const completeAt = index => mockAnswerStatus(paper[index].question, drafts[index]).complete;
  function questionScreen(index) {
    const { question: q } = paper[index];
    screen(`Question ${index + 1} of ${paper.length}`, clock + `<section class="card">
      <h2 class="qtext">${q.text.replace('[?]', '□')}</h2><div class="qvis">${q.vis || ''}</div>
      <div id="mock-answer"></div></section><div class="actions row mock-actions">
      <button class="btn" id="mock-previous"${index ? '' : ' disabled'}>Previous</button>
      <button class="btn" id="mock-review">Review answers</button>
      <button class="btn btn-primary" id="mock-next">${index + 1 === paper.length ? 'Finish questions' : 'Next'}</button></div>`);
    const editor = examAnswerEditor(q, $('#mock-answer'), () => false, drafts[index]);
    const move = next => { drafts[index] = editor.read(); next(); };
    $('#mock-previous').onclick = () => move(() => questionScreen(index - 1));
    $('#mock-review').onclick = () => move(reviewScreen);
    $('#mock-next').onclick = () => move(index + 1 === paper.length ? reviewScreen : () => questionScreen(index + 1));
  }
  function reviewScreen() {
    const answered = paper.filter((_, index) => completeAt(index)).length;
    screen('Review answers', clock + `<section class="card">
      <p>${answered} of ${paper.length} questions answered. Tap a question to edit it.</p>
      <div class="mock-question-list">${paper.map((_, index) => {
        const complete = completeAt(index);
        return `<button class="btn ${complete ? 'mock-filled' : ''}" data-mock-edit="${index}" aria-label="Question ${index + 1}, ${complete ? 'answered' : 'unanswered'}">${index + 1}${complete ? ' ✓' : ''}</button>`;
      }).join('')}</div>
      ${answered < paper.length ? `<p>${paper.length - answered} unanswered. You can go back or submit the answers you have.</p>` : ''}
      <div class="actions"><button class="btn btn-primary" id="mock-submit">Submit exam</button></div></section>`);
    main.querySelectorAll('[data-mock-edit]').forEach(button => button.onclick = () => questionScreen(+button.dataset.mockEdit));
    $('#mock-submit').onclick = () => {
      clearInterval(timer);
      S.mockExam = gradeMockPaper(paper, drafts, timed ? elapsed() : null);
      save();
      showMockResults(S.mockExam);
    };
  }
  questionScreen(0);
}

function showMockResults(result) {
  go(); BACK = showMockExamMenu;
  main.innerHTML = `${topbar('Mock Exam Results', 'var(--math)')}<section class="card mock-progress">${mockExamSummary(result)}
    <div class="actions">${result.misses.length ? '<button class="btn btn-primary" id="mock-retry">Retry Mistakes</button>' : ''}
    <button class="btn" id="mock-new">Start a new exam</button></div></section>${mockMistakeReview(result)}`;
  $('#mock-new').onclick = showMockExamMenu;
  if (result.misses.length) $('#mock-retry').onclick = () => {
    PLAYING = null;
    runQuiz({ title: '🧮 Retry Mistakes', col: 'var(--math)', back: () => showMockResults(result), rounds: result.misses.length,
      makeGen: () => {
        const used = new Set(result.keys);
        const fresh = result.misses.map(({ topic, variant }) => mockQuestion(topic, variant, used).question);
        return index => fresh[index];
      }
    });
  };
}
