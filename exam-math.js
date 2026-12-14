/* Original practice generated from the formats in the family's ten-page maths reference.
   Answer keys come from arithmetic and counts, never from handwritten responses. */
'use strict';

const examRange = (start, end) => Array.from({ length: end - start + 1 }, (_, i) => start + i);
const examField = (index, label, max = 20) =>
  `<input class="exam-input" data-exam-field="${index}" aria-label="${label}" inputmode="numeric" pattern="[0-9]*" maxlength="${String(max).length}" autocomplete="off">`;
const examEquation = body => `<div class="exam-equation">${body}</div>`;
const examDots = count => `<div class="exam-dot-card" aria-label="${count} dots">${examRange(1, 10).map(i =>
  `<span class="exam-dot ${i <= count ? 'filled' : ''}"></span>`).join('')}</div>`;
function examCubes(count, colour) {
  const groups = [];
  for (let left = count; left > 0; left -= 10) {
    groups.push(`<div class="exam-cube-stick">${examRange(1, Math.min(10, left)).map(() =>
      `<i style="background:var(--${colour})"></i>`).join('')}</div>`);
  }
  return `<div class="exam-cubes" aria-label="${count} cubes">${groups.join('') || '<span>0</span>'}</div>`;
}
const examBase = (text, expected, html, meta = {}) => ({
  type: 'exam', text, say: text, quiet: 1, expected, html, vis: '', max: 20, ...meta
});
function examNumberSquare(index, singleCell = false) {
  const hidden = singleCell ? [index % 2 ? 101 + rnd(10) : 1 + rnd(100)] :
    shuffle(examRange(1, 100)).slice(0, 6).sort((a, b) => a - b).concat(examRange(101, 110));
  const html = '<p class="note">Swipe the chart sideways if needed. Count across each row.</p>' +
    '<div class="exam-scroll" tabindex="0" aria-label="Number chart, 1 to 110"><div class="exam-square">' +
    examRange(1, 110).map(n => hidden.includes(n) ? examField(hidden.indexOf(n),
      `Row ${Math.ceil(n / 10)}, column ${(n - 1) % 10 + 1}`, 110) : `<span>${n}</span>`).join('') + '</div></div>';
  return examBase(singleCell ? 'Fill the empty box in the number square.' :
    'Fill the missing numbers. Then write the next ten numbers after 100.', hidden, html, {
    max: 110, sourcePage: 1, facts: { hidden },
    reveal: singleCell ? `Count across the row: the missing number is ${hidden[0]}.` :
      'After 100: ' + examRange(101, 110).join(', ')
  });
}
function examCompare(index = 0) {
  const tens = 1 + rnd(9), ones = 1 + rnd(9);
  const a = 10 * tens + ones;
  const otherDigit = (digit, min) => min + (digit - min + 1 + rnd(9 - min)) % (10 - min);
  let b;
  if (index % 4 === 0) {
    const digit = tens === ones ? otherDigit(ones, 1) : ones;
    const original = tens * 10 + digit, reversed = digit * 10 + tens;
    return examComparePair(original, reversed);
  }
  if (index % 4 === 1) b = 10 * tens + otherDigit(ones, 0);
  else if (index % 4 === 2) b = 10 * otherDigit(tens, 1) + ones;
  else b = 10 * otherDigit(tens, 1) + rnd(10);
  return examComparePair(a, b);
}
function examComparePair(a, b) {
  const high = Math.max(a, b), low = Math.min(a, b);
  const reason = Math.floor(high / 10) === Math.floor(low / 10) ?
    `The tens match. ${high} has more ones.` : `${high} has more tens.`;
  return { ...mcQ({ text: 'Tap the higher number in the pair.', vis: '', say: 'Tap the higher number.',
    reveal: `${high} is higher than ${low}. ${reason}` }, String(high), [String(low)]),
    sourcePage: 2, facts: { a, b } };
}
function examOrder(i) {
  const count = i % 2 ? 4 : 3, start = 10 + rnd(70);
  const sorted = shuffle(examRange(start, start + 9)).slice(0, count).sort((a, b) => a - b);
  let numbers = shuffle(sorted);
  if (numbers.every((n, k) => n === sorted[k])) numbers.reverse();
  return examBase('Tap the numbers from smallest to largest to fill the caterpillar.', sorted, '',
    { kind: 'order', numbers, max: 99, sourcePage: 3, facts: { numbers },
      reveal: sorted.join(' < ') });
}
function examPegs() {
  const first = rnd(11), second = 10 - first;
  const hanger = '<div class="exam-hanger" aria-label="Ten pegs in two colours">' +
    examRange(1, 10).map(n => `<i class="${n <= first ? 'first' : 'second'}"></i>`).join('') + '</div>';
  return examBase('Count the purple and green pegs. Complete the addition to 10.', [first, second],
    hanger + examEquation(examField(0, 'Purple peg count') + ' + ' + examField(1, 'Green peg count') + ' = 10'),
    { sourcePage: 4, facts: { first, second, total: 10 }, reveal: `${first} + ${second} = 10` });
}
function examDotBond(i) {
  const known = rnd(11), missing = 10 - known, blankFirst = i % 2 === 1;
  const box = examField(0, 'Missing number in the equation', 10);
  return examBase('Add the missing dots, then write the missing number in the equation.', [missing, missing],
    examEquation(blankFirst ? `${box} + ${known} = 10` : `${known} + ${box} = 10`),
    { kind: 'dots', known, blankFirst, sourcePage: 5, facts: { known, total: 10 },
      reveal: `${blankFirst ? missing : known} + ${blankFirst ? known : missing} = 10` });
}
function examAddition(i) {
  const total = 6 + rnd(5), a = 1 + rnd(total - 1), b = total - a, blank = i % 3;
  const parts = [String(a), String(b), String(total)];
  parts[blank] = '[?]';
  return { type: 'num', text: `${parts[0]} + ${parts[1]} = ${parts[2]}`,
    vis: '', say: 'Complete the addition.', numAns: [a, b, total][blank],
    sourcePage: 6, facts: { a, b, total, blank }, reveal: `${a} + ${b} = ${total}` };
}
function examAdditionTable(index, singleCell = false) {
  const columnStart = 4 + rnd(2);
  const rows = examRange(6 - columnStart, 10 - columnStart), columns = examRange(columnStart, columnStart + 4), expected = [];
  const cells = rows.flatMap(row => columns.filter(col => row + col <= 10).map(col => [row, col]));
  const [targetRow, targetCol] = pick(cells);
  let html = '<div class="exam-scroll" tabindex="0" aria-label="Addition table"><table class="exam-table"><thead><tr><th scope="col">+</th>' +
    columns.map(n => `<th scope="col">${n}</th>`).join('') + '</tr></thead><tbody>';
  for (const row of rows) {
    html += `<tr><th scope="row">${row}</th>`;
    for (const column of columns) {
      if (row + column <= 10 && (!singleCell || (row === targetRow && column === targetCol))) {
        html += '<td>' + examField(expected.length, `${row} plus ${column}`, 10) + '</td>';
        expected.push(row + column);
      } else html += '<td class="unused" aria-label="Not used"></td>';
    }
    html += '</tr>';
  }
  return examBase(singleCell ? 'Fill the marked box in the addition table.' :
    'Fill the addition table. Add the row number to the column number.', expected, html + '</tbody></table></div>', {
    sourcePage: 6, facts: singleCell ? { row: targetRow, column: targetCol } : { rows, columns },
    reveal: singleCell ? `Add the row and column: ${targetRow} + ${targetCol} = ${expected[0]}.` :
      'Each answer is the row number plus the column number.'
  });
}
function examCubeBond(i) {
  const first = i % 6 === 5 ? 10 : 11 + rnd(9), second = 20 - first;
  return examBase('Count the cubes in each colour. Complete the addition to 20.', [first, second],
    '<div class="exam-cube-pair">' + examCubes(first, 'bad') + '<b>+</b>' + examCubes(second, 'info') + '</div>' +
    examEquation(examField(0, 'First cube count') + ' + ' + examField(1, 'Second cube count') + ' = 20'),
    { sourcePage: 7, facts: { first, second, total: 20 }, reveal: `${first} + ${second} = 20` });
}
function examTwenty(i) {
  const a = 1 + rnd(19), b = 20 - a, blankFirst = i % 2 === 1;
  return { type: 'num', text: blankFirst ? `[?] + ${b} = 20` : `${a} + [?] = 20`,
    say: 'Complete the bond to twenty.', numAns: blankFirst ? a : b, vis: '',
    sourcePage: 8, facts: { a, b, blankFirst }, reveal: `${a} + ${b} = 20` };
}
function examSubtract(i) {
  const whole = 6 + rnd(5), take = 1 + rnd(whole - 1), left = whole - take;
  const blank = [2, 2, 1, 2, 2, 1, 1, 0, 0][i % 9];
  const parts = [String(whole), String(take), String(left)];
  parts[blank] = '[?]';
  const pictures = i % 9 < 4 ? `<div class="exam-objects" aria-label="${whole} objects">${Array(whole).fill('●').join(' ')}</div>` : '';
  return { type: 'num', text: `${parts[0]} − ${parts[1]} = ${parts[2]}`, vis: pictures,
    say: 'Complete the subtraction.', numAns: [whole, take, left][blank],
    sourcePage: 9, facts: { whole, take, left, blank },
    reveal: `${whole} − ${take} = ${left}. Check: ${take} + ${left} = ${whole}.` };
}
function examDouble() {
  const number = 5 + rnd(11);
  return { type: 'num', text: `Double ${number} = [?]`, say: `What is double ${number}?`,
    vis: '<div class="exam-cube-pair">' + examCubes(number, 'ok') + '<b>+</b>' + examCubes(number, 'violet') + '</div>',
    numAns: number * 2, sourcePage: 10, facts: { number }, reveal: `${number} + ${number} = ${number * 2}` };
}
function examThink(i) {
  const variant = i % 9;
  if (variant === 0) {
    const n = 10 + rnd(88);
    const beadGroups = [];
    for (let left = n; left > 0; left -= 10) {
      beadGroups.push('<div>' + Array(Math.min(10, left)).fill('<i></i>').join('') + '</div>');
    }
    return examBase(`Write a two-digit number higher than ${n}.`, [n + 1],
      '<div class="exam-beads" aria-label="' + n + ' beads, grouped in tens">' +
      beadGroups.join('') + '</div>' +
      examEquation(examField(0, 'A higher number', 99)), { rule: 'higher', max: 99, facts: { n }, sourcePage: 2,
        reveal: `Any whole number from ${n + 1} to 99 works.` });
  }
  if (variant === 1) {
    const low = 5 + rnd(6), high = low + 2 + rnd(3), expected = examRange(low + 1, high - 1);
    return examBase(`One child is ${low}. An older child is ${high}. Write all the numbers in between, in order.`,
      expected, '<div class="exam-field-row">' + expected.map((_, j) => examField(j, `Number in position ${j + 1}`)).join('') + '</div>',
      { sourcePage: 3, facts: { low, high }, reveal: expected.join(', ') });
  }
  if (variant === 2) return examBase('Write two numbers on the 100-square with exactly nine numbers between them. Put the smaller number first.',
    [20, 30], examEquation(examField(0, 'Smaller number', 100) + ' and ' + examField(1, 'Larger number', 100)),
    { rule: 'gap', max: 100, sourcePage: 3, reveal: 'The larger number is 10 more. Example: 20 and 30 have 21 to 29 between them.' });
  if (variant === 3) return examBase('Write four different ordered pairs to make 10. Use pairs outside this list.',
    [0, 10, 6, 4, 8, 2, 9, 1],
    '<p class="note">Already used: 3 + 7, 4 + 6, 2 + 8, 5 + 5, 1 + 9, 7 + 3.</p>' +
    examRange(0, 3).map(j => examEquation(examField(j * 2, `Pair ${j + 1}, first number`) + ' + ' +
      examField(j * 2 + 1, `Pair ${j + 1}, second number`) + ' = 10')).join(''),
    { rule: 'newPairs', sourcePage: 4, reveal: 'Examples: 0 + 10, 6 + 4, 8 + 2, 9 + 1. Each pair totals 10.' });
  if (variant === 4) return examBase('Pick three different number cards from 1 to 9 that add to 10.',
    [1, 2, 7], '', { kind: 'cards', rule: 'three', numbers: examRange(1, 9), sourcePage: 5,
      reveal: 'One answer is 1 + 2 + 7 = 10. Other sets can work too.' });
  if (variant === 5) {
    const option = rnd(3), descriptions = ['two even numbers', 'two odd numbers', 'one odd and one even number'];
    return { ...mcQ({ text: `Can ${descriptions[option]} add to 10?`, vis: '', say: 'Can these numbers add to ten?',
      reveal: ['Yes. For example, 4 + 6 = 10.', 'Yes. For example, 3 + 7 = 10.',
        'No. An odd number plus an even number makes an odd total. 10 is even.'][option] },
      option === 2 ? 'No' : 'Yes', [option === 2 ? 'Yes' : 'No']), sourcePage: 6, facts: { option } };
  }
  if (variant === 6) {
    const number = 5 + rnd(11);
    return { type: 'num', text: `I doubled a number and got ${number * 2}. My number was [?].`,
      say: 'What was my number before doubling?', vis: '', numAns: number, sourcePage: 10,
      facts: { number }, reveal: `${number} + ${number} = ${number * 2}` };
  }
  if (variant === 7) {
    const part = 1 + rnd(19);
    return { type: 'num', text: `20 − ${part} = [?]`, vis: `<div class="sent">${part} + ${20 - part} = 20</div>`,
      say: 'Use the addition bond to complete the subtraction.', numAns: 20 - part,
      sourcePage: 8, facts: { part }, reveal: `${part} + ${20 - part} = 20, so 20 − ${part} = ${20 - part}.` };
  }
  return examBase('Write a subtraction with an answer of 5. Use numbers up to 10.', [9, 4],
    examEquation(examField(0, 'Starting number', 10) + ' − ' + examField(1, 'Number taken away', 10) + ' = 5'),
    { rule: 'difference5', max: 10, sourcePage: 9, reveal: 'Examples: 10 − 5, 9 − 4, 8 − 3, 7 − 2, 6 − 1.' });
}

function examIsCorrect(q, answers) {
  if (answers.length !== q.expected.length || !answers.every(n => Number.isInteger(n) && n >= 0 && n <= q.max)) return false;
  if (q.rule === 'higher') return answers[0] > q.facts.n && answers[0] <= 99;
  if (q.rule === 'difference5') return answers[0] - answers[1] === 5;
  if (q.rule === 'gap') return answers[0] >= 1 && answers[1] <= 100 && answers[1] - answers[0] === 10;
  if (q.rule === 'three') return new Set(answers).size === 3 && answers.every(n => n >= 1 && n <= 9) &&
    answers.reduce((sum, n) => sum + n, 0) === 10;
  if (q.rule === 'newPairs') {
    const pairs = examRange(0, 3).map(j => [answers[j * 2], answers[j * 2 + 1]]);
    return pairs.every(([a, b]) => a + b === 10 && !['3,7', '4,6', '2,8', '5,5', '1,9', '7,3'].includes([a, b].join(','))) &&
      new Set(pairs.map(pair => pair.join(','))).size === 4;
  }
  return answers.every((n, i) => n === q.expected[i]);
}

function examAnswerEditor(q, area, isLocked, draft = {}) {
  let chosen = [...(draft.chosen || [])];
  const drawBank = () => {
    area.querySelector('#exam-slots').innerHTML = q.expected.map((_, i) =>
      `<button class="exam-slot" aria-label="Position ${i + 1}${chosen[i] !== undefined ? ', ' + chosen[i] + ', tap to remove' : ', empty'}" data-slot="${i}">${chosen[i] ?? '?'}</button>`).join('') +
      (q.kind === 'order' ? '<span aria-hidden="true">🐛</span>' : '');
    area.querySelectorAll('[data-number]').forEach(button => { button.disabled = chosen.includes(+button.dataset.number) || isLocked(); });
    area.querySelectorAll('[data-slot]').forEach(button => button.onclick = () => {
      if (isLocked()) return;
      chosen.splice(+button.dataset.slot, 1); drawBank();
    });
  };
  if (q.kind === 'order' || q.kind === 'cards') {
    area.innerHTML = '<div class="exam-field-row" id="exam-slots"></div><div class="exam-field-row">' +
      q.numbers.map(n => `<button class="btn" data-number="${n}">${n}</button>`).join('') + '</div>';
    area.querySelectorAll('[data-number]').forEach(button => button.onclick = () => {
      if (isLocked() || chosen.length >= q.expected.length) return;
      chosen.push(+button.dataset.number); drawBank();
    });
    drawBank();
  } else if (q.kind === 'dots') {
    const blank = '<div class="exam-dot-card" id="exam-draw">' + examRange(1, 10).map(i =>
      `<button class="exam-dot" data-dot="${i}" aria-label="Dot ${i}" aria-pressed="false"></button>`).join('') + '</div>';
    area.innerHTML = '<div class="exam-field-row">' +
      (q.blankFirst ? blank + examDots(q.known) : examDots(q.known) + blank) + '</div>' + q.html +
      '<p class="note" id="exam-count" aria-live="polite"></p>';
    const updateCount = () => {
      area.querySelector('#exam-count').textContent = 'Dots added: ' + area.querySelectorAll('[data-dot].filled').length;
    };
    area.querySelectorAll('[data-dot]').forEach(button => {
      const filled = (draft.dots || []).includes(+button.dataset.dot);
      button.classList.toggle('filled', filled);
      button.setAttribute('aria-pressed', filled);
      button.onclick = () => {
        if (isLocked()) return;
        button.setAttribute('aria-pressed', button.classList.toggle('filled'));
        updateCount();
      };
    });
    updateCount();
  } else if (q.type === 'mc') {
    area.innerHTML = '<div class="opts">' + q.opts.map((value, index) =>
      `<button class="opt ${q.optCls || ''}" data-mock-choice="${index}" aria-pressed="${draft.choice === index}">${value}</button>`).join('') + '</div>';
    area.querySelectorAll('[data-mock-choice]').forEach(button => {
      button.onclick = () => {
        if (isLocked()) return;
        area.querySelectorAll('[data-mock-choice]').forEach(choice => choice.setAttribute('aria-pressed', choice === button));
      };
    });
  } else {
    area.innerHTML = q.type === 'num' ? examEquation(examField(0, 'Missing number', 99)) : q.html;
  }
  const inputs = [...area.querySelectorAll('[data-exam-field]')];
  inputs.forEach(input => { input.value = draft.fields?.[+input.dataset.examField] ?? ''; });
  const read = () => ({
    chosen,
    dots: [...area.querySelectorAll('[data-dot].filled')].map(button => +button.dataset.dot),
    fields: inputs.map(input => input.value.trim()),
    choice: Number(area.querySelector('[data-mock-choice][aria-pressed="true"]')?.dataset.mockChoice)
  });
  const showAnswer = () => {
    inputs.forEach(input => {
      const offset = q.kind === 'dots' ? 1 : 0;
      input.value = q.expected[+input.dataset.examField + offset];
    });
    if (q.kind === 'order' || q.kind === 'cards') { chosen = [...q.expected]; drawBank(); }
    if (q.kind === 'dots') {
      area.querySelectorAll('[data-dot]').forEach((button, i) => {
        button.classList.toggle('filled', i < q.expected[0]);
        button.setAttribute('aria-pressed', i < q.expected[0]);
      });
      area.querySelector('#exam-count').textContent = 'Dots added: ' + q.expected[0];
    }
  };
  return { inputs, read, showAnswer };
}

const examParseNumber = text => /^\d+$/.test(text) ? Number(text) : NaN;
function examDraftAnswers(q, draft) {
  if (q.type === 'mc') return [draft.choice];
  if (q.kind === 'order' || q.kind === 'cards') return draft.chosen;
  const fields = draft.fields.map(examParseNumber);
  return q.kind === 'dots' ? [draft.dots.length, ...fields] : fields;
}

function renderExamAnswer(q, area, correct, wrong, isLocked) {
  const editor = examAnswerEditor(q, area, isLocked);
  area.insertAdjacentHTML('beforeend', '<p id="exam-message" class="notice" role="status"></p><div class="actions">' +
    '<button class="btn btn-primary" id="exam-check">Check answer</button></div>');
  function submit() {
    if (isLocked()) return;
    const message = area.querySelector('#exam-message');
    const answers = examDraftAnswers(q, editor.read());
    if (answers.length !== q.expected.length || answers.some(n => !Number.isInteger(n) || n < 0 || n > q.max)) {
      message.textContent = 'Complete every box with a whole number from 0 to ' + q.max + '.';
      editor.inputs.find(input => !input.value.trim())?.focus(); return;
    }
    if (examIsCorrect(q, answers)) {
      message.textContent = 'Correct!'; correct();
    } else {
      message.textContent = 'Try again. Check your numbers.';
      wrong(() => {
        message.textContent = 'Let’s look at one correct answer: ' + q.expected.join(', ') + '.';
        editor.showAnswer();
      });
    }
    if (isLocked()) {
      area.querySelectorAll('button, input').forEach(control => { control.disabled = true; });
    }
  }
  area.querySelector('#exam-check').onclick = submit;
  area.onkeydown = event => {
    if (event.key === 'Enter' && !isLocked()) { event.preventDefault(); event.stopPropagation(); submit(); }
  };
}

const EXAM_MATH_MODES = [
  ['Number Square to 110', 'Page 1 · missing numbers and the next ten', examNumberSquare, 1],
  ['Compare Two Numbers', 'Page 2 · tap the higher two-digit number', examCompare, 8],
  ['Order the Caterpillar', 'Page 3 · put 3 or 4 numbers in order', examOrder, 6],
  ['Peg Bonds to 10', 'Page 4 · count two colours and fill both boxes', examPegs, 6],
  ['Dot Cards to 10', 'Page 5 · add the dots and complete the equation', examDotBond, 6],
  ['Addition Facts to 10', 'Page 6 · find the missing part or total', examAddition, 9],
  ['Addition Table', 'Page 6 · add across and down', examAdditionTable, 1],
  ['Cube Bonds to 20', 'Page 7 · count cubes and complete the addition', examCubeBond, 6],
  ['Missing Bonds to 20', 'Page 8 · missing first or second number', examTwenty, 8],
  ['Subtraction Bonds', 'Page 9 · missing start, take-away or answer', examSubtract, 9],
  ['Double the Cubes', 'Page 10 · double numbers from 5 to 15', examDouble, 8],
  ['Think and Try', 'Higher numbers, gaps, new bonds, three cards and doubles', examThink, 9]
];
function examMathModes() {
  return EXAM_MATH_MODES.map(([title, subtitle, generator, rounds]) => ({
    ico: '🧮', t: title, s: subtitle,
    run: back => runQuiz({ title: '🧮 ' + title, col: 'var(--math)', back, rounds,
      makeGen: () => {
        const used = new Set();
        return index => {
          let question, key;
          for (let attempt = 0; attempt < 100; attempt++) {
            question = generator(index);
            key = JSON.stringify([question.text, question.expected, question.facts]);
            if (!used.has(key)) break;
          }
          used.add(key); return question;
        };
      }
    })
  }));
}
