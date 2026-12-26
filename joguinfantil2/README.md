# Bichinhos da Memória 2

Jogo infantil em `pt-BR` com fotos e sons reais. O motor lê o catálogo e a sequência de fases em JSON, então dá para crescer o jogo sem mexer no JavaScript.

Cada toque toca um MP3 combinado: a voz `pt-BR-FranciscaNeural` fala o nome e, depois de ~120 ms, entra o som real do animal. Os arquivos ficam em `assets/audio/<id>.mp3` e são pré-carregados como `AudioBuffer` e URL `blob:` para o Safari do iPhone responder na hora, inclusive com o modo Silencioso ligado.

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
  "audio": "assets/audio/lontra.mp3",
  "category": "natureza",
  "accent": "#7aa7d9"
}
```

4. Gere o MP3 combinado (voz + 120 ms + som do animal), já em 44.1 kHz mono:

```bash
python3 -m pip install edge-tts numpy
python3 joguinfantil2/scripts/build_audio.py
python3 joguinfantil2/scripts/verify_assets.py
```

O script reaproveita os 10 clipes já validados em `lab-animais/assets/audio/` e gera os demais com `edge-tts`. A saída é gravada em `assets/audio/<id>.mp3` com `-ar 44100 -ac 1 -b:a 64k -write_xing 0`.

Se um animal futuro ainda não tiver `audio`, o jogo volta para `sound` e `speechSynthesis`.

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

## Áudio no iPhone

O desbloqueio usa `click` com `touch-action: manipulation`. No primeiro toque o jogo define `navigator.audioSession.type = "playback"` e destrava um `<audio playsinline>` com um WAV silencioso, para o som sair mesmo com o iPhone no modo Silencioso. Se o `AudioContext` estiver `suspended` ou `interrupted`, o toque retoma o contexto e toca na hora pelo `<audio>` com a URL `blob:` já carregada.

## Verificar os arquivos

```bash
python3 joguinfantil2/scripts/verify_assets.py
python3 joguinfantil2/tests/test_game.py
```
