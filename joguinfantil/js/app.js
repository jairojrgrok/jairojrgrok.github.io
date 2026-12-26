(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var stage = null;
  var stars = 0;
  var screen = "home";
  var soundOn = true;

  function $(id) {
    return document.getElementById(id);
  }

  function setPhaseLabel(text) {
    var pill = $("phase-pill");
    if (pill) pill.textContent = text;
  }

  function updateStarHud() {
    var el = $("star-hud");
    if (el) el.textContent = "⭐ " + stars;
  }

  function addStars(n) {
    stars += n || 0;
    updateStarHud();
  }

  function stopPhases() {
    if (B.phase1) B.phase1.stop();
    if (B.phase2) B.phase2.stop();
    if (B.phase3) B.phase3.stop();
  }

  function showHome() {
    stopPhases();
    screen = "home";
    document.body.setAttribute("data-screen", "home");
    setPhaseLabel("Início");
    $("btn-home").hidden = true;
    stage.innerHTML =
      '<section class="screen home" data-screen="home">' +
        '<div class="home-deco" aria-hidden="true"><span class="sun-mini"></span><span class="cloud-mini a"></span><span class="cloud-mini b"></span></div>' +
        '<h1 class="game-title">Bichinhos<br>da Memória</h1>' +
        '<p class="home-sub">Um joguinho fofo para brincar e ouvir!</p>' +
        '<div class="home-hero">' +
          '<span class="hero-animal wave">' + B.renderAnimal("cachorro") + "</span>" +
          '<span class="hero-animal wave delay">' + B.renderAnimal("coelho") + "</span>" +
          '<span class="hero-animal wave">' + B.renderAnimal("gato") + "</span>" +
        "</div>" +
        '<div class="home-animals">' +
          B.ANIMALS.map(function (a, i) {
            return '<span class="home-animal wave" style="animation-delay:' + (i * 0.12) + 's">' + B.renderAnimal(a.id) + "</span>";
          }).join("") +
        "</div>" +
        '<div class="home-meadow" aria-hidden="true"></div>' +
        '<button type="button" class="big-btn play-btn" id="btn-play" data-testid="play">JOGAR!</button>' +
      "</section>";
    $("btn-play").addEventListener("click", function () {
      B.audio.unlock();
      B.audio.tap();
      B.audio.speak("Vamos brincar!");
      showPhase(1);
    });
  }

  function showPhase(n) {
    stopPhases();
    screen = "phase" + n;
    document.body.setAttribute("data-screen", screen);
    $("btn-home").hidden = false;
    if (n === 1) B.phase1.render(stage);
    else if (n === 2) B.phase2.render(stage);
    else B.phase3.render(stage);
  }

  function showVictory() {
    stopPhases();
    screen = "victory";
    document.body.setAttribute("data-screen", "victory");
    setPhaseLabel("Festa!");
    $("btn-home").hidden = false;
    B.audio.victory();
    B.audio.speak("Parabéns! Você conseguiu!");
    B.particles.confetti();
    var parade = B.ANIMALS.concat([B.BONUS]).map(function (a, i) {
      return '<span class="victory-animal wave" style="animation-delay:' + (i * 0.1) + 's">' + B.renderAnimal(a.id) + "</span>";
    }).join("");
    stage.innerHTML =
      '<section class="screen victory" data-screen="victory" data-testid="victory">' +
        '<div class="trophy-wrap">' + B.trophy() + "</div>" +
        '<h2 class="phase-title">GRANDE COMEMORAÇÃO!</h2>' +
        '<p class="victory-stars" data-testid="total-stars">Você ganhou ⭐ ' + stars + " estrelinhas!</p>" +
        '<div class="victory-parade">' + parade + "</div>" +
        '<button type="button" class="big-btn play-btn" id="btn-again" data-testid="play-again">JOGAR DE NOVO!</button>' +
        '<div class="replay-row">' +
          '<button type="button" class="mini-btn" data-phase="1" data-testid="replay-1">Fase 1</button>' +
          '<button type="button" class="mini-btn" data-phase="2" data-testid="replay-2">Fase 2</button>' +
          '<button type="button" class="mini-btn" data-phase="3" data-testid="replay-3">Fase 3</button>' +
        "</div>" +
      "</section>";
    $("btn-again").addEventListener("click", function () {
      B.audio.tap();
      resetGame();
    });
    Array.prototype.forEach.call(stage.querySelectorAll("[data-phase]"), function (btn) {
      btn.addEventListener("click", function () {
        B.audio.tap();
        showPhase(Number(btn.getAttribute("data-phase")));
      });
    });
  }

  function resetGame() {
    stars = 0;
    updateStarHud();
    showHome();
  }

  function toggleSound() {
    soundOn = !soundOn;
    B.audio.setMuted(!soundOn);
    var btn = $("btn-sound");
    btn.setAttribute("aria-pressed", soundOn ? "true" : "false");
    btn.setAttribute("aria-label", soundOn ? "Som ligado" : "Som desligado");
    btn.querySelector(".sound-icon").textContent = soundOn ? "🔊" : "🔇";
    btn.querySelector(".sound-text").textContent = soundOn ? "Som" : "Mudo";
    if (soundOn) B.audio.tap();
  }

  function preventZoom(e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }

  function boot() {
    stage = $("stage");
    B.particles.init($("fx"));
    B.audio.setMuted(false);

    document.addEventListener("pointerdown", function once() {
      B.audio.unlock();
    }, { once: true, passive: true });

    document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
    document.addEventListener("touchmove", preventZoom, { passive: false });

    $("btn-sound").addEventListener("click", function (e) {
      e.stopPropagation();
      B.audio.unlock();
      toggleSound();
    });
    $("btn-home").addEventListener("click", function () {
      B.audio.tap();
      resetGame();
    });

    updateStarHud();
    showHome();
  }

  B.app = {
    showHome: showHome,
    showPhase: showPhase,
    showVictory: showVictory,
    resetGame: resetGame,
    addStars: addStars,
    setPhaseLabel: setPhaseLabel,
    getState: function () {
      return {
        screen: screen,
        stars: stars,
        soundOn: soundOn,
        phase2: B.phase2 ? B.phase2.getState() : null,
        phase3: B.phase3 ? B.phase3.getState() : null
      };
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
