(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var PRAISE = ["MUITO BEM!", "ISSO AÍ!", "ARRASOU!"];
  var round = 1;
  var lock = false;
  var flipped = [];
  var matched = 0;
  var needed = 3;
  var praiseIndex = 0;
  var timers = [];

  function later(fn, ms) {
    var id = global.setTimeout(fn, ms);
    timers.push(id);
    return id;
  }

  function clearTimers() {
    timers.forEach(function (id) { global.clearTimeout(id); });
    timers = [];
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function pickAnimals(n) {
    return shuffle(B.ANIMALS).slice(0, n);
  }

  function render(stage) {
    round = 1;
    startRound(stage, 1);
  }

  function startRound(stage, n) {
    clearTimers();
    round = n;
    lock = false;
    flipped = [];
    matched = 0;
    needed = n === 1 ? 3 : 4;
    var animals = pickAnimals(needed);
    var deck = shuffle(animals.concat(animals));
    var cols = 2;
    stage.innerHTML =
      '<section class="screen phase2" data-screen="phase2" data-round="' + round + '">' +
        '<h2 class="phase-title">Jogo da Memória</h2>' +
        '<p class="phase-hint">Rodada ' + round + " · Ache os pares!</p>" +
        '<div class="star-row" id="pair-stars" aria-live="polite"></div>' +
        '<div class="memory-grid round-' + round + '" id="memory-grid" style="--cols:' + cols + '"></div>' +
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
    deck.forEach(function (animal, index) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "memory-card";
      card.setAttribute("data-animal", animal.id);
      card.setAttribute("data-index", String(index));
      card.setAttribute("data-testid", "card-" + index);
      card.setAttribute("aria-label", "Carta virada");
      card.innerHTML =
        '<span class="card-inner">' +
          '<span class="card-face card-back">' + B.cardBack() + "</span>" +
          '<span class="card-face card-front" style="background:' + animal.color + '">' +
            B.renderAnimal(animal.id) +
            '<span class="card-label">' + animal.name + "</span>" +
          "</span>" +
        "</span>";
      card.addEventListener("click", function () {
        onFlip(card);
      });
      grid.appendChild(card);
    });
    B.app.setPhaseLabel("Fase 2");
  }

  function onFlip(card) {
    if (lock) return;
    if (flipped.length >= 2) return;
    if (card.classList.contains("is-flipped") || card.classList.contains("is-matched")) return;
    B.audio.flip();
    card.classList.add("is-flipped");
    card.setAttribute("aria-label", B.byId(card.getAttribute("data-animal")).name);
    flipped.push(card);
    if (flipped.length < 2) return;
    lock = true;
    var a = flipped[0];
    var b = flipped[1];
    if (a.getAttribute("data-animal") === b.getAttribute("data-animal")) {
      handleMatch(a, b);
    } else {
      handleMiss(a, b);
    }
  }

  function handleMatch(a, b) {
    var animal = B.byId(a.getAttribute("data-animal"));
    a.classList.add("is-matched");
    b.classList.add("is-matched");
    B.audio.playAnimal(animal.id);
    B.audio.match();
    B.audio.speak(animal.speak);
    B.particles.burstAt(a, "star");
    B.particles.burstAt(b, "star");
    matched += 1;
    B.app.addStars(1);
    var stars = document.querySelectorAll("#pair-stars .pair-star");
    if (stars[matched - 1]) {
      stars[matched - 1].textContent = "⭐";
      stars[matched - 1].classList.add("filled");
    }
    showPraise();
    flipped = [];
    later(function () {
      lock = false;
      if (matched >= needed) finishRound();
    }, 700);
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
    }, 850);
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
    later(function () {
      if (el) el.hidden = true;
    }, 900);
  }

  function finishRound() {
    lock = true;
    B.particles.confetti();
    B.audio.match();
    if (round === 1) {
      var stage = document.getElementById("stage");
      later(function () {
        startRound(stage, 2);
      }, 1100);
    } else {
      later(function () {
        B.app.showPhase(3);
      }, 1200);
    }
  }

  function stop() {
    clearTimers();
    lock = true;
    flipped = [];
  }

  B.phase2 = {
    render: render,
    stop: stop,
    getState: function () {
      return { round: round, lock: lock, matched: matched, needed: needed, flipped: flipped.length };
    }
  };
})(window);
