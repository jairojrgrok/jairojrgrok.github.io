(function (global) {
  "use strict";

  var canvas = null;
  var ctx = null;
  var particles = [];
  var raf = 0;
  var running = false;

  function resize() {
    if (!canvas) return;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(global.innerWidth * dpr);
    canvas.height = Math.floor(global.innerHeight * dpr);
    canvas.style.width = global.innerWidth + "px";
    canvas.style.height = global.innerHeight + "px";
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function init(el) {
    canvas = el;
    ctx = canvas.getContext("2d");
    resize();
    global.addEventListener("resize", resize);
  }

  function spawn(opts) {
    var count = opts.count || 12;
    var x = opts.x;
    var y = opts.y;
    var colors = opts.colors || ["#ffe27a", "#ff8aa0", "#7ec8ff", "#8ee08a", "#fff"];
    var kind = opts.kind || "star";
    for (var i = 0; i < count; i++) {
      var angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      var speed = (opts.speed || 2.4) + Math.random() * 2.2;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        life: 1,
        decay: 0.016 + Math.random() * 0.012,
        size: (opts.size || 8) + Math.random() * 6,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.2,
        color: colors[i % colors.length],
        kind: kind,
        g: opts.gravity == null ? 0.06 : opts.gravity
      });
    }
    start();
  }

  function burstAt(el, kind) {
    if (!el) return;
    var r = el.getBoundingClientRect();
    spawn({
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      count: kind === "confetti" ? 28 : 16,
      kind: kind || "star",
      colors: kind === "rainbow"
        ? ["#ff6b6b", "#ffd93d", "#6bcB77", "#4d96ff", "#c77dff", "#ff9f1c"]
        : undefined
    });
  }

  function confetti() {
    var w = global.innerWidth;
    for (var i = 0; i < 70; i++) {
      particles.push({
        x: Math.random() * w,
        y: -20 - Math.random() * 80,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 2 + Math.random() * 3,
        life: 1,
        decay: 0.006 + Math.random() * 0.006,
        size: 6 + Math.random() * 8,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.25,
        color: ["#ff6b6b", "#ffd93d", "#6bcB77", "#4d96ff", "#c77dff", "#ff9f1c", "#fff"][i % 7],
        kind: i % 3 === 0 ? "star" : "rect",
        g: 0.04
      });
    }
    start();
  }

  function drawStar(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = Math.max(p.life, 0);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    for (var i = 0; i < 5; i++) {
      var a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
      var r = i % 2 === 0 ? p.size : p.size * 0.45;
      var x = Math.cos(a) * (i === 0 ? p.size : r);
      var y = Math.sin(a) * (i === 0 ? p.size : r);
      if (i === 0) ctx.moveTo(Math.cos(-Math.PI / 2) * p.size, Math.sin(-Math.PI / 2) * p.size);
      var a2 = ((i + 1) * 2 * Math.PI) / 5 - Math.PI / 2;
      ctx.lineTo(Math.cos(a2) * p.size, Math.sin(a2) * p.size);
      var a3 = a2 + Math.PI / 5;
      ctx.lineTo(Math.cos(a3) * p.size * 0.42, Math.sin(a3) * p.size * 0.42);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function tick() {
    if (!ctx) return;
    ctx.clearRect(0, 0, global.innerWidth, global.innerHeight);
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.g;
      p.rot += p.vr;
      p.life -= p.decay;
      if (p.life <= 0 || p.y > global.innerHeight + 40) {
        particles.splice(i, 1);
        continue;
      }
      if (p.kind === "star") {
        drawStar(p);
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(p.life, 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.6);
        ctx.restore();
      }
    }
    if (particles.length) {
      raf = global.requestAnimationFrame(tick);
    } else {
      running = false;
      ctx.clearRect(0, 0, global.innerWidth, global.innerHeight);
    }
  }

  function start() {
    if (running) return;
    running = true;
    raf = global.requestAnimationFrame(tick);
  }

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.particles = {
    init: init,
    spawn: spawn,
    burstAt: burstAt,
    confetti: confetti,
    resize: resize
  };
})(window);
