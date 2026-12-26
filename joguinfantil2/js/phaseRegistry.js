(function (global) {
  "use strict";

  var registry = Object.create(null);

  function registerPhase(type, module) {
    if (!type || !module || typeof module.render !== "function") {
      throw new Error("Fase inválida: " + type);
    }
    registry[type] = module;
  }

  function getPhase(type) {
    return registry[type] || null;
  }

  function listPhaseTypes() {
    return Object.keys(registry);
  }

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.registerPhase = registerPhase;
  global.Bichinhos.getPhase = getPhase;
  global.Bichinhos.listPhaseTypes = listPhaseTypes;
})(window);
