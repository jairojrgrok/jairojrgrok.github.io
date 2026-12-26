(function (global) {
  "use strict";

  var uid = 0;
  function nextId(prefix) {
    uid += 1;
    return prefix + "-" + uid;
  }

  function eyes(cx1, cy1, cx2, cy2, r) {
    r = r || 10;
    return (
      '<g class="animal-eyes">' +
        '<ellipse cx="' + cx1 + '" cy="' + cy1 + '" rx="' + r + '" ry="' + (r + 1.6) + '" fill="#fff"/>' +
        '<ellipse cx="' + cx2 + '" cy="' + cy2 + '" rx="' + r + '" ry="' + (r + 1.6) + '" fill="#fff"/>' +
        '<circle class="eye-pupil" cx="' + (cx1 + 1.1) + '" cy="' + (cy1 + 1.6) + '" r="' + (r * 0.5) + '" fill="#2a2118"/>' +
        '<circle class="eye-pupil" cx="' + (cx2 + 1.1) + '" cy="' + (cy2 + 1.6) + '" r="' + (r * 0.5) + '" fill="#2a2118"/>' +
        '<circle cx="' + (cx1 + 3.4) + '" cy="' + (cy1 - 1.8) + '" r="' + (r * 0.24) + '" fill="#fff"/>' +
        '<circle cx="' + (cx2 + 3.4) + '" cy="' + (cy2 - 1.8) + '" r="' + (r * 0.24) + '" fill="#fff"/>' +
        '<circle cx="' + (cx1 - 1.6) + '" cy="' + (cy1 + 3.2) + '" r="' + (r * 0.12) + '" fill="#fff" opacity="0.7"/>' +
        '<circle cx="' + (cx2 - 1.6) + '" cy="' + (cy2 + 3.2) + '" r="' + (r * 0.12) + '" fill="#fff" opacity="0.7"/>' +
      "</g>"
    );
  }

  function cheeks(x1, y1, x2, y2) {
    return (
      '<ellipse cx="' + x1 + '" cy="' + y1 + '" rx="8.5" ry="5.2" fill="#ff8aa0" opacity="0.58"/>' +
      '<ellipse cx="' + x2 + '" cy="' + y2 + '" rx="8.5" ry="5.2" fill="#ff8aa0" opacity="0.58"/>'
    );
  }

  function smile(cx, cy, w) {
    w = w || 13;
    return '<path d="M' + (cx - w) + " " + cy + " Q" + cx + " " + (cy + 11) + " " + (cx + w) + " " + cy + '" fill="none" stroke="#5a3a2a" stroke-width="2.6" stroke-linecap="round"/>';
  }

  function svgWrap(inner, extras) {
    return (
      '<svg class="animal-svg" viewBox="0 0 160 160" role="img" aria-hidden="true" focusable="false">' +
        (extras || "") +
        inner +
      "</svg>"
    );
  }

  function dog() {
    var g = nextId("dog");
    return svgWrap(
      '<ellipse cx="80" cy="150" rx="36" ry="6" fill="#000" opacity="0.1"/>' +
      '<ellipse class="ear ear-l" cx="36" cy="70" rx="20" ry="32" fill="#c47a32" transform="rotate(-22 36 70)"/>' +
      '<ellipse class="ear ear-r" cx="124" cy="70" rx="20" ry="32" fill="#c47a32" transform="rotate(22 124 70)"/>' +
      '<ellipse cx="38" cy="74" rx="11" ry="18" fill="#f0c08a" transform="rotate(-22 38 74)"/>' +
      '<ellipse cx="122" cy="74" rx="11" ry="18" fill="#f0c08a" transform="rotate(22 122 74)"/>' +
      '<circle cx="80" cy="86" r="50" fill="url(#' + g + ')"/>' +
      '<ellipse cx="80" cy="108" rx="30" ry="24" fill="#f8ddb4"/>' +
      '<ellipse cx="80" cy="62" rx="18" ry="10" fill="#e8a24a" opacity="0.45"/>' +
      eyes(61, 80, 99, 80, 10.5) +
      cheeks(48, 98, 112, 98) +
      '<ellipse cx="80" cy="100" rx="9" ry="6.5" fill="#3b2a22"/>' +
      '<ellipse cx="77.5" cy="98" rx="2.6" ry="1.7" fill="#fff" opacity="0.75"/>' +
      smile(80, 110, 13) +
      '<ellipse class="tongue" cx="80" cy="124" rx="8" ry="9" fill="#ff7b8a"/>' +
      '<path d="M80 116 v12" stroke="#e85d6c" stroke-width="1.5"/>',
      '<defs><radialGradient id="' + g + '" cx="38%" cy="28%" r="72%"><stop offset="0%" stop-color="#f3bc68"/><stop offset="100%" stop-color="#d4893a"/></radialGradient></defs>'
    );
  }

  function cat() {
    var g = nextId("cat");
    return svgWrap(
      '<ellipse cx="80" cy="150" rx="34" ry="6" fill="#000" opacity="0.1"/>' +
      '<path class="ear ear-l" d="M34 86 L44 22 L76 64 Z" fill="#f0a14a"/>' +
      '<path class="ear ear-r" d="M126 86 L116 22 L84 64 Z" fill="#f0a14a"/>' +
      '<path d="M44 76 L50 38 L68 66 Z" fill="#ffd4c8"/>' +
      '<path d="M116 76 L110 38 L92 66 Z" fill="#ffd4c8"/>' +
      '<circle cx="80" cy="90" r="48" fill="url(#' + g + ')"/>' +
      '<path d="M50 72 Q60 82 52 90" fill="none" stroke="#d9842e" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M110 72 Q100 82 108 90" fill="none" stroke="#d9842e" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M80 56 v18" stroke="#d9842e" stroke-width="3.2" stroke-linecap="round"/>' +
      eyes(61, 86, 99, 86, 10.5) +
      cheeks(48, 102, 112, 102) +
      '<path d="M80 100 l-6 7 h12 z" fill="#e07a8a"/>' +
      smile(80, 110, 12) +
      '<g stroke="#c9a27a" stroke-width="1.7" stroke-linecap="round">' +
        '<path d="M44 102 H18"/><path d="M44 110 H16"/><path d="M116 102 H142"/><path d="M116 110 H144"/>' +
      "</g>",
      '<defs><radialGradient id="' + g + '" cx="38%" cy="28%" r="72%"><stop offset="0%" stop-color="#ffc978"/><stop offset="100%" stop-color="#ef9a3c"/></radialGradient></defs>'
    );
  }

  function cow() {
    var g = nextId("cow");
    return svgWrap(
      '<ellipse cx="80" cy="150" rx="36" ry="6" fill="#000" opacity="0.1"/>' +
      '<ellipse class="ear ear-l" cx="32" cy="74" rx="18" ry="13" fill="#f7f2ea" transform="rotate(-24 32 74)"/>' +
      '<ellipse class="ear ear-r" cx="128" cy="74" rx="18" ry="13" fill="#f7f2ea" transform="rotate(24 128 74)"/>' +
      '<ellipse cx="32" cy="74" rx="9" ry="6.5" fill="#f3b7c0" transform="rotate(-24 32 74)"/>' +
      '<ellipse cx="128" cy="74" rx="9" ry="6.5" fill="#f3b7c0" transform="rotate(24 128 74)"/>' +
      '<path d="M50 44 Q44 18 60 26" fill="none" stroke="#ead7a8" stroke-width="8" stroke-linecap="round"/>' +
      '<path d="M110 44 Q116 18 100 26" fill="none" stroke="#ead7a8" stroke-width="8" stroke-linecap="round"/>' +
      '<circle cx="80" cy="90" r="50" fill="url(#' + g + ')"/>' +
      '<ellipse cx="50" cy="72" rx="16" ry="12" fill="#3a3330"/>' +
      '<ellipse cx="114" cy="100" rx="13" ry="10" fill="#3a3330"/>' +
      '<ellipse cx="78" cy="58" rx="10" ry="7" fill="#3a3330"/>' +
      '<ellipse cx="80" cy="116" rx="32" ry="22" fill="#f7c9c4"/>' +
      eyes(61, 84, 99, 84, 10.5) +
      cheeks(48, 102, 112, 102) +
      '<ellipse cx="70" cy="116" rx="4.4" ry="5.4" fill="#d98990"/>' +
      '<ellipse cx="90" cy="116" rx="4.4" ry="5.4" fill="#d98990"/>' +
      smile(80, 124, 13),
      '<defs><radialGradient id="' + g + '" cx="38%" cy="28%" r="72%"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="#efe6da"/></radialGradient></defs>'
    );
  }

  function lion() {
    var g = nextId("lion");
    var mane = "";
    for (var i = 0; i < 14; i++) {
      var a = (i / 14) * Math.PI * 2 - Math.PI / 2;
      var x = 80 + Math.cos(a) * 46;
      var y = 88 + Math.sin(a) * 46;
      mane += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="15" fill="#d8891c"/>';
    }
    return svgWrap(
      '<ellipse cx="80" cy="150" rx="36" ry="6" fill="#000" opacity="0.1"/>' +
      '<g class="mane">' + mane + "</g>" +
      '<circle cx="80" cy="88" r="42" fill="#e8a02a"/>' +
      '<circle cx="80" cy="88" r="36" fill="url(#' + g + ')"/>' +
      '<ellipse cx="80" cy="104" rx="24" ry="18" fill="#ffe4ae"/>' +
      eyes(64, 82, 96, 82, 9.6) +
      cheeks(54, 98, 106, 98) +
      '<ellipse cx="80" cy="100" rx="7.5" ry="5.4" fill="#c46a3a"/>' +
      smile(80, 108, 11) +
      '<circle cx="50" cy="60" r="8" fill="#f0b24a"/>' +
      '<circle cx="110" cy="60" r="8" fill="#f0b24a"/>' +
      '<circle cx="50" cy="60" r="4" fill="#f6d7a8"/>' +
      '<circle cx="110" cy="60" r="4" fill="#f6d7a8"/>',
      '<defs><radialGradient id="' + g + '" cx="38%" cy="28%" r="72%"><stop offset="0%" stop-color="#ffd98a"/><stop offset="100%" stop-color="#f0b24a"/></radialGradient></defs>'
    );
  }

  function duck() {
    var g = nextId("duck");
    return svgWrap(
      '<ellipse cx="80" cy="150" rx="36" ry="6" fill="#000" opacity="0.1"/>' +
      '<ellipse cx="80" cy="112" rx="44" ry="30" fill="url(#' + g + ')"/>' +
      '<ellipse class="wing" cx="44" cy="114" rx="18" ry="13" fill="#f0c43a" transform="rotate(-24 44 114)"/>' +
      '<ellipse class="wing" cx="116" cy="114" rx="18" ry="13" fill="#f0c43a" transform="rotate(24 116 114)"/>' +
      '<circle cx="80" cy="68" r="36" fill="#ffe56a"/>' +
      '<ellipse cx="80" cy="44" rx="11" ry="9" fill="#ffd84a"/>' +
      '<ellipse cx="80" cy="40" rx="6" ry="5" fill="#ffe98a"/>' +
      eyes(66, 64, 94, 64, 9.2) +
      cheeks(54, 78, 106, 78) +
      '<ellipse cx="80" cy="84" rx="18" ry="10" fill="#ff9a3c"/>' +
      '<ellipse cx="80" cy="81" rx="13" ry="4.5" fill="#ffb25c"/>' +
      '<path d="M68 86 Q80 93 92 86" fill="none" stroke="#e07a20" stroke-width="1.7"/>' +
      '<ellipse cx="62" cy="138" rx="11" ry="5.5" fill="#ff9a3c"/>' +
      '<ellipse cx="98" cy="138" rx="11" ry="5.5" fill="#ff9a3c"/>',
      '<defs><radialGradient id="' + g + '" cx="38%" cy="28%" r="72%"><stop offset="0%" stop-color="#fff3a0"/><stop offset="100%" stop-color="#f5c93a"/></radialGradient></defs>'
    );
  }

  function frog() {
    var g = nextId("frog");
    return svgWrap(
      '<ellipse cx="80" cy="150" rx="38" ry="6" fill="#000" opacity="0.1"/>' +
      '<ellipse cx="38" cy="130" rx="18" ry="11" fill="#4caf62"/>' +
      '<ellipse cx="122" cy="130" rx="18" ry="11" fill="#4caf62"/>' +
      '<ellipse cx="80" cy="104" rx="52" ry="40" fill="url(#' + g + ')"/>' +
      '<circle cx="50" cy="56" r="22" fill="#6dcc78"/>' +
      '<circle cx="110" cy="56" r="22" fill="#6dcc78"/>' +
      '<circle cx="50" cy="56" r="15" fill="#fff"/>' +
      '<circle cx="110" cy="56" r="15" fill="#fff"/>' +
      '<circle class="eye-pupil" cx="52.5" cy="58.5" r="7.4" fill="#2b2118"/>' +
      '<circle class="eye-pupil" cx="112.5" cy="58.5" r="7.4" fill="#2b2118"/>' +
      '<circle cx="56" cy="54" r="2.6" fill="#fff"/>' +
      '<circle cx="116" cy="54" r="2.6" fill="#fff"/>' +
      cheeks(44, 98, 116, 98) +
      '<ellipse cx="80" cy="94" rx="4.2" ry="3.2" fill="#3d8a4c"/>' +
      smile(80, 106, 20) +
      '<circle cx="60" cy="120" r="5.2" fill="#3f9a52" opacity="0.42"/>' +
      '<circle cx="100" cy="114" r="4.2" fill="#3f9a52" opacity="0.42"/>' +
      '<circle cx="86" cy="126" r="3.6" fill="#3f9a52" opacity="0.38"/>',
      '<defs><radialGradient id="' + g + '" cx="38%" cy="28%" r="72%"><stop offset="0%" stop-color="#96e894"/><stop offset="100%" stop-color="#4caf62"/></radialGradient></defs>'
    );
  }

  function bunny() {
    var g = nextId("bunny");
    var sparkle =
      '<g class="sparkles" fill="#ffe27a">' +
        '<path d="M26 34 l2.2 6.4 6.4 2.2 -6.4 2.2 -2.2 6.4 -2.2 -6.4 -6.4 -2.2 6.4 -2.2 z"/>' +
        '<path d="M134 26 l1.7 5.2 5.2 1.7 -5.2 1.7 -1.7 5.2 -1.7 -5.2 -5.2 -1.7 5.2 -1.7 z"/>' +
        '<path d="M142 80 l1.5 4.4 4.4 1.5 -4.4 1.5 -1.5 4.4 -1.5 -4.4 -4.4 -1.5 4.4 -1.5 z"/>' +
      "</g>";
    return svgWrap(
      sparkle +
      '<ellipse cx="80" cy="152" rx="36" ry="6" fill="#000" opacity="0.12"/>' +
      '<path class="cape" d="M46 98 Q80 154 114 98 L106 110 Q80 142 54 110 Z" fill="#7b5cff"/>' +
      '<path d="M54 106 Q80 136 106 106" fill="none" stroke="#ffe27a" stroke-width="3.2"/>' +
      '<ellipse class="ear ear-l" cx="50" cy="40" rx="15" ry="38" fill="#f0c14a" transform="rotate(-16 50 40)"/>' +
      '<ellipse class="ear ear-r" cx="110" cy="40" rx="15" ry="38" fill="#f0c14a" transform="rotate(16 110 40)"/>' +
      '<ellipse cx="50" cy="44" rx="7.5" ry="26" fill="#ffd9a8" transform="rotate(-16 50 44)"/>' +
      '<ellipse cx="110" cy="44" rx="7.5" ry="26" fill="#ffd9a8" transform="rotate(16 110 44)"/>' +
      '<path d="M56 34 L67 16 L80 31 L93 16 L104 34 L93 39 L80 30 L67 39 Z" fill="#ffe27a" stroke="#f0b429" stroke-width="1.6"/>' +
      '<circle cx="80" cy="20" r="4.2" fill="#fff6c2"/>' +
      '<circle cx="80" cy="94" r="43" fill="url(#' + g + ')"/>' +
      '<ellipse cx="80" cy="110" rx="25" ry="18" fill="#ffe7a8"/>' +
      eyes(64, 88, 96, 88, 9.6) +
      cheeks(54, 104, 106, 104) +
      '<ellipse cx="80" cy="104" rx="6.2" ry="4.6" fill="#e08a6a"/>' +
      smile(80, 112, 11) +
      '<circle cx="80" cy="130" r="8" fill="#ffe27a"/>' +
      '<path d="M80 123.5 l1.8 4.8 5 0.2 -3.9 3 1.3 4.8 -4.2 -2.8 -4.2 2.8 1.3 -4.8 -3.9 -3 5 -0.2 z" fill="#fff6c2"/>',
      '<defs><radialGradient id="' + g + '" cx="38%" cy="28%" r="72%"><stop offset="0%" stop-color="#ffe9ae"/><stop offset="100%" stop-color="#f0c14a"/></radialGradient></defs>'
    );
  }

  var ANIMALS = [
    { id: "cachorro", name: "Cachorrinho", sound: "Au au!", speak: "Cachorrinho! Au au!", color: "#ffe0b2", accent: "#e09a3e", draw: dog },
    { id: "gato", name: "Gatinho", sound: "Miau!", speak: "Gatinho! Miau!", color: "#ffd6a5", accent: "#ef9a3c", draw: cat },
    { id: "vaca", name: "Vaquinha", sound: "Muuu!", speak: "Vaquinha! Muuu!", color: "#e8f4ff", accent: "#7aa7d9", draw: cow },
    { id: "leao", name: "Leãozinho", sound: "Roar!", speak: "Leãozinho! Roar!", color: "#ffe08a", accent: "#e0a020", draw: lion },
    { id: "pato", name: "Patinho", sound: "Quá quá!", speak: "Patinho! Quá quá!", color: "#fff3a0", accent: "#e0b820", draw: duck },
    { id: "sapo", name: "Sapinho", sound: "Croac!", speak: "Sapinho! Croac!", color: "#c8f5c0", accent: "#4caf62", draw: frog }
  ];

  var BONUS = {
    id: "coelho",
    name: "Coelhinho Estrela",
    sound: "Hihi!",
    speak: "Coelhinho Estrela!",
    color: "#ffe9a8",
    accent: "#f0b429",
    draw: bunny
  };

  function byId(id) {
    if (id === BONUS.id) return BONUS;
    for (var i = 0; i < ANIMALS.length; i++) {
      if (ANIMALS[i].id === id) return ANIMALS[i];
    }
    return ANIMALS[0];
  }

  function render(id) {
    return byId(id).draw();
  }

  function cardBack() {
    return (
      '<svg class="card-back-svg" viewBox="0 0 120 160" aria-hidden="true">' +
        '<rect width="120" height="160" rx="18" fill="#7ec8ff"/>' +
        '<rect x="8" y="8" width="104" height="144" rx="14" fill="#5eb0f0"/>' +
        '<g fill="#ffe27a" opacity="0.95">' +
          '<path d="M30 28 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 z"/>' +
          '<path d="M90 40 l2.4 6.4 6.4 2.4 -6.4 2.4 -2.4 6.4 -2.4 -6.4 -6.4 -2.4 6.4 -2.4 z"/>' +
          '<path d="M60 118 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 z"/>' +
        "</g>" +
        '<g fill="#fff6d8" opacity="0.9">' +
          '<ellipse cx="42" cy="78" rx="7" ry="6"/>' +
          '<circle cx="34" cy="70" r="3.2"/>' +
          '<circle cx="42" cy="66" r="3.2"/>' +
          '<circle cx="50" cy="70" r="3.2"/>' +
          '<ellipse cx="82" cy="92" rx="7" ry="6"/>' +
          '<circle cx="74" cy="84" r="3.2"/>' +
          '<circle cx="82" cy="80" r="3.2"/>' +
          '<circle cx="90" cy="84" r="3.2"/>' +
        "</g>" +
      "</svg>"
    );
  }

  function trophy() {
    return (
      '<svg class="trophy-svg" viewBox="0 0 160 160" aria-hidden="true">' +
        '<ellipse cx="80" cy="148" rx="36" ry="8" fill="#000" opacity="0.1"/>' +
        '<path d="M40 36 h80 v18 c0 28 -16 46 -40 50 -24 -4 -40 -22 -40 -50 z" fill="#ffd24a"/>' +
        '<path d="M48 42 h64 v12 c0 22 -12 36 -32 40 -20 -4 -32 -18 -32 -40 z" fill="#ffe27a"/>' +
        '<path d="M40 44 H24 c0 22 10 32 22 34" fill="none" stroke="#f0b429" stroke-width="8" stroke-linecap="round"/>' +
        '<path d="M120 44 H136 c0 22 -10 32 -22 34" fill="none" stroke="#f0b429" stroke-width="8" stroke-linecap="round"/>' +
        '<rect x="70" y="104" width="20" height="18" rx="4" fill="#e0a020"/>' +
        '<rect x="52" y="120" width="56" height="14" rx="6" fill="#f0b429"/>' +
        '<path d="M80 52 l4 10 11 1 -8.5 7 2.6 10.6 -9.1 -5.8 -9.1 5.8 2.6 -10.6 -8.5 -7 11 -1 z" fill="#fff6c2"/>' +
      "</svg>"
    );
  }

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.ANIMALS = ANIMALS;
  global.Bichinhos.BONUS = BONUS;
  global.Bichinhos.byId = byId;
  global.Bichinhos.renderAnimal = render;
  global.Bichinhos.cardBack = cardBack;
  global.Bichinhos.trophy = trophy;
})(window);
