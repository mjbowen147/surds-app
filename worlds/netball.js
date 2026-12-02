/**
 * Evergreen Gameplay World: Netball Shootout
 * Implements the standard Evergreen World interface:
 *   mount(canvas, callbacks), unmount(), resize(), onCorrect(), onWrong(),
 *   startRewardTurn(shotsCount, onDone), triggerShot()
 */
(function () {
  const SHOT_SPOTS = [
    { name: 'GS · Close Post', bib: 'GS', xFrac: 0.44, speed: 1.05 },
    { name: 'GS · Mid Circle', bib: 'GS', xFrac: 0.36, speed: 1.15 },
    { name: 'GA · Left Wing', bib: 'GA', xFrac: 0.29, speed: 1.25 },
    { name: 'GA · Top of the D', bib: 'GA', xFrac: 0.24, speed: 1.32 },
    { name: 'GS · Baseline Edge', bib: 'GS', xFrac: 0.40, speed: 1.18 }
  ];

  function createNetballWorld() {
    let canvas = null;
    let ctx = null;
    let callbacks = {};
    let rafId = null;
    let lastTime = 0;

    let W = 1280;
    let H = 720;
    let dpr = 1;

    // World state
    let mode = 'idle'; // 'idle' | 'aiming' | 'flying' | 'result'
    let shotsRemaining = 0;
    let totalTurnShots = 0;
    let turnGoals = 0;
    let spotIndex = 0;
    let onTurnDone = null;

    // Animation timers
    let t = 0;
    let celebrateTimer = 0;
    let wobbleTimer = 0;
    let netSwish = 0; // 0..1 wave amplitude
    let resultTimer = 0;
    let lastOutcome = null; // 'swish' | 'bank' | 'miss'

    // Aiming gauge (0..1 oscillating)
    let gaugePos = 0.5;
    let gaugeDir = 1;

    // Ball physics
    let ball = {
      x: 0, y: 0, vx: 0, vy: 0,
      r: 17, rot: 0, vrot: 0,
      scored: false, rimBounced: false, passedRing: false
    };

    // Confetti & sparks
    let particles = [];

    // Court geometry helpers (computed dynamically from W, H)
    function getGeo() {
      const floorY = H * 0.78;
      const hoopX = W * 0.80;
      const hoopY = H * 0.36;
      const ringRadius = Math.max(24, Math.min(34, W * 0.028));
      const spot = SHOT_SPOTS[spotIndex % SHOT_SPOTS.length];
      const playerX = W * spot.xFrac;
      const playerY = floorY;
      return { floorY, hoopX, hoopY, ringRadius, playerX, playerY, spot };
    }

    function spawnParticles(x, y, count, colors) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 280;
        particles.push({
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 120,
          size: 4 + Math.random() * 6,
          color: colors[i % colors.length],
          life: 1.0,
          decay: 0.7 + Math.random() * 0.6,
          rot: Math.random() * Math.PI * 2
        });
      }
    }

    function resetBallToPlayer() {
      const g = getGeo();
      ball.x = g.playerX + 22;
      ball.y = g.playerY - 82;
      ball.vx = 0;
      ball.vy = 0;
      ball.rot = 0;
      ball.vrot = 0;
      ball.scored = false;
      ball.rimBounced = false;
      ball.passedRing = false;
    }

    // Compute launch velocity for a given gauge accuracy (0.5 = dead-center swish)
    function computeShotVelocity(pos) {
      const g = getGeo();
      const startX = g.playerX + 20;
      const startY = g.playerY - 96;
      const gravity = 980;
      // Target point shifts slightly left/right based on gauge error from 0.5
      const err = pos - 0.5; // -0.5 .. +0.5
      const targetX = g.hoopX + err * (g.ringRadius * 5.2);
      const targetY = g.hoopY - 4;
      const flightTime = 0.88 + Math.abs(g.hoopX - startX) / (W * 2.2);
      const vx = (targetX - startX) / flightTime;
      const vy = (targetY - startY - 0.5 * gravity * flightTime * flightTime) / flightTime;
      return { startX, startY, vx, vy, gravity, err };
    }

    function triggerShot() {
      if (mode !== 'aiming') return false;
      const shot = computeShotVelocity(gaugePos);
      ball.x = shot.startX;
      ball.y = shot.startY;
      ball.vx = shot.vx;
      ball.vy = shot.vy;
      ball.vrot = 7.5;
      ball.scored = false;
      ball.rimBounced = false;
      ball.passedRing = false;

      const absErr = Math.abs(shot.err);
      if (absErr <= 0.11) {
        lastOutcome = 'swish';
      } else if (absErr <= 0.20) {
        lastOutcome = 'rim-in';
      } else {
        lastOutcome = 'miss';
      }

      mode = 'flying';
      if (callbacks.playSound) callbacks.playSound('whoosh');
      if (callbacks.onShotFired) callbacks.onShotFired();
      return true;
    }

    function finishSingleShot(made, kind) {
      mode = 'result';
      resultTimer = 1.45;
      shotsRemaining--;
      if (made) {
        turnGoals++;
        netSwish = 1.0;
        const g = getGeo();
        spawnParticles(g.hoopX, g.hoopY + 12, 34, ['#fde047', '#2dd4bf', '#f472b6', '#ffffff', '#38bdf8']);
        if (callbacks.playSound) callbacks.playSound('swish');
        if (callbacks.onGoalScored) callbacks.onGoalScored(kind, turnGoals, totalTurnShots);
      } else {
        if (callbacks.playSound) callbacks.playSound('rim');
        if (callbacks.onShotMissed) callbacks.onShotMissed(shotsRemaining);
      }
    }

    function update(dt) {
      t += dt;
      if (celebrateTimer > 0) celebrateTimer = Math.max(0, celebrateTimer - dt);
      if (wobbleTimer > 0) wobbleTimer = Math.max(0, wobbleTimer - dt);
      if (netSwish > 0) netSwish = Math.max(0, netSwish - dt * 1.1);

      // Update particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 520 * dt;
        p.rot += 5 * dt;
        p.life -= p.decay * dt;
        if (p.life <= 0) particles.splice(i, 1);
      }

      const g = getGeo();

      if (mode === 'idle') {
        resetBallToPlayer();
        // Gentle idle dribble/bounce in hands
        ball.y += Math.sin(t * 4.2) * 5;
        if (celebrateTimer > 0) {
          ball.y -= Math.abs(Math.sin(t * 14)) * 22;
        }
      } else if (mode === 'aiming') {
        resetBallToPlayer();
        const spd = g.spot.speed;
        gaugePos += gaugeDir * spd * dt;
        if (gaugePos >= 1) { gaugePos = 1; gaugeDir = -1; }
        if (gaugePos <= 0) { gaugePos = 0; gaugeDir = 1; }
      } else if (mode === 'flying') {
        const gravity = 980;
        const prevY = ball.y;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.vy += gravity * dt;
        ball.rot += ball.vrot * dt;

        // Check hoop plane crossing (going downward)
        if (!ball.passedRing && prevY <= g.hoopY && ball.y >= g.hoopY && ball.vy > 0) {
          const distFromCenter = Math.abs(ball.x - g.hoopX);
          if (lastOutcome === 'swish' || distFromCenter < g.ringRadius * 0.72) {
            ball.passedRing = true;
            ball.scored = true;
            ball.vx *= 0.25;
            ball.vy *= 0.65;
            finishSingleShot(true, 'swish');
          } else if (lastOutcome === 'rim-in' && !ball.rimBounced) {
            // Dramatic rim rattle then drop in!
            ball.rimBounced = true;
            ball.vy = -170;
            ball.vx = (g.hoopX - ball.x) * 3.6;
            if (callbacks.playSound) callbacks.playSound('rim');
            lastOutcome = 'swish'; // Next drop goes cleanly through
          } else if (!ball.rimBounced && distFromCenter < g.ringRadius * 1.45) {
            // Bounce off rim
            ball.rimBounced = true;
            ball.vy = -260;
            ball.vx = (ball.x < g.hoopX ? -1 : 1) * (150 + Math.random() * 80);
            if (callbacks.playSound) callbacks.playSound('rim');
          }
        }

        // Floor bounce / out of bounds
        if (ball.y + ball.r >= g.floorY) {
          ball.y = g.floorY - ball.r;
          ball.vy = -Math.abs(ball.vy) * 0.52;
          ball.vx *= 0.78;
          if (!ball.scored && mode === 'flying') {
            finishSingleShot(false, 'miss');
          }
        }
        if (ball.x > W + 80 || ball.x < -80) {
          if (!ball.scored && mode === 'flying') {
            finishSingleShot(false, 'miss');
          }
        }
      } else if (mode === 'result') {
        // Let ball settle on floor
        const gravity = 980;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.vy += gravity * dt;
        ball.rot += ball.vrot * dt;
        if (ball.y + ball.r >= g.floorY) {
          ball.y = g.floorY - ball.r;
          ball.vy = -Math.abs(ball.vy) * 0.45;
          ball.vx *= 0.82;
          ball.vrot *= 0.85;
        }

        resultTimer -= dt;
        if (resultTimer <= 0) {
          if (shotsRemaining > 0) {
            spotIndex = (spotIndex + 1) % SHOT_SPOTS.length;
            gaugePos = 0.15 + Math.random() * 0.2;
            gaugeDir = 1;
            mode = 'aiming';
            if (callbacks.onNextShotReady) {
              callbacks.onNextShotReady(shotsRemaining, SHOT_SPOTS[spotIndex].name);
            }
          } else {
            mode = 'idle';
            const doneCb = onTurnDone;
            onTurnDone = null;
            if (doneCb) doneCb({ goals: turnGoals, total: totalTurnShots });
          }
        }
      }
    }

    function drawCourt(g) {
      // Stadium backdrop gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, g.floorY);
      bgGrad.addColorStop(0, '#071022');
      bgGrad.addColorStop(0.55, '#0f203c');
      bgGrad.addColorStop(1, '#152e52');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, g.floorY);

      // Subtle stadium floodlight beams
      const lights = [0.22, 0.52, 0.82];
      lights.forEach((lx) => {
        const grad = ctx.createRadialGradient(W * lx, 0, 10, W * lx, H * 0.25, H * 0.55);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, g.floorY);
      });

      // Distant stadium stands / subtle spectator dots
      ctx.fillStyle = '#0a162b';
      ctx.fillRect(0, g.floorY - 95, W, 95);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.fillRect(0, g.floorY - 95, W, 3);
      for (let i = 0; i < 38; i++) {
        const sx = (i / 38) * W + 18;
        const bob = celebrateTimer > 0 ? Math.abs(Math.sin(t * 10 + i)) * 7 : Math.sin(t * 1.5 + i) * 1.2;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(45, 212, 191, 0.22)' : 'rgba(148, 163, 184, 0.16)';
        ctx.beginPath();
        ctx.arc(sx, g.floorY - 38 - (i % 2) * 18 - bob, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Netball court floor (rich teal/emerald indoor court)
      const floorGrad = ctx.createLinearGradient(0, g.floorY, 0, H);
      floorGrad.addColorStop(0, '#0d9488');
      floorGrad.addColorStop(0.5, '#0f766e');
      floorGrad.addColorStop(1, '#115e59');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, g.floorY, W, H - g.floorY);

      // Court baseline & side perspective line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, g.floorY + 3);
      ctx.lineTo(W, g.floorY + 3);
      ctx.stroke();

      // Authentic Netball Shooting Circle ("the D") in perspective on the floor
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 3.5;
      ctx.fillStyle = 'rgba(20, 184, 166, 0.28)';
      ctx.beginPath();
      ctx.ellipse(g.hoopX + 35, g.floorY + 18, W * 0.60, H * 0.14, 0, Math.PI * 0.55, Math.PI * 1.04);
      ctx.stroke();
      ctx.restore();

      // Subtle court shine
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, g.floorY + 6, W, 14);
    }

    function drawNetballPostAndHoop(g, layer) {
      // Netball hoop has NO backboard — slender padded post + orange ring + net!
      const postX = g.hoopX + g.ringRadius + 14;
      const ringLeft = g.hoopX - g.ringRadius;
      const ringRight = g.hoopX + g.ringRadius;

      if (layer === 'back') {
        // Post shadow on court
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.beginPath();
        ctx.ellipse(postX, g.floorY + 8, 22, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Main white/silver pole
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(postX - 5, g.hoopY - 4, 10, g.floorY - g.hoopY + 12);

        // Teal safety pad on lower half of post (classic netball post!)
        ctx.fillStyle = '#14b8a6';
        ctx.fillRect(postX - 9, g.floorY - (g.floorY - g.hoopY) * 0.55, 18, (g.floorY - g.hoopY) * 0.55 + 6);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(postX - 9, g.floorY - 26, 18, 8);

        // Short neck bracket connecting post to ring
        ctx.fillStyle = '#f97316';
        ctx.fillRect(ringRight - 2, g.hoopY - 4, postX - ringRight + 2, 8);

        // Back half of ring
        ctx.strokeStyle = '#c2410c';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(g.hoopX, g.hoopY, g.ringRadius, 7, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
        // Animated white netball net mesh
        const netH = g.ringRadius * 1.95;
        const sway = Math.sin(t * 14) * netSwish * 14;
        const flare = netSwish * 10;

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 2;
        const strands = 7;
        for (let i = 0; i <= strands; i++) {
          const frac = i / strands;
          const topX = ringLeft + frac * (g.ringRadius * 2);
          const botX = g.hoopX + (frac - 0.5) * (g.ringRadius * 1.15 + flare) + sway;
          ctx.beginPath();
          ctx.moveTo(topX, g.hoopY + 3);
          ctx.quadraticCurveTo(
            (topX + botX) * 0.5 + sway * 0.5,
            g.hoopY + netH * 0.55,
            botX,
            g.hoopY + netH
          );
          ctx.stroke();
        }
        // Horizontal diamond rings on net
        for (let r = 1; r <= 3; r++) {
          const rf = r / 3.4;
          const y = g.hoopY + netH * rf;
          const halfW = g.ringRadius * (1 - rf * 0.36) + flare * rf * 0.5;
          ctx.beginPath();
          ctx.moveTo(g.hoopX - halfW + sway * rf, y);
          ctx.lineTo(g.hoopX + halfW + sway * rf, y);
          ctx.stroke();
        }

        // Front half of bright orange ring (drawn over ball/net for 3D depth)
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.ellipse(g.hoopX, g.hoopY, g.ringRadius, 7, 0, 0, Math.PI);
        ctx.stroke();
      }
    }

    function drawPlayer(g) {
      const px = g.playerX;
      const jump = celebrateTimer > 0 ? Math.abs(Math.sin(t * 14)) * 20 : 0;
      const wobble = wobbleTimer > 0 ? Math.sin(t * 36) * 5 : 0;
      const py = g.playerY - jump;
      const x = px + wobble;

      ctx.save();
      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(px, g.floorY + 6, 26 - jump * 0.3, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 8, py - 38);
      ctx.lineTo(x - 12, py - 4);
      ctx.moveTo(x + 8, py - 38);
      ctx.lineTo(x + 13, py - 4);
      ctx.stroke();

      // Trainers
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 18, py - 8, 15, 7);
      ctx.fillRect(x + 7, py - 8, 15, 7);

      // Netball dress / tunic (navy + teal trim)
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(x - 14, py - 82);
      ctx.lineTo(x + 14, py - 82);
      ctx.lineTo(x + 21, py - 34);
      ctx.lineTo(x - 21, py - 34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Bib (GS / GA)
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(x - 12, py - 76, 24, 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11px Lexend, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.spot.bib, x, py - 66);

      // Head & ponytail
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(x, py - 98, 13, 0, Math.PI * 2);
      ctx.fill();
      // Hair / ponytail
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(x - 2, py - 102, 12, Math.PI * 0.9, Math.PI * 2.05);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x - 16, py - 98, 8, 5, -0.4, 0, Math.PI * 2);
      ctx.fill();

      // Arms (raised in shooting follow-through when flying/aiming!)
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      if (mode === 'flying' || mode === 'result') {
        ctx.moveTo(x + 8, py - 78);
        ctx.lineTo(x + 26, py - 112);
      } else if (mode === 'aiming') {
        ctx.moveTo(x + 8, py - 78);
        ctx.lineTo(x + 22, py - 94);
      } else {
        ctx.moveTo(x + 8, py - 78);
        ctx.lineTo(x + 22, py - 82 + Math.sin(t * 4.2) * 5);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawBall() {
      ctx.save();
      ctx.translate(ball.x, ball.y);
      ctx.rotate(ball.rot);

      // White & teal classic netball
      const grad = ctx.createRadialGradient(-5, -5, 2, 0, 0, ball.r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.75, '#e2e8f0');
      grad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
      ctx.fill();

      // Netball panel seams
      ctx.strokeStyle = '#0d9488';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, ball.r - 1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-ball.r + 2, 0);
      ctx.quadraticCurveTo(0, -8, ball.r - 2, 0);
      ctx.moveTo(0, -ball.r + 2);
      ctx.quadraticCurveTo(8, 0, 0, ball.r - 2);
      ctx.stroke();
      ctx.restore();
    }

    function drawTrajectoryPreview(g) {
      if (mode !== 'aiming') return;
      const shot = computeShotVelocity(gaugePos);
      ctx.save();
      for (let i = 1; i <= 14; i++) {
        const dtStep = i * 0.055;
        const px = shot.startX + shot.vx * dtStep;
        const py = shot.startY + shot.vy * dtStep + 0.5 * shot.gravity * dtStep * dtStep;
        if (py > g.floorY) break;
        const alpha = Math.max(0.15, 0.85 - i * 0.05);
        ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, 4.2 - i * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawAimGauge(g) {
      if (mode !== 'aiming') return;
      const barW = Math.min(340, W * 0.42);
      const barH = 22;
      const bx = W * 0.5 - barW * 0.5;
      const by = H - 86;

      ctx.save();
      // Background capsule
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bx - 12, by - 28, barW + 24, barH + 40, 16);
      ctx.fill();
      ctx.stroke();

      // Label
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 12px Lexend, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`TAP SHOOT OR SPACE IN THE GREEN SWISH ZONE!`, W * 0.5, by - 10);

      // Zones: Red | Amber | GREEN | Amber | Red
      const zones = [
        { from: 0, to: 0.30, color: '#ef4444' },
        { from: 0.30, to: 0.39, color: '#f59e0b' },
        { from: 0.39, to: 0.61, color: '#10b981' },
        { from: 0.61, to: 0.70, color: '#f59e0b' },
        { from: 0.70, to: 1.00, color: '#ef4444' }
      ];
      zones.forEach(z => {
        ctx.fillStyle = z.color;
        ctx.fillRect(bx + z.from * barW, by, (z.to - z.from) * barW, barH);
      });

      // Center sweet-spot tick
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx + barW * 0.5 - 1.5, by - 2, 3, barH + 4);

      // Moving pointer needle
      const nx = bx + gaugePos * barW;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(nx - 5, by - 5, 10, barH + 10, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    function drawParticles() {
      particles.forEach(p => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      });
    }

    function render() {
      ctx.clearRect(0, 0, W, H);
      const g = getGeo();
      drawCourt(g);
      drawNetballPostAndHoop(g, 'back');
      drawTrajectoryPreview(g);
      drawPlayer(g);
      drawBall();
      drawNetballPostAndHoop(g, 'front');
      drawParticles();
      drawAimGauge(g);
    }

    function loop(now) {
      const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
      lastTime = now;
      update(dt);
      render();
      rafId = requestAnimationFrame(loop);
    }

    function handleResize() {
      if (!canvas) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    return {
      mount(el, cbs) {
        canvas = el;
        ctx = canvas.getContext('2d');
        callbacks = cbs || {};
        handleResize();
        resetBallToPlayer();
        lastTime = performance.now();
        rafId = requestAnimationFrame(loop);
      },
      unmount() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
      },
      resize: handleResize,
      onCorrect() {
        celebrateTimer = 0.85;
        const g = getGeo();
        spawnParticles(g.playerX + 20, g.playerY - 90, 14, ['#2dd4bf', '#fde047', '#38bdf8']);
      },
      onWrong() {
        wobbleTimer = 0.45;
      },
      startRewardTurn(shotsCount, doneCb) {
        shotsRemaining = shotsCount;
        totalTurnShots = shotsCount;
        turnGoals = 0;
        onTurnDone = doneCb;
        spotIndex = Math.floor(Math.random() * SHOT_SPOTS.length);
        gaugePos = 0.15;
        gaugeDir = 1;
        mode = 'aiming';
        if (callbacks.onNextShotReady) {
          callbacks.onNextShotReady(shotsRemaining, SHOT_SPOTS[spotIndex].name);
        }
      },
      triggerShot,
      isAiming() {
        return mode === 'aiming';
      }
    };
  }

  window.EvergreenRegistry.registerWorld({
    id: 'netball',
    title: 'Netball Shootout',
    emoji: '🏐',
    tagline: 'Sink swishes from GA & GS in the shooting circle',
    createInstance: createNetballWorld
  });
})();
