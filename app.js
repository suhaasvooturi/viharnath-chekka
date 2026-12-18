(() => {
  "use strict";

  // ==============================
  // 1. Web Audio Synthesizer (Zero external assets)
  // ==============================
  const ViharAudio = (() => {
    let ctx = null;
    let enabled = true;

    function getCtx() {
      if (!enabled) return null;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ctx = new AudioCtx();
      }
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function tone(freq, type, duration, gainVal = 0.14, slideTo = null) {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    return {
      isEnabled: () => enabled,
      toggle() {
        enabled = !enabled;
        if (enabled) tone(540, "triangle", 0.09, 0.12, 720);
        return enabled;
      },
      bleep() {
        tone(520, "square", 0.06, 0.06, 680);
      },
      stamp() {
        tone(145, "triangle", 0.14, 0.28, 42);
      },
      boom() {
        tone(110, "sawtooth", 0.48, 0.25, 34);
        setTimeout(() => tone(75, "sine", 0.55, 0.3, 28), 30);
      },
      fail() {
        tone(310, "sawtooth", 0.16, 0.1, 270);
        setTimeout(() => tone(240, "sawtooth", 0.26, 0.1, 175), 140);
      },
      pop() {
        tone(420, "sine", 0.09, 0.14, 840);
      },
      fanfare() {
        [523, 659, 784, 1046].forEach((f, idx) => {
          setTimeout(() => tone(f, "triangle", 0.18, 0.13), idx * 90);
        });
      }
    };
  })();

  // ==============================
  // 2. Toast & FX Particle Overlay
  // ==============================
  const toastArea = document.getElementById("toast-area");
  function showToast(msg, duration = 3200) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    toastArea.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  const fxCanvas = document.getElementById("fx-overlay");
  const fxCtx = fxCanvas.getContext("2d");
  let particles = [];
  let headCutout = null;

  function resizeFx() {
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
  }
  resizeFx();
  window.addEventListener("resize", resizeFx);

  function spawnConfetti(count = 45) {
    const colors = ["#ffe234", "#e02828", "#0e2554", "#0ea95e", "#ffffff"];
    for (let i = 0; i < count; i++) {
      particles.push({
        kind: "confetti",
        x: Math.random() * fxCanvas.width,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 5,
        vy: 3 + Math.random() * 5,
        size: 6 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        life: 160
      });
    }
  }

  function spawnViharnathRain(count = 26) {
    for (let i = 0; i < count; i++) {
      particles.push({
        kind: "head",
        x: Math.random() * fxCanvas.width,
        y: -60 - Math.random() * 380,
        vx: (Math.random() - 0.5) * 2.5,
        vy: 2.5 + Math.random() * 4.5,
        size: 46 + Math.random() * 34,
        rot: (Math.random() - 0.5) * 0.6,
        vRot: (Math.random() - 0.5) * 0.08,
        life: 260
      });
    }
  }

  function updateFxOverlay() {
    if (particles.length > 0) {
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      particles = particles.filter((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        p.life -= 1;

        fxCtx.save();
        fxCtx.translate(p.x, p.y);
        fxCtx.rotate(p.rot);
        if (p.kind === "head" && headCutout) {
          fxCtx.drawImage(headCutout, -p.size / 2, -p.size * 0.62, p.size, p.size * 1.24);
        } else {
          fxCtx.fillStyle = p.color || "#ffe234";
          fxCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        }
        fxCtx.restore();

        return p.life > 0 && p.y < fxCanvas.height + 120;
      });
      if (particles.length === 0) {
        fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      }
    }
    requestAnimationFrame(updateFxOverlay);
  }
  requestAnimationFrame(updateFxOverlay);

  // ==============================
  // 3. Image Loading & White-Background Flood-Fill Cutout
  // ==============================
  const sourceImg = new Image();
  let cutoutCanvas = null;

  function buildCutouts(img) {
    const w = img.naturalWidth || 450;
    const h = img.naturalHeight || 600;

    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const cctx = c.getContext("2d");
    cctx.drawImage(img, 0, 0, w, h);

    try {
      const imgData = cctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const visited = new Uint8Array(w * h);
      const removed = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let qHead = 0;
      let qTail = 0;

      function isBgWhite(idx) {
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        return r > 236 && g > 236 && b > 236 && max - min < 15;
      }

      function enqueue(x, y) {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const idx = y * w + x;
        if (visited[idx]) return;
        visited[idx] = 1;
        if (isBgWhite(idx)) {
          removed[idx] = 1;
          queue[qTail++] = idx;
        }
      }

      // Seed only top edge and upper side edges so light shirt remains untouched
      for (let x = 0; x < w; x++) enqueue(x, 0);
      for (let y = 0; y < Math.min(h, 395); y++) {
        enqueue(0, y);
        enqueue(w - 1, y);
      }

      while (qHead < qTail) {
        const cur = queue[qHead++];
        const cx = cur % w;
        const cy = (cur / w) | 0;
        if (cx > 0) enqueue(cx - 1, cy);
        if (cx + 1 < w) enqueue(cx + 1, cy);
        if (cy > 0) enqueue(cx, cy - 1);
        if (cy + 1 < h) enqueue(cx, cy + 1);
      }

      // Apply alpha removal + gentle 1px edge feathering
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = y * w + x;
          if (removed[idx]) {
            data[idx * 4 + 3] = 0;
          } else {
            let bgNeighbors = 0;
            if (x > 0 && removed[idx - 1]) bgNeighbors++;
            if (x + 1 < w && removed[idx + 1]) bgNeighbors++;
            if (y > 0 && removed[idx - w]) bgNeighbors++;
            if (y + 1 < h && removed[idx + w]) bgNeighbors++;
            if (bgNeighbors > 0) {
              const p = idx * 4;
              const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
              if (lum > 205) {
                data[p + 3] = Math.max(90, 255 - bgNeighbors * 35);
              }
            }
          }
        }
      }

      cctx.putImageData(imgData, 0, 0);
      cutoutCanvas = c;
    } catch (_) {
      cutoutCanvas = null;
    }

    // Build head-only sprite for Viharnath Rain
    const hc = document.createElement("canvas");
    hc.width = 230;
    hc.height = 285;
    const hctx = hc.getContext("2d");
    hctx.save();
    hctx.beginPath();
    hctx.ellipse(115, 145, 98, 132, 0, 0, Math.PI * 2);
    hctx.clip();
    hctx.drawImage(cutoutCanvas || c, 110, 42, 230, 285, 0, 0, 230, 285);
    hctx.restore();
    headCutout = hc;
  }

  // ==============================
  // 4. Passport Canvas Studio State & Renderer
  // ==============================
  const canvas = document.getElementById("viharnath-canvas");
  const ctx = canvas.getContext("2d");

  const EYE_LEFT = { x: 184, y: 188 };
  const EYE_RIGHT = { x: 262, y: 188 };
  const FACE_CENTER = { x: 223, y: 192 };

  const state = {
    bg: "passport",
    props: new Set(),
    zoomLevel: 1,
    currentZoom: 1,
    shadesDropY: 0,
    caption: "",
    stamps: [],
    faceClicks: 0,
    ultraInstinct: false
  };

  const ZOOM_LEVELS = [
    { scale: 1.0, label: "MODE: STANDARD PASSPORT CITIZEN" },
    { scale: 1.38, label: "MODE: EXAM INVIGILATOR ENERGY" },
    { scale: 1.85, label: "MODE: 'WHO ATE MY LAST MAGGI?'" },
    { scale: 2.55, label: "MODE: SOUL EXTRACTION IN PROGRESS" },
    { scale: 3.4, label: "MODE: MAXIMUM VIHARNATH (NO ESCAPE)" }
  ];

  const STAMP_OPTIONS = [
    { text: "APPROVED", color: "#0ea95e" },
    { text: "NO THOUGHTS", color: "#e02828" },
    { text: "SEEN-ZONED", color: "#0e2554" },
    { text: "5 MINS AWAY", color: "#d97706" },
    { text: "ZERO BLINKS", color: "#b91c1c" },
    { text: "PURE AURA", color: "#7c3aed" }
  ];
  let stampIndex = 0;

  // Background particles for canvas animations
  const stars = Array.from({ length: 65 }, () => ({
    x: Math.random() * 450,
    y: Math.random() * 600,
    r: 0.8 + Math.random() * 2.2,
    phase: Math.random() * Math.PI * 2
  }));

  const bills = Array.from({ length: 24 }, () => ({
    x: Math.random() * 450,
    y: Math.random() * 600,
    speed: 1.5 + Math.random() * 2.3,
    rot: Math.random() * Math.PI * 2,
    sym: Math.random() > 0.45 ? "₹500" : "$$$"
  }));

  const matrixCols = Array.from({ length: 24 }, (_, i) => ({
    x: i * 19 + 4,
    y: Math.random() * 600,
    speed: 3 + Math.random() * 5
  }));

  const embers = Array.from({ length: 34 }, () => ({
    x: Math.random() * 450,
    y: 450 + Math.random() * 200,
    vx: (Math.random() - 0.5) * 1.8,
    vy: -(1.5 + Math.random() * 3.5),
    r: 2 + Math.random() * 4
  }));

  function drawCanvasBackground(bgType, t) {
    const W = 450;
    const H = 600;

    if (bgType === "passport") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-0.42);
      ctx.fillStyle = "rgba(14, 37, 84, 0.045)";
      ctx.font = "700 26px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      for (let row = -320; row <= 320; row += 85) {
        ctx.fillText("VIHARNATH GOVT OFFICIAL", 0, row);
      }
      ctx.restore();
      return;
    }

    if (bgType === "explosion") {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#1f0909");
      grad.addColorStop(0.5, "#9c1f09");
      grad.addColorStop(1, "#ff9900");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Pulsing fireballs
      for (let i = 0; i < 6; i++) {
        const bx = 55 + i * 68 + Math.sin(t * 0.004 + i) * 18;
        const by = 460 - ((t * 0.06 + i * 65) % 240);
        const rad = 55 + Math.sin(t * 0.007 + i * 2) * 16;
        const fg = ctx.createRadialGradient(bx, by, 5, bx, by, rad);
        fg.addColorStop(0, "rgba(255, 250, 170, 0.92)");
        fg.addColorStop(0.45, "rgba(255, 110, 0, 0.72)");
        fg.addColorStop(1, "rgba(80, 10, 0, 0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(bx, by, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sparks
      ctx.fillStyle = "#ffe66d";
      for (const e of embers) {
        e.x += e.vx;
        e.y += e.vy;
        if (e.y < -20) {
          e.y = H + 20;
          e.x = Math.random() * W;
        }
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (bgType === "space") {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, "#050314");
      grad.addColorStop(0.5, "#190a3b");
      grad.addColorStop(1, "#061b2e");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Nebula glow behind head
      const neb = ctx.createRadialGradient(225, 220, 20, 225, 220, 220);
      neb.addColorStop(0, "rgba(0, 255, 213, 0.35)");
      neb.addColorStop(0.55, "rgba(187, 41, 255, 0.25)");
      neb.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, W, H);

      for (const s of stars) {
        const alpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.003 + s.phase));
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (bgType === "money") {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#073b24");
      grad.addColorStop(1, "#126b3f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.font = "700 14px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const b of bills) {
        b.y += b.speed;
        b.rot += 0.025;
        if (b.y > H + 30) {
          b.y = -30;
          b.x = Math.random() * W;
        }
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.fillStyle = "#85e89d";
        ctx.strokeStyle = "#062c1b";
        ctx.lineWidth = 2;
        ctx.fillRect(-26, -13, 52, 26);
        ctx.strokeRect(-26, -13, 52, 26);
        ctx.fillStyle = "#062c1b";
        ctx.fillText(b.sym, 0, 1);
        ctx.restore();
      }
      return;
    }

    if (bgType === "matrix") {
      ctx.fillStyle = "#030a04";
      ctx.fillRect(0, 0, W, H);
      ctx.font = "700 15px 'IBM Plex Mono', monospace";
      const glyphs = "01VIHARNATH$#@*";
      for (const col of matrixCols) {
        col.y += col.speed;
        if (col.y > H + 160) col.y = -40;
        for (let k = 0; k < 10; k++) {
          const gy = col.y - k * 18;
          if (gy < -20 || gy > H + 20) continue;
          ctx.fillStyle = k === 0 ? "#c8ffd4" : `rgba(0, 255, 102, ${Math.max(0.1, 1 - k * 0.1)})`;
          const ch = glyphs[(Math.floor(t / 120) + k + col.x) % glyphs.length];
          ctx.fillText(ch, col.x, gy);
        }
      }
      return;
    }

    if (bgType === "bliss") {
      const sky = ctx.createLinearGradient(0, 0, 0, 420);
      sky.addColorStop(0, "#2474e5");
      sky.addColorStop(1, "#a7d3ff");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // Soft drifting clouds
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      const drift = (t * 0.02) % (W + 160);
      [
        { x: drift - 80, y: 95, r: 34 },
        { x: drift - 50, y: 85, r: 42 },
        { x: drift - 15, y: 98, r: 30 },
        { x: (drift + 220) % (W + 160) - 80, y: 150, r: 28 },
        { x: (drift + 250) % (W + 160) - 80, y: 142, r: 36 }
      ].forEach((c) => {
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Rolling green hills
      ctx.fillStyle = "#52b12d";
      ctx.beginPath();
      ctx.moveTo(0, 410);
      ctx.quadraticCurveTo(150, 340, 450, 425);
      ctx.lineTo(450, 600);
      ctx.lineTo(0, 600);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#76cb38";
      ctx.beginPath();
      ctx.moveTo(0, 470);
      ctx.quadraticCurveTo(260, 395, 450, 465);
      ctx.lineTo(450, 600);
      ctx.lineTo(0, 600);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawAuraBehind(t) {
    ctx.save();
    const pulse = 1 + Math.sin(t * 0.01) * 0.05;
    ctx.translate(223, 270);
    ctx.scale(pulse, pulse);
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + t * 0.002;
      const len = 185 + Math.sin(t * 0.015 + i * 2) * 35;
      const grad = ctx.createLinearGradient(0, 0, Math.cos(ang) * len, Math.sin(ang) * len);
      grad.addColorStop(0, "rgba(255, 230, 0, 0.7)");
      grad.addColorStop(0.5, "rgba(0, 229, 255, 0.45)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawProps(t) {
    // 1. Halo
    if (state.props.has("halo")) {
      const bob = Math.sin(t * 0.005) * 4;
      ctx.save();
      ctx.translate(223, 32 + bob);
      ctx.strokeStyle = "#ffe600";
      ctx.lineWidth = 8;
      ctx.shadowColor = "#ffe600";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.ellipse(0, 0, 56, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#fff8b8";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Crown
    if (state.props.has("crown")) {
      ctx.save();
      ctx.translate(224, 58);
      ctx.rotate(-0.06);
      ctx.fillStyle = "#ffd000";
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-54, 14);
      ctx.lineTo(-62, -26);
      ctx.lineTo(-28, -4);
      ctx.lineTo(0, -38);
      ctx.lineTo(28, -4);
      ctx.lineTo(62, -26);
      ctx.lineTo(54, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Jewels
      const jewels = [
        { x: -30, y: 2, c: "#e02828" },
        { x: 0, y: -4, c: "#00b4d8" },
        { x: 30, y: 2, c: "#0ea95e" }
      ];
      for (const j of jewels) {
        ctx.fillStyle = j.c;
        ctx.beginPath();
        ctx.arc(j.x, j.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. 24K Gold Chain
    if (state.props.has("chain")) {
      ctx.save();
      ctx.strokeStyle = "#f5b800";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(223, 305, 86, 0.35 * Math.PI, 0.65 * Math.PI);
      ctx.stroke();

      // Links highlight
      ctx.strokeStyle = "#fff199";
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.setLineDash([]);

      // Medallion
      ctx.translate(223, 405);
      ctx.fillStyle = "#ffd000";
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#111";
      ctx.font = "900 18px 'Archivo Black', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("V", 0, 1);
      ctx.restore();
    }

    // 4. Deal With It Shades (animated drop!)
    if (state.props.has("shades")) {
      state.shadesDropY += (188 - state.shadesDropY) * 0.18;
      ctx.save();
      ctx.translate(223, state.shadesDropY);
      ctx.fillStyle = "#111111";
      // Bridge + frames
      ctx.fillRect(-74, -14, 148, 8);
      ctx.fillRect(-68, -10, 56, 28);
      ctx.fillRect(12, -10, 56, 28);
      ctx.fillRect(-62, 18, 44, 6);
      ctx.fillRect(18, 18, 44, 6);
      // Iconic white pixel glints
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-60, -4, 10, 6);
      ctx.fillRect(-46, 4, 10, 6);
      ctx.fillRect(20, -4, 10, 6);
      ctx.fillRect(34, 4, 10, 6);
      ctx.restore();
    } else {
      state.shadesDropY = -30;
    }

    // 5. Laser Eyes
    if (state.props.has("lasers")) {
      const pulse = 0.8 + Math.sin(t * 0.025) * 0.2;
      ctx.save();
      [EYE_LEFT, EYE_RIGHT].forEach((eye, idx) => {
        // Outer crimson glow
        const g = ctx.createRadialGradient(eye.x, eye.y, 2, eye.x, eye.y, 34 * pulse);
        g.addColorStop(0, "rgba(255, 255, 255, 1)");
        g.addColorStop(0.25, "rgba(255, 30, 30, 0.95)");
        g.addColorStop(1, "rgba(255, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(eye.x, eye.y, 36, 0, Math.PI * 2);
        ctx.fill();

        // Shooting beams
        const targetX = idx === 0 ? -40 : 490;
        const targetY = 630;
        ctx.strokeStyle = "rgba(255, 20, 20, 0.82)";
        ctx.lineWidth = 14 * pulse;
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y);
        ctx.lineTo(targetX, targetY);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y);
        ctx.lineTo(targetX, targetY);
        ctx.stroke();
      });
      ctx.restore();
    }
  }

  function renderPassportCanvas(t) {
    const W = 450;
    const H = 600;
    ctx.clearRect(0, 0, W, H);

    // Smooth zoom interpolation
    const targetScale = ZOOM_LEVELS[state.zoomLevel - 1].scale;
    state.currentZoom += (targetScale - state.currentZoom) * 0.14;

    drawCanvasBackground(state.bg, t);

    ctx.save();
    // Subtle shake at extreme zoom or lasers
    let shakeX = 0;
    let shakeY = 0;
    if (state.zoomLevel >= 4 || state.props.has("lasers") || state.ultraInstinct) {
      const mag = state.zoomLevel >= 5 || state.ultraInstinct ? 2.4 : 1.1;
      shakeX = (Math.random() - 0.5) * mag * 2;
      shakeY = (Math.random() - 0.5) * mag * 2;
    }

    const z = state.currentZoom;
    const lerpFocus = Math.min(1, (z - 1) / 1.2);
    const fx = W / 2 + (FACE_CENTER.x - W / 2) * lerpFocus;
    const fy = H / 2 + (FACE_CENTER.y - H / 2) * lerpFocus;

    ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
    ctx.scale(z, z);
    ctx.translate(-fx, -fy);

    if (state.props.has("aura") || state.ultraInstinct) {
      drawAuraBehind(t);
    }

    if (state.bg === "passport" && sourceImg.complete && sourceImg.naturalWidth > 0) {
      // Draw crisp original on passport white
      ctx.drawImage(sourceImg, 0, 0, W, H);
      // Faint watermark still visible on white
      ctx.save();
      ctx.globalAlpha = 0.08;
      drawCanvasBackground("passport", t);
      ctx.restore();
    } else if (cutoutCanvas) {
      ctx.drawImage(cutoutCanvas, 0, 0, W, H);
    } else if (sourceImg.complete && sourceImg.naturalWidth > 0) {
      ctx.drawImage(sourceImg, 0, 0, W, H);
    }

    drawProps(t);
    ctx.restore();

    // Red dramatic vignette if laser eyes or max zoom
    if (state.props.has("lasers") || state.zoomLevel === 5) {
      const vig = ctx.createRadialGradient(W / 2, H / 2, 130, W / 2, H / 2, 360);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(210, 0, 0, 0.35)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    // Rubber Stamps (screen space)
    for (const s of state.stamps) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.globalAlpha = 0.86;
      ctx.lineWidth = 4;
      ctx.strokeRect(-92, -24, 184, 48);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-86, -18, 172, 36);
      ctx.font = "900 20px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.text, 0, 1);
      ctx.restore();
    }

    // Custom Meme Caption at Bottom
    if (state.caption.trim().length > 0) {
      ctx.save();
      ctx.fillStyle = "rgba(17, 17, 17, 0.9)";
      ctx.fillRect(0, H - 64, W, 64);
      ctx.fillStyle = "#ffe234";
      ctx.font = "900 21px 'Archivo Black', Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.caption.trim().toUpperCase(), W / 2, H - 32, W - 26);
      ctx.restore();
    }

    requestAnimationFrame(renderPassportCanvas);
  }

  let animStarted = false;
  sourceImg.onload = () => {
    buildCutouts(sourceImg);
    if (!animStarted) {
      animStarted = true;
      requestAnimationFrame(renderPassportCanvas);
    }
  };
  sourceImg.onerror = () => {
    if (sourceImg.src !== "assets/viharnath.jpg" && !sourceImg.src.endsWith("assets/viharnath.jpg")) {
      sourceImg.src = "assets/viharnath.jpg";
    }
  };
  sourceImg.src = window.VIHARNATH_IMAGE_DATA || "assets/viharnath.jpg";

  // ==============================
  // 5. Passport Studio Controls & Interactions
  // ==============================
  const zoomLabel = document.getElementById("zoom-level-label");
  const stareCaptionPill = document.getElementById("stare-caption-pill");
  const captionInput = document.getElementById("meme-caption-input");
  const faceClicksEl = document.getElementById("face-clicks");

  const FUNNY_CAPTIONS = [
    "BRO REACHING IN 5 MINS (STILL IN BED)",
    "ME WATCHING THEM SPLIT A ₹40 BILL",
    "ZERO BLINKS. ZERO STRESS.",
    "WHEN SOMEONE SAYS '8 AM LECTURE'",
    "PASSPORT PHOTO HARDER THAN YOUR MIXTAPE",
    "NO THOUGHTS. ONLY BIRYANI.",
    "SEEN-ZONED SINCE 2021"
  ];

  document.getElementById("bg-selector").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-bg]");
    if (!btn) return;
    document.querySelectorAll("#bg-selector .chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    state.bg = btn.dataset.bg;
    ViharAudio.bleep();
  });

  document.getElementById("prop-selector").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-prop]");
    if (!btn) return;
    const prop = btn.dataset.prop;
    if (state.props.has(prop)) {
      state.props.delete(prop);
      btn.classList.remove("active");
      ViharAudio.bleep();
    } else {
      state.props.add(prop);
      btn.classList.add("active");
      if (prop === "lasers") ViharAudio.boom();
      else ViharAudio.pop();
    }
  });

  captionInput.addEventListener("input", () => {
    state.caption = captionInput.value;
  });

  document.getElementById("random-caption-btn").addEventListener("click", () => {
    const next = FUNNY_CAPTIONS[Math.floor(Math.random() * FUNNY_CAPTIONS.length)];
    captionInput.value = next;
    state.caption = next;
    ViharAudio.pop();
  });

  document.getElementById("enhance-stare-btn").addEventListener("click", () => {
    state.zoomLevel = (state.zoomLevel % 5) + 1;
    zoomLabel.textContent = String(state.zoomLevel);
    stareCaptionPill.textContent = ZOOM_LEVELS[state.zoomLevel - 1].label;
    if (state.zoomLevel >= 3) ViharAudio.boom();
    else ViharAudio.bleep();
  });

  document.getElementById("slam-stamp-btn").addEventListener("click", () => {
    const chosen = STAMP_OPTIONS[stampIndex % STAMP_OPTIONS.length];
    stampIndex++;
    state.stamps.push({
      text: chosen.text,
      color: chosen.color,
      x: 130 + Math.random() * 190,
      y: 120 + Math.random() * 340,
      angle: (Math.random() - 0.5) * 0.65
    });
    if (state.stamps.length > 6) state.stamps.shift();
    ViharAudio.stamp();
  });

  document.getElementById("clear-stamps-btn").addEventListener("click", () => {
    state.stamps = [];
    state.zoomLevel = 1;
    state.props.clear();
    state.bg = "passport";
    state.caption = "";
    state.ultraInstinct = false;
    captionInput.value = "";
    zoomLabel.textContent = "1";
    stareCaptionPill.textContent = ZOOM_LEVELS[0].label;
    document.querySelectorAll("#prop-selector .chip").forEach((c) => c.classList.remove("active"));
    document.querySelectorAll("#bg-selector .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.bg === "passport");
    });
    ViharAudio.bleep();
    showToast("Passport wiped clean. Back to stoic factory settings.");
  });

  document.getElementById("download-meme-btn").addEventListener("click", () => {
    try {
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = "viharnath-certified-legend.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      ViharAudio.fanfare();
      showToast("📸 Downloaded viharnath-certified-legend.png!");
    } catch (err) {
      showToast("Could not export PNG in this browser environment.");
    }
  });

  // Secret 5-click Ultra Instinct trigger
  function activateUltraInstinct() {
    state.ultraInstinct = true;
    state.props.add("aura");
    state.props.add("lasers");
    state.bg = "space";
    document.body.classList.add("chaos-mode");
    const cBtn = document.getElementById("chaos-toggle-btn");
    cBtn.setAttribute("aria-pressed", "true");
    cBtn.textContent = "🛑 Calm Down";
    document.querySelectorAll("#bg-selector .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.bg === "space");
    });
    document.querySelectorAll("#prop-selector .chip").forEach((c) => {
      if (c.dataset.prop === "aura" || c.dataset.prop === "lasers") {
        c.classList.add("active");
      }
    });
    ViharAudio.boom();
    spawnConfetti(70);
    spawnViharnathRain(18);
    showToast("⚡ SECRET UNLOCKED: ULTRA INSTINCT VIHARNATH!", 4500);
  }

  canvas.addEventListener("click", () => {
    state.faceClicks++;
    faceClicksEl.textContent = String(state.faceClicks);
    if (state.faceClicks === 5 && !state.ultraInstinct) {
      activateUltraInstinct();
    } else if (state.faceClicks < 5) {
      ViharAudio.bleep();
      showToast(`Stop poking Viharnath (${state.faceClicks}/5)...`, 1500);
    }
  });

  // Konami Code Easter Egg
  const KONAMI = ["arrowup", "arrowup", "arrowdown", "arrowdown", "arrowleft", "arrowright", "arrowleft", "arrowright", "b", "a"];
  let konamiPos = 0;
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === KONAMI[konamiPos]) {
      konamiPos++;
      if (konamiPos === KONAMI.length) {
        konamiPos = 0;
        activateUltraInstinct();
      }
    } else {
      konamiPos = 0;
    }
  });

  // ==============================
  // 6. 3D Gaze Tilt & Cursor Idle Telemetry
  // ==============================
  const tiltBox = document.getElementById("passport-tilt-box");
  const gazeStatus = document.getElementById("gaze-status");
  let idleTimer = null;

  function resetIdleTimer() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      gazeStatus.textContent = "You stopped moving. Viharnath is winning the staring contest.";
    }, 5000);
  }

  window.addEventListener("mousemove", (e) => {
    resetIdleTimer();
    const rect = tiltBox.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.round(Math.hypot(dx, dy));

    const rotY = Math.max(-9, Math.min(9, (dx / window.innerWidth) * 18));
    const rotX = Math.max(-9, Math.min(9, -(dy / window.innerHeight) * 18));
    tiltBox.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;

    if (dist < 190) {
      gazeStatus.textContent = `Distance: ${dist}px — Dangerously close. He sees your browser tabs.`;
    } else if (dist < 460) {
      gazeStatus.textContent = `Distance: ${dist}px — Optical lock engaged. Maintain calm.`;
    } else {
      gazeStatus.textContent = `Distance: ${dist}px — You are far away, yet still being judged.`;
    }
  });
  resetIdleTimer();

  // ==============================
  // 7. Header Controls (Sound, Rain, Overdrive, Boss Mode)
  // ==============================
  const soundBtn = document.getElementById("sound-toggle-btn");
  soundBtn.addEventListener("click", () => {
    const on = ViharAudio.toggle();
    soundBtn.textContent = on ? "🔊 Sound: ON" : "🔇 Sound: OFF";
    soundBtn.setAttribute("aria-pressed", String(on));
  });

  document.getElementById("rain-btn").addEventListener("click", () => {
    ViharAudio.fanfare();
    spawnViharnathRain(32);
    showToast("🌧️ Forecast: 100% chance of deadpan Viharnath.");
  });

  const chaosBtn = document.getElementById("chaos-toggle-btn");
  chaosBtn.addEventListener("click", () => {
    const active = document.body.classList.toggle("chaos-mode");
    chaosBtn.setAttribute("aria-pressed", String(active));
    chaosBtn.textContent = active ? "🛑 Calm Down" : "⚡ Overdrive";
    if (active) ViharAudio.boom();
    else ViharAudio.bleep();
  });

  const bossOverlay = document.getElementById("boss-mode-overlay");
  document.getElementById("boss-mode-btn").addEventListener("click", () => {
    bossOverlay.classList.remove("hidden");
  });
  document.getElementById("exit-boss-btn").addEventListener("click", () => {
    bossOverlay.classList.add("hidden");
  });

  // ==============================
  // 8. Excuse Generator
  // ==============================
  const EXCUSES = [
    {
      quote: '"Bro literally just left my gate, crossing the main signal right now."',
      sub: "(Reality: Still lying face-down scrolling reels)"
    },
    {
      quote: '"Wait bro my auto guy took the wrong flyover, 10 mins."',
      sub: "(Reality: Has not booked the auto yet)"
    },
    {
      quote: '"Sorry bro network issue, didn\'t even hear your 14 missed calls."',
      sub: "(Reality: Watched the phone ring from 6 inches away)"
    },
    {
      quote: '"My phone was on 2% and charger went missing."',
      sub: "(Reality: Battery is at 89%)"
    },
    {
      quote: '"Bro wearing shoes right now, opening the door."',
      sub: "(Reality: Still deciding whether to shower)"
    },
    {
      quote: '"Wait my mom suddenly gave me work, coming right after."',
      sub: "(Reality: Classic emergency deploy)"
    },
    {
      quote: '"I\'m outside! Wait which gate did we say?"',
      sub: "(Reality: Actually just woke up and checked the map)"
    }
  ];

  const excuseEl = document.getElementById("excuse-output");
  let lastExcuseIdx = 0;

  document.getElementById("gen-excuse-btn").addEventListener("click", () => {
    let idx = Math.floor(Math.random() * EXCUSES.length);
    if (idx === lastExcuseIdx) idx = (idx + 1) % EXCUSES.length;
    lastExcuseIdx = idx;
    const item = EXCUSES[idx];
    excuseEl.innerHTML = `${item.quote}<span class="excuse-sub">${item.sub}</span>`;
    ViharAudio.pop();
  });

  document.getElementById("copy-excuse-btn").addEventListener("click", () => {
    const text = EXCUSES[lastExcuseIdx].quote.replace(/^"|"$/g, "");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        ViharAudio.bleep();
        showToast("📋 Copied Viharnath's excuse to clipboard!");
      }).catch(() => showToast("Excuse ready: " + text));
    } else {
      showToast("Excuse ready: " + text);
    }
  });

  // ==============================
  // 9. Blink Challenge Arena
  // ==============================
  let blinkAttempts = 0;
  const blinkAttemptsEl = document.getElementById("blink-attempts");
  const blinkFrame = document.getElementById("blink-photo-frame");
  const blinkImg = document.getElementById("blink-img");
  const blinkLog = document.getElementById("blink-log");
  const sweatDrop = document.getElementById("sweat-drop");
  const eyelidTwitch = document.getElementById("eyelid-twitch");

  const TACTICS = {
    biryani: "Result: Pupils dilated 0.4mm at the mention of Biryani. Still 0 blinks. Needs extra raita.",
    mom: "Result: Brief internal panic detected. Sweat drop deployed. Optical lock held firm.",
    quiz: "Result: Viharnath stared so hard at the syllabus that the viva postponed itself.",
    battery: "Result: Phone died at 1%. He calmly stared at the black reflection for 20 minutes.",
    joke: "Result: Cricket noises. Even your joke apologized for interrupting his stare.",
    poke: "Result: Do not poke government property. Your finger now feels awkward."
  };

  document.querySelectorAll(".trigger-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      blinkAttempts++;
      blinkAttemptsEl.textContent = String(blinkAttempts);

      blinkFrame.classList.remove("shake");
      void blinkFrame.offsetWidth; // trigger reflow
      blinkFrame.classList.add("shake");

      const tactic = btn.dataset.tactic;
      if (tactic === "mom" || tactic === "biryani") {
        sweatDrop.classList.remove("hidden");
        setTimeout(() => sweatDrop.classList.add("hidden"), 2100);
      }

      if (blinkAttempts % 5 === 0) {
        eyelidTwitch.classList.remove("hidden");
        setTimeout(() => eyelidTwitch.classList.add("hidden"), 90);
        blinkLog.textContent = "WAIT— WAS THAT A BLINK?! False alarm: just a dust particle. Count remains 0.";
        ViharAudio.boom();
      } else {
        blinkLog.textContent = TACTICS[tactic] || "Still unblinking.";
        ViharAudio.fail();
      }

      blinkImg.style.transform = `scale(${1 + Math.min(0.18, blinkAttempts * 0.015)})`;
    });
  });

  // ==============================
  // 10. Consult The Stare (Oracle)
  // ==============================
  const oracleForm = document.getElementById("oracle-form");
  const oracleInput = document.getElementById("oracle-input");
  const oracleResponse = document.getElementById("oracle-response");
  const oracleAnswer = document.getElementById("oracle-answer");
  const verdictTag = oracleResponse.querySelector(".verdict-tag");

  document.querySelectorAll(".prompt-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      oracleInput.value = chip.textContent;
      oracleForm.requestSubmit();
    });
  });

  function computeOracleVerdict(q) {
    const low = q.toLowerCase();
    if (low.includes("study") || low.includes("exam") || low.includes("assignment")) {
      return {
        tag: "VERDICT: ACADEMIC PANIC",
        text: "Open one PDF, stare at the title page for 15 minutes, then reward yourself with a 2-hour nap."
      };
    }
    if (low.includes("biryani") || low.includes("burger") || low.includes("eat") || low.includes("food")) {
      return {
        tag: "VERDICT: CULINARY LAW",
        text: "Always Biryani. If someone disagrees, stare at them like Viharnath until they reconsider."
      };
    }
    if (low.includes("text") || low.includes("ex") || low.includes("crush") || low.includes("love")) {
      return {
        tag: "VERDICT: STRICTLY DENIED",
        text: "Put the phone face-down immediately. Viharnath did not stay unbothered for you to act like this."
      };
    }
    if (low.includes("rich") || low.includes("money") || low.includes("millionaire")) {
      return {
        tag: "VERDICT: FINANCIAL FORECAST",
        text: "Yes, ₹10 Crore is coming... right after you pay back the ₹50 chai money you owe."
      };
    }
    const pool = [
      { tag: "VERDICT: HARD PASS", text: "Viharnath stared at your question for 0.3 seconds and silently walked out of the room." },
      { tag: "VERDICT: APPROVED", text: "Do it. Worst case, tell everyone you were '5 minutes away' and disappear." },
      { tag: "VERDICT: BUFFERING", text: "Ask again after lunch. Viharnath's brain operates exclusively post-2 PM." },
      { tag: "VERDICT: 100% REAL", text: "Even this passport photo looks more enthusiastic than the outcome of that decision." }
    ];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  oracleForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = oracleInput.value.trim();
    if (!q) return;

    oracleResponse.classList.add("thinking");
    verdictTag.textContent = "SCANNING YOUR LIFE CHOICES...";
    oracleAnswer.textContent = "Viharnath is staring deeply at your question...";
    ViharAudio.bleep();

    setTimeout(() => {
      oracleResponse.classList.remove("thinking");
      const res = computeOracleVerdict(q);
      verdictTag.textContent = res.tag;
      oracleAnswer.textContent = res.text;
      ViharAudio.stamp();
    }, 650);
  });

  // ==============================
  // 11. Mood Spectrum Micro-Scan
  // ==============================
  const moodReadout = document.getElementById("mood-readout");
  document.querySelectorAll(".mood-card").forEach((card) => {
    card.addEventListener("click", () => {
      const mood = card.dataset.mood;
      ViharAudio.bleep();
      moodReadout.textContent = `SCAN [${mood}] → Smile: 0.00% | Panic: 0.00% | Eyelid Shift: 0.00mm | Conclusion: IDENTICAL LEGEND.`;
    });
  });

  // ==============================
  // 12. Mini Arcade Game: Catch Viharnath Before He Bails
  // ==============================
  const holes = Array.from(document.querySelectorAll("#game-board .hole"));
  const gameTimerEl = document.getElementById("game-timer");
  const gameScoreEl = document.getElementById("game-score");
  const gameBestEl = document.getElementById("game-best");
  const startGameBtn = document.getElementById("start-game-btn");
  const gameResultBanner = document.getElementById("game-result-banner");

  const BEST_KEY = "viharnath_arcade_best";
  let bestScore = Number(localStorage.getItem(BEST_KEY) || "0");
  gameBestEl.textContent = String(bestScore);

  const BUBBLES = ["5 mins bro!", "Left home!", "At signal!", "On the way!", "Wait 2 mins!"];
  let gameRunning = false;
  let score = 0;
  let timeLeft = 20;
  let countdownId = null;
  let popTimeoutId = null;
  let lastHole = -1;

  function clearHoles() {
    holes.forEach((h) => {
      h.classList.remove("up", "whacked", "bad-whack");
      h.querySelector(".mole").innerHTML = "";
      delete h.dataset.kind;
    });
  }

  function popRandomMole() {
    if (!gameRunning) return;
    clearHoles();

    let idx = Math.floor(Math.random() * holes.length);
    if (idx === lastHole) idx = (idx + 1) % holes.length;
    lastHole = idx;

    const hole = holes[idx];
    const mole = hole.querySelector(".mole");
    const isDecoy = Math.random() < 0.24;

    if (isDecoy) {
      hole.dataset.kind = "alarm";
      mole.innerHTML = `<div class="mole-bubble">SNOOZE!</div><div class="mole-alarm">⏰</div>`;
    } else {
      hole.dataset.kind = "vihar";
      const bubble = BUBBLES[Math.floor(Math.random() * BUBBLES.length)];
      mole.innerHTML = `<div class="mole-bubble">${bubble}</div><img class="mole-avatar" src="assets/viharnath.jpg" alt="Viharnath" />`;
    }

    hole.classList.add("up");

    const stayMs = Math.max(460, 840 - score * 12);
    popTimeoutId = setTimeout(() => {
      hole.classList.remove("up");
      if (gameRunning) popRandomMole();
    }, stayMs);
  }

  holes.forEach((hole) => {
    hole.addEventListener("click", () => {
      if (!gameRunning || !hole.classList.contains("up")) return;
      const kind = hole.dataset.kind;
      hole.classList.remove("up");
      clearTimeout(popTimeoutId);

      if (kind === "alarm") {
        score = Math.max(0, score - 5);
        hole.classList.add("bad-whack");
        ViharAudio.fail();
      } else {
        score += 10;
        hole.classList.add("whacked");
        ViharAudio.pop();
      }
      gameScoreEl.textContent = String(score);
      setTimeout(() => {
        if (gameRunning) popRandomMole();
      }, 110);
    });
  });

  function endGame() {
    gameRunning = false;
    clearInterval(countdownId);
    clearTimeout(popTimeoutId);
    clearHoles();
    startGameBtn.disabled = false;
    startGameBtn.textContent = "🔄 Play Again";

    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem(BEST_KEY, String(bestScore));
      gameBestEl.textContent = String(bestScore);
    }

    let rank = "He cancelled the plan and went back to sleep. 😢";
    if (score >= 130) rank = "SUPREME COMMANDER! You dragged Viharnath out of his house on time! 🏆";
    else if (score >= 80) rank = "IMPRESSIVE! He actually reached within 45 minutes of the plan!";
    else if (score >= 40) rank = "NOT BAD! He came, ate, and stared silently for 2 hours.";

    gameResultBanner.textContent = `FINAL SCORE: ${score} pts — ${rank}`;
    gameResultBanner.classList.remove("hidden");
    ViharAudio.fanfare();
    if (score >= 80) spawnConfetti(45);
  }

  startGameBtn.addEventListener("click", () => {
    if (gameRunning) return;
    gameRunning = true;
    score = 0;
    timeLeft = 20;
    gameScoreEl.textContent = "0";
    gameTimerEl.textContent = "20";
    gameResultBanner.classList.add("hidden");
    startGameBtn.disabled = true;
    startGameBtn.textContent = "🏃 Catching...";
    ViharAudio.bleep();

    popRandomMole();
    countdownId = setInterval(() => {
      timeLeft--;
      gameTimerEl.textContent = String(timeLeft);
      if (timeLeft <= 0) {
        endGame();
      }
    }, 1000);
  });

  // ==============================
  // 13. Global Petition & Citizen Sightings Wall
  // ==============================
  const PET_KEY = "viharnath_petition_count";
  let petitionCount = Number(localStorage.getItem(PET_KEY) || "1420068");
  const petitionCountEl = document.getElementById("petition-count");
  const petitionFeedback = document.getElementById("petition-feedback");

  function updatePetitionDisplay() {
    petitionCountEl.textContent = petitionCount.toLocaleString("en-US");
  }
  updatePetitionDisplay();

  const PETITION_NOTES = [
    "Signature recorded! Update: Viharnath read it and frowned 0.2mm deeper.",
    "Thank you! Still 0% muscle movement detected near his mouth.",
    "Petition logged! Viharnath sent a thumbs-up emoji and went offline.",
    "Confirmed! Your vote has been ignored with extreme dignity."
  ];

  document.getElementById("sign-petition-btn").addEventListener("click", () => {
    petitionCount++;
    localStorage.setItem(PET_KEY, String(petitionCount));
    updatePetitionDisplay();
    petitionFeedback.textContent = PETITION_NOTES[petitionCount % PETITION_NOTES.length];
    spawnConfetti(35);
    ViharAudio.stamp();
  });

  // Sightings Wall
  const SIGHTINGS_KEY = "viharnath_custom_sightings";
  const sightingsList = document.getElementById("sightings-list");
  const sightingForm = document.getElementById("sighting-form");
  const sightingName = document.getElementById("sighting-name");
  const sightingText = document.getElementById("sighting-text");

  function appendSightingDom(author, text) {
    const art = document.createElement("article");
    art.className = "sighting-item";
    const head = document.createElement("div");
    head.className = "sighting-author";
    head.textContent = `📌 ${author}`;
    const body = document.createElement("p");
    body.textContent = `"${text}"`;
    art.appendChild(head);
    art.appendChild(body);
    sightingsList.prepend(art);
  }

  try {
    const saved = JSON.parse(localStorage.getItem(SIGHTINGS_KEY) || "[]");
    if (Array.isArray(saved)) {
      saved.forEach((item) => appendSightingDom(item.author, item.text));
    }
  } catch (_) {}

  sightingForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const author = sightingName.value.trim();
    const text = sightingText.value.trim();
    if (!author || !text) return;

    appendSightingDom(author, text);
    try {
      const saved = JSON.parse(localStorage.getItem(SIGHTINGS_KEY) || "[]");
      saved.push({ author, text });
      localStorage.setItem(SIGHTINGS_KEY, JSON.stringify(saved.slice(-20)));
    } catch (_) {}

    sightingName.value = "";
    sightingText.value = "";
    ViharAudio.pop();
    showToast("📌 Your Viharnath sighting is now official public record!");
  });
})();
