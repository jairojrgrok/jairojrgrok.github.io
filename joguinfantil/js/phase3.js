(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var catches = 0;
  var raf = 0;
  var running = false;
  var bunny = null;
  var field = null;
  var pos = { x: 40, y: 80 };
  var vel = { x: 1.15, y: 0.7 };
  var hop = 0;
  var last = 0;
  var busy = false;
  var pausedUntil = 0;

  function render(stage) {
    stop();
    catches = 0;
    busy = false;
    stage.innerHTML =
      '<section class="screen phase3" data-screen="phase3">' +
        '<h2 class="phase-title">Bichinho Especial!</h2>' +
        '<p class="phase-hint">Pegue o Coelhinho Estrela 5 vezes!</p>' +
        '<div class="bonus-progress" id="bonus-progress" data-testid="bonus-progress">' +
          '<span class="bonus-stars" id="bonus-stars">☆☆☆☆☆</span>' +
          '<strong id="bonus-count" data-testid="bonus-count">0/5</strong>' +
        "</div>" +
        '<div class="meadow" id="meadow" data-testid="meadow">' +
          '<div class="cloud c1"></div><div class="cloud c2"></div>' +
          '<div class="sun"></div>' +
          '<div class="hill h1"></div><div class="hill h2"></div>' +
          '<button type="button" class="bonus-bunny" id="bonus-bunny" data-testid="bonus-bunny" aria-label="Coelhinho Estrela">' +
            B.renderAnimal("coelho") +
            '<span class="star-trail"></span>' +
          "</button>" +
        "</div>" +
      "</section>";

    field = stage.querySelector("#meadow");
    bunny = stage.querySelector("#bonus-bunny");
    bunny.addEventListener("click", onCatch);
    B.app.setPhaseLabel("Fase 3");
    startRun();
  }

  function startRun() {
    running = true;
    last = 0;
    pausedUntil = (global.performance && performance.now ? performance.now() : Date.now()) + 800;
    pos.x = 24;
    pos.y = 70;
    vel.x = 1.2;
    vel.y = 0.55;
    raf = global.requestAnimationFrame(tick);
  }

  function tick(ts) {
    if (!running || !field || !bunny) return;
    if (!last) last = ts;
    var dt = Math.min(32, ts - last) / 16.67;
    last = ts;
    if (ts < pausedUntil) {
      bunny.style.transform = "translate(" + pos.x + "px," + pos.y + "px)";
      raf = global.requestAnimationFrame(tick);
      return;
    }
    hop += 0.12 * dt;
    var w = field.clientWidth;
    var h = field.clientHeight;
    var size = bunny.offsetWidth || 96;
    pos.x += vel.x * dt * 1.35;
    pos.y += vel.y * dt * 1.1 + Math.sin(hop) * 0.9;
    if (pos.x < 4) { pos.x = 4; vel.x = Math.abs(vel.x); }
    if (pos.y < 8) { pos.y = 8; vel.y = Math.abs(vel.y); }
    if (pos.x > w - size - 4) { pos.x = w - size - 4; vel.x = -Math.abs(vel.x); }
    if (pos.y > h - size - 8) { pos.y = h - size - 8; vel.y = -Math.abs(vel.y); }
    if (Math.random() < 0.012) vel.x *= -1;
    if (Math.random() < 0.01) vel.y += (Math.random() - 0.5) * 0.8;
    vel.x = Math.max(-1.8, Math.min(1.8, vel.x));
    vel.y = Math.max(-1.3, Math.min(1.3, vel.y));
    var bob = Math.sin(hop) * 8;
    bunny.style.transform = "translate(" + pos.x + "px," + (pos.y + bob) + "px)";
    raf = global.requestAnimationFrame(tick);
  }

  function onCatch(e) {
    if (e) e.preventDefault();
    if (busy || catches >= 5) return;
    busy = true;
    pausedUntil = (global.performance && performance.now ? performance.now() : Date.now()) + 700;
    catches += 1;
    B.audio.bonus();
    B.audio.speak("Peguei! " + catches);
    bunny.classList.remove("caught");
    void bunny.offsetWidth;
    bunny.classList.add("caught");
    var art = bunny.querySelector(".animal-svg");
    if (art) {
      art.classList.remove("caught-art");
      void art.offsetWidth;
      art.classList.add("caught-art");
    }
    B.particles.burstAt(bunny, "rainbow");
    B.app.addStars(1);
    updateProgress();
    global.setTimeout(function () {
      busy = false;
      if (bunny) {
        bunny.classList.remove("caught");
        var artDone = bunny.querySelector(".animal-svg");
        if (artDone) artDone.classList.remove("caught-art");
      }
    }, 420);
    if (catches >= 5) {
      running = false;
      global.setTimeout(function () {
        B.app.showVictory();
      }, 700);
    }
  }

  function updateProgress() {
    var stars = document.getElementById("bonus-stars");
    var count = document.getElementById("bonus-count");
    if (stars) {
      var text = "";
      for (var i = 0; i < 5; i++) text += i < catches ? "⭐" : "☆";
      stars.textContent = text;
    }
    if (count) count.textContent = catches + "/5";
    var bar = document.getElementById("bonus-progress");
    if (bar) bar.setAttribute("data-catches", String(catches));
  }

  function stop() {
    running = false;
    if (raf) global.cancelAnimationFrame(raf);
    raf = 0;
    bunny = null;
    field = null;
  }

  B.phase3 = {
    render: render,
    stop: stop,
    getState: function () {
      return { catches: catches, running: running };
    }
  };
})(window);
