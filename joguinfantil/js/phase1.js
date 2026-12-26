(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var discovered = {};
  var bubbleTimers = [];

  function countDiscovered() {
    var n = 0;
    B.ANIMALS.forEach(function (a) {
      if (discovered[a.id]) n += 1;
    });
    return n;
  }

  function render(stage) {
    stop();
    discovered = {};
    stage.innerHTML =
      '<section class="screen phase1" data-screen="phase1">' +
        '<h2 class="phase-title">Conheça os Bichinhos</h2>' +
        '<p class="phase-hint">Toque em cada bichinho para ouvir o som!</p>' +
        '<div class="animal-grid" id="animal-grid"></div>' +
        '<button type="button" class="big-btn go-game" id="btn-go-game" data-testid="go-game">IR PARA O JOGO!</button>' +
      "</section>";

    var grid = stage.querySelector("#animal-grid");
    B.ANIMALS.forEach(function (animal) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "animal-card";
      btn.setAttribute("data-animal", animal.id);
      btn.setAttribute("data-testid", "animal-" + animal.id);
      btn.setAttribute("aria-label", animal.name);
      btn.style.setProperty("--card", animal.color);
      btn.innerHTML =
        '<span class="star-badge" hidden>⭐</span>' +
        '<span class="animal-art">' + B.renderAnimal(animal.id) + "</span>" +
        '<span class="animal-name">' + animal.name + "</span>" +
        '<span class="speech-bubble" hidden></span>';
      btn.addEventListener("click", function () {
        onTap(btn, animal);
      });
      grid.appendChild(btn);
    });

    stage.querySelector("#btn-go-game").addEventListener("click", function () {
      B.audio.tap();
      B.app.showPhase(2);
    });
  }

  function onTap(btn, animal) {
    B.audio.unlock();
    B.audio.playAnimal(animal.id);
    B.audio.speak(animal.speak);
    btn.classList.remove("jump");
    void btn.offsetWidth;
    btn.classList.add("jump");
    var bubble = btn.querySelector(".speech-bubble");
    bubble.hidden = false;
    bubble.textContent = animal.sound;
    bubble.classList.remove("pop");
    void bubble.offsetWidth;
    bubble.classList.add("pop");
    bubbleTimers.push(global.setTimeout(function () {
      bubble.hidden = true;
    }, 1400));
    B.particles.burstAt(btn, "star");
    if (!discovered[animal.id]) {
      discovered[animal.id] = true;
      btn.classList.add("discovered");
      btn.querySelector(".star-badge").hidden = false;
      B.audio.star();
      B.app.addStars(1);
    }
    var go = document.getElementById("btn-go-game");
    if (go && countDiscovered() >= 3) go.classList.add("ready");
    B.app.setPhaseLabel("Fase 1");
  }

  function stop() {
    bubbleTimers.forEach(function (id) { global.clearTimeout(id); });
    bubbleTimers = [];
  }

  B.phase1 = { render: render, stop: stop, discoveredCount: countDiscovered };
})(window);
