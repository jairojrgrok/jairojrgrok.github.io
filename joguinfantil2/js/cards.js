(function (global) {
  "use strict";

  var B = global.Bichinhos;
  var SAME_COOLDOWN_MS = 600;
  var GLOBAL_DEBOUNCE_MS = 300;
  var lastAcceptedAt = 0;
  var locks = Object.create(null);
  var boardLocked = false;

  function now() {
    return Date.now();
  }

  function isLocked(id) {
    var until = locks[id] || 0;
    return now() < until;
  }

  function lockCard(id, ms) {
    locks[id] = now() + ms;
  }

  function clearLocks() {
    locks = Object.create(null);
  }

  function setBoardLocked(value) {
    boardLocked = !!value;
  }

  function isBoardLocked() {
    return boardLocked;
  }

  function squish(el) {
    if (!el) return;
    el.classList.remove("squish");
    void el.offsetWidth;
    el.classList.add("squish");
  }

  function setPlayingVisual(card, playing, progress) {
    if (!card) return;
    card.classList.toggle("is-playing", !!playing);
    card.classList.toggle("is-listening", !!playing);
    var bar = card.querySelector(".play-progress");
    if (bar) bar.style.transform = "scaleX(" + Math.max(0, Math.min(1, progress || 0)) + ")";
  }

  function photoMarkup(animal) {
    return (
      '<span class="photo-frame" style="--accent:' + (animal.accent || "#f0b429") + '">' +
        '<img class="animal-photo" src="' + animal.photo + '" alt="' + animal.name + '" draggable="false">' +
        '<span class="sound-ring" aria-hidden="true"></span>' +
        '<span class="play-progress" aria-hidden="true"></span>' +
      "</span>" +
      '<span class="animal-name">' + animal.name + "</span>"
    );
  }

  function handleCardTap(card, animal, options) {
    options = options || {};
    if (!card || !animal) return { accepted: false, reason: "missing" };
    if (options.event && options.event.isPrimary === false) {
      return { accepted: false, reason: "non-primary" };
    }
    if (boardLocked && !options.allowWhenBoardLocked) {
      squish(card);
      return { accepted: false, reason: "board-lock" };
    }
    if (options.matched) {
      squish(card);
      return { accepted: false, reason: "matched" };
    }

    var t = now();
    var sameBusy = B.audio.isSequenceBusy() && B.audio.getActiveAnimalId() === animal.id;
    if (sameBusy || isLocked(animal.id)) {
      squish(card);
      return { accepted: false, reason: "same-card-lock" };
    }

    if (B.audio.isSequenceBusy() && B.audio.getActiveAnimalId() !== animal.id) {
      if (t - lastAcceptedAt < GLOBAL_DEBOUNCE_MS) {
        squish(card);
        return { accepted: false, reason: "global-debounce" };
      }
      B.audio.stopAll();
      document.querySelectorAll(".is-playing").forEach(function (el) {
        setPlayingVisual(el, false, 0);
      });
    }

    lastAcceptedAt = t;
    lockCard(animal.id, 12000);
    setPlayingVisual(card, true, 0.08);
    card.classList.add("is-ready-wait");

    var progressTimer = global.setInterval(function () {
      if (!B.audio.isSequenceBusy() || B.audio.getActiveAnimalId() !== animal.id) {
        global.clearInterval(progressTimer);
        setPlayingVisual(card, false, 0);
        card.classList.remove("is-ready-wait");
        return;
      }
      var player = B.audio.getPlayer();
      if (player && player.duration && isFinite(player.duration) && !player.paused && player.currentTime > 0) {
        setPlayingVisual(card, true, player.currentTime / player.duration);
        return;
      }
      setPlayingVisual(card, true, 0.18);
    }, 80);

    B.audio.playCardSequence(animal, {
      onStart: function () {
        if (options.onStart) options.onStart();
      },
      onComplete: function () {
        global.clearInterval(progressTimer);
        setPlayingVisual(card, false, 0);
        card.classList.remove("is-ready-wait");
        lockCard(animal.id, SAME_COOLDOWN_MS);
        if (options.onComplete) options.onComplete();
      },
      onCancel: function () {
        global.clearInterval(progressTimer);
        setPlayingVisual(card, false, 0);
        card.classList.remove("is-ready-wait");
        lockCard(animal.id, SAME_COOLDOWN_MS);
        if (options.onCancel) options.onCancel();
      }
    });

    return { accepted: true };
  }

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.cards = {
    photoMarkup: photoMarkup,
    handleCardTap: handleCardTap,
    setBoardLocked: setBoardLocked,
    isBoardLocked: isBoardLocked,
    clearLocks: clearLocks,
    squish: squish,
    setPlayingVisual: setPlayingVisual,
    SAME_COOLDOWN_MS: SAME_COOLDOWN_MS,
    GLOBAL_DEBOUNCE_MS: GLOBAL_DEBOUNCE_MS
  };
})(window);
