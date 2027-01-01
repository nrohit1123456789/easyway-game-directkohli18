(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startBtn = document.getElementById("start-btn");
  const nextBtn = document.getElementById("next-btn");
  const muteBtn = document.getElementById("mute-btn");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");

  const goalVal = document.getElementById("goal-val");
  const scoreVal = document.getElementById("score-val");
  const timeVal = document.getElementById("time-val");
  const surgeVal = document.getElementById("surge-val");
  const windVal = document.getElementById("wind-val");

  const W = canvas.width;
  const H = canvas.height;
  const PANEL_X = 720;
  const GORGE_W = PANEL_X;

  // Game state
  let running = false;
  let gameOver = false;
  let lastRunWon = false;
  let rafId = null;
  let lastTime = 0;

  let elapsed = 0;
  let score = 0;
  let waterLevel = 495; // Y coordinate (smaller = higher water)
  let waterTarget = 495;
  let surgeTimer = 10.0;
  let surgeCount = 0;

  let windStrength = 0; // -1 to 1
  let windCyclePhase = "recovery"; // "warning" | "active" | "recovery"
  let windCycleTimer = 3.5;
  let windPhase = 0;

  let selectedLine = 0;
  let draggingLine = -1;
  const heldKeys = new Set();
  const RESISTANCE_STEP = 6;
  const GONDOLA_W = 22;
  const GONDOLA_H = 18;
  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let audioCtx = null;
  let isMuted = false;

  function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playCue(type) {
    if (isMuted) return;
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;

    const tone = (freq, dur, wave = "triangle", delay = 0, gainVal = 0.08) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(gainVal, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur);
    };

    if (type === "valid") {
      tone(540, 0.06, "triangle", 0, 0.07);
      tone(680, 0.05, "triangle", 0.04, 0.05);
    } else if (type === "warning") {
      tone(320, 0.1, "sawtooth", 0, 0.06);
      tone(320, 0.1, "sawtooth", 0.14, 0.06);
    } else if (type === "complete") {
      tone(440, 0.14, "sine", 0, 0.08);
      tone(554.37, 0.14, "sine", 0.11, 0.08);
      tone(659.25, 0.22, "sine", 0.22, 0.09);
    }
  }
  let currentLevel = 1;
  let stage = "starter"; // "starter" | "active"
  let firstInteractionDone = false;
  let starterCrossings = 0;

  const LEVEL_CONFIGS = {
    1: {
      surgeGoal: 3,
      surgeIntervalSec: 10.0,
      waterStepPx: 52,
      windMax: 0.95,
      windWarnSec: 2.5,
      windActiveSec: 4.0,
      windRecoverySec: 3.5,
      spawnMin: 3.2,
      spawnSpread: 2.2,
      endpoints: [
        { x1: 40, y1: 110, x2: 680, y2: 260 },
        { x1: 680, y1: 120, x2: 40, y2: 280 },
        { x1: 40, y1: 310, x2: 680, y2: 190 },
        { x1: 680, y1: 340, x2: 40, y2: 210 }
      ]
    },
    2: {
      surgeGoal: 4,
      surgeIntervalSec: 10.0,
      waterStepPx: 52,
      windMax: 1.35,
      windWarnSec: 2.0,
      windActiveSec: 3.6,
      windRecoverySec: 3.0,
      spawnMin: 2.6,
      spawnSpread: 1.5,
      endpoints: [
        { x1: 40, y1: 85, x2: 680, y2: 330 },
        { x1: 680, y1: 95, x2: 40, y2: 340 },
        { x1: 40, y1: 220, x2: 680, y2: 145 },
        { x1: 680, y1: 260, x2: 40, y2: 155 }
      ]
    }
  };

  // 4 Tramway lines: 2 upper, 2 lower, crossing at central gorge junction
  // Each line has a rheostat coil resistance (10 to 100 Ohms)
  // Higher resistance -> slower speed
  const lines = [
    {
      id: 0,
      name: "Line A (Peak)",
      color: "#38bdf8",
      x1: 40, y1: 110,
      x2: 680, y2: 260,
      position: { x: PANEL_X + 24, y: 135 },
      shape: { trackW: 180, trackH: 10, knobW: 16, knobH: 24, hitPad: 26 },
      startValue: 45,
      resetValue: 45,
      resistance: 45,
      leverY: 135,
      submerged: false,
      completed: false,
      gondolas: [],
      spawnTimer: 0.6,
      direction: 1
    },
    {
      id: 1,
      name: "Line B (Ridge)",
      color: "#a78bfa",
      x1: 680, y1: 120,
      x2: 40, y2: 280,
      position: { x: PANEL_X + 24, y: 235 },
      shape: { trackW: 180, trackH: 10, knobW: 16, knobH: 24, hitPad: 26 },
      startValue: 50,
      resetValue: 50,
      resistance: 50,
      leverY: 235,
      submerged: false,
      completed: false,
      gondolas: [],
      spawnTimer: 1.5,
      direction: 1
    },
    {
      id: 2,
      name: "Line C (Gorge)",
      color: "#34d399",
      x1: 40, y1: 310,
      x2: 680, y2: 190,
      position: { x: PANEL_X + 24, y: 345 },
      shape: { trackW: 180, trackH: 10, knobW: 16, knobH: 24, hitPad: 26 },
      startValue: 55,
      resetValue: 55,
      resistance: 55,
      leverY: 345,
      submerged: false,
      completed: false,
      gondolas: [],
      spawnTimer: 2.4,
      direction: 1
    },
    {
      id: 3,
      name: "Line D (Basin)",
      color: "#fb923c",
      x1: 680, y1: 340,
      x2: 40, y2: 210,
      position: { x: PANEL_X + 24, y: 445 },
      shape: { trackW: 180, trackH: 10, knobW: 16, knobH: 24, hitPad: 26 },
      startValue: 60,
      resetValue: 60,
      resistance: 60,
      leverY: 445,
      submerged: false,
      completed: false,
      gondolas: [],
      spawnTimer: 3.3,
      direction: 1
    }
  ];

  function resetGame() {
    elapsed = 0;
    score = 0;
    waterLevel = 500;
    waterTarget = 500;
    const cfg = LEVEL_CONFIGS[currentLevel];
    surgeTimer = cfg.surgeIntervalSec;
    surgeCount = 0;
    windStrength = 0;
    windCyclePhase = "recovery";
    windCycleTimer = cfg.windRecoverySec;
    windPhase = 0;
    selectedLine = 0;
    clearHeldInput();
    gameOver = false;
    lastRunWon = false;
    stage = currentLevel === 1 ? "starter" : "active";
    firstInteractionDone = currentLevel > 1;
    starterCrossings = 0;
    lines.forEach((line, idx) => {
      const ep = cfg.endpoints[idx];
      line.x1 = ep.x1;
      line.y1 = ep.y1;
      line.x2 = ep.x2;
      line.y2 = ep.y2;
      line.resistance = line.resetValue;
      line.submerged = false;
      line.completed = false;
      line.sheaveAngle = 0;
      line.invalidFlashTimer = 0;
      line.gondolas = [];
      line.spawnTimer = 0.6 + idx * 0.9;
    });

    nextBtn.classList.add("hidden");
    updateHUD();
  }

  function startGame() {
    resetGame();
    running = true;
    overlay.classList.add("hidden");
    lastTime = performance.now();
    if (!rafId) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function endGame(reason, won = false) {
    if (gameOver) return;
    if (won) {
      goalVal.textContent = currentLevel === 2 ? "ALL STAGES: COMPLETE" : `LVL ${currentLevel}: COMPLETE`;
      playCue("complete");
    }
    running = false;
    gameOver = true;
    lastRunWon = won;
    overlayTitle.textContent = won
      ? currentLevel === 2
        ? "All Stages Complete!"
        : `Level ${currentLevel} Complete!`
      : "Tramway Halted!";
    overlayDesc.innerHTML = `${reason}<br><br>Final Score: <strong>${Math.floor(score)}</strong> &nbsp;|&nbsp; Time: <strong>${elapsed.toFixed(1)}s</strong>`;
    startBtn.textContent = won ? "Play Again (R)" : "Retry (R)";
    if (won && currentLevel === 1) {
      nextBtn.classList.remove("hidden");
    } else {
      nextBtn.classList.add("hidden");
    }
    overlay.classList.remove("hidden");
  }

  function updateHUD() {
    if (gameOver) return;
    const cfg = LEVEL_CONFIGS[currentLevel];
    goalVal.textContent =
      stage === "starter"
        ? `STARTER ${Math.min(2, starterCrossings)}/2`
        : `LVL ${currentLevel}: ${surgeCount}/${cfg.surgeGoal} SURGES`;
    scoreVal.textContent = Math.floor(score);
    timeVal.textContent = `${elapsed.toFixed(1)}s`;
    surgeVal.textContent = stage === "active" ? `${Math.max(0, surgeTimer).toFixed(1)}s` : "CALM";

    if (stage === "starter") {
      windVal.textContent = "CALM";
      windVal.style.color = "#94a3b8";
    } else if (windCyclePhase === "warning") {
      windVal.textContent = `WARN ${windCycleTimer.toFixed(1)}s`;
      windVal.style.color = "#fbbf24";
    } else if (windCyclePhase === "active") {
      windVal.textContent = windStrength > 0 ? "ACTIVE EAST" : "ACTIVE WEST";
      windVal.style.color = "#f87171";
    } else {
      windVal.textContent = "RECOVERY";
      windVal.style.color = "#34d399";
    }
  }

  function resistanceToSpeed(resistance) {
    // resistance 10..100 -> speed 0.26..0.055 progress/sec
    const norm = (resistance - 10) / 90;
    return 0.26 - norm * 0.205;
  }

  function getGondolaPos(line, t) {
    const sway = Math.sin(windPhase + t * Math.PI) * windStrength * 14 * Math.sin(t * Math.PI);
    const x = line.x1 + (line.x2 - line.x1) * t;
    const y = line.y1 + (line.y2 - line.y1) * t + sway;
    return { x, y };
  }

  function update(dt) {
    elapsed += dt;
    score += dt * 10;

    if (stage === "active") {
      // Water surge every 10 seconds
      const levelCfg = LEVEL_CONFIGS[currentLevel];
      surgeTimer -= dt;
      if (surgeTimer <= 0) {
        surgeTimer += levelCfg.surgeIntervalSec;
        surgeCount += 1;
        if (surgeCount >= levelCfg.surgeGoal) {
          const msg =
            currentLevel === 2
              ? "You mastered both mountain aerial tramway stages without a collision!"
              : `You modulated the rheostats through ${levelCfg.surgeGoal} meltwater surges without a collision!`;
          endGame(msg, true);
          return;
        }
        // Rise by waterStepPx per 10s surge, capping near top
        waterTarget = Math.max(150, waterTarget - levelCfg.waterStepPx);
      }
      waterLevel += (waterTarget - waterLevel) * Math.min(1, dt * 3.5);

      // Check submerged levers
      lines.forEach((line) => {
        line.submerged = waterLevel <= line.leverY + 14;
      });

      // Crosswind cycle: warning -> active -> recovery
      windCycleTimer -= dt;
      windPhase += dt * (currentLevel === 2 ? 4.2 : 3.2);
      if (windCycleTimer <= 0) {
        if (windCyclePhase === "recovery") {
          windCyclePhase = "warning";
          windCycleTimer = levelCfg.windWarnSec;
          playCue("warning");
        } else if (windCyclePhase === "warning") {
          windCyclePhase = "active";
          windCycleTimer = levelCfg.windActiveSec;
          windStrength = (Math.random() < 0.5 ? -1 : 1) * levelCfg.windMax;
        } else {
          windCyclePhase = "recovery";
          windCycleTimer = levelCfg.windRecoverySec;
          windStrength = 0;
        }
      }
    } else {
      // Calm starter stage: no water surge or crosswind yet
      windPhase += dt * 1.2;
      if (firstInteractionDone && (starterCrossings >= 2 || elapsed >= 12)) {
        stage = "active";
        surgeTimer = 10.0;
      }
    }

    // Update gondolas, sheave rotation & spawning
    const cfg = LEVEL_CONFIGS[currentLevel];
    lines.forEach((line) => {
      const speed = resistanceToSpeed(line.resistance);
      if (!prefersReducedMotion) {
        line.sheaveAngle = (line.sheaveAngle || 0) + speed * dt * 14;
      }
      if (line.invalidFlashTimer > 0) {
        line.invalidFlashTimer = Math.max(0, line.invalidFlashTimer - dt);
      }
      line.spawnTimer -= dt;
      if (line.spawnTimer <= 0) {
        line.gondolas.push({ t: 0 });
        line.spawnTimer = cfg.spawnMin + Math.random() * cfg.spawnSpread;
      }

      for (let i = line.gondolas.length - 1; i >= 0; i--) {
        const g = line.gondolas[i];
        g.prevT = g.t;
        g.t += speed * dt;
        if (g.t >= 1) {
          if (!g.credited) {
            g.credited = true;
            score += 25;
            line.completed = true;
            if (stage === "starter") starterCrossings += 1;
          }
          line.gondolas.splice(i, 1);
        }
      }
    });

    // Track sprite-bounds contact across sub-steps so fast frames still flag overlap
    const SUB_STEPS = 4;
    for (let step = 1; step <= SUB_STEPS; step++) {
      const alpha = step / SUB_STEPS;
      const bounds = [];
      lines.forEach((line) => {
        line.gondolas.forEach((g) => {
          const prevT = g.prevT !== undefined ? g.prevT : g.t;
          const sampleT = prevT + (g.t - prevT) * alpha;
          const pos = getGondolaPos(line, sampleT);
          bounds.push({ lineId: line.id, x: pos.x, y: pos.y });
        });
      });

      for (let i = 0; i < bounds.length; i++) {
        for (let j = i + 1; j < bounds.length; j++) {
          if (bounds[i].lineId === bounds[j].lineId) continue;
          const dx = Math.abs(bounds[i].x - bounds[j].x);
          const dy = Math.abs(bounds[i].y - bounds[j].y);
          if (dx < GONDOLA_W && dy < GONDOLA_H) {
            endGame("Two tramway gondolas collided over the mountain gorge!");
            return;
          }
        }
      }
    }

    updateHUD();
  }

  function drawMountainBackdrop() {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#0f1c2e");
    grad.addColorStop(0.65, "#1a2c42");
    grad.addColorStop(1, "#0c141f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, GORGE_W, H);

    // Distant peaks
    ctx.fillStyle = "#162436";
    ctx.beginPath();
    ctx.moveTo(0, 420);
    ctx.lineTo(130, 170);
    ctx.lineTo(270, 320);
    ctx.lineTo(420, 140);
    ctx.lineTo(590, 310);
    ctx.lineTo(GORGE_W, 190);
    ctx.lineTo(GORGE_W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Gorge walls
    ctx.fillStyle = "#0e1824";
    ctx.beginPath();
    ctx.moveTo(0, 90);
    ctx.lineTo(75, 130);
    ctx.lineTo(55, 560);
    ctx.lineTo(0, 560);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(GORGE_W, 100);
    ctx.lineTo(GORGE_W - 70, 150);
    ctx.lineTo(GORGE_W - 50, 560);
    ctx.lineTo(GORGE_W, 560);
    ctx.closePath();
    ctx.fill();
  }

  function drawWater() {
    ctx.save();
    ctx.fillStyle = "rgba(14, 165, 233, 0.32)";
    ctx.fillRect(0, waterLevel, W, H - waterLevel);

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 18) {
      const wave = Math.sin(elapsed * 3 + x * 0.04) * 3;
      if (x === 0) ctx.moveTo(x, waterLevel + wave);
      else ctx.lineTo(x, waterLevel + wave);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawTramways() {
    lines.forEach((line) => {
      // Cable with slight crosswind sway
      ctx.strokeStyle = line.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const steps = 24;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const p = getGondolaPos(line, t);
        if (s === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      // Sheave wheels at endpoints (rotated by rheostat speed)
      [
        { x: line.x1, y: line.y1 },
        { x: line.x2, y: line.y2 }
      ].forEach((pt) => {
        ctx.fillStyle = "#1e293b";
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const ang = line.sheaveAngle || 0;
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pt.x + Math.cos(ang) * 7, pt.y + Math.sin(ang) * 7);
        ctx.lineTo(pt.x - Math.cos(ang) * 7, pt.y - Math.sin(ang) * 7);
        ctx.stroke();
      });

      // Gondolas
      line.gondolas.forEach((g) => {
        const p = getGondolaPos(line, g.t);
        ctx.fillStyle = "#0f172a";
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.x - GONDOLA_W / 2, p.y - GONDOLA_H / 2, GONDOLA_W, GONDOLA_H, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(p.x - 6, p.y - 4, 12, 6);
      });
    });
  }

  function drawRheostatPanel() {
    ctx.fillStyle = "#111b29";
    ctx.fillRect(PANEL_X, 0, W - PANEL_X, H);

    ctx.strokeStyle = "#263952";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PANEL_X, 0);
    ctx.lineTo(PANEL_X, H);
    ctx.stroke();

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 13px Segoe UI, sans-serif";
    ctx.fillText("RHEOSTAT COILS (Ω)", PANEL_X + 20, 32);

    lines.forEach((line, idx) => {
      const y = line.position.y;
      const trackX = line.position.x;
      const { trackW, trackH, knobW, knobH } = line.shape;
      const state = line.completed ? "completed" : idx === selectedLine ? "selected" : "idle";

      // State frame: invalid cue (red), completed (emerald), selected (amber), idle (subtle)
      const isInvalid = line.invalidFlashTimer > 0;
      ctx.strokeStyle = isInvalid
        ? "rgba(239, 68, 68, 0.95)"
        : state === "completed"
        ? "rgba(52, 211, 153, 0.85)"
        : state === "selected"
        ? "rgba(251, 191, 36, 0.75)"
        : "rgba(148, 163, 184, 0.2)";
      ctx.lineWidth = isInvalid ? 2.5 : state === "idle" ? 1 : 1.75;
      ctx.strokeRect(PANEL_X + 12, y - 34, W - PANEL_X - 24, 68);

      // Label
      ctx.fillStyle = line.submerged ? "#64748b" : line.color;
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.fillText(`${idx + 1}. ${line.name}`, trackX, y - 14);

      ctx.fillStyle = line.submerged ? "#ef4444" : state === "completed" ? "#34d399" : "#f8fafc";
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.fillText(
        line.submerged ? "SUBMERGED" : `${Math.round(line.resistance)} Ω`,
        trackX + 120,
        y - 14
      );

      // Rheostat track
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(trackX, y, trackW, trackH);

      // Coil windings visual
      ctx.strokeStyle = line.submerged ? "#475569" : "#64748b";
      ctx.lineWidth = 1;
      for (let cx = trackX + 8; cx < trackX + trackW - 4; cx += 10) {
        ctx.beginPath();
        ctx.moveTo(cx, y - 2);
        ctx.lineTo(cx, y + trackH + 2);
        ctx.stroke();
      }

      // Lever knob
      const norm = (line.resistance - 10) / 90;
      const knobX = trackX + norm * trackW;
      ctx.fillStyle = line.submerged ? "#475569" : line.color;
      ctx.beginPath();
      ctx.roundRect(knobX - knobW / 2, y - (knobH - trackH) / 2, knobW, knobH, 4);
      ctx.fill();
    });

    // Short hint on first interaction, removed after success
    if (!firstInteractionDone && running) {
      const hintY = lines[0].leverY + 34;
      ctx.fillStyle = "rgba(251, 191, 36, 0.95)";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText("▲ Drag lever or press 1 + ↑/↓", PANEL_X + 24, hintY);
    }

    // Bindings footer
    ctx.fillStyle = "#64748b";
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillText("Controls: Drag/Click | 1-4 Select | ↑↓/←→ ±6Ω", PANEL_X + 12, H - 14);
  }

  function render() {
    drawMountainBackdrop();
    drawTramways();
    drawRheostatPanel();
    drawWater();

    // Visible crosswind warning / active / recovery banner
    if (running && stage === "active" && windCyclePhase !== "recovery") {
      ctx.save();
      ctx.fillStyle = windCyclePhase === "warning" ? "rgba(251, 191, 36, 0.9)" : "rgba(248, 113, 113, 0.9)";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      const msg =
        windCyclePhase === "warning"
          ? `⚠ CROSSWIND GUST IN ${windCycleTimer.toFixed(1)}s`
          : `💨 ACTIVE CROSSWIND SWAY (${windCycleTimer.toFixed(1)}s)`;
      ctx.fillText(msg, 20, 28);
      ctx.restore();
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (running) {
      update(dt);
    }
    render();
    rafId = requestAnimationFrame(loop);
  }

  // Unified rheostat actions (shared by pointer and keyboard)
  function selectRheostat(index) {
    if (index >= 0 && index < lines.length) {
      selectedLine = index;
    }
  }

  function setRheostatResistance(index, ohms) {
    const line = lines[index];
    if (!line) return;
    if (line.submerged) {
      line.invalidFlashTimer = 0.45;
      return;
    }
    line.resistance = Math.max(10, Math.min(100, ohms));
    firstInteractionDone = true;
    playCue("valid");
  }

  function adjustRheostat(index, deltaOhms) {
    const line = lines[index];
    if (!line || line.submerged) return;
    setRheostatResistance(index, line.resistance + deltaOhms);
  }

  function clearHeldInput() {
    draggingLine = -1;
    heldKeys.clear();
  }

  // Pointer interaction for rheostat sliders
  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H
    };
  }

  function applySliderAt(x, y, isStart) {
    if (isStart) {
      draggingLine = -1;
      lines.forEach((line, idx) => {
        if (!line.submerged && Math.abs(y - (line.position.y + 5)) <= line.shape.hitPad && x >= PANEL_X) {
          draggingLine = idx;
          selectRheostat(idx);
        }
      });
    }
    if (draggingLine !== -1) {
      const line = lines[draggingLine];
      if (line.submerged) return;
      const norm = Math.max(0, Math.min(1, (x - line.position.x) / line.shape.trackW));
      setRheostatResistance(draggingLine, 10 + norm * 90);
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!running) return;
    const pt = getCanvasCoords(e);
    applySliderAt(pt.x, pt.y, true);
  });

  window.addEventListener("pointermove", (e) => {
    if (!running || draggingLine === -1) return;
    const pt = getCanvasCoords(e);
    applySliderAt(pt.x, pt.y, false);
  });

  window.addEventListener("pointerup", clearHeldInput);
  window.addEventListener("blur", clearHeldInput);

  // Keyboard controls: M to mute, R to reset, 1-4 to select line, ArrowUp/ArrowDown or Left/Right to vary resistance
  window.addEventListener("keydown", (e) => {
    if (e.key === "m" || e.key === "M") {
      toggleMute();
      return;
    }
    if (e.key === "r" || e.key === "R") {
      if (running || gameOver) handlePrimaryAction();
      return;
    }
    if (!running) return;
    if (heldKeys.has(e.key)) return;
    heldKeys.add(e.key);
    if (["1", "2", "3", "4"].includes(e.key)) {
      selectRheostat(Number(e.key) - 1);
    } else if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      adjustRheostat(selectedLine, RESISTANCE_STEP);
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      adjustRheostat(selectedLine, -RESISTANCE_STEP);
    }
  });

  window.addEventListener("keyup", (e) => {
    heldKeys.delete(e.key);
  });

  function toggleMute() {
    isMuted = !isMuted;
    muteBtn.textContent = isMuted ? "🔇 Muted" : "🔊 Sound";
  }

  muteBtn.addEventListener("click", toggleMute);

  function handlePrimaryAction() {
    ensureAudio();
    if (gameOver && lastRunWon && currentLevel === 2) {
      currentLevel = 1;
    }
    startGame();
  }

  startBtn.addEventListener("click", handlePrimaryAction);
  nextBtn.addEventListener("click", () => {
    ensureAudio();
    currentLevel = 2;
    startGame();
  });

  // Initial render
  resetGame();
  render();
})();
