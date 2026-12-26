(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var stage = null;
  var stars = 0;
  var screen = "home";
  var soundOn = true;
  var phaseIndex = -1;
  var phases = [];
  var sessionState = { ids: [], extraIds: [] };
  var phasesDoc = null;
  var activeModule = null;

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

  function getStars() {
    return stars;
  }

  function stopActive() {
    if (activeModule && typeof activeModule.stop === "function") activeModule.stop();
    activeModule = null;
    B.audio.stopAll();
  }

  function poolIds() {
    return B.catalog.all().map(function (a) { return a.id; });
  }

  function startSession() {
    var count = (phasesDoc && phasesDoc.sessionAnimalCount) || 6;
    sessionState.ids = B.session.draw(count, poolIds(), B.session.peekLastSession());
    sessionState.extraIds = [];
    stars = 0;
    updateStarHud();
    phaseIndex = 0;
    runCurrentPhase();
  }

  function runCurrentPhase() {
    stopActive();
    var phase = phases[phaseIndex];
    if (!phase) {
      showHome();
      return;
    }
    var module = B.getPhase(phase.type);
    if (!module) {
      console.error("Tipo de fase não registrado:", phase.type);
      return;
    }
    screen = phase.id || phase.type;
    document.body.setAttribute("data-screen", screen);
    $("btn-home").hidden = false;
    activeModule = module;
    module.render(stage, {
      phase: phase,
      phasesDoc: phasesDoc,
      sessionState: sessionState,
      sessionIds: sessionState.ids,
      extraIds: sessionState.extraIds,
      sessionAnimalCount: phasesDoc.sessionAnimalCount,
      app: api
    });
  }

  function completePhase() {
    phaseIndex += 1;
    if (phaseIndex >= phases.length) showHome();
    else runCurrentPhase();
  }

  function restartSession() {
    startSession();
  }

  function collageAnimals() {
    var all = B.session.shuffle(B.catalog.all());
    return all.slice(0, Math.min(8, all.length));
  }

  function showHome() {
    stopActive();
    screen = "home";
    phaseIndex = -1;
    document.body.setAttribute("data-screen", "home");
    setPhaseLabel("Início");
    $("btn-home").hidden = true;
    var photos = collageAnimals();
    var collage = photos.map(function (animal, i) {
      return (
        '<span class="home-photo wave" style="animation-delay:' + (i * 0.08) + 's; --accent:' + animal.accent + '">' +
          '<img src="' + animal.photo + '" alt="' + animal.name + '">' +
        "</span>"
      );
    }).join("");
    stage.innerHTML =
      '<section class="screen home" data-screen="home" data-testid="home-screen">' +
        '<div class="home-deco" aria-hidden="true"><span class="sun-mini"></span><span class="cloud-mini a"></span><span class="cloud-mini b"></span></div>' +
        '<h1 class="game-title">Bichinhos<br>da Memória</h1>' +
        '<p class="home-badge" data-testid="animal-count-badge">' + B.catalog.count() + " bichinhos reais</p>" +
        '<p class="home-sub">Toque, ouça o nome e o som de verdade!</p>' +
        '<div class="home-collage" data-testid="home-collage">' + collage + "</div>" +
        '<button type="button" class="big-btn play-btn" id="btn-play" data-testid="play">JOGAR!</button>' +
      "</section>";
    $("btn-play").addEventListener("click", function () {
      B.audio.unlock();
      B.audio.tap();
      startSession();
    });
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

    document.addEventListener("click", function once() {
      B.audio.unlock();
    }, { once: true });
    document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
    document.addEventListener("touchmove", preventZoom, { passive: false });

    $("btn-sound").addEventListener("click", function (e) {
      e.stopPropagation();
      B.audio.unlock();
      toggleSound();
    });
    $("btn-home").addEventListener("click", function () {
      B.audio.tap();
      stars = 0;
      updateStarHud();
      showHome();
    });

    B.catalog.load().then(function (loaded) {
      phasesDoc = loaded.phases;
      phases = loaded.phases.phases || [];
      updateStarHud();
      showHome();
      document.body.setAttribute("data-ready", "true");
      if (B.audio.preloadAnimals) B.audio.preloadAnimals(B.catalog.all());
    }).catch(function (err) {
      stage.innerHTML = '<p class="load-error">Não deu para abrir o jogo agora.</p>';
      console.error(err);
    });
  }

  var api = {
    showHome: showHome,
    startSession: startSession,
    restartSession: restartSession,
    completePhase: completePhase,
    addStars: addStars,
    getStars: getStars,
    setPhaseLabel: setPhaseLabel,
    getState: function () {
      var phase = phases[phaseIndex] || null;
      var moduleState = activeModule && activeModule.getState ? activeModule.getState() : null;
      return {
        screen: screen,
        stars: stars,
        soundOn: soundOn,
        phaseIndex: phaseIndex,
        phase: phase,
        sessionIds: sessionState.ids.slice(),
        extraIds: sessionState.extraIds.slice(),
        animalCount: B.catalog.count(),
        audioTriggers: B.audio.getTriggerCount(),
        audioChannels: B.audio.getActiveChannels(),
        sequenceBusy: B.audio.isSequenceBusy(),
        module: moduleState
      };
    }
  };

  B.app = api;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window);
