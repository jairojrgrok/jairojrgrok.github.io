(function (global) {
  "use strict";

  var ctx = null;
  var master = null;
  var unlocked = false;
  var muted = false;
  var noiseBuf = null;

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

  function unlock() {
    var c = ensure();
    if (!c) return;
    if (c.state === "suspended") {
      c.resume().catch(function () {});
    }
    if (!unlocked) {
      try {
        var buf = c.createBuffer(1, 1, 22050);
        var src = c.createBufferSource();
        src.buffer = buf;
        src.connect(c.destination);
        src.start(0);
      } catch (e) {}
      unlocked = true;
    }
  }

  function setMuted(value) {
    muted = !!value;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
    if (muted) stopSpeech();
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
    var g = envGain(start, peak == null ? 0.18 : peak, 0.012, Math.max(dur * 0.35, 0.02), Math.max(dur * 0.55, 0.04));
    osc.connect(g);
    osc.start(start);
    osc.stop(start + dur + 0.08);
  }

  function noise(start, dur, peak, hp) {
    if (!ctx || muted) return;
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var filter = ctx.createBiquadFilter();
    filter.type = hp ? "highpass" : "bandpass";
    filter.frequency.value = hp || 900;
    var g = envGain(start, peak || 0.08, 0.01, dur * 0.3, dur * 0.6);
    src.connect(filter);
    filter.connect(g);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  function chime(start) {
    tone(880, start, 0.12, "sine", 0.12);
    tone(1174, start + 0.08, 0.14, "sine", 0.1);
    tone(1568, start + 0.16, 0.18, "triangle", 0.09);
  }

  function playAnimal(id) {
    unlock();
    if (!ctx || muted) return;
    var t = now() + 0.01;
    if (id === "cachorro") {
      tone(420, t, 0.09, "square", 0.1, 280);
      tone(390, t + 0.14, 0.1, "square", 0.1, 250);
      chime(t + 0.3);
    } else if (id === "gato") {
      tone(620, t, 0.28, "sine", 0.14, 420);
      tone(740, t + 0.04, 0.22, "triangle", 0.06, 480);
      chime(t + 0.34);
    } else if (id === "vaca") {
      tone(180, t, 0.42, "sawtooth", 0.08, 140);
      tone(220, t + 0.02, 0.4, "sine", 0.12, 160);
      chime(t + 0.48);
    } else if (id === "leao") {
      noise(t, 0.28, 0.1, 280);
      tone(140, t, 0.32, "sawtooth", 0.1, 90);
      tone(210, t + 0.08, 0.22, "square", 0.05, 120);
      chime(t + 0.4);
    } else if (id === "pato") {
      tone(520, t, 0.1, "square", 0.08, 380);
      tone(500, t + 0.14, 0.1, "square", 0.08, 360);
      chime(t + 0.3);
    } else if (id === "sapo") {
      tone(160, t, 0.12, "square", 0.1, 110);
      tone(140, t + 0.16, 0.16, "square", 0.1, 90);
      chime(t + 0.38);
    } else if (id === "coelho") {
      tone(740, t, 0.08, "sine", 0.1);
      tone(880, t + 0.08, 0.08, "sine", 0.1);
      tone(988, t + 0.16, 0.1, "triangle", 0.1);
      sparkle(t + 0.22);
    }
  }

  function flip() {
    unlock();
    if (!ctx || muted) return;
    var t = now();
    tone(520, t, 0.08, "triangle", 0.08, 780);
    noise(t, 0.06, 0.04, 1400);
  }

  function match() {
    unlock();
    if (!ctx || muted) return;
    var t = now();
    tone(523, t, 0.12, "sine", 0.12);
    tone(659, t + 0.1, 0.12, "sine", 0.12);
    tone(784, t + 0.2, 0.14, "sine", 0.12);
    tone(1046, t + 0.32, 0.22, "triangle", 0.14);
  }

  function mismatch() {
    unlock();
    if (!ctx || muted) return;
    var t = now();
    tone(320, t, 0.18, "sine", 0.12, 180);
    tone(240, t + 0.12, 0.16, "triangle", 0.08, 140);
  }

  function star() {
    unlock();
    if (!ctx || muted) return;
    var t = now();
    tone(1318, t, 0.08, "sine", 0.1);
    tone(1760, t + 0.06, 0.12, "triangle", 0.08);
  }

  function sparkle(start) {
    if (!ctx || muted) return;
    var t = start == null ? now() : start;
    tone(1568, t, 0.07, "sine", 0.08);
    tone(1976, t + 0.05, 0.08, "sine", 0.07);
    tone(2349, t + 0.1, 0.1, "triangle", 0.06);
  }

  function bonus() {
    unlock();
    if (!ctx || muted) return;
    var t = now();
    tone(660, t, 0.07, "sine", 0.1);
    tone(784, t + 0.07, 0.07, "sine", 0.1);
    tone(988, t + 0.14, 0.1, "triangle", 0.11);
    sparkle(t + 0.18);
  }

  function victory() {
    unlock();
    if (!ctx || muted) return;
    var t = now();
    var notes = [523, 659, 784, 1046, 784, 1046, 1318];
    for (var i = 0; i < notes.length; i++) {
      tone(notes[i], t + i * 0.14, 0.16, i % 2 ? "triangle" : "sine", 0.12);
    }
    sparkle(t + 1.05);
  }

  function tap() {
    unlock();
    if (!ctx || muted) return;
    tone(640, now(), 0.06, "sine", 0.07);
  }

  function pickVoice() {
    try {
      var voices = global.speechSynthesis ? global.speechSynthesis.getVoices() : [];
      for (var i = 0; i < voices.length; i++) {
        if (/pt[-_]?BR/i.test(voices[i].lang)) return voices[i];
      }
      for (var j = 0; j < voices.length; j++) {
        if (/^pt/i.test(voices[j].lang)) return voices[j];
      }
    } catch (e) {}
    return null;
  }

  function speak(text) {
    if (muted) return;
    try {
      if (!global.speechSynthesis || !global.SpeechSynthesisUtterance) return;
      global.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text || ""));
      u.lang = "pt-BR";
      u.rate = 1.02;
      u.pitch = 1.18;
      u.volume = 1;
      var voice = pickVoice();
      if (voice) u.voice = voice;
      global.speechSynthesis.speak(u);
    } catch (e) {}
  }

  function stopSpeech() {
    try {
      if (global.speechSynthesis) global.speechSynthesis.cancel();
    } catch (e) {}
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
    playAnimal: playAnimal,
    flip: flip,
    match: match,
    mismatch: mismatch,
    star: star,
    sparkle: sparkle,
    bonus: bonus,
    victory: victory,
    tap: tap,
    speak: speak,
    stopSpeech: stopSpeech
  };
})(window);
