(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var discovered = {};
  var sessionIds = [];

  function countDiscovered() {
    return sessionIds.filter(function (id) { return discovered[id]; }).length;
  }

  function animalsForPhase(phase, ctx) {
    var pool = phase.category ? B.catalog.filterByCategory(phase.category) : B.catalog.all();
    var count = phase.animalCount || ctx.sessionAnimalCount || 6;
    var state = ctx.sessionState;
    if (!state.ids || state.ids.length !== count) {
      state.ids = B.session.draw(count, pool.map(function (a) { return a.id; }), B.session.peekLastSession());
    }
    ctx.sessionIds = state.ids;
    return state.ids.map(function (id) { return B.catalog.byId(id); }).filter(Boolean);
  }

  function render(stage, ctx) {
    stop();
    discovered = {};
    B.cards.setBoardLocked(false);
    var phase = ctx.phase;
    var animals = animalsForPhase(phase, ctx);
    sessionIds = animals.map(function (a) { return a.id; });
    ctx.sessionIds = sessionIds.slice();
    ctx.app.setPhaseLabel(phase.title || "Fase 1");
    if (B.audio.preloadAnimals) B.audio.preloadAnimals(animals);

    stage.innerHTML =
      '<section class="screen phase1" data-screen="phase1" data-testid="phase1">' +
        '<h2 class="phase-title">' + (phase.title || "Conheça os Bichinhos") + "</h2>" +
        '<p class="phase-hint">Toque no bichinho para ouvir o nome e o som!</p>' +
        '<div class="animal-grid" id="animal-grid" data-testid="animal-grid"></div>' +
        '<div class="phase-actions">' +
          '<button type="button" class="swap-btn" id="btn-swap" data-testid="swap-animals">Trocar bichinhos</button>' +
          '<button type="button" class="big-btn go-game" id="btn-go-game" data-testid="go-game">IR PARA O JOGO DA MEMÓRIA ➡️</button>' +
        "</div>" +
      "</section>";

    var grid = stage.querySelector("#animal-grid");
    animals.forEach(function (animal) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "animal-card";
      btn.setAttribute("data-animal", animal.id);
      btn.setAttribute("data-testid", "animal-" + animal.id);
      btn.setAttribute("aria-label", animal.name);
      btn.style.setProperty("--accent", animal.accent || "#f0b429");
      btn.innerHTML =
        '<span class="star-badge" hidden>⭐</span>' +
        B.cards.photoMarkup(animal);
      btn.addEventListener("click", function (event) {
        onTap(event, btn, animal, phase, ctx);
      });
      grid.appendChild(btn);
    });

    stage.querySelector("#btn-go-game").addEventListener("click", function () {
      B.audio.tap();
      B.audio.stopAll();
      ctx.app.completePhase();
    });
    stage.querySelector("#btn-swap").addEventListener("click", function () {
      B.audio.tap();
      B.audio.stopAll();
      ctx.sessionState.ids = [];
      ctx.sessionState.extraIds = [];
      ctx.sessionIds = [];
      render(stage, ctx);
    });
  }

  function onTap(event, btn, animal, phase, ctx) {
    if (event) event.preventDefault();
    var result = B.cards.handleCardTap(btn, animal, {
      event: event,
      onStart: function () {
        btn.classList.remove("jump");
        void btn.offsetWidth;
        btn.classList.add("jump");
      },
      onComplete: function () {
        if (!discovered[animal.id]) {
          discovered[animal.id] = true;
          btn.classList.add("discovered");
          btn.querySelector(".star-badge").hidden = false;
          B.audio.star();
          B.particles.burstAt(btn, "star");
          ctx.app.addStars(1);
        }
        var go = document.getElementById("btn-go-game");
        if (go && countDiscovered() >= (phase.highlightAfter || 3)) go.classList.add("ready");
      }
    });
    if (result.accepted && !discovered[animal.id]) {
      btn.classList.add("heard");
    }
  }

  function stop() {
    B.audio.stopAll();
    B.cards.setBoardLocked(false);
  }

  B.registerPhase("discovery", {
    render: render,
    stop: stop,
    getState: function () {
      return { discovered: countDiscovered(), sessionIds: sessionIds.slice() };
    }
  });
})(window);
