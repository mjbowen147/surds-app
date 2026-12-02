/**
 * Evergreen Content Module: KS4 Number — Surds (GCSE Higher, iGCSE Higher & Level 2 FM)
 * 7 progressive levels inspired by GCSE / Corbettmaths Higher & Further Maths papers.
 */
(function () {
  // Helper to render crisp GCSE-style surd notation without external libraries
  function rt(n) {
    return `<span class="math-surd"><span class="rad">&radic;</span><span class="rad-bar">${n}</span></span>`;
  }
  function frac(top, bot) {
    return `<span class="math-frac"><span class="frac-top">${top}</span><span class="frac-bot">${bot}</span></span>`;
  }
  function sup(base, exp) {
    return `${base}<sup class="math-sup">${exp}</sup>`;
  }

  // Largest square factor helper for smart misconception detection
  function simplifySurd(n) {
    let out = 1;
    let rem = n;
    for (let k = Math.floor(Math.sqrt(n)); k >= 2; k--) {
      if (rem % (k * k) === 0) {
        out = k;
        rem = rem / (k * k);
        break;
      }
    }
    return { out, rem };
  }

  function gcd(a, b) {
    a = Math.abs(a);
    b = Math.abs(b);
    while (b) { const t = b; b = a % b; a = t; }
    return a || 1;
  }

  // Standard checker for a√b form
  function checkSurdForm(ansOut, ansIn, user, extraMistakes) {
    const rawA = (user.a ?? '').toString().trim();
    const rawB = (user.b ?? '').toString().trim();
    const a = rawA === '' ? 1 : Number(rawA);
    const b = Number(rawB);

    if (Number.isNaN(a) || Number.isNaN(b) || rawB === '') {
      return { ok: false, feedback: 'Enter a number inside the square root box (and a number in front if needed).' };
    }
    if (a === ansOut && b === ansIn) {
      return { ok: true, feedback: `Spot on! ${ansOut === 1 ? '' : ansOut}${rt(ansIn)} is fully simplified.` };
    }
    // Check if algebraically equal but NOT fully simplified!
    if (a > 0 && b > 0 && a * a * b === ansOut * ansOut * ansIn) {
      const { out } = simplifySurd(b);
      if (out > 1) {
        return {
          ok: false,
          almost: true,
          feedback: `You're super close! ${a}${rt(b)} has the right value, but ${rt(b)} still has a square factor (${out * out}). Simplify it one step further!`
        };
      }
    }
    // Check specific custom misconception traps
    if (extraMistakes) {
      const msg = extraMistakes(a, b);
      if (msg) return { ok: false, feedback: msg };
    }
    if (a === ansIn && b === ansOut) {
      return { ok: false, feedback: `Careful — you swapped the outside and inside numbers! The square root of the square number goes outside.` };
    }
    return { ok: false, feedback: `Not quite yet — try checking your square factors, or tap Hint for a nudge!` };
  }

  // Standard checker for a + b√c (where sign is handled by b being positive or negative)
  function checkBinomForm(ansA, ansB, ansC, user, showSignSelect) {
    const a = Number((user.a ?? '').toString().trim());
    let b = Number((user.b ?? '').toString().trim());
    const c = Number((user.c ?? '').toString().trim());
    if (showSignSelect && user.sign === '-') b = -Math.abs(b);

    if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || user.a === '' || user.b === '' || user.c === '') {
      return { ok: false, feedback: 'Fill in all boxes before checking your answer.' };
    }
    if (a === ansA && b === ansB && c === ansC) {
      return { ok: true, feedback: 'Brilliant! Every term is simplified and combined cleanly.' };
    }
    if (a === ansA && b === -ansB && c === ansC) {
      return { ok: false, almost: true, feedback: 'Watch the + / − sign on the surd term! Double-check the middle terms.' };
    }
    if (a === ansA && b * b * c === ansB * ansB * ansC && Math.sign(b) === Math.sign(ansB)) {
      return { ok: false, almost: true, feedback: `Almost there! Your surd part has the right value, but ${rt(c)} can be simplified further.` };
    }
    if (b === ansB && c === ansC && a !== ansA) {
      return { ok: false, almost: true, feedback: `Your surd term is right! Recheck the whole-number part (remember ${rt('k')} × ${rt('k')} = k).` };
    }
    return { ok: false, feedback: 'Not quite — expand each pair carefully (try the 2×2 grid in Learn or tap Hint!).' };
  }

  // Standard checker for integer answer
  function checkInt(ans, user, customTrap) {
    const raw = (user.val ?? '').toString().trim();
    if (raw === '' || Number.isNaN(Number(raw))) {
      return { ok: false, feedback: 'Type a whole number in the answer box.' };
    }
    const val = Number(raw);
    if (val === ans) {
      return { ok: true, feedback: `Yes! Exact answer: ${ans}.` };
    }
    if (customTrap) {
      const msg = customTrap(val);
      if (msg) return { ok: false, feedback: msg };
    }
    return { ok: false, feedback: 'Not quite — give it another go or tap Hint for Step 1!' };
  }

  // Standard checker for pair (a and b)
  function checkPair(ansA, ansB, user, labels) {
    const rawA = (user.a ?? '').toString().trim();
    const rawB = (user.b ?? '').toString().trim();
    if (rawA === '' || rawB === '' || Number.isNaN(Number(rawA)) || Number.isNaN(Number(rawB))) {
      return { ok: false, feedback: `Enter integer values for both ${labels[0]} and ${labels[1]}.` };
    }
    const a = Number(rawA);
    const b = Number(rawB);
    if (a === ansA && b === ansB) {
      return { ok: true, feedback: `Spot on! ${labels[0]} = ${ansA} and ${labels[1]} = ${ansB}.` };
    }
    if (a === ansA) {
      return { ok: false, almost: true, feedback: `You got ${labels[0]} = ${ansA} right! Double-check ${labels[1]}.` };
    }
    if (b === ansB) {
      return { ok: false, almost: true, feedback: `You got ${labels[1]} = ${ansB} right! Double-check ${labels[0]}.` };
    }
    return { ok: false, feedback: 'Not quite — try matching the whole-number part and the surd part separately.' };
  }

  // Standard checker for (a√b)/c
  function checkFracSurd(ansA, ansB, ansC, user) {
    const rawA = (user.a ?? '').toString().trim();
    const rawB = (user.b ?? '').toString().trim();
    const rawC = (user.c ?? '').toString().trim();
    const a = rawA === '' ? 1 : Number(rawA);
    const b = Number(rawB);
    const c = Number(rawC);
    if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || rawB === '' || rawC === '' || c === 0) {
      return { ok: false, feedback: 'Fill in the numerator and denominator boxes.' };
    }
    if (a === ansA && b === ansB && c === ansC) {
      return { ok: true, feedback: 'Cleanly rationalised and simplified!' };
    }
    // Equal value but unsimplified fraction
    if (b === ansB && a * ansC === ansA * c && c > 0) {
      const g = gcd(a, c);
      return {
        ok: false,
        almost: true,
        feedback: `Right value! Now simplify the fraction ${a}/${c} by dividing top and bottom by ${g}.`
      };
    }
    return { ok: false, feedback: 'Multiply top and bottom by the surd in the denominator, then simplify the fraction.' };
  }

  // =========================================================================
  // LEVEL DEFINITIONS (L1 – L7)
  // =========================================================================
  const LEVELS = [
    // -----------------------------------------------------------------------
    // LEVEL 1: What is a Surd? & Square Numbers
    // -----------------------------------------------------------------------
    {
      id: 1,
      shortTitle: 'L1 · What is a Surd?',
      title: 'Level 1: What is a Surd? & Square Numbers',
      badge: 'Intro · Confidence Builder',
      description: 'Tell exact square roots apart from irrational surds, and master (√a)² = a.',
      learnType: 'surd-explorer',
      questions: [
        {
          id: 'l1-q1',
          promptHtml: `Which of these is a <strong>surd</strong>?`,
          subPrompt: 'A surd is a root that cannot be written as an exact whole number or fraction.',
          inputType: 'mcq',
          options: [
            { label: rt(9), value: '9' },
            { label: rt(16), value: '16' },
            { label: rt(7), value: '7' },
            { label: rt(25), value: '25' }
          ],
          correctValue: '7',
          wrongFeedback: {
            '9': `${rt(9)} = 3 (an exact whole number, because 3 × 3 = 9), so it is NOT a surd!`,
            '16': `${rt(16)} = 4 (exact!), so it is NOT a surd.`,
            '25': `${rt(25)} = 5 (exact!), so it is NOT a surd.`
          },
          hints: [
            'Check which number is NOT a square number (1, 4, 9, 16, 25, 36...).',
            `${rt(9)} = 3, ${rt(16)} = 4, ${rt(25)} = 5. What about ${rt(7)}?`,
            `7 is not a square number, so ${rt(7)} ≈ 2.64575... goes on forever. Therefore ${rt(7)} is the surd!`
          ]
        },
        {
          id: 'l1-q2',
          promptHtml: `Which of these is <strong>NOT</strong> a surd?`,
          subPrompt: 'Spot the hidden square number!',
          inputType: 'mcq',
          options: [
            { label: rt(12), value: '12' },
            { label: rt(49), value: '49' },
            { label: rt(18), value: '18' },
            { label: rt(50), value: '50' }
          ],
          correctValue: '49',
          wrongFeedback: {
            '12': `12 isn't a square number (3² = 9 and 4² = 16), so ${rt(12)} IS a surd.`,
            '18': `18 isn't a square number (4² = 16 and 5² = 25), so ${rt(18)} IS a surd.`,
            '50': `50 isn't a square number (7² = 49 and 8² = 64), so ${rt(50)} IS a surd.`
          },
          hints: [
            'List the square numbers: 1, 4, 9, 16, 25, 36, 49, 64...',
            '7 × 7 = 49, so one of these roots simplifies to a whole number.',
            `${rt(49)} = 7 exactly, so ${rt(49)} is rational — NOT a surd!`
          ]
        },
        {
          id: 'l1-q3',
          promptHtml: `Simplify ${sup(`(${rt(3)})`, 2)}`,
          subPrompt: 'Remember what squaring a square root does!',
          inputType: 'int',
          check: (u) => checkInt(3, u, (v) => v === 9 ? `Careful! (${rt(3)})² means ${rt(3)} × ${rt(3)} = ${rt(9)} = 3, not 9.` : null),
          hints: [
            'Squaring and square-rooting are exact opposites (inverse operations).',
            `${sup(`(${rt(3)})`, 2)} = ${rt(3)} × ${rt(3)} = ${rt(9)}.`,
            `Since ${rt(9)} = 3, the answer is simply 3.`
          ]
        },
        {
          id: 'l1-q4',
          promptHtml: `Simplify ${sup(`(${rt(11)})`, 2)}`,
          subPrompt: 'Enter the exact whole number.',
          inputType: 'int',
          check: (u) => checkInt(11, u, (v) => v === 121 ? `You squared 11 instead of ${rt(11)}! The square and square root cancel each other out.` : null),
          hints: [
            `For any positive number a, (${rt('a')})² = a.`,
            `${rt(11)} × ${rt(11)} cancels the square root completely.`,
            `(${rt(11)})² = 11.`
          ]
        },
        {
          id: 'l1-q5',
          promptHtml: `What is the <strong>largest square number</strong> that divides exactly into <strong>72</strong>?`,
          subPrompt: 'This is the key skill for simplifying surds in Level 2!',
          inputType: 'mcq',
          options: [
            { label: '4', value: '4' },
            { label: '9', value: '9' },
            { label: '16', value: '16' },
            { label: '36', value: '36' }
          ],
          correctValue: '36',
          wrongFeedback: {
            '4': '4 does divide into 72 (72 = 4 × 18), but is there an even BIGGER square factor?',
            '9': '9 divides into 72 (72 = 9 × 8), but 8 still has a square factor (4)! Look for a bigger one.',
            '16': '16 × 4 = 64 and 16 × 5 = 80, so 16 does not divide evenly into 72.'
          },
          hints: [
            'Test the square numbers below 72 from largest to smallest: 64, 49, 36, 25, 16, 9, 4.',
            'Does 36 go into 72? Try 36 × 2!',
            '36 × 2 = 72, and 36 = 6² is the largest square factor of 72.'
          ]
        },
        {
          id: 'l1-q6',
          promptHtml: `Work out the exact value of ${sup(`(${rt(2)})`, 4)}`,
          subPrompt: 'GCSE Paper question (1 mark). Think of it as two pairs!',
          inputType: 'int',
          check: (u) => checkInt(4, u, (v) => v === 16 ? `Careful — that's 2⁴, not (${rt(2)})⁴! Pair them up: (${rt(2)} × ${rt(2)}) × (${rt(2)} × ${rt(2)}).` : null),
          hints: [
            `Write it out as ${rt(2)} × ${rt(2)} × ${rt(2)} × ${rt(2)}.`,
            `Each pair ${rt(2)} × ${rt(2)} equals 2.`,
            `So (${rt(2)})⁴ = 2 × 2 = 4.`
          ]
        },
        {
          id: 'l1-q7',
          promptHtml: `Which pair of numbers multiplies to <strong>75</strong> where the first number is a <strong>square number</strong>?`,
          subPrompt: 'Spotting the square factor unlocks simplifying!',
          inputType: 'mcq',
          options: [
            { label: '15 × 5', value: '15x5' },
            { label: '25 × 3', value: '25x3' },
            { label: '9 × 8', value: '9x8' },
            { label: '36 × 2', value: '36x2' }
          ],
          correctValue: '25x3',
          wrongFeedback: {
            '15x5': '15 × 5 = 75, true — but neither 15 nor 5 is a square number!',
            '9x8': '9 × 8 = 72, not 75.',
            '36x2': '36 × 2 = 72, not 75.'
          },
          hints: [
            'Check which square number (4, 9, 16, 25, 36, 49) divides into 75.',
            'Think of money: three 25p coins make 75p!',
            '25 × 3 = 75, and 25 = 5² is a square number.'
          ]
        }
      ]
    },

    // -----------------------------------------------------------------------
    // LEVEL 2: Simplifying Surds
    // -----------------------------------------------------------------------
    {
      id: 2,
      shortTitle: 'L2 · Simplifying',
      title: 'Level 2: Simplifying Surds',
      badge: 'Grade 5–6 · Core Skill',
      description: 'Split a surd into √(largest square) × √(leftover) to write it in the form a√b.',
      learnType: 'factor-splitter',
      questions: [
        {
          id: 'l2-q1',
          promptHtml: `Express ${rt(8)} in its simplest form.`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(2, 2, u),
          hints: [
            'Find the largest square number that divides into 8 (try 4!).',
            `${rt(8)} = ${rt(4)} × ${rt(2)}.`,
            `Since ${rt(4)} = 2, ${rt(8)} = 2${rt(2)}.`
          ]
        },
        {
          id: 'l2-q2',
          promptHtml: `Express ${rt(75)} in its simplest form.`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(5, 3, u),
          hints: [
            'Which square number (4, 9, 16, 25, 36, 49) divides into 75?',
            `${rt(75)} = ${rt(25)} × ${rt(3)}.`,
            `Since ${rt(25)} = 5, ${rt(75)} = 5${rt(3)}.`
          ]
        },
        {
          id: 'l2-q3',
          promptHtml: `Express ${rt(32)} in its simplest form.`,
          subPrompt: `Write in the form a${rt('b')} — watch out for the LARGEST square factor!`,
          inputType: 'surd',
          check: (u) => checkSurdForm(4, 2, u),
          hints: [
            '4 goes into 32, but 16 is a BIGGER square factor of 32!',
            `${rt(32)} = ${rt(16)} × ${rt(2)}.`,
            `Since ${rt(16)} = 4, ${rt(32)} = 4${rt(2)}.`
          ]
        },
        {
          id: 'l2-q4',
          promptHtml: `Express ${rt(50)} in its simplest form.`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(5, 2, u),
          hints: [
            '50 is 25 × 2, and 25 is a square number.',
            `${rt(50)} = ${rt(25)} × ${rt(2)}.`,
            `${rt(25)} = 5, so ${rt(50)} = 5${rt(2)}.`
          ]
        },
        {
          id: 'l2-q5',
          promptHtml: `Express ${rt(200)} in its simplest form.`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(10, 2, u),
          hints: [
            'Look for a huge square number inside 200: 100 = 10²!',
            `${rt(200)} = ${rt(100)} × ${rt(2)}.`,
            `${rt(100)} = 10, so ${rt(200)} = 10${rt(2)}.`
          ]
        },
        {
          id: 'l2-q6',
          promptHtml: `Express ${rt(48)} in its simplest form.`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(4, 3, u),
          hints: [
            'Check 4, 9, 16, 25, 36: 16 × 3 = 48!',
            `${rt(48)} = ${rt(16)} × ${rt(3)}.`,
            `${rt(16)} = 4, so ${rt(48)} = 4${rt(3)}.`
          ]
        },
        {
          id: 'l2-q7',
          promptHtml: `Express ${rt(72)} in its simplest form.`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(6, 2, u),
          hints: [
            '9 × 8 = 72 works, OR go straight to the biggest square: 36 × 2 = 72!',
            `${rt(72)} = ${rt(36)} × ${rt(2)}.`,
            `${rt(36)} = 6, so ${rt(72)} = 6${rt(2)}.`
          ]
        },
        {
          id: 'l2-q8',
          promptHtml: `Simplify 3${rt(12)}`,
          subPrompt: `Simplify ${rt(12)} first, then multiply the outside numbers!`,
          inputType: 'surd',
          check: (u) => checkSurdForm(6, 3, u, (a, b) => (a === 5 && b === 3) ? 'Remember to MULTIPLY the outside numbers (3 × 2 = 6), not add them!' : null),
          hints: [
            `First simplify ${rt(12)} = ${rt(4)} × ${rt(3)} = 2${rt(3)}.`,
            `Now multiply by the 3 in front: 3 × 2${rt(3)}.`,
            `3 × 2${rt(3)} = 6${rt(3)}.`
          ]
        }
      ]
    },

    // -----------------------------------------------------------------------
    // LEVEL 3: Multiplying & Dividing Surds
    // -----------------------------------------------------------------------
    {
      id: 3,
      shortTitle: 'L3 · Multiply & Divide',
      title: 'Level 3: Multiplying & Dividing Surds',
      badge: 'Grade 6 · Core Rules',
      description: 'Use √a × √b = √(ab) and √a ÷ √b = √(a ÷ b), multiplying outside by outside and inside by inside.',
      learnType: 'mult-div-rules',
      questions: [
        {
          id: 'l3-q1',
          promptHtml: `Evaluate ${rt(3)} &times; ${rt(7)}`,
          subPrompt: 'Leave your answer as a single simplified surd (leave front box blank or 1).',
          inputType: 'surd',
          check: (u) => checkSurdForm(1, 21, u),
          hints: [
            `Use the rule ${rt('a')} × ${rt('b')} = ${rt('a × b')}.`,
            `Multiply inside the roots: 3 × 7 = 21.`,
            `${rt(3)} × ${rt(7)} = ${rt(21)} (21 has no square factors, so it's fully simplified!).`
          ]
        },
        {
          id: 'l3-q2',
          promptHtml: `Evaluate ${rt(24)} &divide; ${rt(6)}`,
          subPrompt: 'Give your answer as an exact whole number.',
          inputType: 'int',
          check: (u) => checkInt(2, u, (v) => v === 4 ? `You did 24 ÷ 6 = 4, which is INSIDE the square root! Now take ${rt(4)} = 2.` : null),
          hints: [
            `Use ${rt('a')} ÷ ${rt('b')} = ${rt('a ÷ b')}.`,
            `24 ÷ 6 = 4, so you get ${rt(4)}.`,
            `${rt(4)} = 2.`
          ]
        },
        {
          id: 'l3-q3',
          promptHtml: `Evaluate 2${rt(3)} &times; 3${rt(5)}`,
          subPrompt: 'Outside × outside, inside × inside!',
          inputType: 'surd',
          check: (u) => checkSurdForm(6, 15, u, (a, b) => (a === 5 && b === 15) ? 'Multiply the outside numbers (2 × 3 = 6), don\'t add them!' : null),
          hints: [
            'Multiply the numbers outside the roots: 2 × 3.',
            `Multiply the numbers inside the roots: ${rt(3)} × ${rt(5)} = ${rt(15)}.`,
            `2 × 3 = 6 and ${rt(3)} × ${rt(5)} = ${rt(15)}, giving 6${rt(15)}.`
          ]
        },
        {
          id: 'l3-q4',
          promptHtml: `Evaluate 10${rt(8)} &divide; 2${rt(2)}`,
          subPrompt: 'Divide outside by outside, inside by inside — then simplify!',
          inputType: 'int',
          check: (u) => checkInt(10, u, (v) => v === 20 ? `Almost! 10 ÷ 2 = 5 and ${rt(8)} ÷ ${rt(2)} = ${rt(4)} = 2 (not 4). So 5 × 2 = 10.` : null),
          hints: [
            `Outside: 10 ÷ 2 = 5. Inside: ${rt(8)} ÷ ${rt(2)} = ${rt(4)}.`,
            `Simplify ${rt(4)} = 2.`,
            `5 × 2 = 10.`
          ]
        },
        {
          id: 'l3-q5',
          promptHtml: `Simplify ${rt(5)} &times; ${rt(10)}`,
          subPrompt: `Multiply first, then simplify into the form a${rt('b')}!`,
          inputType: 'surd',
          check: (u) => checkSurdForm(5, 2, u),
          hints: [
            `${rt(5)} × ${rt(10)} = ${rt(50)}.`,
            `Now simplify ${rt(50)} using the largest square factor (25): ${rt(25)} × ${rt(2)}.`,
            `${rt(25)} × ${rt(2)} = 5${rt(2)}.`
          ]
        },
        {
          id: 'l3-q6',
          promptHtml: `Write ${rt(6)} &times; ${rt(8)} in the form a${rt(3)}`,
          subPrompt: 'GCSE Exam Question (2 marks).',
          inputType: 'surd',
          check: (u) => checkSurdForm(4, 3, u),
          hints: [
            `Multiply inside: ${rt(6)} × ${rt(8)} = ${rt(48)}.`,
            `Split 48 using 16 × 3: ${rt(48)} = ${rt(16)} × ${rt(3)}.`,
            `${rt(16)} = 4, so the answer is 4${rt(3)}.`
          ]
        },
        {
          id: 'l3-q7',
          promptHtml: `Evaluate ${rt(2)} &times; ${rt(32)}`,
          subPrompt: 'Give your answer as an exact whole number.',
          inputType: 'int',
          check: (u) => checkInt(8, u, (v) => v === 64 ? `64 is inside the square root! Don't forget to take ${rt(64)} = 8.` : null),
          hints: [
            `Combine under one root: ${rt(2)} × ${rt(32)} = ${rt('2 × 32')}.`,
            `2 × 32 = 64, so we have ${rt(64)}.`,
            `${rt(64)} = 8.`
          ]
        }
      ]
    },

    // -----------------------------------------------------------------------
    // LEVEL 4: Adding & Subtracting Surds (incl. Misconception Checks!)
    // -----------------------------------------------------------------------
    {
      id: 4,
      shortTitle: 'L4 · Add & Subtract',
      title: 'Level 4: Adding & Subtracting Surds',
      badge: 'Grade 6–7 · Like Surds',
      description: 'Simplify each surd first so they share the same root, then collect like surds just like algebra.',
      learnType: 'misconception-buster',
      questions: [
        {
          id: 'l4-q1',
          promptHtml: `Tilly says ${rt(2)} + ${rt(8)} = ${rt(10)} because 2 + 8 = 10.<br><span class="text-sm text-amber-300 font-semibold">Is Tilly correct?</span>`,
          subPrompt: 'Classic GCSE misconception question!',
          inputType: 'mcq',
          options: [
            { label: `No — ${rt(8)} = 2${rt(2)}, so ${rt(2)} + 2${rt(2)} = 3${rt(2)}`, value: 'correct' },
            { label: `Yes — you just add the numbers inside the roots`, value: 'wrong1' },
            { label: `No — ${rt(2)} + ${rt(8)} = ${rt(16)} = 4`, value: 'wrong2' },
            { label: `No — you can never add two different surds`, value: 'wrong3' }
          ],
          correctValue: 'correct',
          wrongFeedback: {
            wrong1: `You can multiply inside roots (${rt(2)} × ${rt(8)} = ${rt(16)}), NEVER add inside roots! Check: ${rt(2)} ≈ 1.41, ${rt(8)} ≈ 2.83 → sum ≈ 4.24, but ${rt(10)} ≈ 3.16.`,
            wrong2: `Careful — ${rt(2)} × ${rt(8)} = ${rt(16)} = 4, not ${rt(2)} + ${rt(8)}!`,
            wrong3: `You CAN add them once you simplify ${rt(8)} into 2${rt(2)} — then they become like surds!`
          },
          hints: [
            `You can only add/subtract LIKE surds (same number under the root).`,
            `Simplify ${rt(8)} first: ${rt(8)} = ${rt(4)} × ${rt(2)} = 2${rt(2)}.`,
            `Now collect like surds: 1${rt(2)} + 2${rt(2)} = 3${rt(2)} (which is ${rt(18)}, NOT ${rt(10)}!).`
          ]
        },
        {
          id: 'l4-q2',
          promptHtml: `Simplify fully: ${rt(50)} + ${rt(32)}`,
          subPrompt: `Simplify each surd into ?${rt(2)} first, then add!`,
          inputType: 'surd',
          check: (u) => checkSurdForm(9, 2, u, (a, b) => (a === 1 && b === 82) ? `Remember: NEVER add inside the square roots! Simplify ${rt(50)} and ${rt(32)} separately first.` : null),
          hints: [
            `Simplify ${rt(50)} = ${rt(25)} × ${rt(2)} = 5${rt(2)}.`,
            `Simplify ${rt(32)} = ${rt(16)} × ${rt(2)} = 4${rt(2)}.`,
            `Add like surds: 5${rt(2)} + 4${rt(2)} = 9${rt(2)}.`
          ]
        },
        {
          id: 'l4-q3',
          promptHtml: `Simplify fully: ${rt(80)} + ${rt(20)}`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(6, 5, u, (a, b) => (a === 10 && b === 1) ? `Trap alert! ${rt(80)} + ${rt(20)} is NOT ${rt(100)}! Simplify each surd first.` : null),
          hints: [
            `Both 80 and 20 divide by 5: 80 = 16 × 5 and 20 = 4 × 5.`,
            `${rt(80)} = 4${rt(5)} and ${rt(20)} = 2${rt(5)}.`,
            `4${rt(5)} + 2${rt(5)} = 6${rt(5)}.`
          ]
        },
        {
          id: 'l4-q4',
          promptHtml: `Simplify fully: ${rt(200)} &minus; ${rt(72)}`,
          subPrompt: `Write in the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(4, 2, u),
          hints: [
            `Simplify ${rt(200)} = ${rt(100)} × ${rt(2)} = 10${rt(2)}.`,
            `Simplify ${rt(72)} = ${rt(36)} × ${rt(2)} = 6${rt(2)}.`,
            `10${rt(2)} − 6${rt(2)} = 4${rt(2)}.`
          ]
        },
        {
          id: 'l4-q5',
          promptHtml: `Express ${rt(2)} + ${rt(98)} in the form a${rt(2)}`,
          subPrompt: 'GCSE Exam Question (2 marks). Remember √2 = 1√2!',
          inputType: 'surd',
          check: (u) => checkSurdForm(8, 2, u, (a, b) => (a === 7 && b === 2) ? `You simplified ${rt(98)} = 7${rt(2)} — don't forget to add the 1${rt(2)} at the start!` : null),
          hints: [
            `98 = 49 × 2, and 49 = 7².`,
            `${rt(98)} = ${rt(49)} × ${rt(2)} = 7${rt(2)}.`,
            `1${rt(2)} + 7${rt(2)} = 8${rt(2)}.`
          ]
        },
        {
          id: 'l4-q6',
          promptHtml: `Simplify fully: 3${rt(12)} + ${rt(75)}`,
          subPrompt: 'GCSE Exam Question (3 marks).',
          inputType: 'surd',
          check: (u) => checkSurdForm(11, 3, u),
          hints: [
            `${rt(12)} = 2${rt(3)}, so 3${rt(12)} = 3 × 2${rt(3)} = 6${rt(3)}.`,
            `${rt(75)} = ${rt(25)} × ${rt(3)} = 5${rt(3)}.`,
            `6${rt(3)} + 5${rt(3)} = 11${rt(3)}.`
          ]
        },
        {
          id: 'l4-q7',
          promptHtml: `Write ${rt(150)} + ${rt(24)} in the form k${rt(6)}`,
          subPrompt: 'The question gives you a huge clue: both simplify to ?√6!',
          inputType: 'surd',
          check: (u) => checkSurdForm(7, 6, u),
          hints: [
            `Divide both 150 and 24 by 6: 150 = 25 × 6, and 24 = 4 × 6.`,
            `${rt(150)} = 5${rt(6)} and ${rt(24)} = 2${rt(6)}.`,
            `5${rt(6)} + 2${rt(6)} = 7${rt(6)}.`
          ]
        }
      ]
    },

    // -----------------------------------------------------------------------
    // LEVEL 5: Expanding Brackets with Surds
    // -----------------------------------------------------------------------
    {
      id: 5,
      shortTitle: 'L5 · Brackets',
      title: 'Level 5: Expanding Brackets with Surds',
      badge: 'Grade 7–8 · Algebra + Surds',
      description: 'Expand single & double brackets using the 2×2 grid method and spot Difference of Two Squares.',
      learnType: 'grid-method',
      questions: [
        {
          id: 'l5-q1',
          promptHtml: `Simplify fully: ${rt(3)}(${rt(27)} &minus; ${rt(3)})`,
          subPrompt: 'Expand the bracket — the final answer is a clean whole number!',
          inputType: 'int',
          check: (u) => checkInt(6, u, (v) => v === 12 ? `Watch the minus sign: 9 − 3 = 6 (not 9 + 3)!` : null),
          hints: [
            `Multiply ${rt(3)} by each term inside: ${rt(3)}×${rt(27)} − ${rt(3)}×${rt(3)}.`,
            `${rt(3)} × ${rt(27)} = ${rt(81)} = 9, and ${rt(3)} × ${rt(3)} = 3.`,
            `9 − 3 = 6.`
          ]
        },
        {
          id: 'l5-q2',
          promptHtml: `Evaluate (5 + ${rt(2)})(5 &minus; ${rt(2)})`,
          subPrompt: 'Spot the Difference of Two Squares — the surd terms cancel!',
          inputType: 'int',
          check: (u) => checkInt(23, u, (v) => v === 21 ? `Careful: ${rt(2)} × ${rt(2)} = 2 (not 4), so 25 − 2 = 23!` : null),
          hints: [
            `Use (a + b)(a − b) = a² − b², or multiply all 4 pairs.`,
            `5 × 5 = 25, the +5${rt(2)} and −5${rt(2)} cancel out, and ${rt(2)} × (−${rt(2)}) = −2.`,
            `25 − 2 = 23.`
          ]
        },
        {
          id: 'l5-q3',
          promptHtml: `Expand and simplify ${sup(`(${rt(3)} + ${rt(5)})`, 2)}`,
          subPrompt: `Write in the form a + b${rt('c')}. Remember to write the bracket TWICE!`,
          inputType: 'binom',
          signMode: 'plus',
          check: (u) => checkBinomForm(8, 2, 15, u, false),
          hints: [
            `Write it out as (${rt(3)} + ${rt(5)})(${rt(3)} + ${rt(5)}) — don't forget the middle terms!`,
            `4 products: 3 + ${rt(15)} + ${rt(15)} + 5.`,
            `Collect whole numbers (3 + 5 = 8) and surds (${rt(15)} + ${rt(15)} = 2${rt(15)}) → 8 + 2${rt(15)}.`
          ]
        },
        {
          id: 'l5-q4',
          promptHtml: `Expand and simplify (3 + ${rt(8)})(4 + ${rt(2)})`,
          subPrompt: `Give your answer in the form a + b${rt(2)} (GCSE 4 marks!).`,
          inputType: 'binom',
          signMode: 'plus',
          check: (u) => checkBinomForm(16, 11, 2, u, false),
          hints: [
            `Expand all 4 terms: 3×4 + 3${rt(2)} + 4${rt(8)} + ${rt(8)}×${rt(2)}.`,
            `Simplify: 12 + 3${rt(2)} + 4(2${rt(2)}) + ${rt(16)} = 12 + 3${rt(2)} + 8${rt(2)} + 4.`,
            `Combine: (12 + 4) + (3 + 8)${rt(2)} = 16 + 11${rt(2)}.`
          ]
        },
        {
          id: 'l5-q5',
          promptHtml: `Expand and simplify ${sup(`(${rt(7)} &minus; ${rt(3)})`, 2)}`,
          subPrompt: `Write in the form a − b${rt('c')}.`,
          inputType: 'binom',
          signMode: 'minus',
          check: (u) => checkBinomForm(10, -2, 21, { ...u, sign: '-' }, true),
          hints: [
            `Write as (${rt(7)} − ${rt(3)})(${rt(7)} − ${rt(3)}).`,
            `4 products: 7 − ${rt(21)} − ${rt(21)} + 3 (negative × negative = positive!).`,
            `7 + 3 = 10, and −${rt(21)} − ${rt(21)} = −2${rt(21)}, giving 10 − 2${rt(21)}.`
          ]
        },
        {
          id: 'l5-q6',
          promptHtml: `Expand ${sup(`(8 &minus; ${rt(3)})`, 2)}`,
          subPrompt: `Give your answer in the form a − b${rt(3)}.`,
          inputType: 'binom',
          signMode: 'minus',
          check: (u) => checkBinomForm(67, -16, 3, { ...u, sign: '-' }, true),
          hints: [
            `Write as (8 − ${rt(3)})(8 − ${rt(3)}).`,
            `4 products: 64 − 8${rt(3)} − 8${rt(3)} + 3.`,
            `64 + 3 = 67 and −8${rt(3)} − 8${rt(3)} = −16${rt(3)} → 67 − 16${rt(3)}.`
          ]
        }
      ]
    },

    // -----------------------------------------------------------------------
    // LEVEL 6: Rationalising the Denominator (GCSE Higher + L2 FM)
    // -----------------------------------------------------------------------
    {
      id: 6,
      shortTitle: 'L6 · Rationalising',
      title: 'Level 6: Rationalising Denominators',
      badge: 'Grade 7–9 · & Level 2 FM',
      description: 'Remove surds from the bottom of fractions using √a/√a and conjugate pairs.',
      learnType: 'rationalise-visual',
      questions: [
        {
          id: 'l6-q1',
          promptHtml: `Rationalise the denominator of ${frac('15', rt(5))}`,
          subPrompt: `Simplify fully into the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(3, 5, u),
          hints: [
            `Multiply top and bottom by ${rt(5)}: ${frac(`15${rt(5)}`, `${rt(5)} &times; ${rt(5)}`)}.`,
            `The denominator becomes ${rt(5)} × ${rt(5)} = 5, giving ${frac(`15${rt(5)}`, '5')}.`,
            `Divide 15 ÷ 5 = 3, so the answer is 3${rt(5)}.`
          ]
        },
        {
          id: 'l6-q2',
          promptHtml: `Rationalise the denominator of ${frac('12', rt(3))}`,
          subPrompt: `Simplify fully into the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(4, 3, u),
          hints: [
            `Multiply numerator and denominator by ${rt(3)}.`,
            `You get ${frac(`12${rt(3)}`, '3')}.`,
            `12 ÷ 3 = 4, leaving 4${rt(3)}.`
          ]
        },
        {
          id: 'l6-q3',
          promptHtml: `Rationalise the denominator of ${frac('8', rt(2))}`,
          subPrompt: `Simplify fully into the form a${rt('b')}.`,
          inputType: 'surd',
          check: (u) => checkSurdForm(4, 2, u),
          hints: [
            `Multiply top and bottom by ${rt(2)}.`,
            `This gives ${frac(`8${rt(2)}`, '2')}.`,
            `8 ÷ 2 = 4, so the answer is 4${rt(2)}.`
          ]
        },
        {
          id: 'l6-q4',
          promptHtml: `Rationalise the denominator of ${frac('12', `7${rt(3)}`)}`,
          subPrompt: 'Give your answer as a simplified fraction with a rational denominator.',
          inputType: 'frac-surd',
          check: (u) => checkFracSurd(4, 3, 7, u),
          hints: [
            `You only need to multiply top and bottom by ${rt(3)} (no need to multiply by 7!).`,
            `Top: 12${rt(3)}. Bottom: 7 × ${rt(3)} × ${rt(3)} = 7 × 3 = 21.`,
            `Simplify ${frac(`12${rt(3)}`, '21')} by dividing top & bottom by 3 → ${frac(`4${rt(3)}`, '7')}.`
          ]
        },
        {
          id: 'l6-q5',
          promptHtml: `Write ${frac('6', `2 &minus; ${rt(3)}`)} in the form a + b${rt(3)}`,
          subPrompt: 'Grade 8–9 / Level 2 FM! Multiply top & bottom by the conjugate (2 + √3).',
          inputType: 'binom',
          signMode: 'plus',
          check: (u) => checkBinomForm(12, 6, 3, u, false),
          hints: [
            `Flip the middle sign to get the conjugate: (2 + ${rt(3)}). Multiply top and bottom by (2 + ${rt(3)}).`,
            `Bottom: (2 − ${rt(3)})(2 + ${rt(3)}) = 4 − 3 = 1! Top: 6(2 + ${rt(3)}) = 12 + 6${rt(3)}.`,
            `Dividing by 1 leaves 12 + 6${rt(3)}.`
          ]
        },
        {
          id: 'l6-q6',
          promptHtml: `Write ${frac('16', `${rt(11)} &minus; 3`)} in the form a + b${rt(11)}`,
          subPrompt: 'Grade 8–9 / Level 2 FM! Multiply by the conjugate (√11 + 3).',
          inputType: 'binom',
          signMode: 'plus',
          check: (u) => checkBinomForm(24, 8, 11, u, false),
          hints: [
            `Multiply top and bottom by (${rt(11)} + 3).`,
            `Bottom: (${rt(11)} − 3)(${rt(11)} + 3) = 11 − 9 = 2. Top: 16(${rt(11)} + 3).`,
            `Divide 16 by 2 to get 8(${rt(11)} + 3) = 24 + 8${rt(11)}.`
          ]
        }
      ]
    },

    // -----------------------------------------------------------------------
    // LEVEL 7: Exam-Style & Geometry Problems
    // -----------------------------------------------------------------------
    {
      id: 7,
      shortTitle: 'L7 · Exam & Geometry',
      title: 'Level 7: GCSE Exam-Style & Geometry',
      badge: 'Grade 7–9 · Assessment Ready',
      description: 'Apply surds to rectangles, volumes, combined rationalising, and finding unknown integers.',
      learnType: 'exam-strategy',
      questions: [
        {
          id: 'l7-q1',
          promptHtml: `Find the <strong>perimeter</strong> of this rectangle.`,
          subPrompt: `Give your answer in the form a${rt(2)} cm (GCSE 2 marks).`,
          diagramSvg: `<svg viewBox="0 0 260 92" class="w-56 h-20 mx-auto my-1">
            <rect x="28" y="24" width="160" height="54" fill="rgba(20,184,166,0.16)" stroke="#2dd4bf" stroke-width="2.5" rx="3"/>
            <text x="108" y="16" fill="#fde047" font-size="14" font-weight="800" text-anchor="middle" font-family="Lexend,sans-serif">5√2 cm</text>
            <text x="224" y="56" fill="#fde047" font-size="14" font-weight="800" text-anchor="middle" font-family="Lexend,sans-serif">√2 cm</text>
          </svg>`,
          inputType: 'surd',
          check: (u) => checkSurdForm(12, 2, u, (a, b) => (a === 6 && b === 2) ? 'You added two sides (5√2 + √2 = 6√2) — a rectangle has FOUR sides! Double it.' : null),
          hints: [
            `Perimeter = sum of all 4 sides: 5${rt(2)} + ${rt(2)} + 5${rt(2)} + ${rt(2)}.`,
            `Add the coefficients of ${rt(2)}: 5 + 1 + 5 + 1.`,
            `12${rt(2)} cm.`
          ]
        },
        {
          id: 'l7-q2',
          promptHtml: `Find the <strong>area</strong> of the same rectangle (length 5${rt(2)} cm, width ${rt(2)} cm).`,
          subPrompt: 'Give your answer as an exact whole number (cm²).',
          diagramSvg: `<svg viewBox="0 0 260 92" class="w-56 h-20 mx-auto my-1">
            <rect x="28" y="24" width="160" height="54" fill="rgba(250,204,21,0.14)" stroke="#facc15" stroke-width="2.5" rx="3"/>
            <text x="108" y="16" fill="#fde047" font-size="14" font-weight="800" text-anchor="middle" font-family="Lexend,sans-serif">5√2 cm</text>
            <text x="224" y="56" fill="#fde047" font-size="14" font-weight="800" text-anchor="middle" font-family="Lexend,sans-serif">√2 cm</text>
          </svg>`,
          inputType: 'int',
          check: (u) => checkInt(10, u, (v) => v === 20 ? `Careful: ${rt(2)} × ${rt(2)} = 2, so 5 × 2 = 10.` : null),
          hints: [
            `Area = length × width = 5${rt(2)} × ${rt(2)}.`,
            `${rt(2)} × ${rt(2)} = 2.`,
            `5 × 2 = 10 cm².`
          ]
        },
        {
          id: 'l7-q3',
          promptHtml: `Simplify ${rt(80)} &minus; ${frac('10', rt(5))}`,
          subPrompt: `Write in the form a${rt('b')} (GCSE 3 marks).`,
          inputType: 'surd',
          check: (u) => checkSurdForm(2, 5, u),
          hints: [
            `Simplify ${rt(80)} = ${rt(16)} × ${rt(5)} = 4${rt(5)}.`,
            `Rationalise ${frac('10', rt(5))} = ${frac(`10${rt(5)}`, '5')} = 2${rt(5)}.`,
            `Subtract: 4${rt(5)} − 2${rt(5)} = 2${rt(5)}.`
          ]
        },
        {
          id: 'l7-q4',
          promptHtml: `Given that ${frac(`10 &minus; ${rt(32)}`, rt(2))} = a + b${rt(2)}, find the integers <strong>a</strong> and <strong>b</strong>.`,
          subPrompt: 'GCSE Exam Question (4 marks). Watch the negative sign!',
          inputType: 'pair',
          pairLabels: ['a', 'b'],
          check: (u) => checkPair(-4, 5, u, ['a', 'b']),
          hints: [
            `Split into two fractions: ${frac('10', rt(2))} − ${frac(rt(32), rt(2))}.`,
            `${frac('10', rt(2))} = 5${rt(2)}, and ${frac(rt(32), rt(2))} = ${rt(16)} = 4.`,
            `So 5${rt(2)} − 4 = −4 + 5${rt(2)}, which means a = −4 and b = 5.`
          ]
        },
        {
          id: 'l7-q5',
          promptHtml: `Solve for x: ${rt(300)} &minus; 2${rt('x')} = 4${rt(3)}`,
          subPrompt: 'GCSE Exam Question (3 marks). Simplify √300 first!',
          inputType: 'int',
          check: (u) => checkInt(27, u, (v) => v === 3 ? `You found 2${rt('x')} = 6${rt(3)} → ${rt('x')} = 3${rt(3)}. Now put the 3 back inside the root: 3² × 3 = 27!` : null),
          hints: [
            `Simplify ${rt(300)} = ${rt(100)} × ${rt(3)} = 10${rt(3)}.`,
            `So 10${rt(3)} − 2${rt('x')} = 4${rt(3)} → 2${rt('x')} = 6${rt(3)} → ${rt('x')} = 3${rt(3)}.`,
            `Rewrite 3${rt(3)} as a single root: ${rt('9 × 3')} = ${rt(27)}, so x = 27.`
          ]
        },
        {
          id: 'l7-q6',
          promptHtml: `Given ${sup(`(3 + c${rt(5)})`, 2)} = d + 24${rt(5)}, find the integers <strong>c</strong> and <strong>d</strong>.`,
          subPrompt: 'GCSE Grade 8–9 Question (4 marks). Expand the left side first!',
          inputType: 'pair',
          pairLabels: ['c', 'd'],
          check: (u) => checkPair(4, 89, u, ['c', 'd']),
          hints: [
            `Expand (3 + c${rt(5)})(3 + c${rt(5)}) = 9 + 6c${rt(5)} + 5c².`,
            `Match the ${rt(5)} terms: 6c = 24 → c = 4.`,
            `Substitute c = 4 into the whole-number part: d = 9 + 5(4²) = 9 + 80 = 89.`
          ]
        }
      ]
    }
  ];

  window.EvergreenRegistry.registerTopic({
    id: 'ks4-surds',
    stage: 'ks4',
    strand: 'number',
    title: 'Surds (GCSE Higher & L2)',
    shortTitle: 'Surds',
    description: 'Master simplifying, arithmetic, brackets, rationalising & exam-style surds.',
    levels: LEVELS,
    helpers: { rt, frac, sup }
  });
})();
