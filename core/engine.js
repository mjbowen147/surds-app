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

  function revealNextHint() {
    if (!state.hintsEnabled) return;
    const q = getQuestion();
    if (!q.hints || state.hintStep >= q.hints.length) return;
    playSound('click');
    state.hintStep++;
    const hintBox = $('q-hints');
    hintBox.classList.remove('hidden');
    const labels = ['Step 1 · Nudge', 'Step 2 · Method', 'Step 3 · Worked Solution'];
    let html = '';
    for (let i = 0; i < state.hintStep; i++) {
      html += `<div class="text-xs md:text-sm text-sky-100 leading-snug ${i > 0 ? 'mt-1.5 pt-1.5 border-t border-sky-800/70' : ''}">
        <span class="font-extrabold text-amber-300 uppercase text-[10px] tracking-wider mr-1.5">${labels[i]}:</span>
        <span>${q.hints[i]}</span>
      </div>`;
    }
    hintBox.innerHTML = html;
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
  // INTERACTIVE "LEARN CONCEPT" VISUALISERS
  // =========================================================================
  function openLearnModal() {
    playSound('click');
    const level = getLevel();
    const { rt, frac } = getTopic().helpers;
    $('learn-title').textContent = level.title;
    const body = $('learn-body');

    if (level.learnType === 'surd-explorer') {
      body.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <p class="text-xs md:text-sm font-bold text-slate-200">Interactive Explorer — tap any root to test it:</p>
          <div class="flex items-center gap-2 text-[11px] font-extrabold">
            <span class="px-2 py-0.5 rounded bg-amber-900 border border-amber-400 text-amber-200">Amber = Surd</span>
            <span class="px-2 py-0.5 rounded bg-emerald-700 border border-emerald-300 text-white">Green = Exact (Not a surd)</span>
          </div>
        </div>
        <div id="explorer-grid" class="grid grid-cols-5 gap-1.5 mb-3">
          ${Array.from({ length: 25 }, (_, i) => i + 1).map(n => {
            const isSq = Number.isInteger(Math.sqrt(n));
            return `<button type="button" data-n="${n}" class="exp-btn py-2 rounded-lg font-extrabold text-sm border bg-slate-800 border-slate-600 hover:border-teal-400 text-white">${rt(n)}</button>`;
          }).join('')}
        </div>
        <div id="explorer-readout" class="p-3 rounded-xl bg-slate-900 border border-teal-500/60 text-sm text-center font-bold text-slate-200">
          Tap a number above to see if it's an exact <span class="text-emerald-400">Square Number</span> or a <span class="text-amber-300">Surd</span>!
        </div>
        <div class="mt-3 p-3 rounded-xl bg-teal-950/60 border border-teal-500/40 text-xs md:text-sm text-teal-100">
          <strong>Golden Rule:</strong> Squaring cancels a square root! (${rt('a')})² = <strong>a</strong>. For example, (${rt(7)})² = 7.
        </div>`;
      body.querySelectorAll('.exp-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          playSound('click');
          const n = parseInt(btn.dataset.n, 10);
          const r = Math.sqrt(n);
          const isSq = Number.isInteger(r);
          btn.className = `exp-btn py-2 rounded-lg font-extrabold text-sm border ${isSq ? 'bg-emerald-700 border-emerald-300 text-white' : 'bg-amber-900 border-amber-400 text-amber-100'}`;
          $('explorer-readout').innerHTML = isSq
            ? `<span class="text-emerald-400 text-base">${rt(n)} = ${r} (EXACT!)</span> — NOT a surd, because ${r} × ${r} = ${n}.`
            : `<span class="text-amber-300 text-base">${rt(n)} &approx; ${r.toFixed(4)}...</span> — <strong>SURD!</strong> (${n} is not a square number.)`;
        });
      });
    } else if (level.learnType === 'factor-splitter') {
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
      body.innerHTML = `
        <p class="text-sm text-slate-200 mb-2">To simplify a surd, find the <strong class="text-yellow-300">LARGEST square number</strong> that divides into it:</p>
        <div class="flex flex-wrap gap-1.5 mb-3 justify-center">
          ${[4, 9, 16, 25, 36, 49, 64, 81, 100].map(sq => `<span class="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/60 text-emerald-300 text-xs font-black">${sq}</span>`).join('')}
        </div>
        <div class="flex flex-wrap gap-1.5 justify-center mb-3">
          ${examples.map((ex, i) => `<button type="button" data-i="${i}" class="split-btn px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-teal-400 font-extrabold text-sm text-white">${rt(ex.n)}</button>`).join('')}
        </div>
        <div id="split-stage" class="p-4 rounded-xl bg-slate-900 border-2 border-teal-500/60 text-center space-y-2">
          <div class="text-lg md:text-xl font-black text-white">${rt(75)} = ${rt(25)} &times; ${rt(3)} = <span class="text-yellow-300">5${rt(3)}</span></div>
          <div class="text-xs text-slate-300">25 is the largest square factor of 75, and ${rt(25)} = 5!</div>
        </div>`;
      body.querySelectorAll('.split-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          playSound('click');
          const ex = examples[parseInt(btn.dataset.i, 10)];
          $('split-stage').innerHTML = `
            <div class="text-lg md:text-xl font-black text-white">${rt(ex.n)} = <span class="text-emerald-400">${rt(ex.sq)}</span> &times; ${rt(ex.rem)} = <span class="text-yellow-300">${ex.out}${rt(ex.rem)}</span></div>
            <div class="text-xs text-slate-300">${ex.sq} is the largest square factor of ${ex.n} (${ex.sq} × ${ex.rem} = ${ex.n}), and ${rt(ex.sq)} = ${ex.out}!</div>`;
        });
      });
    } else if (level.learnType === 'mult-div-rules') {
      body.innerHTML = `
        <div class="space-y-3 text-sm text-slate-200">
          <div class="p-3 rounded-xl bg-slate-900 border border-teal-500/50">
            <div class="font-black text-teal-300 mb-1">1. Multiplying Surds</div>
            <div class="text-base font-bold">${rt('a')} &times; ${rt('b')} = ${rt('a &times; b')}</div>
            <div class="text-xs text-slate-300 mt-1">Example: 2${rt(3)} &times; 3${rt(5)} = (2&times;3)${rt('3&times;5')} = <strong class="text-yellow-300">6${rt(15)}</strong> (outside &times; outside, inside &times; inside!).</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900 border border-cyan-500/50">
            <div class="font-black text-cyan-300 mb-1">2. Dividing Surds</div>
            <div class="text-base font-bold">${rt('a')} &divide; ${rt('b')} = ${rt('a &divide; b')}</div>
            <div class="text-xs text-slate-300 mt-1">Example: 10${rt(8)} &divide; 2${rt(2)} = (10&divide;2)${rt('8&divide;2')} = 5${rt(4)} = 5 &times; 2 = <strong class="text-yellow-300">10</strong>.</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900 border border-amber-500/50">
            <div class="font-black text-amber-300 mb-1">3. Always Simplify at the End!</div>
            <div class="text-xs text-slate-300">${rt(5)} &times; ${rt(10)} = ${rt(50)} = ${rt(25)} &times; ${rt(2)} = <strong class="text-yellow-300">5${rt(2)}</strong>.</div>
          </div>
        </div>`;
    } else if (level.learnType === 'misconception-buster') {
      body.innerHTML = `
        <div class="space-y-3 text-sm text-slate-200">
          <div class="p-3.5 rounded-xl bg-rose-950/70 border-2 border-rose-500/70">
            <div class="font-black text-rose-300 mb-1">&#10060; Biggest GCSE Trap: ${rt(2)} + ${rt(8)} &ne; ${rt(10)}!</div>
            <div class="text-xs text-rose-100">Check with decimals: ${rt(2)} &approx; 1.41 and ${rt(8)} &approx; 2.83 &rarr; sum is <strong>4.24</strong>.<br>But ${rt(10)} &approx; <strong>3.16</strong> — completely different!</div>
          </div>
          <div class="p-3.5 rounded-xl bg-emerald-950/70 border-2 border-emerald-500/70">
            <div class="font-black text-emerald-300 mb-1">&#9989; How to Add/Subtract Surds Properly</div>
            <div class="text-xs md:text-sm text-emerald-100 space-y-1">
              <div><strong>Step 1:</strong> Simplify each surd first &rarr; ${rt(8)} = 2${rt(2)}.</div>
              <div><strong>Step 2:</strong> Collect <em>like surds</em> just like algebra (1x + 2x = 3x):</div>
              <div class="text-base font-black text-yellow-300 pt-1">1${rt(2)} + 2${rt(2)} = 3${rt(2)}</div>
            </div>
          </div>
        </div>`;
    } else if (level.learnType === 'grid-method') {
      body.innerHTML = `
        <div class="space-y-3 text-sm text-slate-200">
          <p>Use a <strong>2&times;2 Grid</strong> so you never miss the middle terms! Example: <strong>(3 + ${rt(8)})(4 + ${rt(2)})</strong></p>
          <div class="grid grid-cols-3 gap-1.5 text-center font-bold max-w-xs mx-auto">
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
          <div class="p-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/60 text-center font-bold text-emerald-200">
            Add the 4 boxes: (12 + 4) + (3${rt(2)} + 8${rt(2)}) = <span class="text-yellow-300">16 + 11${rt(2)}</span>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-900 border border-cyan-500/50 text-xs text-cyan-100">
            <strong>Shortcut (Difference of Two Squares):</strong> (5 + ${rt(2)})(5 &minus; ${rt(2)}) = 5² &minus; (${rt(2)})² = 25 &minus; 2 = <strong>23</strong>!
          </div>
        </div>`;
    } else if (level.learnType === 'rationalise-visual') {
      body.innerHTML = `
        <div class="space-y-3 text-sm text-slate-200">
          <div class="p-3 rounded-xl bg-slate-900 border border-teal-500/50">
            <div class="font-black text-teal-300 mb-1">Type 1: Single Surd on the Bottom</div>
            <div class="text-xs md:text-sm">Multiply top and bottom by the surd (that's just multiplying by 1!):</div>
            <div class="mt-1.5 text-center font-bold text-base">${frac('15', rt(5))} &times; ${frac(rt(5), rt(5))} = ${frac(`15${rt(5)}`, '5')} = <span class="text-yellow-300">3${rt(5)}</span></div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900 border border-amber-500/50">
            <div class="font-black text-amber-300 mb-1">Type 2 (Grade 8–9 / Level 2): Conjugate Pair</div>
            <div class="text-xs md:text-sm">Flip the sign in the denominator so the middle surds cancel out!</div>
            <div class="mt-1.5 text-center font-bold text-sm">${frac('6', `2 &minus; ${rt(3)}`)} &times; ${frac(`2 + ${rt(3)}`, `2 + ${rt(3)}`)} = ${frac(`6(2 + ${rt(3)})`, '4 &minus; 3')} = <span class="text-yellow-300">12 + 6${rt(3)}</span></div>
          </div>
        </div>`;
    } else {
      body.innerHTML = `
        <div class="space-y-2.5 text-sm text-slate-200">
          <div class="p-3 rounded-xl bg-slate-900 border border-teal-500/50">
            <strong class="text-teal-300">1. Geometry with Surds:</strong> Perimeter adds all 4 sides (collect like surds); Area multiplies length &times; width (${rt(2)} &times; ${rt(2)} = 2).
          </div>
          <div class="p-3 rounded-xl bg-slate-900 border border-cyan-500/50">
            <strong class="text-cyan-300">2. Mixed Fractions:</strong> Split ${frac(`10 &minus; ${rt(32)}`, rt(2))} into two separate fractions before simplifying!
          </div>
          <div class="p-3 rounded-xl bg-slate-900 border border-amber-500/50">
            <strong class="text-amber-300">3. Finding Unknowns (a, b, c, d):</strong> Simplify the left side completely, then match the whole-number part and the surd part separately.
          </div>
        </div>`;
    }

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
