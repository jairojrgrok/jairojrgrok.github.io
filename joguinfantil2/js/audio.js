(function (global) {
  "use strict";

  var ctx = null;
  var master = null;
  var unlocked = false;
  var muted = false;
  var player = null;
  var speakToken = 0;
  var sequenceToken = 0;
  var playToken = 0;
  var activeAnimalId = null;
  var sequenceBusy = false;
  var speaking = false;
  var triggerCount = 0;
  var activeChannels = 0;
  var listeners = [];

  function AudioCtx() {
    return global.AudioContext || global.webkitAudioContext;
  }

  function ensure() {
    var Ctor = AudioCtx();
    if (!Ctor) return null;
    if (!ctx) {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
    }
    return ctx;
  }

  function getPlayer() {
    if (!player) {
      player = new Audio();
      player.preload = "auto";
      player.playsInline = true;
      player.setAttribute("playsinline", "true");
      player.setAttribute("webkit-playsinline", "true");
    }
    return player;
  }

  function unlock() {
    var c = ensure();
    if (c && c.state === "suspended") c.resume().catch(function () {});
    if (!unlocked) {
      try {
        if (c) {
          var buf = c.createBuffer(1, 1, 22050);
          var src = c.createBufferSource();
          src.buffer = buf;
          src.connect(c.destination);
          src.start(0);
        }
      } catch (e) {}
      try {
        var a = getPlayer();
        a.muted = true;
        var p = a.play();
        if (p && p.then) {
          p.then(function () {
            a.pause();
            a.muted = false;
            a.currentTime = 0;
          }).catch(function () {
            a.muted = false;
          });
        } else {
          a.muted = false;
        }
      } catch (e) {}
      unlocked = true;
    }
    try {
      if (global.speechSynthesis) global.speechSynthesis.getVoices();
    } catch (e) {}
  }

  function setMuted(value) {
    muted = !!value;
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
    if (player) player.muted = muted;
    if (muted) stopAll();
  }

  function isMuted() {
    return muted;
  }

  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  function envGain(start, peak, attack, hold, release) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), start + attack);
    g.gain.setValueAtTime(Math.max(peak, 0.0002), start + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
    g.connect(master);
    return g;
  }

  function tone(freq, start, dur, type, peak, slideTo) {
    if (!ctx || muted) return;
    var osc = ctx.createOscillator();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 20), start + dur);
    var g = envGain(start, peak == null ? 0.12 : peak, 0.012, Math.max(dur * 0.35, 0.02), Math.max(dur * 0.55, 0.04));
    osc.connect(g);
    osc.start(start);
    osc.stop(start + dur + 0.08);
  }

  function emit(event) {
    listeners.forEach(function (fn) {
      try { fn(event); } catch (e) {}
    });
  }

  function on(fn) {
    listeners.push(fn);
  }

  function pickVoice() {
    try {
      var voices = global.speechSynthesis ? global.speechSynthesis.getVoices() : [];
      var ranked = [];
      voices.forEach(function (voice) {
        var lang = String(voice.lang || "");
        var name = String(voice.name || "");
        var score = 0;
        if (/pt[-_]?BR/i.test(lang)) score += 50;
        else if (/^pt/i.test(lang)) score += 20;
        if (/luciana|francisca|maria|brasil|brazil/i.test(name)) score += 12;
        if (voice.localService) score += 3;
        if (score) ranked.push({ voice: voice, score: score });
      });
      ranked.sort(function (a, b) { return b.score - a.score; });
      return ranked.length ? ranked[0].voice : null;
    } catch (e) {
      return null;
    }
  }

  function stopSpeech() {
    speakToken += 1;
    speaking = false;
    try {
      if (global.speechSynthesis) global.speechSynthesis.cancel();
    } catch (e) {}
  }

  function speakName(name) {
    return new Promise(function (resolve) {
      if (muted) {
        resolve(false);
        return;
      }
      try {
        if (!global.speechSynthesis || !global.SpeechSynthesisUtterance) {
          resolve(false);
          return;
        }
        stopSpeech();
        var token = speakToken;
        var spoken = String(name || "").trim();
        if (!spoken) {
          resolve(false);
          return;
        }

        function startUtterance() {
          if (token !== speakToken) {
            resolve(false);
            return;
          }
          try {
            if (global.speechSynthesis.paused) global.speechSynthesis.resume();
          } catch (e) {}
          var u = new SpeechSynthesisUtterance(spoken);
          u.lang = "pt-BR";
          u.rate = 0.94;
          u.pitch = 1.16;
          u.volume = 1;
          var voice = pickVoice();
          if (voice) u.voice = voice;
          var done = false;
          function finish(ok) {
            if (done) return;
            done = true;
            if (token === speakToken) speaking = false;
            resolve(!!ok && token === speakToken);
          }
          u.onend = function () { finish(true); };
          u.onerror = function () { finish(false); };
          try {
            speaking = true;
            global.speechSynthesis.speak(u);
          } catch (e) {
            speaking = false;
            finish(false);
            return;
          }
          var timeoutMs = Math.min(4200, Math.max(1800, 900 + spoken.length * 220));
          global.setTimeout(function () {
            if (done || token !== speakToken) return;
            try { global.speechSynthesis.cancel(); } catch (e) {}
            global.setTimeout(function () { finish(true); }, 40);
          }, timeoutMs);
        }

        var voices = [];
        try { voices = global.speechSynthesis.getVoices() || []; } catch (e) {}
        var delayMs = 40;
        if (!voices.length) {
          var waited = false;
          var onVoices = function () {
            if (waited) return;
            waited = true;
            try { global.speechSynthesis.removeEventListener("voiceschanged", onVoices); } catch (e) {}
            global.setTimeout(startUtterance, delayMs);
          };
          try { global.speechSynthesis.addEventListener("voiceschanged", onVoices); } catch (e) {}
          global.setTimeout(onVoices, 220);
          return;
        }
        // iOS Safari can drop a new utterance if speak() runs in the same tick as cancel().
        global.setTimeout(startUtterance, delayMs);
      } catch (e) {
        resolve(false);
      }
    });
  }

  function stopAnimalSound() {
    playToken += 1;
    if (!player) {
      activeChannels = 0;
      return;
    }
    try {
      player.onended = null;
      player.onerror = null;
      player.onloadedmetadata = null;
      player.pause();
      player.removeAttribute("src");
      player.load();
    } catch (e) {}
    activeChannels = 0;
  }

  function playMp3(url) {
    return new Promise(function (resolve) {
      if (muted || !url) {
        resolve({ duration: 0 });
        return;
      }
      var a = getPlayer();
      stopAnimalSound();
      var token = playToken;
      a.muted = muted;
      a.src = url;
      activeChannels = 1;
      var finished = false;
      function done() {
        if (finished || token !== playToken) return;
        finished = true;
        activeChannels = 0;
        a.onended = null;
        a.onerror = null;
        a.onloadedmetadata = null;
        resolve({ duration: a.duration || 0 });
      }
      a.onended = done;
      a.onerror = done;
      a.onloadedmetadata = function () {
        if (token !== playToken) return;
        if (a.duration && isFinite(a.duration)) {
          global.setTimeout(done, Math.ceil(a.duration * 1000) + 120);
        }
      };
      var playPromise = a.play();
      if (playPromise && playPromise.catch) playPromise.catch(done);
      global.setTimeout(done, 4200);
    });
  }

  function stopAll() {
    sequenceToken += 1;
    sequenceBusy = false;
    activeAnimalId = null;
    stopSpeech();
    stopAnimalSound();
    if (global.Bichinhos.cards && global.Bichinhos.cards.clearLocks) {
      global.Bichinhos.cards.clearLocks();
    }
    emit({ type: "stopped" });
  }

  function playCardSequence(animal, hooks) {
    unlock();
    hooks = hooks || {};
    var token = ++sequenceToken;
    sequenceBusy = true;
    activeAnimalId = animal.id;
    stopSpeech();
    stopAnimalSound();
    triggerCount += 1;
    emit({ type: "sequence-start", id: animal.id, triggerCount: triggerCount });
    if (hooks.onStart) hooks.onStart();

    function stillActive() {
      return token === sequenceToken;
    }

    function playSound() {
      if (!stillActive()) return Promise.resolve();
      stopSpeech();
      if (speaking) speaking = false;
      if (hooks.onSoundStart) hooks.onSoundStart();
      emit({ type: "sound-start", id: animal.id });
      return playMp3(animal.sound).then(function (info) {
        if (!stillActive()) return;
        if (hooks.onSoundEnd) hooks.onSoundEnd(info);
      });
    }

    if (!muted) emit({ type: "name-start", id: animal.id });
    var start = muted ? Promise.resolve(false) : speakName(animal.name);
    return start.then(function (spoke) {
      if (!stillActive()) return;
      if (hooks.onNameEnd) hooks.onNameEnd(spoke);
      try { if (global.speechSynthesis) global.speechSynthesis.cancel(); } catch (e) {}
      var gap = (!muted && spoke) ? 40 : 0;
      return new Promise(function (resolve) {
        global.setTimeout(resolve, gap);
      }).then(playSound);
    }).then(function () {
      if (!stillActive()) {
        if (hooks.onCancel) hooks.onCancel();
        return;
      }
      sequenceBusy = false;
      activeAnimalId = null;
      emit({ type: "sequence-end", id: animal.id });
      if (hooks.onComplete) hooks.onComplete();
    });
  }

  function mismatch() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    var t = now();
    tone(320, t, 0.16, "sine", 0.08, 190);
    tone(240, t + 0.1, 0.14, "triangle", 0.05, 150);
  }

  function flip() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    tone(540, now(), 0.07, "triangle", 0.06, 760);
  }

  function tap() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    tone(640, now(), 0.05, "sine", 0.05);
  }

  function star() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    var t = now();
    tone(1318, t, 0.07, "sine", 0.08);
    tone(1760, t + 0.05, 0.1, "triangle", 0.06);
  }

  function victory() {
    unlock();
    if (!ctx || muted) return;
    ensure();
    var t = now();
    [523, 659, 784, 1046].forEach(function (note, i) {
      tone(note, t + i * 0.13, 0.15, i % 2 ? "triangle" : "sine", 0.1);
    });
  }

  if (global.speechSynthesis) {
    try {
      global.speechSynthesis.getVoices();
      global.speechSynthesis.addEventListener("voiceschanged", function () {});
    } catch (e) {}
  }

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.audio = {
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    playCardSequence: playCardSequence,
    stopAll: stopAll,
    mismatch: mismatch,
    flip: flip,
    tap: tap,
    star: star,
    victory: victory,
    on: on,
    getTriggerCount: function () { return triggerCount; },
    getActiveChannels: function () { return activeChannels; },
    isSpeaking: function () { return speaking; },
    isSequenceBusy: function () { return sequenceBusy; },
    getActiveAnimalId: function () { return activeAnimalId; },
    getPlayer: getPlayer
  };
})(window);
