(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var PRAISE = ["MUITO BEM!", "ISSO AÍ!", "ARRASOU!"];
  var roundIndex = 0;
  var lock = false;
  var flipped = [];
  var matched = 0;
  var needed = 3;
  var praiseIndex = 0;
  var timers = [];
  var currentRoundAnimals = [];
  var ctxRef = null;
  var alive = false;

  function later(fn, ms) {
    var id = global.setTimeout(fn, ms);
    timers.push(id);
    return id;
  }

  function clearTimers() {
    timers.forEach(function (id) { global.clearTimeout(id); });
    timers = [];
  }

  function pickRoundAnimals(ctx, round, roundNumber) {
    var state = ctx.sessionState;
    var session = (state.ids || []).slice();
    var pairs = round.pairs || 3;
    var rounds = ctx.phase.rounds || [];
    var firstPairs = (rounds[0] && rounds[0].pairs) || 3;
    if (roundNumber === 1) {
      return session.slice(0, pairs).map(function (id) { return B.catalog.byId(id); }).filter(Boolean);
    }
    var remaining = session.slice(firstPairs);
    var pool = (ctx.phase.category ? B.catalog.filterByCategory(ctx.phase.category) : B.catalog.all()).map(function (a) { return a.id; });
    while (remaining.length < pairs) {
      var extra = B.session.drawOne(pool, session.concat(remaining).concat(state.extraIds || []));
      if (!extra) break;
      remaining.push(extra);
      state.extraIds = (state.extraIds || []).concat([extra]);
      if (state.ids.indexOf(extra) === -1) state.ids.push(extra);
      session = state.ids.slice();
    }
    ctx.sessionIds = state.ids;
    ctx.extraIds = state.extraIds;
    return remaining.slice(0, pairs).map(function (id) { return B.catalog.byId(id); }).filter(Boolean);
  }

  function render(stage, ctx) {
    ctxRef = ctx;
    alive = true;
    roundIndex = 0;
    startRound(stage, ctx, 0);
  }

  function startRound(stage, ctx, index) {
    clearTimers();
    roundIndex = index;
    lock = false;
    flipped = [];
    matched = 0;
    B.cards.setBoardLocked(false);
    var rounds = ctx.phase.rounds || [{ pairs: 3, cols: 2 }];
    var round = rounds[index] || rounds[rounds.length - 1];
    needed = round.pairs || 3;
    var animals = pickRoundAnimals(ctx, round, index + 1);
    currentRoundAnimals = animals.map(function (a) { return a.id; });
    if (B.audio.preloadAnimals) B.audio.preloadAnimals(animals);
    var deck = B.session.shuffle(animals.concat(animals));
    var cols = round.cols || 2;
    ctx.app.setPhaseLabel(ctx.phase.title || "Fase 2");

    stage.innerHTML =
      '<section class="screen phase2" data-screen="phase2" data-round="' + (index + 1) + '" data-testid="phase2">' +
        '<h2 class="phase-title">' + (ctx.phase.title || "Jogo da Memória") + "</h2>" +
        '<p class="phase-hint">Rodada ' + (index + 1) + " · Ache os pares!</p>" +
        '<div class="star-row" id="pair-stars" aria-live="polite"></div>' +
        '<div class="memory-grid round-' + (index + 1) + '" id="memory-grid" data-testid="memory-grid" style="--cols:' + cols + "; --rows:" + Math.ceil((needed * 2) / cols) + '"></div>' +
        '<div class="praise" id="praise" hidden></div>' +
      "</section>";

    var stars = stage.querySelector("#pair-stars");
    for (var s = 0; s < needed; s++) {
      var star = document.createElement("span");
      star.className = "pair-star";
      star.textContent = "☆";
      stars.appendChild(star);
    }

    var grid = stage.querySelector("#memory-grid");
    deck.forEach(function (animal, cardIndex) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "memory-card";
      card.setAttribute("data-animal", animal.id);
      card.setAttribute("data-index", String(cardIndex));
      card.setAttribute("data-testid", "card-" + cardIndex);
      card.setAttribute("aria-label", "Carta virada");
      card.innerHTML =
        '<span class="card-inner">' +
          '<span class="card-face card-back">' + cardBack() + "</span>" +
          '<span class="card-face card-front" style="--accent:' + (animal.accent || "#f0b429") + '">' +
            B.cards.photoMarkup(animal) +
          "</span>" +
        "</span>";
      card.addEventListener("click", function (event) {
        onFlip(event, card);
      });
      grid.appendChild(card);
    });
  }

  function cardBack() {
    return (
      '<span class="card-back-art" aria-hidden="true">' +
        '<span class="paw">🐾</span>' +
        "<strong>?</strong>" +
      "</span>"
    );
  }

  function onFlip(event, card) {
    if (event) event.preventDefault();
    if (event && event.type !== "click" && event.isPrimary === false) return;
    if (lock || B.cards.isBoardLocked()) {
      B.cards.squish(card);
      return;
    }
    if (flipped.length >= 2) return;
    if (card.classList.contains("is-flipped") || card.classList.contains("is-matched")) {
      B.cards.squish(card);
      return;
    }
    B.audio.flip();
    card.classList.add("is-flipped");
    card.setAttribute("aria-label", B.catalog.byId(card.getAttribute("data-animal")).name);
    flipped.push(card);
    if (flipped.length < 2) return;
    lock = true;
    B.cards.setBoardLocked(true);
    var a = flipped[0];
    var b = flipped[1];
    if (a.getAttribute("data-animal") === b.getAttribute("data-animal")) handleMatch(a, b);
    else handleMiss(a, b);
  }

  function handleMatch(a, b) {
    var animal = B.catalog.byId(a.getAttribute("data-animal"));
    a.classList.add("is-matched");
    b.classList.add("is-matched");
    B.particles.burstAt(a, "star");
    B.particles.burstAt(b, "star");
    matched += 1;
    ctxRef.app.addStars(1);
    var stars = document.querySelectorAll("#pair-stars .pair-star");
    if (stars[matched - 1]) {
      stars[matched - 1].textContent = "⭐";
      stars[matched - 1].classList.add("filled");
    }
    showPraise();
    flipped = [];
    function releaseMatch() {
      if (!alive) return;
      lock = false;
      B.cards.setBoardLocked(false);
      if (matched >= needed) finishRound();
    }

    var tap = B.cards.handleCardTap(a, animal, {
      allowWhenBoardLocked: true,
      onComplete: releaseMatch,
      onCancel: releaseMatch
    });
    if (!tap.accepted) releaseMatch();
  }

  function handleMiss(a, b) {
    B.audio.mismatch();
    later(function () {
      a.classList.remove("is-flipped");
      b.classList.remove("is-flipped");
      a.setAttribute("aria-label", "Carta virada");
      b.setAttribute("aria-label", "Carta virada");
      flipped = [];
      lock = false;
      B.cards.setBoardLocked(false);
    }, 900);
  }

  function showPraise() {
    var el = document.getElementById("praise");
    if (!el) return;
    el.hidden = false;
    el.textContent = PRAISE[praiseIndex % PRAISE.length];
    praiseIndex += 1;
    el.classList.remove("pop");
    void el.offsetWidth;
    el.classList.add("pop");
    later(function () { if (el) el.hidden = true; }, 900);
  }

  function finishRound() {
    lock = true;
    B.cards.setBoardLocked(true);
    B.particles.confetti();
    var rounds = ctxRef.phase.rounds || [];
    if (roundIndex + 1 < rounds.length) {
      var stage = document.getElementById("stage");
      later(function () { startRound(stage, ctxRef, roundIndex + 1); }, 1100);
    } else {
      later(function () { ctxRef.app.completePhase(); }, 1200);
    }
  }

  function stop() {
    alive = false;
    clearTimers();
    lock = true;
    flipped = [];
    B.audio.stopAll();
    B.cards.setBoardLocked(false);
  }

  B.registerPhase("memory", {
    render: render,
    stop: stop,
    getState: function () {
      return {
        round: roundIndex + 1,
        lock: lock,
        matched: matched,
        needed: needed,
        flipped: flipped.length,
        animals: currentRoundAnimals.slice()
      };
    }
  });
})(window);
