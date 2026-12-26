(function (global) {
  "use strict";

  var B = global.Bichinhos;

  function render(stage, ctx) {
    stop();
    ctx.app.setPhaseLabel(ctx.phase.title || "Vitória!");
    B.audio.victory();
    B.particles.confetti();
    var ids = ((ctx.sessionState && ctx.sessionState.ids) || ctx.sessionIds || []).slice();
    var animals = ids.map(function (id) { return B.catalog.byId(id); }).filter(Boolean);
    var parade = animals.map(function (animal, i) {
      return (
        '<span class="victory-animal" style="animation-delay:' + (i * 0.08) + 's">' +
          '<img src="' + animal.photo + '" alt="' + animal.name + '">' +
          "<em>" + animal.name + "</em>" +
        "</span>"
      );
    }).join("");

    stage.innerHTML =
      '<section class="screen victory" data-screen="victory" data-testid="victory">' +
        '<div class="trophy-wrap" aria-hidden="true">🏆</div>' +
        '<h2 class="phase-title">Vitória!</h2>' +
        '<p class="victory-stars" data-testid="total-stars">Você ganhou ⭐ ' + ctx.app.getStars() + " estrelinhas!</p>" +
        '<div class="victory-parade" data-testid="victory-animals">' + parade + "</div>" +
        '<button type="button" class="big-btn play-btn" id="btn-again" data-testid="play-again">JOGAR DE NOVO!</button>' +
      "</section>";

    stage.querySelector("#btn-again").addEventListener("click", function () {
      B.audio.tap();
      ctx.app.restartSession();
    });
  }

  function stop() {
    B.audio.stopAll();
  }

  B.registerPhase("celebration", { render: render, stop: stop });
})(window);
