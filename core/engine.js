/**
 * Evergreen Master Maths App — Shared Core Engine
 * Connects any registered Content Module (KS1–KS4) to any registered World Module (Netball, etc.).
 */
(function () {
  // =========================================================================
  // WEB AUDIO SYNTH (Zero external files, Hyperbeam-safe)
  // =========================================================================
  let audioCtx = null;
  function getAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function playTone(freq, dur, type, vol, delay) {
    const ctx = getAudio();
    if (!ctx) return;
    const now = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(vol || 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playSound(name) {
    if (state.muted) return;
    try {
      if (name === 'correct') {
        playTone(523.25, 0.14, 'triangle', 0.13, 0);
        playTone(659.25, 0.14, 'triangle', 0.13, 0.08);
        playTone(783.99, 0.24, 'triangle', 0.14, 0.16);
      } else if (name === 'wrong') {
        playTone(260, 0.16, 'sine', 0.10, 0);
        playTone(220, 0.22, 'sine', 0.09, 0.10);
      } else if (name === 'whoosh') {
        playTone(340, 0.12, 'sine', 0.07, 0);
        playTone(520, 0.10, 'sine', 0.05, 0.05);
      } else if (name === 'swish') {
        playTone(587.33, 0.12, 'triangle', 0.14, 0);
        playTone(783.99, 0.14, 'triangle', 0.14, 0.07);
        playTone(1046.5, 0.30, 'triangle', 0.16, 0.14);
      } else if (name === 'rim') {
        playTone(190, 0.11, 'square', 0.06, 0);
        playTone(145, 0.12, 'square', 0.05, 0.07);
      } else if (name === 'click') {
        playTone(680, 0.04, 'sine', 0.05, 0);
      }
    } catch (_) { /* ignore audio errors */ }
  }

  // =========================================================================
  // APP STATE & URL PARAMS
  // =========================================================================
  const params = new URLSearchParams(window.location.search);
  const rawTopicParam = params.get('topic') || 'ks4-surds';
  const resolvedTopicId = rawTopicParam === 'surds' ? 'ks4-surds' : rawTopicParam;
  const resolvedWorldId = params.get('world') || 'netball';
  const lockedMode = params.get('locked') === '1';
  const initialLevel = Math.max(1, Math.min(7, parseInt(params.get('level') || '1', 10) || 1));

  const state = {
    stageId: params.get('stage') || 'ks4',
    strandFilter: 'all',
    topicId: resolvedTopicId,
    worldId: resolvedWorldId,
    levelId: initialLevel,
    questionIdx: 0,
    hintStep: 0,
    solvedCurrent: false,

    // Gameplay & Tutor Settings
    questionsPerShot: 3,
    shotsPerTurn: 2,
    streakProgress: 0,
    totalSolved: 0,
    totalGoals: 0,
    totalShots: 0,
    hintsEnabled: true,
    yourTurnEnabled: true,
    yourTurnRequired: false,
    yourTurnDone: false,
    activeYtInput: null,
    muted: false,
    inShootout: false,

    // Active input element for on-screen keypad
    activeInput: null
  };

  let worldInstance = null;
  let bannerTimer = null;

  // Helpers
  const $ = (id) => document.getElementById(id);

  function getTopic() {
    return window.EvergreenRegistry.getTopic(state.topicId) || window.EvergreenRegistry.getTopic('ks4-surds');
  }

  function getLevel() {
    const topic = getTopic();
    return topic.levels.find(l => l.id === state.levelId) || topic.levels[0];
  }

  function getQuestion() {
    const level = getLevel();
    return level.questions[state.questionIdx % level.questions.length];
  }

  function showBanner(text, colorClass) {
    const el = $('banner');
    if (!el) return;
    el.textContent = text;
    el.className = `px-5 py-1.5 rounded-2xl font-black text-sm md:text-base font-display shadow-xl border border-white/30 transition-opacity duration-200 ${colorClass || 'bg-gradient-to-r from-teal-500 via-emerald-500 to-cyan-500'}`;
    el.style.opacity = '1';
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { el.style.opacity = '0'; }, 2100);
  }

  // =========================================================================
  // HUD & LEVEL BAR
  // =========================================================================
  function updateHUD() {
    $('hud-progress').textContent = `${state.streakProgress} / ${state.questionsPerShot}`;
    $('hud-goals').textContent = `${state.totalGoals}`;
    $('hud-solved').textContent = `${state.totalSolved}`;
    $('btn-mute').innerHTML = state.muted ? '&#128263;' : '&#128266;';

    const level = getLevel();
    $('hud-level-badge').textContent = level.shortTitle;
    $('q-level-tag').textContent = level.badge;
    $('q-counter').textContent = `Q${(state.questionIdx % level.questions.length) + 1} / ${level.questions.length}`;

    // Progress dots inside card
    const dotsEl = $('shot-dots');
    if (dotsEl) {
      let html = '';
      for (let i = 0; i < state.questionsPerShot; i++) {
        const filled = i < state.streakProgress;
        html += `<span class="w-3.5 h-3.5 rounded-full border-2 ${filled ? 'bg-amber-400 border-yellow-200' : 'bg-slate-800 border-slate-600'} inline-block transition-transform ${filled ? 'scale-110' : ''}"></span>`;
      }
      dotsEl.innerHTML = html;
    }

    // Hint button visibility & label
    const hintBtn = $('btn-hint');
    if (hintBtn) {
      if (!state.hintsEnabled) {
        hintBtn.classList.add('hidden');
      } else {
        hintBtn.classList.remove('hidden');
        if (state.hintStep === 0) hintBtn.innerHTML = '&#128161; Hint (1/3)';
        else if (state.hintStep === 1) hintBtn.innerHTML = '&#128161; Next Hint (2/3)';
        else if (state.hintStep === 2) hintBtn.innerHTML = '&#128214; Full Solution (3/3)';
        else hintBtn.innerHTML = '&#128214; Solution Shown';
      }
    }
  }

  function renderLevelPills() {
    const topic = getTopic();
    const container = $('level-pills');
    if (!container) return;
    container.innerHTML = topic.levels.map(lv => {
      const active = lv.id === state.levelId;
      return `<button type="button" data-level="${lv.id}" class="lvl-pill px-2.5 py-1 rounded-lg text-xs font-extrabold border transition-colors ${active ? 'bg-teal-500 text-slate-950 border-teal-300' : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-teal-400'}">${lv.shortTitle}</button>`;
    }).join('');
    container.querySelectorAll('.lvl-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        playSound('click');
        selectLevel(parseInt(btn.dataset.level, 10));
      });
    });
  }

  function selectLevel(levelId) {
    state.levelId = levelId;
    state.questionIdx = 0;
    state.hintStep = 0;
    state.solvedCurrent = false;
    renderLevelPills();
    renderQuestion();
    updateHUD();
  }

  // =========================================================================
  // QUESTION RENDERER & INPUT SLOTS
  // =========================================================================
  function renderQuestion() {
    const q = getQuestion();
    state.hintStep = 0;
    state.solvedCurrent = false;
    state.activeInput = null;

    $('q-prompt').innerHTML = q.promptHtml;
    $('q-subprompt').innerHTML = q.subPrompt || '';
    $('q-diagram').innerHTML = q.diagramSvg || '';
    $('q-diagram').classList.toggle('hidden', !q.diagramSvg);

    const fb = $('q-feedback');
    fb.className = 'hidden mt-2.5 px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold border';
    fb.innerHTML = '';

    const hintBox = $('q-hints');
    hintBox.classList.add('hidden');
    hintBox.innerHTML = '';

    // Reset "Your Turn" state on new question & collapse unified frame back to compact width
    state.yourTurnRequired = false;
    state.yourTurnDone = false;
    state.activeYtInput = null;
    const uCard = $('unified-card');
    if (uCard) {
      uCard.classList.remove('max-w-3xl');
      uCard.classList.add('max-w-xl');
    }

    const inputArea = $('q-input-area');
    const keypad = $('q-keypad');
    const checkBtn = $('btn-check');
    const nextBtn = $('btn-next');

    nextBtn.classList.add('hidden');

    if (q.inputType === 'mcq') {
      keypad.classList.add('hidden');
      checkBtn.classList.add('hidden');
      inputArea.innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
        ${q.options.map((opt, idx) => `
          <button type="button" data-val="${opt.value}" class="mcq-btn px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border-2 border-slate-600 hover:border-teal-400 text-white font-bold text-sm md:text-base text-left flex items-center gap-2.5 transition-colors">
            <span class="w-6 h-6 rounded-lg bg-slate-900 text-teal-300 text-xs font-black flex items-center justify-center shrink-0">${String.fromCharCode(65 + idx)}</span>
            <span>${opt.label}</span>
          </button>
        `).join('')}
      </div>`;

      inputArea.querySelectorAll('.mcq-btn').forEach(btn => {
        btn.addEventListener('click', () => handleMCQ(btn.dataset.val, btn));
      });
    } else {
      keypad.classList.remove('hidden');
      checkBtn.classList.remove('hidden');

      if (q.inputType === 'int') {
        inputArea.innerHTML = `
          <div class="flex items-center justify-center gap-2">
            <span class="text-slate-400 font-bold text-sm">Answer =</span>
            <input id="inp-val" type="text" inputmode="numeric" autocomplete="off" placeholder="?" class="ans-slot w-24 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-teal-400 text-yellow-300 focus:outline-none focus:border-yellow-300" />
          </div>`;
      } else if (q.inputType === 'surd') {
        inputArea.innerHTML = `
          <div class="flex items-center justify-center gap-1.5">
            <input id="inp-a" type="text" inputmode="numeric" autocomplete="off" placeholder="a" class="ans-slot w-16 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-teal-400 text-yellow-300 focus:outline-none focus:border-yellow-300" />
            <span class="text-3xl font-black text-teal-300 select-none leading-none">&radic;</span>
            <input id="inp-b" type="text" inputmode="numeric" autocomplete="off" placeholder="b" class="ans-slot w-16 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-slate-500 text-cyan-200 focus:outline-none focus:border-yellow-300" />
          </div>`;
      } else if (q.inputType === 'binom') {
        const signChar = q.signMode === 'minus' ? '&minus;' : '+';
        inputArea.innerHTML = `
          <div class="flex items-center justify-center gap-1.5 flex-wrap">
            <input id="inp-a" type="text" inputmode="numeric" autocomplete="off" placeholder="a" class="ans-slot w-16 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-teal-400 text-yellow-300 focus:outline-none focus:border-yellow-300" />
            <span class="text-2xl font-black text-slate-300 px-1">${signChar}</span>
            <input id="inp-b" type="text" inputmode="numeric" autocomplete="off" placeholder="b" class="ans-slot w-16 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-slate-500 text-yellow-300 focus:outline-none focus:border-yellow-300" />
            <span class="text-3xl font-black text-teal-300 select-none leading-none">&radic;</span>
            <input id="inp-c" type="text" inputmode="numeric" autocomplete="off" placeholder="c" class="ans-slot w-16 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-slate-500 text-cyan-200 focus:outline-none focus:border-yellow-300" />
          </div>`;
      } else if (q.inputType === 'pair') {
        const labels = q.pairLabels || ['a', 'b'];
        inputArea.innerHTML = `
          <div class="flex items-center justify-center gap-5">
            <div class="flex items-center gap-2">
              <span class="text-lg font-black text-teal-300">${labels[0]} =</span>
              <input id="inp-a" type="text" inputmode="numeric" autocomplete="off" placeholder="?" class="ans-slot w-20 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-teal-400 text-yellow-300 focus:outline-none focus:border-yellow-300" />
            </div>
            <div class="flex items-center gap-2">
              <span class="text-lg font-black text-cyan-300">${labels[1]} =</span>
              <input id="inp-b" type="text" inputmode="numeric" autocomplete="off" placeholder="?" class="ans-slot w-20 h-12 text-center text-xl font-black rounded-xl bg-slate-900 border-2 border-slate-500 text-cyan-200 focus:outline-none focus:border-yellow-300" />
            </div>
          </div>`;
      } else if (q.inputType === 'frac-surd') {
        inputArea.innerHTML = `
          <div class="flex flex-col items-center gap-1.5">
            <div class="flex items-center gap-1">
              <input id="inp-a" type="text" inputmode="numeric" autocomplete="off" placeholder="a" class="ans-slot w-14 h-11 text-center text-lg font-black rounded-xl bg-slate-900 border-2 border-teal-400 text-yellow-300 focus:outline-none focus:border-yellow-300" />
              <span class="text-2xl font-black text-teal-300 select-none">&radic;</span>
              <input id="inp-b" type="text" inputmode="numeric" autocomplete="off" placeholder="b" class="ans-slot w-14 h-11 text-center text-lg font-black rounded-xl bg-slate-900 border-2 border-slate-500 text-cyan-200 focus:outline-none focus:border-yellow-300" />
            </div>
            <div class="w-36 h-0.5 bg-slate-300 rounded"></div>
            <input id="inp-c" type="text" inputmode="numeric" autocomplete="off" placeholder="c" class="ans-slot w-16 h-11 text-center text-lg font-black rounded-xl bg-slate-900 border-2 border-slate-500 text-white focus:outline-none focus:border-yellow-300" />
          </div>`;
      }

      // Bind focus tracking for on-screen keypad
      const slots = inputArea.querySelectorAll('.ans-slot');
      slots.forEach((inp, idx) => {
        if (idx === 0) state.activeInput = inp;
        inp.addEventListener('focus', () => {
          state.activeInput = inp;
          slots.forEach(s => s.classList.remove('ring-2', 'ring-yellow-300'));
          inp.classList.add('ring-2', 'ring-yellow-300');
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (state.solvedCurrent) nextQuestion();
            else checkCurrentAnswer();
          }
        });
      });
      if (slots[0]) {
        slots[0].classList.add('ring-2', 'ring-yellow-300');
      }
    }

    updateHUD();
  }

  function handleMCQ(val, clickedBtn) {
    if (state.solvedCurrent || state.inShootout) return;
    if (state.yourTurnRequired && !state.yourTurnDone) {
      onAnswerWrong('First type each of the 3 steps in the "Your Turn" box on the right!', true);
      return;
    }
    const q = getQuestion();
    if (val === q.correctValue) {
      clickedBtn.classList.remove('bg-slate-800', 'border-slate-600');
      clickedBtn.classList.add('bg-emerald-700', 'border-emerald-300');
      onAnswerCorrect('Brilliant! Spot on.');
    } else {
      clickedBtn.classList.add('border-rose-400', 'bg-rose-950/60');
      const msg = (q.wrongFeedback && q.wrongFeedback[val]) || 'Not quite — have another look or tap Hint!';
      onAnswerWrong(msg, false);
    }
  }

  function checkCurrentAnswer() {
    if (state.solvedCurrent || state.inShootout) return;
    if (state.yourTurnRequired && !state.yourTurnDone) {
      onAnswerWrong('First type each of the 3 steps in the "Your Turn" box on the right!', true);
      return;
    }
    const q = getQuestion();
    let user = {};
    if (q.inputType === 'int') {
      user = { val: $('inp-val')?.value };
    } else if (q.inputType === 'surd' || q.inputType === 'pair') {
      user = { a: $('inp-a')?.value, b: $('inp-b')?.value };
    } else if (q.inputType === 'binom' || q.inputType === 'frac-surd') {
      user = { a: $('inp-a')?.value, b: $('inp-b')?.value, c: $('inp-c')?.value };
    }
    const res = q.check(user);
    if (res.ok) {
      onAnswerCorrect(res.feedback);
    } else {
      onAnswerWrong(res.feedback, !!res.almost);
    }
  }

  function onAnswerCorrect(feedbackHtml) {
    state.solvedCurrent = true;
    state.totalSolved++;
    state.streakProgress++;
    playSound('correct');
    if (worldInstance) worldInstance.onCorrect();

    const fb = $('q-feedback');
    fb.className = 'mt-2.5 px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold border bg-emerald-950 border-emerald-400 text-emerald-200';
    fb.innerHTML = `&#10004; ${feedbackHtml}`;

    $('btn-check').classList.add('hidden');
    updateHUD();

    if (state.streakProgress >= state.questionsPerShot) {
      showBanner('NETBALL SHOT UNLOCKED!', 'bg-gradient-to-r from-amber-500 via-pink-500 to-teal-500');
      const nextBtn = $('btn-next');
      nextBtn.innerHTML = '&#127952; Shoot for Goal!';
      nextBtn.classList.remove('hidden');
      nextBtn.onclick = () => launchShootoutTurn();
    } else {
      const remaining = state.questionsPerShot - state.streakProgress;
      showBanner(`NICE! ${remaining} MORE TO SHOOT!`, 'bg-gradient-to-r from-teal-500 via-emerald-500 to-cyan-500');
      const nextBtn = $('btn-next');
      nextBtn.innerHTML = 'Next Question &rarr;';
      nextBtn.classList.remove('hidden');
      nextBtn.onclick = () => nextQuestion();
    }
  }

  function onAnswerWrong(feedbackHtml, isAlmost) {
    playSound('wrong');
    if (worldInstance) worldInstance.onWrong();

    const fb = $('q-feedback');
    if (isAlmost) {
      fb.className = 'mt-2.5 px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold border bg-amber-950 border-amber-400 text-amber-200';
      fb.innerHTML = `&#128170; ${feedbackHtml}`;
    } else {
      fb.className = 'mt-2.5 px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold border bg-rose-950 border-rose-400 text-rose-200';
      fb.innerHTML = `&#128161; ${feedbackHtml}`;
    }
  }

  function nextQuestion() {
    playSound('click');
    const level = getLevel();
    state.questionIdx = (state.questionIdx + 1) % level.questions.length;
    renderQuestion();
  }

  // =========================================================================
  // "MY TURN / YOUR TURN" STEP-TYPING PANEL (Triggered on Hint 3/3)
  // =========================================================================
  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function extractKeyTokens(hintText) {
    // Extract unique numbers from the hint step so pupil must engage with the actual maths
    const nums = hintText.match(/\d+/g) || [];
    const unique = [];
    nums.forEach(n => { if (!unique.includes(n)) unique.push(n); });
    return unique;
  }

  function isStepTypedEnough(userText, hintPlain) {
    const cleaned = userText.trim().toLowerCase();
    if (cleaned.length < 3) return false;
    const keyNums = extractKeyTokens(hintPlain);
    if (keyNums.length === 0) {
      return cleaned.length >= 8;
    }
    // Check that at least the key numbers (up to first 3 unique numbers, or all if <= 3) appear in what they typed
    const required = keyNums.slice(0, Math.min(3, keyNums.length));
    const matched = required.filter(num => cleaned.includes(num)).length;
    return matched >= Math.max(1, required.length - (required.length >= 3 ? 1 : 0)) && cleaned.length >= 4;
  }

  function renderAlignedMyTurnYourTurn(q) {
    const hintBox = $('q-hints');
    const labels = ['Step 1 · Nudge', 'Step 2 · Method', 'Step 3 · Solution'];
    const plainHints = q.hints.map(stripHtml);
    const showYourTurn = state.yourTurnEnabled && !state.solvedCurrent;

    if (showYourTurn) {
      state.yourTurnRequired = true;
      state.yourTurnDone = false;
      const uCard = $('unified-card');
      if (uCard) {
        uCard.classList.remove('max-w-xl');
        uCard.classList.add('max-w-3xl');
      }
    }

    if (!showYourTurn) {
      let html = '';
      for (let i = 0; i < q.hints.length; i++) {
        html += `<div class="text-xs md:text-sm text-sky-100 leading-snug ${i > 0 ? 'mt-1.5 pt-1.5 border-t border-sky-800/70' : ''}">
          <span class="font-extrabold text-amber-300 uppercase text-[10px] tracking-wider mr-1.5">${labels[i]}:</span>
          <span>${q.hints[i]}</span>
        </div>`;
      }
      hintBox.innerHTML = html;
      return;
    }

    // Aligned row-by-row My Turn (left) ↔ Your Turn (right) inside the single card!
    hintBox.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-sky-800/80">
        <span class="text-[11px] font-black uppercase tracking-wider text-sky-300">&#128161; My Turn (Worked Steps)</span>
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="text-[11px] font-black uppercase tracking-wider text-amber-300">&#9997;&#65039; Your Turn</span>
          <span id="yt-progress" class="px-2 py-0.5 rounded-full bg-slate-900 border border-amber-400/50 text-[10px] font-black text-amber-200">0 / ${q.hints.length}</span>
          <div class="flex items-center gap-0.5 ml-1">
            <button type="button" data-sym="&radic;" class="yt-sym px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-700 border border-teal-500/50 text-[11px] font-black text-teal-300">&radic;</button>
            <button type="button" data-sym="&times;" class="yt-sym px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-white">&times;</button>
            <button type="button" data-sym="&divide;" class="yt-sym px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-white">&divide;</button>
            <button type="button" data-sym="&sup2;" class="yt-sym px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-yellow-300">&sup2;</button>
            <button type="button" data-sym="+" class="yt-sym px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-white">+</button>
            <button type="button" data-sym="-" class="yt-sym px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-white">&minus;</button>
            <button type="button" data-sym="=" class="yt-sym px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-amber-300">=</button>
          </div>
        </div>
      </div>

      <div class="space-y-2">
        ${q.hints.map((h, i) => `
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2 items-center ${i > 0 ? 'pt-2 border-t border-sky-800/50' : ''}">
            <div class="text-xs md:text-sm text-sky-100 leading-snug">
              <span class="font-extrabold text-amber-300 uppercase text-[10px] tracking-wider mr-1">${labels[i]}:</span>
              <span>${h}</span>
            </div>
            <div class="flex items-center gap-1.5">
              <input id="yt-inp-${i}" data-idx="${i}" type="text" autocomplete="off"
                placeholder="Type Step ${i + 1}..."
                class="yt-inp flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-slate-900 border-2 border-slate-700 focus:border-amber-400 text-xs font-bold text-white focus:outline-none" />
              <span id="yt-tick-${i}" class="w-5 text-center text-sm font-black text-slate-600 shrink-0">&bull;</span>
            </div>
          </div>
        `).join('')}
      </div>

      <div id="yt-status" class="mt-2 pt-2 border-t border-sky-800/60 text-[11px] font-bold text-amber-200 text-center">
        Type each step across from the hint to unlock Check Answer
      </div>
    `;

    const inputs = Array.from(hintBox.querySelectorAll('.yt-inp'));
    state.activeYtInput = inputs[0] || null;

    function evaluateAllSteps() {
      let doneCount = 0;
      inputs.forEach((inp, idx) => {
        const ok = isStepTypedEnough(inp.value, plainHints[idx]);
        const tick = $(`yt-tick-${idx}`);
        if (ok) {
          doneCount++;
          tick.textContent = '✓';
          tick.className = 'w-5 text-center text-sm font-black text-emerald-400 shrink-0';
          inp.classList.remove('border-slate-700');
          inp.classList.add('border-emerald-400');
        } else {
          tick.textContent = '•';
          tick.className = 'w-5 text-center text-sm font-black text-slate-600 shrink-0';
          inp.classList.remove('border-emerald-400');
          inp.classList.add('border-slate-700');
        }
      });

      $('yt-progress').textContent = `${doneCount} / ${inputs.length}`;
      const wasDone = state.yourTurnDone;
      state.yourTurnDone = doneCount === inputs.length;

      const statusEl = $('yt-status');
      if (state.yourTurnDone) {
        statusEl.textContent = '✅ All 3 steps done! Now check your final answer!';
        statusEl.className = 'mt-2 pt-2 border-t border-sky-800/60 text-[11px] font-black text-emerald-300 text-center';
        if (!wasDone) playSound('correct');
      } else {
        const left = inputs.length - doneCount;
        statusEl.textContent = `Complete ${left} more ${left === 1 ? 'step' : 'steps'} across from the hint to unlock Check Answer`;
        statusEl.className = 'mt-2 pt-2 border-t border-sky-800/60 text-[11px] font-bold text-amber-200 text-center';
      }
    }

    inputs.forEach((inp, idx) => {
      inp.addEventListener('focus', () => { state.activeYtInput = inp; });
      inp.addEventListener('input', evaluateAllSteps);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (idx + 1 < inputs.length) inputs[idx + 1].focus();
        }
      });
    });

    hintBox.querySelectorAll('.yt-sym').forEach(btn => {
      btn.addEventListener('click', () => {
        playSound('click');
        const inp = state.activeYtInput || $('yt-inp-0');
        if (!inp) return;
        inp.value += btn.dataset.sym;
        inp.focus();
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });

    evaluateAllSteps();
    if (inputs[0]) inputs[0].focus();
  }

  function revealNextHint() {
    if (!state.hintsEnabled) return;
    const q = getQuestion();
    if (!q.hints || state.hintStep >= q.hints.length) return;
    playSound('click');
    state.hintStep++;
    const hintBox = $('q-hints');
    hintBox.classList.remove('hidden');

    if (state.hintStep === q.hints.length) {
      renderAlignedMyTurnYourTurn(q);
    } else {
      const labels = ['Step 1 · Nudge', 'Step 2 · Method', 'Step 3 · Solution'];
      let html = '';
      for (let i = 0; i < state.hintStep; i++) {
        html += `<div class="text-xs md:text-sm text-sky-100 leading-snug ${i > 0 ? 'mt-1.5 pt-1.5 border-t border-sky-800/70' : ''}">
          <span class="font-extrabold text-amber-300 uppercase text-[10px] tracking-wider mr-1.5">${labels[i]}:</span>
          <span>${q.hints[i]}</span>
        </div>`;
      }
      hintBox.innerHTML = html;
    }
    updateHUD();
  }

  // =========================================================================
  // NETBALL SHOOTOUT REWARD TURN
  // =========================================================================
  function launchShootoutTurn(isTestShot) {
    if (state.inShootout || !worldInstance) return;
    state.inShootout = true;
    if (!isTestShot) state.streakProgress = 0;
    updateHUD();

    $('question-dock').classList.add('hidden');
    $('court-ref-cards').classList.add('hidden');
    $('shootout-dock').classList.remove('hidden');

    const shots = isTestShot ? 1 : state.shotsPerTurn;
    worldInstance.startRewardTurn(shots, (summary) => {
      state.inShootout = false;
      $('shootout-dock').classList.add('hidden');
      $('question-dock').classList.remove('hidden');
      $('court-ref-cards').classList.remove('hidden');
      if (summary.goals > 0) {
        showBanner(`AWESOME! ${summary.goals} / ${summary.total} GOALS SCORED!`, 'bg-gradient-to-r from-emerald-500 via-teal-500 to-amber-500');
      } else {
        showBanner('GREAT EFFORT! BACK TO SURDS!', 'bg-gradient-to-r from-sky-500 to-teal-500');
      }
      if (!isTestShot) {
        nextQuestion();
      } else {
        updateHUD();
      }
    });
  }

  function handleShootTap() {
    if (!state.inShootout || !worldInstance) return;
    if (worldInstance.isAiming()) {
      worldInstance.triggerShot();
    }
  }

  // =========================================================================
  // ON-SCREEN KEYPAD
  // =========================================================================
  function handleKeypadPress(key) {
    playSound('click');
    const inp = state.activeInput || $('q-input-area').querySelector('.ans-slot');
    if (!inp) return;
    state.activeInput = inp;

    if (key === 'back') {
      inp.value = inp.value.slice(0, -1);
    } else if (key === 'clear') {
      inp.value = '';
    } else if (key === '-') {
      if (inp.value.startsWith('-')) inp.value = inp.value.slice(1);
      else inp.value = '-' + inp.value;
    } else if (key === 'next-slot') {
      const slots = Array.from($('q-input-area').querySelectorAll('.ans-slot'));
      const i = slots.indexOf(inp);
      if (slots.length > 1) {
        const next = slots[(i + 1) % slots.length];
        next.focus();
        state.activeInput = next;
      }
    } else {
      if (inp.value.length < 4) inp.value += key;
    }
  }

  // =========================================================================
  // INTERACTIVE "LEARN CONCEPT" STAGED VISUALISERS (Low Cognitive Load)
  // =========================================================================
  let learnStages = [];
  let learnStageIdx = 0;

  function buildLearnStages(learnType) {
    const { rt, frac } = getTopic().helpers;

    if (learnType === 'surd-explorer') {
      return [
        {
          title: 'Stage 1 · Exact Roots (NOT Surds)',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-emerald-500/60 space-y-2.5 text-center">
              <div class="text-sm font-black text-emerald-300">Square numbers give clean, exact whole numbers!</div>
              <div class="flex flex-wrap justify-center gap-2 text-base font-black text-white">
                <span class="px-3 py-1.5 rounded-xl bg-emerald-950 border border-emerald-400/70">${rt(4)} = 2</span>
                <span class="px-3 py-1.5 rounded-xl bg-emerald-950 border border-emerald-400/70">${rt(9)} = 3</span>
                <span class="px-3 py-1.5 rounded-xl bg-emerald-950 border border-emerald-400/70">${rt(16)} = 4</span>
                <span class="px-3 py-1.5 rounded-xl bg-emerald-950 border border-emerald-400/70">${rt(25)} = 5</span>
              </div>
              <p class="text-xs text-slate-300">Because they come out exact, these are <strong>NOT</strong> surds.</p>
            </div>`
        },
        {
          title: 'Stage 2 · Irrational Roots (SURDS!)',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-amber-500/60 space-y-2.5 text-center">
              <div class="text-sm font-black text-amber-300">Non-square numbers have never-ending decimals!</div>
              <div class="flex flex-wrap justify-center gap-2 text-sm font-black text-amber-100">
                <span class="px-3 py-1.5 rounded-xl bg-amber-950 border border-amber-400/70">${rt(2)} &approx; 1.41421...</span>
                <span class="px-3 py-1.5 rounded-xl bg-amber-950 border border-amber-400/70">${rt(7)} &approx; 2.64575...</span>
              </div>
              <p class="text-xs text-slate-300">Instead of rounding, we leave the ${rt(' ')} sign on so our answer stays <strong>100% exact</strong>.</p>
            </div>`
        },
        {
          title: 'Stage 3 · The Golden Rule',
          html: `
            <div class="p-4 rounded-2xl bg-teal-950/70 border-2 border-teal-400/70 text-center space-y-2.5">
              <div class="text-xs font-black uppercase tracking-wider text-teal-300">Squaring cancels a square root!</div>
              <div class="text-2xl font-black text-yellow-300">(${rt('a')})² = a</div>
              <div class="text-xs md:text-sm text-teal-100">
                For example: <strong>(${rt(3)})² = 3</strong> &nbsp;and&nbsp; <strong>(${rt(11)})² = 11</strong>.
              </div>
            </div>`
        },
        {
          title: 'Stage 4 · Try It Yourself!',
          html: `
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p class="text-xs font-bold text-slate-200">Tap any root below to test it:</p>
              <div class="flex items-center gap-1.5 text-[10px] font-extrabold">
                <span class="px-2 py-0.5 rounded bg-amber-900 border border-amber-400 text-amber-200">Amber = Surd</span>
                <span class="px-2 py-0.5 rounded bg-emerald-700 border border-emerald-300 text-white">Green = Exact</span>
              </div>
            </div>
            <div id="explorer-grid" class="grid grid-cols-5 gap-1.5 mb-2.5">
              ${Array.from({ length: 25 }, (_, i) => i + 1).map(n =>
                `<button type="button" data-n="${n}" class="exp-btn py-1.5 rounded-lg font-extrabold text-xs md:text-sm border bg-slate-800 border-slate-600 hover:border-teal-400 text-white">${rt(n)}</button>`
              ).join('')}
            </div>
            <div id="explorer-readout" class="p-2.5 rounded-xl bg-slate-900 border border-teal-500/60 text-xs md:text-sm text-center font-bold text-slate-200">
              Tap a number above to check if it's a <span class="text-amber-300">Surd</span> or <span class="text-emerald-400">Exact</span>!
            </div>`,
          onMount(body) {
            body.querySelectorAll('.exp-btn').forEach(btn => {
              btn.addEventListener('click', () => {
                playSound('click');
                const n = parseInt(btn.dataset.n, 10);
                const r = Math.sqrt(n);
                const isSq = Number.isInteger(r);
                btn.className = `exp-btn py-1.5 rounded-lg font-extrabold text-xs md:text-sm border ${isSq ? 'bg-emerald-700 border-emerald-300 text-white' : 'bg-amber-900 border-amber-400 text-amber-100'}`;
                $('explorer-readout').innerHTML = isSq
                  ? `<span class="text-emerald-400">${rt(n)} = ${r} (EXACT!)</span> — NOT a surd (${r} × ${r} = ${n}).`
                  : `<span class="text-amber-300">${rt(n)} &approx; ${r.toFixed(4)}...</span> — <strong>SURD!</strong>`;
              });
            });
          }
        }
      ];
    }

    if (learnType === 'factor-splitter') {
      const examples = [
        { n: 8, sq: 4, rem: 2, out: 2 },
        { n: 12, sq: 4, rem: 3, out: 2 },
        { n: 32, sq: 16, rem: 2, out: 4 },
        { n: 48, sq: 16, rem: 3, out: 4 },
        { n: 50, sq: 25, rem: 2, out: 5 },
        { n: 72, sq: 36, rem: 2, out: 6 },
        { n: 75, sq: 25, rem: 3, out: 5 },
        { n: 200, sq: 100, rem: 2, out: 10 }
      ];
      return [
        {
          title: 'Stage 1 · Keep Your Square Numbers Handy',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-emerald-500/60 text-center space-y-2.5">
              <p class="text-xs md:text-sm text-slate-200">To simplify a surd, always hunt for the <strong class="text-yellow-300">LARGEST square number</strong> that divides into it:</p>
              <div class="flex flex-wrap gap-1.5 justify-center">
                ${[4, 9, 16, 25, 36, 49, 64, 81, 100].map(sq => `<span class="px-2.5 py-1 rounded-lg bg-emerald-950 border border-emerald-500/60 text-emerald-300 text-sm font-black">${sq}</span>`).join('')}
              </div>
            </div>`
        },
        {
          title: 'Stage 2 · The 2-Step Split',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-teal-500/60 text-center space-y-2.5">
              <div class="text-xs font-bold text-slate-300">Example: Simplify <strong>${rt(75)}</strong></div>
              <div class="text-lg md:text-xl font-black text-white">
                ${rt(75)} = <span class="text-emerald-400">${rt(25)}</span> &times; ${rt(3)} = <span class="text-yellow-300">5${rt(3)}</span>
              </div>
              <p class="text-xs text-slate-300">1) Split using the biggest square factor (25 &times; 3). &nbsp;2) Take ${rt(25)} = 5 outside!</p>
            </div>`
        },
        {
          title: 'Stage 3 · Interactive Factor Splitter',
          html: `
            <p class="text-xs text-slate-300 text-center mb-2">Tap any surd below to watch it split:</p>
            <div class="flex flex-wrap gap-1.5 justify-center mb-3">
              ${examples.map((ex, i) => `<button type="button" data-i="${i}" class="split-btn px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-teal-400 font-extrabold text-sm text-white">${rt(ex.n)}</button>`).join('')}
            </div>
            <div id="split-stage" class="p-3.5 rounded-xl bg-slate-900 border-2 border-teal-500/60 text-center space-y-1.5">
              <div class="text-lg font-black text-white">${rt(75)} = <span class="text-emerald-400">${rt(25)}</span> &times; ${rt(3)} = <span class="text-yellow-300">5${rt(3)}</span></div>
              <div class="text-xs text-slate-300">25 is the largest square factor of 75, and ${rt(25)} = 5!</div>
            </div>`,
          onMount(body) {
            body.querySelectorAll('.split-btn').forEach(btn => {
              btn.addEventListener('click', () => {
                playSound('click');
                const ex = examples[parseInt(btn.dataset.i, 10)];
                $('split-stage').innerHTML = `
                  <div class="text-lg font-black text-white">${rt(ex.n)} = <span class="text-emerald-400">${rt(ex.sq)}</span> &times; ${rt(ex.rem)} = <span class="text-yellow-300">${ex.out}${rt(ex.rem)}</span></div>
                  <div class="text-xs text-slate-300">${ex.sq} is the largest square factor of ${ex.n} (${ex.sq} × ${ex.rem} = ${ex.n}), and ${rt(ex.sq)} = ${ex.out}!</div>`;
              });
            });
          }
        }
      ];
    }

    if (learnType === 'mult-div-rules') {
      return [
        {
          title: 'Stage 1 · Multiplying Surds',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-teal-500/60 text-center space-y-2">
              <div class="text-lg font-black text-teal-300">${rt('a')} &times; ${rt('b')} = ${rt('a &times; b')}</div>
              <p class="text-xs md:text-sm text-slate-200">Multiply <strong>outside &times; outside</strong> and <strong>inside &times; inside</strong>:</p>
              <div class="text-base font-black text-white">2${rt(3)} &times; 3${rt(5)} = (2&times;3)${rt('3&times;5')} = <span class="text-yellow-300">6${rt(15)}</span></div>
            </div>`
        },
        {
          title: 'Stage 2 · Dividing Surds',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-cyan-500/60 text-center space-y-2">
              <div class="text-lg font-black text-cyan-300">${rt('a')} &divide; ${rt('b')} = ${rt('a &divide; b')}</div>
              <p class="text-xs md:text-sm text-slate-200">Divide <strong>outside &divide; outside</strong> and <strong>inside &divide; inside</strong>:</p>
              <div class="text-base font-black text-white">10${rt(8)} &divide; 2${rt(2)} = 5${rt(4)} = 5 &times; 2 = <span class="text-yellow-300">10</span></div>
            </div>`
        },
        {
          title: 'Stage 3 · Always Simplify at the End!',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-amber-500/60 text-center space-y-2">
              <p class="text-xs md:text-sm text-slate-200">After multiplying, check if a square factor is hiding inside:</p>
              <div class="text-base font-black text-white">${rt(5)} &times; ${rt(10)} = ${rt(50)} = ${rt(25)} &times; ${rt(2)} = <span class="text-yellow-300">5${rt(2)}</span></div>
            </div>`
        }
      ];
    }

    if (learnType === 'misconception-buster') {
      return [
        {
          title: 'Stage 1 · Watch Out for the #1 GCSE Trap!',
          html: `
            <div class="p-4 rounded-2xl bg-rose-950/75 border-2 border-rose-500/70 text-center space-y-2">
              <div class="text-base font-black text-rose-300">&#10060; ${rt(2)} + ${rt(8)} &ne; ${rt(10)}!</div>
              <p class="text-xs md:text-sm text-rose-100">NEVER add numbers inside square roots!<br>Check with decimals: ${rt(2)} &approx; 1.41 and ${rt(8)} &approx; 2.83 &rarr; sum is <strong>4.24</strong>, but ${rt(10)} &approx; <strong>3.16</strong>!</p>
            </div>`
        },
        {
          title: 'Stage 2 · Simplify First to Make Like Surds',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-teal-500/60 text-center space-y-2">
              <p class="text-xs md:text-sm text-slate-200">Rewrite ${rt(8)} so it matches ${rt(2)}:</p>
              <div class="text-lg font-black text-white">${rt(8)} = ${rt(4)} &times; ${rt(2)} = <span class="text-yellow-300">2${rt(2)}</span></div>
            </div>`
        },
        {
          title: 'Stage 3 · Collect Like Surds (Just Like Algebra!)',
          html: `
            <div class="p-4 rounded-2xl bg-emerald-950/75 border-2 border-emerald-500/70 text-center space-y-2">
              <p class="text-xs md:text-sm text-emerald-100">Think of ${rt(2)} like <strong>x</strong>: &nbsp; 1x + 2x = 3x</p>
              <div class="text-xl font-black text-yellow-300">1${rt(2)} + 2${rt(2)} = 3${rt(2)}</div>
            </div>`
        }
      ];
    }

    if (learnType === 'grid-method') {
      return [
        {
          title: 'Stage 1 · Expanding Single Brackets',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-teal-500/60 text-center space-y-2">
              <p class="text-xs md:text-sm text-slate-200">Multiply the outside term by <strong>every</strong> term inside:</p>
              <div class="text-base font-black text-white">${rt(3)}(${rt(27)} &minus; ${rt(3)}) = ${rt(81)} &minus; 3 = 9 &minus; 3 = <span class="text-yellow-300">6</span></div>
            </div>`
        },
        {
          title: 'Stage 2 · Double Brackets (2&times;2 Grid)',
          html: `
            <div class="space-y-2.5 text-center">
              <p class="text-xs text-slate-200">Use a <strong>2&times;2 Grid</strong> for <strong>(3 + ${rt(8)})(4 + ${rt(2)})</strong>:</p>
              <div class="grid grid-cols-3 gap-1.5 font-bold max-w-xs mx-auto text-xs md:text-sm">
                <div class="p-2 rounded bg-slate-800 text-teal-300">&times;</div>
                <div class="p-2 rounded bg-slate-800 text-yellow-300">4</div>
                <div class="p-2 rounded bg-slate-800 text-yellow-300">+${rt(2)}</div>
                <div class="p-2 rounded bg-slate-800 text-yellow-300">3</div>
                <div class="p-2 rounded bg-slate-900 border border-slate-700">12</div>
                <div class="p-2 rounded bg-slate-900 border border-slate-700">3${rt(2)}</div>
                <div class="p-2 rounded bg-slate-800 text-yellow-300">+${rt(8)}</div>
                <div class="p-2 rounded bg-slate-900 border border-slate-700">4${rt(8)} = 8${rt(2)}</div>
                <div class="p-2 rounded bg-slate-900 border border-slate-700">${rt(16)} = 4</div>
              </div>
              <div class="text-xs font-black text-emerald-300">Add all 4 boxes: (12 + 4) + (3${rt(2)} + 8${rt(2)}) = <span class="text-yellow-300">16 + 11${rt(2)}</span></div>
            </div>`
        },
        {
          title: 'Stage 3 · Difference of Two Squares Shortcut',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-cyan-500/60 text-center space-y-2">
              <p class="text-xs md:text-sm text-cyan-100">When the brackets match except for <strong>+</strong> and <strong>&minus;</strong>, the middle surds cancel completely!</p>
              <div class="text-base font-black text-white">(5 + ${rt(2)})(5 &minus; ${rt(2)}) = 25 &minus; 2 = <span class="text-yellow-300">23</span></div>
            </div>`
        }
      ];
    }

    if (learnType === 'rationalise-visual') {
      return [
        {
          title: 'Stage 1 · Single Surd on the Bottom',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-teal-500/60 text-center space-y-2">
              <p class="text-xs md:text-sm text-slate-200">Multiply top and bottom by the surd (which equals 1, so the value doesn't change!):</p>
              <div class="text-base font-black text-white">${frac('15', rt(5))} &times; ${frac(rt(5), rt(5))} = ${frac(`15${rt(5)}`, '5')} = <span class="text-yellow-300">3${rt(5)}</span></div>
            </div>`
        },
        {
          title: 'Stage 2 · Two-Term Denominator (Conjugate Pair)',
          html: `
            <div class="p-4 rounded-2xl bg-slate-900 border border-amber-500/60 text-center space-y-2">
              <p class="text-xs md:text-sm text-slate-200">Flip the sign on the bottom (<strong>2 &minus; ${rt(3)}</strong> &rarr; <strong>2 + ${rt(3)}</strong>) so the bottom becomes a whole number:</p>
              <div class="text-sm font-black text-white">${frac('6', `2 &minus; ${rt(3)}`)} &times; ${frac(`2 + ${rt(3)}`, `2 + ${rt(3)}`)} = ${frac(`6(2 + ${rt(3)})`, '4 &minus; 3')} = <span class="text-yellow-300">12 + 6${rt(3)}</span></div>
            </div>`
        }
      ];
    }

    return [
      {
        title: 'Stage 1 · Geometry with Surds',
        html: `
          <div class="p-4 rounded-2xl bg-slate-900 border border-teal-500/60 space-y-2 text-center">
            <div class="text-sm font-black text-teal-300">Perimeter vs Area</div>
            <p class="text-xs md:text-sm text-slate-200"><strong>Perimeter</strong> = add all 4 sides (collect like surds).<br><strong>Area</strong> = length &times; width (remember ${rt(2)} &times; ${rt(2)} = 2!).</p>
          </div>`
      },
      {
        title: 'Stage 2 · Splitting Mixed Fractions',
        html: `
          <div class="p-4 rounded-2xl bg-slate-900 border border-cyan-500/60 space-y-2 text-center">
            <div class="text-sm font-black text-cyan-300">Divide Each Term Separately</div>
            <p class="text-xs md:text-sm text-slate-200">Split ${frac(`10 &minus; ${rt(32)}`, rt(2))} into ${frac('10', rt(2))} &minus; ${frac(rt(32), rt(2))}, then simplify each piece!</p>
          </div>`
      },
      {
        title: 'Stage 3 · Matching Unknowns (a, b, c, d)',
        html: `
          <div class="p-4 rounded-2xl bg-slate-900 border border-amber-500/60 space-y-2 text-center">
            <div class="text-sm font-black text-amber-300">Compare Whole &amp; Surd Parts Separately</div>
            <p class="text-xs md:text-sm text-slate-200">Simplify the left side completely, then match the whole-number part to <strong>a</strong> and the surd coefficient to <strong>b</strong>.</p>
          </div>`
      }
    ];
  }

  function renderLearnStage() {
    const stage = learnStages[learnStageIdx];
    const body = $('learn-body');
    body.innerHTML = `
      <div class="text-xs font-black uppercase tracking-wider text-teal-300 mb-2">${stage.title}</div>
      ${stage.html}
    `;
    if (stage.onMount) stage.onMount(body);

    // Update footer controls
    const prevBtn = $('btn-learn-prev');
    const nextBtn = $('btn-learn-next');
    prevBtn.disabled = learnStageIdx === 0;

    const isLast = learnStageIdx === learnStages.length - 1;
    nextBtn.innerHTML = isLast ? 'Start Practising! &#10004;' : 'Next &rarr;';
    nextBtn.className = isLast
      ? 'px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 hover:to-teal-200 text-slate-950 font-black text-xs font-display shadow-lg'
      : 'px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs font-display shadow-lg';

    $('learn-step-label').textContent = `Step ${learnStageIdx + 1} of ${learnStages.length}`;
    $('learn-dots').innerHTML = learnStages.map((_, i) =>
      `<button type="button" data-step="${i}" class="learn-dot w-2.5 h-2.5 rounded-full transition-colors ${i === learnStageIdx ? 'bg-teal-400 scale-125' : 'bg-slate-700 hover:bg-slate-500'}"></button>`
    ).join('');
    $('learn-dots').querySelectorAll('.learn-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        playSound('click');
        learnStageIdx = parseInt(dot.dataset.step, 10);
        renderLearnStage();
      });
    });
  }

  function openLearnModal() {
    playSound('click');
    const level = getLevel();
    $('learn-title').textContent = level.title;
    learnStages = buildLearnStages(level.learnType);
    learnStageIdx = 0;
    renderLearnStage();
    $('learn-modal').classList.remove('hidden');
  }

  // =========================================================================
  // MASTER FILTER MODAL (KS1–KS4 -> Strand -> Topic + World Picker)
  // =========================================================================
  function renderMasterModal() {
    const reg = window.EvergreenRegistry;

    // Stage pills
    $('stage-pills').innerHTML = reg.STAGES.map(st => {
      const active = st.id === state.stageId;
      return `<button type="button" data-stage="${st.id}" class="st-btn px-3 py-1.5 rounded-xl text-xs font-extrabold border ${active ? 'bg-teal-500 text-slate-950 border-teal-300' : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-teal-400'}">
        ${st.label} <span class="opacity-75 font-semibold hidden sm:inline">(${st.subtitle})</span>
      </button>`;
    }).join('');
    $('stage-pills').querySelectorAll('.st-btn').forEach(b => {
      b.addEventListener('click', () => {
        playSound('click');
        state.stageId = b.dataset.stage;
        renderMasterModal();
      });
    });

    // Strand filter pills
    const strands = [{ id: 'all', label: 'All Areas' }, ...reg.STRANDS];
    $('strand-pills').innerHTML = strands.map(s => {
      const active = s.id === state.strandFilter;
      return `<button type="button" data-strand="${s.id}" class="str-btn px-2.5 py-1 rounded-lg text-[11px] font-bold border ${active ? 'bg-cyan-500 text-slate-950 border-cyan-300' : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-400'}">${s.label}</button>`;
    }).join('');
    $('strand-pills').querySelectorAll('.str-btn').forEach(b => {
      b.addEventListener('click', () => {
        playSound('click');
        state.strandFilter = b.dataset.strand;
        renderMasterModal();
      });
    });

    // Filtered Topics
    const topics = reg.listTopics(state.stageId, state.strandFilter);
    $('topic-grid').innerHTML = topics.length
      ? topics.map(t => {
          const isLive = t.status === 'live';
          const isCurrent = t.id === state.topicId;
          return `<button type="button" data-topic="${t.id}" ${isLive ? '' : 'disabled'} class="topic-card p-3 rounded-xl border-2 text-left transition-colors ${isCurrent ? 'bg-teal-950 border-teal-400' : isLive ? 'bg-slate-800 border-slate-600 hover:border-teal-400' : 'bg-slate-900/70 border-slate-800 opacity-60 cursor-not-allowed'}">
            <div class="flex justify-between items-center gap-2 mb-0.5">
              <span class="font-extrabold text-sm text-white">${t.title}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${isLive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'}">${isLive ? 'Live' : 'Soon'}</span>
            </div>
            <p class="text-xs text-slate-300">${t.description}</p>
          </button>`;
        }).join('')
      : `<div class="text-xs text-slate-400 py-3 text-center col-span-2">No topics in this filter yet — try "All Areas" or KS4!</div>`;

    $('topic-grid').querySelectorAll('.topic-card:not([disabled])').forEach(b => {
      b.addEventListener('click', () => {
        playSound('click');
        state.topicId = b.dataset.topic;
        state.levelId = 1;
        state.questionIdx = 0;
        renderLevelPills();
        renderQuestion();
        $('master-modal').classList.add('hidden');
      });
    });

    // World Picker
    const worlds = reg.listWorlds();
    $('world-grid').innerHTML = worlds.map(w => {
      const isLive = w.status === 'live';
      const isCurrent = w.id === state.worldId;
      return `<button type="button" data-world="${w.id}" ${isLive ? '' : 'disabled'} class="p-2.5 rounded-xl border-2 text-left flex items-center gap-2.5 ${isCurrent ? 'bg-teal-950 border-teal-400' : isLive ? 'bg-slate-800 border-slate-600 hover:border-teal-400' : 'bg-slate-900/70 border-slate-800 opacity-60 cursor-not-allowed'}">
        <span class="text-2xl">${w.emoji}</span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-1">
            <span class="font-extrabold text-xs text-white truncate">${w.title}</span>
            <span class="px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${isLive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'}">${isLive ? 'Active' : 'Soon'}</span>
          </div>
          <div class="text-[11px] text-slate-300 truncate">${w.tagline}</div>
        </div>
      </button>`;
    }).join('');
  }

  // =========================================================================
  // TUTOR SETTINGS MODAL
  // =========================================================================
  function openSettingsModal() {
    playSound('click');
    $('set-q-per-shot').value = state.questionsPerShot;
    $('set-q-per-shot-val').textContent = state.questionsPerShot;
    $('set-shots-per-turn').value = state.shotsPerTurn;
    $('set-shots-per-turn-val').textContent = state.shotsPerTurn;
    $('set-hints').checked = state.hintsEnabled;
    $('set-your-turn').checked = state.yourTurnEnabled;
    $('settings-modal').classList.remove('hidden');
  }

  // =========================================================================
  // CLASSROOM PIN CODE ACCESS GATE
  // =========================================================================
  const APP_PIN = '007007!!!';
  const PIN_STORAGE_KEY = 'evergreen_surds_pin_unlocked';

  function checkPin() {
    const inp = $('pin-input');
    const err = $('pin-error');
    if (!inp) return;
    if (inp.value === APP_PIN) {
      try { sessionStorage.setItem(PIN_STORAGE_KEY, 'true'); } catch (_) {}
      $('modal-pin').classList.add('hidden');
      playSound('correct');
      showBanner('CLASSROOM UNLOCKED!', 'bg-gradient-to-r from-amber-400 via-teal-400 to-emerald-400');
    } else {
      err.classList.remove('hidden');
      playSound('wrong');
      inp.value = '';
      setTimeout(() => err.classList.add('hidden'), 2400);
    }
  }

  function initPinGate() {
    const modal = $('modal-pin');
    if (!modal) return;
    let unlocked = false;
    try { unlocked = sessionStorage.getItem(PIN_STORAGE_KEY) === 'true'; } catch (_) {}
    if (unlocked) {
      modal.classList.add('hidden');
      return;
    }

    const inp = $('pin-input');
    if (inp) {
      inp.focus();
      inp.addEventListener('keyup', (e) => {
        if (e.key === 'Enter') checkPin();
        else if (inp.value.length === APP_PIN.length) setTimeout(checkPin, 120);
      });
    }
    const unlockBtn = $('btn-pin-unlock');
    if (unlockBtn) unlockBtn.addEventListener('click', checkPin);

    document.querySelectorAll('.pin-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        playSound('click');
        if (!inp) return;
        const k = btn.dataset.pin;
        if (k === 'back') {
          inp.value = inp.value.slice(0, -1);
        } else if (inp.value.length < APP_PIN.length) {
          inp.value += k;
          if (inp.value.length === APP_PIN.length) {
            setTimeout(checkPin, 120);
          }
        }
      });
    });
  }

  // =========================================================================
  // BOOTSTRAP
  // =========================================================================
  function init() {
    initPinGate();
    if (lockedMode) {
      const masterBtn = $('btn-master');
      if (masterBtn) masterBtn.classList.add('hidden');
    }

    // Mount active world canvas
    const worldDef = window.EvergreenRegistry.getWorld(state.worldId) || window.EvergreenRegistry.getWorld('netball');
    worldInstance = worldDef.createInstance();
    worldInstance.mount($('game-canvas'), {
      playSound,
      onNextShotReady(remaining, spotName) {
        $('shoot-spot-label').textContent = `${spotName} · ${remaining} ${remaining === 1 ? 'shot' : 'shots'} left`;
        $('btn-shoot-now').disabled = false;
        $('btn-shoot-now').classList.remove('opacity-50');
      },
      onShotFired() {
        state.totalShots++;
        $('btn-shoot-now').disabled = true;
        $('btn-shoot-now').classList.add('opacity-50');
      },
      onGoalScored(kind) {
        state.totalGoals++;
        updateHUD();
        showBanner(kind === 'swish' ? 'SWISH! +1 GOAL!' : 'RATTLED IN! +1 GOAL!', 'bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400');
      },
      onShotMissed() {
        showBanner('SO CLOSE! SHAKE IT OFF!', 'bg-gradient-to-r from-slate-700 to-sky-700');
      }
    });

    window.addEventListener('resize', () => worldInstance && worldInstance.resize());

    // Canvas click also shoots when in shootout aiming mode!
    $('game-canvas').addEventListener('pointerdown', () => {
      if (state.inShootout && worldInstance && worldInstance.isAiming()) {
        handleShootTap();
      }
    });

    // Spacebar shoots when in shootout aiming mode
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && state.inShootout && worldInstance && worldInstance.isAiming()) {
        e.preventDefault();
        handleShootTap();
      }
    });

    // Wire buttons
    $('btn-check').addEventListener('click', checkCurrentAnswer);
    $('btn-hint').addEventListener('click', revealNextHint);
    $('btn-learn').addEventListener('click', openLearnModal);
    $('btn-close-learn').addEventListener('click', () => $('learn-modal').classList.add('hidden'));
    $('btn-learn-prev').addEventListener('click', () => {
      if (learnStageIdx > 0) {
        playSound('click');
        learnStageIdx--;
        renderLearnStage();
      }
    });
    $('btn-learn-next').addEventListener('click', () => {
      playSound('click');
      if (learnStageIdx < learnStages.length - 1) {
        learnStageIdx++;
        renderLearnStage();
      } else {
        $('learn-modal').classList.add('hidden');
      }
    });
    $('btn-shoot-now').addEventListener('pointerdown', (e) => { e.preventDefault(); handleShootTap(); });
    $('btn-shoot-now').addEventListener('click', handleShootTap);

    $('btn-mute').addEventListener('click', () => {
      state.muted = !state.muted;
      updateHUD();
    });

    $('btn-master').addEventListener('click', () => {
      playSound('click');
      renderMasterModal();
      $('master-modal').classList.remove('hidden');
    });
    $('btn-close-master').addEventListener('click', () => $('master-modal').classList.add('hidden'));

    $('btn-settings').addEventListener('click', openSettingsModal);
    $('btn-close-settings').addEventListener('click', () => $('settings-modal').classList.add('hidden'));

    $('set-q-per-shot').addEventListener('input', (e) => {
      state.questionsPerShot = parseInt(e.target.value, 10);
      $('set-q-per-shot-val').textContent = state.questionsPerShot;
      if (state.streakProgress >= state.questionsPerShot) state.streakProgress = state.questionsPerShot - 1;
      updateHUD();
    });
    $('set-shots-per-turn').addEventListener('input', (e) => {
      state.shotsPerTurn = parseInt(e.target.value, 10);
      $('set-shots-per-turn-val').textContent = state.shotsPerTurn;
    });
    $('set-hints').addEventListener('change', (e) => {
      state.hintsEnabled = e.target.checked;
      updateHUD();
    });
    $('set-your-turn').addEventListener('change', (e) => {
      state.yourTurnEnabled = e.target.checked;
      if (!state.yourTurnEnabled) {
        state.yourTurnRequired = false;
        const uCard = $('unified-card');
        if (uCard) {
          uCard.classList.remove('max-w-3xl');
          uCard.classList.add('max-w-xl');
        }
      }
    });
    $('btn-test-shot').addEventListener('click', () => {
      $('settings-modal').classList.add('hidden');
      launchShootoutTurn(true);
    });

    // On-screen keypad buttons
    document.querySelectorAll('.kp-btn').forEach(btn => {
      btn.addEventListener('click', () => handleKeypadPress(btn.dataset.key));
    });

    // Initial render
    renderLevelPills();
    renderQuestion();
    updateHUD();
  }

  window.addEventListener('DOMContentLoaded', init);
})();
