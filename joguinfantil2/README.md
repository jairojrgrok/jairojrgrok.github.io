# Bichinhos da Memória 2

Jogo infantil em `pt-BR` com fotos e sons reais. O motor lê o catálogo e a sequência de fases em JSON, então dá para crescer o jogo sem mexer no JavaScript.

## Adicionar um bichinho

1. Coloque a foto em `assets/photos/<id>.jpg` (quadrada, de preferência 400×400).
2. Coloque o som real em `assets/sounds/<id>.mp3` (mono, 44.1 kHz).
3. Acrescente uma entrada em `data/animals.json`:

```json
{
  "id": "lontra",
  "name": "Lontra",
  "photo": "assets/photos/lontra.jpg",
  "sound": "assets/sounds/lontra.mp3",
  "category": "natureza",
  "accent": "#7aa7d9"
}
```

O jogo conta os animais com `animals.length`. Não é preciso alterar nenhum arquivo `.js`.

## Mudar fases ou dificuldade

Edite `data/phases.json`.

- `sessionAnimalCount`: quantos bichinhos entram em cada partida.
- Fase `discovery`: `animalCount`, `highlightAfter` e `category` opcional.
- Fase `memory`: lista `rounds` com `pairs` e `cols`.
- Fase `celebration`: tela de vitória.

Uma fase filtrada, por exemplo só aves:

```json
{
  "id": "aves",
  "type": "discovery",
  "title": "Aves",
  "animalCount": 6,
  "category": "aves"
}
```

## Registrar um tipo novo de fase

1. Crie um módulo que chame `Bichinhos.registerPhase("meuTipo", { render, stop })`.
2. Inclua o script em `index.html`.
3. Use `"type": "meuTipo"` em `data/phases.json`.

`app.js` só percorre `data/phases.json` e pede o módulo ao registro. Um tipo novo não exige mudança no motor.

## Verificar os arquivos

```bash
python3 joguinfantil2/scripts/verify_assets.py
```
