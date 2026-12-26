(function (global) {
  "use strict";

  var animals = [];
  var phasesDoc = { sessionAnimalCount: 6, phases: [] };
  var byIdMap = Object.create(null);

  function loadJson(path) {
    return fetch(path, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("Falha ao carregar " + path);
      return res.json();
    });
  }

  function indexAnimals(list) {
    byIdMap = Object.create(null);
    animals = (list || []).slice();
    animals.forEach(function (animal) {
      byIdMap[animal.id] = animal;
    });
  }

  function load() {
    return Promise.all([
      loadJson("data/animals.json"),
      loadJson("data/phases.json")
    ]).then(function (pair) {
      var animalDoc = pair[0] || {};
      phasesDoc = pair[1] || phasesDoc;
      indexAnimals(animalDoc.animals || []);
      if (!animals.length) throw new Error("Catálogo de animais vazio");
      if (!phasesDoc.phases || !phasesDoc.phases.length) {
        throw new Error("Nenhuma fase configurada");
      }
      return { animals: animals, phases: phasesDoc };
    });
  }

  function byId(id) {
    return byIdMap[id] || null;
  }

  function all() {
    return animals.slice();
  }

  function count() {
    return animals.length;
  }

  function phases() {
    return phasesDoc;
  }

  function filterByCategory(category) {
    if (!category) return all();
    return animals.filter(function (animal) {
      return animal.category === category;
    });
  }

  global.Bichinhos = global.Bichinhos || {};
  global.Bichinhos.catalog = {
    load: load,
    byId: byId,
    all: all,
    count: count,
    phases: phases,
    filterByCategory: filterByCategory
  };
})(window);
