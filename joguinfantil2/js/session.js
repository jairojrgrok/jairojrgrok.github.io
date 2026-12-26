(function (global) {
  "use strict";

  var STORAGE_KEY = "joguinfantil2.shuffleBag";
  var memoryFallback = null;

  function safeParse(raw) {
    try {
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function readStore() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? safeParse(raw) : null;
      if (parsed && Array.isArray(parsed.bag)) return parsed;
    } catch (e) {}
    return memoryFallback || { bag: [], lastSession: [], used: [] };
  }

  function writeStore(state) {
    memoryFallback = state;
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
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

  function refill(ids, avoid) {
    var avoidSet = Object.create(null);
    (avoid || []).forEach(function (id) { avoidSet[id] = true; });
    var preferred = ids.filter(function (id) { return !avoidSet[id]; });
    var rest = ids.filter(function (id) { return avoidSet[id]; });
    return shuffle(preferred).concat(shuffle(rest));
  }

  function draw(count, poolIds, avoidIds) {
    var ids = (poolIds || []).slice();
    if (!ids.length) return [];
    var need = Math.max(1, Math.min(count || 1, ids.length));
    var state = readStore();
    var bag = (state.bag || []).filter(function (id) {
      return ids.indexOf(id) !== -1;
    });
    if (bag.length < need) {
      bag = bag.concat(refill(ids.filter(function (id) {
        return bag.indexOf(id) === -1;
      }), avoidIds || state.lastSession || []));
    }
    var drawn = [];
    while (drawn.length < need && bag.length) {
      var next = bag.shift();
      if (drawn.indexOf(next) === -1) drawn.push(next);
    }
    if (drawn.length < need) {
      refill(ids, drawn).forEach(function (id) {
        if (drawn.length < need && drawn.indexOf(id) === -1) drawn.push(id);
      });
    }
    writeStore({
      bag: bag,
      lastSession: drawn.slice(),
      used: (state.used || []).concat(drawn)
    });
    return drawn;
  }

  function drawOne(poolIds, excludeIds) {
    var exclude = excludeIds || [];
    var available = (poolIds || []).filter(function (id) {
      return exclude.indexOf(id) === -1;
    });
    var drawn = draw(1, available.length ? available : poolIds, exclude);
    return drawn[0] || null;
  }

  function peekLastSession() {
    return (readStore().lastSession || []).slice();
  }

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.session = {
    draw: draw,
    drawOne: drawOne,
    peekLastSession: peekLastSession,
    shuffle: shuffle
  };
})(window);
