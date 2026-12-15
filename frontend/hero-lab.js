/* =========================================================
   HERO LAB  ·  satyam.py  |  guess()  |  snake()

   Adds two small games as extra tabs on the hero code card.
   "satyam.py" stays the default and is not touched.

     guess()  "What does this print?"  JS / Python quirks, 3 options,
              streak counter. Short, funny, hard to stop at one.
     snake()  Endless snake where the food is your skills (Python, Node.js,
              MongoDB...). The skills keep coming back in a new order, so the
              score has no limit. Eating one shows its category and how many
              of your projects use it (read live from the Skills section).
              When the game ends it points to Projects / Contact.

   Needs hero-lab.css (the styles live there, not in this file):
     <link rel="stylesheet" href="frontend/hero-lab.css">   (in <head>)
     <script src="frontend/hero-lab.js"></script>           (after script.js)
   ========================================================= */
(function () {
  'use strict';

  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const panel = document.querySelector('.hero-panel');
  const bar = panel && panel.querySelector('.hp-bar');
  const pre = panel && panel.querySelector('.hp-code');
  if (!panel || !bar || !pre) return;

  /* ---------------------------------------------------------
     CONTENT  (edit freely)
  --------------------------------------------------------- */

  // n = full name drawn on the food badge, cat = shown when it is eaten.
  const SKILLS = [
    { n: 'Python', cat: 'Currently learning' },
    { n: 'JavaScript', cat: 'Core stack' },
    { n: 'Node.js', cat: 'Core stack' },
    { n: 'Express.js', cat: 'Core stack' },
    { n: 'MongoDB', cat: 'Core stack' },
    { n: 'scikit-learn', cat: 'Currently learning' },
    { n: 'spaCy', cat: 'NLP toolkit' },
    { n: 'NLP', cat: 'Machine learning' },
    { n: 'LLM Integration', cat: 'Currently learning' },
    { n: 'REST APIs', cat: 'Backend' },
    { n: 'Java', cat: 'Languages' },
    { n: 'C++', cat: 'Languages' },
    { n: 'MySQL', cat: 'Databases' },
    { n: 'n8n', cat: 'Freelance' },
    { n: 'Git', cat: 'Tooling' },
    { n: 'LaTeX', cat: 'Freelance' }
  ];

  // ok = the true output, bad = two wrong ones, why = the one-line lesson
  const QUIZ = [
    { lang: 'js', code: 'console.log(0.1 + 0.2);', ok: '0.30000000000000004', bad: ['0.3', 'NaN'], why: '0.1 and 0.2 cannot be stored exactly in binary floating point.' },
    { lang: 'js', code: 'console.log(typeof null);', ok: 'object', bad: ['null', 'undefined'], why: 'A bug from JavaScript\'s first version that can never be fixed.' },
    { lang: 'js', code: 'console.log([] + []);', ok: '(empty string)', bad: ['[]', '0'], why: 'Both arrays become "" and "" + "" is "".' },
    { lang: 'js', code: "console.log('5' + 2, '5' - 2);", ok: '52 3', bad: ['7 3', '52 52'], why: '+ joins strings, but - always converts to numbers.' },
    { lang: 'js', code: "console.log([1, 2, 3] == '1,2,3');", ok: 'true', bad: ['false', 'TypeError'], why: 'The array turns into the string "1,2,3" before the comparison.' },
    { lang: 'js', code: 'console.log([10, 9, 1].sort());', ok: '[1, 10, 9]', bad: ['[1, 9, 10]', '[10, 9, 1]'], why: 'sort() compares as strings by default, and "10" comes before "9".' },
    { lang: 'js', code: 'console.log(Math.max());', ok: '-Infinity', bad: ['0', 'NaN'], why: 'With no arguments, max returns its starting value: -Infinity.' },
    { lang: 'js', code: "console.log(['1', '2', '3'].map(parseInt));", ok: '[1, NaN, NaN]', bad: ['[1, 2, 3]', '[NaN, NaN, NaN]'], why: 'map passes the index as the radix: parseInt("2", 1) is NaN.' },
    { lang: 'js', code: "console.log(0 == '0', 0 == [], '0' == []);", ok: 'true true false', bad: ['true true true', 'false true false'], why: '== converts types first, so it is not even transitive. Prefer ===.' },
    { lang: 'js', code: 'for (var i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i));\n}', ok: '3 3 3', bad: ['0 1 2', 'undefined x3'], why: 'var is function-scoped: every callback shares one i, which is 3 by then.' },
    { lang: 'js', code: "console.log('b' + 'a' + +'a' + 'a');", ok: 'baNaNa', bad: ['baaa', 'NaN'], why: "+'a' is a unary plus on a string, which gives NaN." },
    { lang: 'py', code: 'print(bool([]), bool([0]))', ok: 'False True', bad: ['False False', 'True True'], why: 'Empty containers are falsy; a list with any item is truthy, even [0].' },
    { lang: 'py', code: 'a = [1, 2, 3]\nb = a\nb.append(4)\nprint(a)', ok: '[1, 2, 3, 4]', bad: ['[1, 2, 3]', 'Error'], why: 'b = a copies the reference, not the list.' },
    { lang: 'py', code: 'print(-7 // 2)', ok: '-4', bad: ['-3', '-3.5'], why: '// floors toward negative infinity, not toward zero.' },
    { lang: 'py', code: 'def f(x=[]):\n  x.append(1)\n  return x\nprint(f(), f())', ok: '[1, 1] [1, 1]', bad: ['[1] [1]', '[1] [1, 1]'], why: 'The default list is created once and shared by every call.' },
    { lang: 'js', code: 'console.log(1 < 2 < 3, 3 > 2 > 1);', ok: 'true false', bad: ['true true', 'false false'], why: '3 > 2 is true, then true > 1 becomes 1 > 1, which is false.' },
    { lang: 'js', code: 'console.log([] == false, ![] == false);', ok: 'true true', bad: ['false false', 'true false'], why: '[] becomes "" and then 0, so it equals false; and ![] is already false.' },
    { lang: 'js', code: 'console.log(9007199254740992 === 9007199254740992 + 1);', ok: 'true', bad: ['false', 'NaN'], why: 'Beyond 2^53 integers lose precision, so the +1 is rounded away.' },
    { lang: 'js', code: "console.log(Array(3).join('-'));", ok: '--', bad: ['---', '(empty string)'], why: 'Three empty slots have only two gaps between them.' },
    { lang: 'js', code: 'console.log(0 === -0, Object.is(0, -0));', ok: 'true false', bad: ['true true', 'false false'], why: '=== treats 0 and -0 as equal, Object.is does not.' },
    { lang: 'js', code: 'console.log([1, 2, 3].includes(NaN), [NaN].includes(NaN));', ok: 'false true', bad: ['false false', 'true true'], why: 'includes treats NaN as equal to itself (indexOf does not).' },
    { lang: 'js', code: 'console.log([..."hello"].length, "😀".length);', ok: '5 2', bad: ['5 1', '1 2'], why: 'An emoji takes two UTF-16 units, and .length counts units.' },
    { lang: 'py', code: 'print([1, 2, 3] * 2)', ok: '[1, 2, 3, 1, 2, 3]', bad: ['[2, 4, 6]', 'Error'], why: '* repeats a list; it does not multiply each item.' },
    { lang: 'py', code: 'print({1, 1.0, True})', ok: '{1}', bad: ['{1, 1.0, True}', '{1, True}'], why: '1, 1.0 and True are equal and hash the same, so a set keeps one.' },
    { lang: 'py', code: 'print(round(2.5), round(3.5))', ok: '2 4', bad: ['3 4', '2 3'], why: "Python rounds halves to the nearest even number (banker's rounding)." }
  ];

  /* ---------------------------------------------------------
     HELPERS
  --------------------------------------------------------- */
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const shuffle = a => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const store = {
    get(k) { try { return parseInt(localStorage.getItem(k), 10) || 0; } catch (e) { return 0; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { } }
  };

  // tiny syntax highlighter (reuses your .hk .hc .hs classes)
  const KW = /^(?:const|let|var|function|return|if|else|elif|for|while|of|in|is|not|and|or|new|def|None|True|False|typeof|true|false|null|undefined|import|from|lambda)$/;
  const RE = {
    js: /(\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)([ \t]*\()?/g,
    py: /(#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)([ \t]*\()?/g
  };
  function highlight(src, lang) {
    const re = RE[lang];
    re.lastIndex = 0;
    let out = '', last = 0, m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(last, m.index));
      if (m[1]) out += '<span class="hl-cm">' + esc(m[1]) + '</span>';
      else if (m[2]) out += '<span class="hs">' + esc(m[2]) + '</span>';
      else if (m[3]) out += '<span class="hl-n">' + m[3] + '</span>';
      else if (KW.test(m[4])) out += '<span class="hk">' + m[4] + '</span>' + esc(m[5] || '');
      else if (m[5]) out += '<span class="hc">' + m[4] + '</span>' + esc(m[5]);
      else out += esc(m[4]);
      last = re.lastIndex;
    }
    return out + esc(src.slice(last));
  }

  /* ---------------------------------------------------------
     ENDLESS QUESTIONS
     Besides the fixed list above, these build a fresh question every
     time (random values, answer computed by really running the
     expression), so the quiz never runs out.
  --------------------------------------------------------- */
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const show = v => (String(v) === '' ? '(empty string)' : String(v));

  function make(lang, code, ok, wrongs, why) {
    ok = show(ok);
    const bad = [];
    wrongs.map(show).forEach(w => { if (w !== ok && !bad.includes(w)) bad.push(w); });
    const filler = lang === 'py' ? ['0', '1', 'None', '-1', '2', '10'] : ['0', '1', 'NaN', 'undefined', '-1', '2'];
    filler.forEach(f => { if (bad.length < 2 && f !== ok && !bad.includes(f)) bad.push(f); });
    return { lang, code, ok, bad: shuffle(bad).slice(0, 2), why };
  }

  const WORDS = ['javascript', 'portfolio', 'developer', 'debugging', 'algorithm', 'frontend', 'database', 'interface'];

  const GEN = [
    // type coercion with + - *
    () => {
      const P = ['1', "'2'", 'true', 'null', '[]', 'undefined', '[3]', "'a'"];
      for (let t = 0; t < 40; t++) {
        const a = pick(P), b = pick(P), op = pick(['+', '-', '*']);
        const v = new Function('return ' + a + ' ' + op + ' ' + b)();
        if (typeof v === 'object') continue;
        const wrongs = ['NaN', '0'];
        for (let k = 0; k < 12; k++) {
          const w = new Function('return ' + pick(P) + ' ' + op + ' ' + pick(P))();
          if (typeof w !== 'object') wrongs.push(w);
        }
        let why = op === '+'
          ? '+ joins as text if either side becomes a string, otherwise it adds numbers.'
          : op + ' always converts both sides to numbers.';
        const both = a + ' ' + b;
        if (both.includes('null')) why += ' null becomes 0.';
        if (both.includes('undefined')) why += ' undefined becomes NaN.';
        if (both.includes('[]')) why += ' [] becomes "" (and 0 as a number).';
        if (both.includes('true')) why += ' true becomes 1.';
        if (both.includes("'a'")) why += " 'a' is not numeric, so it is NaN.";
        return make('js', 'console.log(' + a + ' ' + op + ' ' + b + ');', v, wrongs, why);
      }
    },
    // typeof
    () => {
      const V = [
        ['null', 'A bug from JavaScript\'s first version, kept for compatibility.'],
        ['[]', 'Arrays are objects.'],
        ['{}', 'Plain objects are objects.'],
        ['NaN', 'NaN means "not a number", but its type is still number.'],
        ["'7'", 'Anything in quotes is a string.'],
        ['undefined', 'An unset value has its own type.'],
        ['(() => 1)', 'Functions are objects, but typeof reports "function".'],
        ['true', 'true and false are booleans.'],
        ['10n', 'The n suffix creates a BigInt.'],
        ['Symbol()', 'Symbols are a primitive type of their own.']
      ];
      const [e, why] = pick(V);
      const ans = new Function('return typeof ' + e)();
      const T = ['object', 'number', 'string', 'undefined', 'boolean', 'function', 'bigint', 'symbol'];
      return make('js', 'console.log(typeof ' + e + ');', ans, shuffle(T.filter(t => t !== ans)).slice(0, 3), why);
    },
    // string slice
    () => {
      const w = pick(WORDS), i = rnd(0, 3), j = rnd(i + 2, Math.min(w.length, i + 5));
      return make('js', "console.log('" + w + "'.slice(" + i + ', ' + j + '));', w.slice(i, j),
        [w.slice(i, j + 1), w.slice(i + 1, j), w.slice(i, j - 1), w.slice(i + 1, j + 1), w.slice(i)],
        'slice(start, end) includes start but stops before end.');
    },
    // array methods
    () => {
      const arr = Array.from({ length: 5 }, () => rnd(1, 12));
      const decl = 'const a = [' + arr.join(', ') + '];\n';
      const v = rnd(0, 2);
      if (v === 0) {
        const k = pick([2, 3]), ok = arr.filter(n => n % k === 0).length;
        return make('js', decl + 'console.log(a.filter(n => n % ' + k + ' === 0).length);', ok,
          [ok + 1, ok + 2, ok - 1, arr.length], 'filter keeps the items that pass the test, and length counts them.');
      }
      if (v === 1) {
        const ok = arr.reduce((x, n) => x + n, 0);
        return make('js', decl + 'console.log(a.reduce((x, n) => x + n, 0));', ok,
          [ok + arr[0], ok - arr[4], ok + 1, ok - 1], 'reduce adds every item to a running total that starts at 0.');
      }
      const ok = Math.max(...arr) - Math.min(...arr);
      return make('js', decl + 'console.log(Math.max(...a) - Math.min(...a));', ok,
        [Math.max(...arr), Math.min(...arr), ok + 1, ok - 1], 'The spread (...) passes each item as a separate argument.');
    },
    // for loop
    () => {
      const a = rnd(0, 3), b = rnd(6, 12), c = rnd(1, 3);
      let s = 0, n = 0, le = 0;
      for (let i = a; i < b; i += c) { s += i; n++; }
      for (let i = a; i <= b; i += c) le += i;
      return make('js', 'let s = 0;\nfor (let i = ' + a + '; i < ' + b + '; i += ' + c + ') s += i;\nconsole.log(s);', s,
        [le, n, s + c, s - a], 'The loop stops before i reaches ' + b + ', and i grows by ' + c + ' each time.');
    },
    // number parsing
    () => {
      const S = ['42', '42px', '3.9', '', '  7  ', '0x1A', 'abc', '1e3', '12.5kg'];
      const F = { Number, parseInt, parseFloat };
      const names = Object.keys(F), f = pick(names), s = pick(S);
      const why = f === 'Number'
        ? 'Number() needs the whole string to be numeric (outer spaces are fine, an empty string is 0).'
        : f === 'parseInt'
          ? 'parseInt reads digits from the left and stops at the first character that does not fit (it understands 0x hex too).'
          : 'parseFloat reads a decimal number from the left and ignores whatever follows.';
      return make('js', 'console.log(' + f + "('" + s + "'));", F[f](s),
        names.filter(x => x !== f).map(x => F[x](s)).concat(['NaN', '0']), why);
    },
    // python: floor division and modulo with negatives
    () => {
      const a = -rnd(3, 25), b = pick([2, 3, 4, 5, 7, -2, -3]);
      const q = Math.floor(a / b), r = a - b * q, t = Math.trunc(a / b), tr = a - b * t;
      return make('py', 'print(' + a + ' // ' + b + ', ' + a + ' % ' + b + ')', q + ' ' + r,
        [t + ' ' + tr, q + ' ' + tr, t + ' ' + r, q + ' ' + Math.abs(r)],
        '// rounds down toward negative infinity, and % takes the sign of the divisor.');
    },
    // python: string slicing
    () => {
      const w = pick(WORDS.concat(['python'])), ch = [...w];
      const F = [
        ['[::-1]', ch.slice().reverse().join(''), '[::-1] walks backwards through the whole string, so it reverses it.'],
        ['[::2]', ch.filter((_, i) => i % 2 === 0).join(''), '[::2] takes every second character, starting with the first.'],
        ['[::3]', ch.filter((_, i) => i % 3 === 0).join(''), '[::3] takes every third character, starting with the first.'],
        ['[-3:]', w.slice(-3), 'Negative indexes count from the end, so [-3:] is the last three characters.'],
        ['[1:-1]', w.slice(1, -1), '[1:-1] drops the first and the last character.']
      ];
      const [sfx, ok, why] = pick(F);
      return make('py', "print('" + w + "'" + sfx + ')', ok, F.map(f => f[1]).concat([w.slice(0, 3)]), why);
    },
    // python: set / range
    () => {
      if (Math.random() < 0.5) {
        const a = Array.from({ length: 6 }, () => rnd(1, 5)), ok = new Set(a).size;
        return make('py', 'print(len(set([' + a.join(', ') + '])))', ok,
          [a.length, ok + 1, ok - 1, Math.max(...a)], 'set() keeps only unique values, so duplicates disappear.');
      }
      const a = rnd(1, 5), b = rnd(a + 3, a + 7);
      let ok = 0;
      for (let i = a; i < b; i++) ok += i;
      return make('py', 'print(sum(range(' + a + ', ' + b + ')))', ok,
        [ok + b, ok - a, ok + 1, b - a], 'range(start, stop) stops before stop, so ' + b + ' is not included.');
    }
  ];

  /* =========================================================
     GAME 1 · GUESS THE OUTPUT
  ========================================================= */
  function guessGame() {
    const pane = el('div', 'hl-pane');
    pane.hidden = true;
    pane.setAttribute('role', 'tabpanel');
    pane.setAttribute('aria-label', 'Guess the output');

    const top = el('div', 'hl-top');
    const lang = el('span', 'hl-lang');
    const streakEl = el('span');
    const bestEl = el('span', 'hl-right');
    top.append(lang, streakEl, bestEl);

    const ask = el('p', 'hl-q', 'What does this print?');
    const box = el('pre', 'hl-codebox');
    const code = el('code');
    box.appendChild(code);
    const opts = el('div', 'hl-opts');
    const fb = el('div', 'hl-fb');
    fb.setAttribute('aria-live', 'polite');
    pane.append(top, ask, box, opts, fb);

    let deck = [], q = null, answered = false, streak = 0, best = store.get('hl-guess-best');
    const recent = [];
    let nextBtn = null;

    // ~70% freshly generated, ~30% from the fixed list (which never repeats until all are seen)
    function nextQuestion() {
      for (let t = 0; t < 10; t++) {
        let c;
        try {
          if (Math.random() < 0.3) {
            if (!deck.length) deck = shuffle(QUIZ.map((_, i) => i));
            c = QUIZ[deck.pop()];
          } else {
            c = pick(GEN)();
          }
        } catch (e) { c = null; }
        if (c && !recent.includes(c.code)) {
          recent.push(c.code);
          if (recent.length > 25) recent.shift();
          return c;
        }
      }
      return QUIZ[rnd(0, QUIZ.length - 1)];
    }

    function stats() {
      streakEl.textContent = '';
      streakEl.append('Streak ', Object.assign(el('b'), { textContent: String(streak) }));
      bestEl.textContent = 'Best ' + best;
    }

    function next() {
      q = nextQuestion();
      answered = false;
      lang.textContent = q.lang === 'js' ? 'JavaScript' : 'Python';
      code.innerHTML = highlight(q.code, q.lang);
      opts.textContent = '';
      shuffle([q.ok].concat(q.bad)).forEach((text, i) => {
        const b = el('button', 'hl-opt');
        b.type = 'button';
        b.dataset.v = text;
        b.append(el('kbd', null, String(i + 1)), document.createTextNode(text));
        b.addEventListener('click', () => answer(b));
        opts.appendChild(b);
      });
      fb.textContent = '';
      fb.appendChild(el('p', null, 'Pick an answer (keys 1, 2, 3).'));
      stats();
    }

    function answer(btn) {
      if (answered) return;
      answered = true;
      const right = btn.dataset.v === q.ok;
      [].forEach.call(opts.children, b => {
        b.classList.add('is-lock');
        if (b.dataset.v === q.ok) b.classList.add('is-ok');
        else if (b === btn) b.classList.add('is-bad');
        else b.classList.add('is-dim');
      });

      let note;
      if (right) {
        streak++;
        if (streak > best) { best = streak; store.set('hl-guess-best', best); }
        note = 'Correct. ';
      } else {
        note = streak > 1 ? 'Streak of ' + streak + ' lost. ' : 'Not quite. ';
        streak = 0;
      }
      stats();

      fb.textContent = '';
      const p = el('p');
      p.append(el('span', right ? 'ok' : 'bad', note), document.createTextNode(q.why));
      nextBtn = el('button', 'hl-btn', 'Next →');
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', next);
      fb.append(p, nextBtn);
      nextBtn.focus({ preventScroll: true });
    }

    pane.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!answered && /^[1-3]$/.test(e.key)) {
        const b = opts.children[parseInt(e.key, 10) - 1];
        if (b) answer(b);
      } else if (answered && (e.key === 'ArrowRight' || e.key.toLowerCase() === 'n')) {
        next();
      }
    });

    next();
    return {
      pane,
      show() { const b = !answered && opts.firstChild; if (b) b.focus({ preventScroll: true }); },
      hide() { }
    };
  }

  /* =========================================================
     GAME 2 · SNAKE WITH SKILLS
  ========================================================= */
  function snakeGame() {
    const COLS = 20, ROWS = 12, CELL = 20;
    const TOTAL = SKILLS.length;

    const pane = el('div', 'hl-pane');
    pane.hidden = true;
    pane.setAttribute('role', 'tabpanel');
    pane.setAttribute('aria-label', 'Snake game');

    const top = el('div', 'hl-top');
    const scoreEl = el('span');
    const bestEl = el('span', 'hl-right');
    top.append(scoreEl, bestEl);

    const cv = el('canvas', 'hl-canvas');
    cv.width = COLS * CELL;
    cv.height = ROWS * CELL;
    cv.tabIndex = 0;
    cv.setAttribute('aria-label', 'Snake game: collect my skills. Arrow keys or swipe to steer, click to start.');
    const ctx = cv.getContext('2d');

    const foot = el('div', 'hl-foot');
    const msg = el('div', 'hl-msg');
    const nextEl = el('div', 'hl-next');
    const links = el('div', 'hl-links');
    links.hidden = true;
    const toProjects = el('a', 'hl-btn', 'See them in my projects');
    toProjects.href = '#projects';
    const toContact = el('a', 'hl-btn is-ghost', 'Work with me');
    toContact.href = '#contact';
    // script.js adds its smooth-scroll handler only to links that exist when the page loads,
    // so these two (created later) get the same behaviour here
    [toProjects, toContact].forEach(a => a.addEventListener('click', e => {
      const t = document.querySelector(a.getAttribute('href'));
      if (!t) return;
      e.preventDefault();
      t.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
    }));
    links.append(toProjects, toContact);
    foot.append(msg, nextEl, links);
    pane.append(top, cv, foot);

    let snake, dir, queue, food, deck, eaten, found, allFound, state = 'idle', timer = 0, speed;
    let best = store.get('hl-snake-best');

    const css_ = n => getComputedStyle(panel).getPropertyValue(n).trim();

    function projectsUsing(name) {
      const chips = document.querySelectorAll('#skills .skill-tag');
      for (const c of chips) {
        if ((c.dataset.orig || c.textContent).trim().toLowerCase() === name.toLowerCase()) {
          return parseInt(c.dataset.sp, 10) || 0;
        }
      }
      return 0;
    }

    function stats() {
      scoreEl.textContent = '';
      scoreEl.append('Score ', Object.assign(el('b'), { textContent: String(eaten) }),
        '  ·  ' + found.size + '/' + TOTAL + ' skills');
      bestEl.textContent = 'Best ' + best;
    }

    function reset() {
      snake = [{ x: 6, y: 6 }, { x: 5, y: 6 }, { x: 4, y: 6 }];
      dir = { x: 1, y: 0 };
      queue = [];
      eaten = 0;
      found = new Set();
      allFound = false;
      speed = 140;
      deck = shuffle(SKILLS);
      links.hidden = true;
      msg.textContent = '';
      nextEl.textContent = 'Eat the badges. Find all ' + TOTAL + ' skills, then keep going.';
      placeFood();
      stats();
    }

    // each badge is as many cells wide as its full name needs, so nothing gets cut
    function placeFood() {
      if (!deck.length) deck = shuffle(SKILLS); // endless: the skills come around again
      const skill = deck.pop();
      ctx.font = '700 10px ' + (css_('--mono') || 'monospace');
      const w = Math.max(2, Math.ceil((ctx.measureText(skill.n).width + 12) / CELL));
      const taken = new Set(snake.map(s => s.x + ',' + s.y));
      const free = [];
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x + w <= COLS; x++) {
          let clear = true;
          for (let k = 0; k < w; k++) if (taken.has((x + k) + ',' + y)) { clear = false; break; }
          if (clear) free.push({ x, y });
        }
      }
      if (!free.length) return false;
      const c = free[Math.floor(Math.random() * free.length)];
      food = { x: c.x, y: c.y, w, skill };
      return true;
    }

    function setDir(d) {
      const last = queue.length ? queue[queue.length - 1] : dir;
      if ((d.x === -last.x && d.y === -last.y) || (d.x === last.x && d.y === last.y)) return;
      if (queue.length < 2) queue.push(d);
    }

    function schedule() { timer = setTimeout(step, speed); }

    function step() {
      if (queue.length) dir = queue.shift();
      const h = { x: (snake[0].x + dir.x + COLS) % COLS, y: (snake[0].y + dir.y + ROWS) % ROWS };
      const eating = h.y === food.y && h.x >= food.x && h.x < food.x + food.w;
      const body = eating ? snake : snake.slice(0, -1);
      if (body.some(s => s.x === h.x && s.y === h.y)) { finish(false); return; }

      snake.unshift(h);
      if (!eating) snake.pop();
      else {
        const sk = food.skill;
        eaten++;
        speed = Math.max(70, 140 - eaten * 2); // speeds up slowly, so it stays playable far past 16
        found.add(sk.n);
        const n = projectsUsing(sk.n);
        msg.textContent = '+ ' + sk.n + ' · ' + sk.cat + (n ? ' · used in ' + n + (n === 1 ? ' project' : ' projects') : '');
        stats();
        if (!placeFood()) { finish(true); return; } // the whole board is full
        if (!allFound && found.size === TOTAL) {
          allFound = true;
          nextEl.textContent = 'Full toolkit found! Keep going for a high score.';
        }
      }
      draw();
      schedule();
    }

    function finish(win) {
      clearTimeout(timer);
      state = win ? 'win' : 'over';
      if (eaten > best) { best = eaten; store.set('hl-snake-best', best); }
      stats();
      nextEl.textContent = win
        ? 'You filled the entire board. Impressive.'
        : 'You ate ' + eaten + ' badges and met ' + found.size + ' of ' + TOTAL + ' skills.';
      links.hidden = false;
      draw();
    }

    function start() {
      clearTimeout(timer);
      if (state === 'pause') { state = 'run'; draw(); schedule(); return; }
      reset();
      state = 'run';
      draw();
      schedule();
    }

    function pause() {
      if (state !== 'run') return;
      clearTimeout(timer);
      state = 'pause';
      draw();
    }

    /* ---- drawing ---- */
    function rr(x, y, w, h, r) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
      ctx.fill();
    }

    function overlay(lines) {
      ctx.save();
      ctx.globalAlpha = 0.86;
      ctx.fillStyle = css_('--bg-secondary') || '#0b1220';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.fillStyle = css_('--text-primary') || '#fff';
      ctx.font = '700 17px ' + (css_('--mono') || 'monospace');
      ctx.fillText(lines[0], cv.width / 2, cv.height / 2 - 12);
      ctx.fillStyle = css_('--text-muted') || '#94a3b8';
      ctx.font = '500 12px ' + (css_('--mono') || 'monospace');
      lines.slice(1).forEach((l, i) => ctx.fillText(l, cv.width / 2, cv.height / 2 + 12 + i * 18));
    }

    function draw() {
      const accent = css_('--accent') || '#60a5fa';
      ctx.clearRect(0, 0, cv.width, cv.height);

      // faint dot grid
      ctx.fillStyle = css_('--border-color') || '#334155';
      for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) ctx.fillRect(x * CELL + CELL / 2 - 1, y * CELL + CELL / 2 - 1, 2, 2);

      // food: skill badge (full name, as wide as it needs)
      if (food) {
        const fx = food.x * CELL, fy = food.y * CELL, fw = food.w * CELL;
        ctx.fillStyle = '#f59e0b';
        rr(fx + 1, fy + 1, fw - 2, CELL - 2, 6);
        ctx.fillStyle = '#1f2937';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 10px ' + (css_('--mono') || 'monospace');
        ctx.fillText(food.skill.n, fx + fw / 2, fy + CELL / 2 + 1);
        ctx.textBaseline = 'alphabetic';
      }

      // snake
      snake.forEach((s, i) => {
        ctx.fillStyle = i === 0 ? (css_('--text-primary') || '#fff') : accent;
        ctx.globalAlpha = i === 0 ? 1 : Math.max(0.45, 1 - i * 0.025);
        rr(s.x * CELL + 1, s.y * CELL + 1, CELL - 2, CELL - 2, 5);
      });
      ctx.globalAlpha = 1;

      if (state === 'idle') overlay(['SNAKE', 'Eat my skills. Arrow keys, WASD or swipe.', 'Click or press a key to start']);
      else if (state === 'pause') overlay(['Paused', 'Click or press a key to continue']);
      else if (state === 'over') overlay(['Game over · Score ' + eaten, 'Click or press a key to retry']);
      else if (state === 'win') overlay(['Board full!', 'Click or press a key to play again']);
    }

    /* ---- input ---- */
    const KEYS = {
      ArrowUp: { x: 0, y: -1 }, w: { x: 0, y: -1 }, W: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 }, s: { x: 0, y: 1 }, S: { x: 0, y: 1 },
      ArrowLeft: { x: -1, y: 0 }, a: { x: -1, y: 0 }, A: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 }, d: { x: 1, y: 0 }, D: { x: 1, y: 0 }
    };

    cv.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const d = KEYS[e.key];
      const go = d || e.key === ' ' || e.key === 'Enter';
      if (!go) return;
      e.preventDefault(); // arrows must not scroll the page while playing
      if (state !== 'run') start();
      if (d) setDir(d);
    });

    let px = 0, py = 0;
    cv.addEventListener('pointerdown', e => { px = e.clientX; py = e.clientY; cv.focus({ preventScroll: true }); });
    cv.addEventListener('pointerup', e => {
      const dx = e.clientX - px, dy = e.clientY - py;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) {
        if (state !== 'run') start();
        setDir(Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) });
      } else if (state !== 'run') start();
    });

    cv.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

    reset();
    draw();
    return {
      pane,
      show() { draw(); },
      hide() { pause(); }
    };
  }

  /* ---------------------------------------------------------
     TABS
  --------------------------------------------------------- */
  const oldLabel = bar.querySelector('span'); // the plain "satyam.py" label
  if (oldLabel) oldLabel.remove();

  const games = { py: { pane: pre, show() { }, hide() { } }, guess: guessGame(), snake: snakeGame() };
  const TABS = [
    { id: 'py', label: 'satyam.py' },
    { id: 'guess', label: 'guess()', tip: 'Guess the output' },
    { id: 'snake', label: 'snake()', tip: 'Snake: eat my skills' }
  ];

  const tabList = el('div');
  tabList.setAttribute('role', 'tablist');
  tabList.style.display = 'flex';
  tabList.style.gap = '4px';

  TABS.forEach(t => {
    const b = el('button', 'hl-tab', t.label);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    if (t.tip) b.title = t.tip;
    if (t.id !== 'py') {
      const dot = el('b', 'hl-new');
      dot.setAttribute('aria-hidden', 'true');
      b.appendChild(dot);
      t.dot = dot;
    }
    b.addEventListener('click', () => showTab(t.id));
    t.btn = b;
    tabList.appendChild(b);
  });
  bar.appendChild(tabList);
  [games.guess, games.snake].forEach(g => panel.appendChild(g.pane));

  let active = 'py';
  function showTab(id) {
    games[active].hide();
    active = id;
    TABS.forEach(t => {
      const on = t.id === id;
      t.btn.setAttribute('aria-selected', String(on));
      t.btn.tabIndex = on ? 0 : -1;
      games[t.id].pane.hidden = !on;
      if (on && t.dot) { t.dot.remove(); t.dot = null; }
    });
    panel.classList.toggle('hl-live', id !== 'py'); // card stops drifting under the mouse while you play
    panel.removeAttribute('aria-hidden');            // the card is interactive now
    pre.setAttribute('aria-hidden', 'true');         // the typed code stays decorative
    games[id].show();
  }

  tabList.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = TABS.findIndex(t => t.id === active);
    const n = (i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
    showTab(TABS[n].id);
    TABS[n].btn.focus();
  });

  showTab('py');
})();