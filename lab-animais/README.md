# Lab de Áudio — 10 Bichinhos

Página de teste para validar voz em português e som real do animal **antes** de expandir o áudio para os 50 bichinhos de `joguinfantil2/`.

URL publicada: `https://jairojrgrok.github.io/lab-animais/`

## O que esta página faz

- Mostra 10 fotos reais: 5 bichinhos mais conhecidos e 5 menos comuns.
- Cada toque toca **um único MP3** com o nome falado e, depois de ~120 ms, o som do animal.
- Os 10 arquivos são pré-carregados como `AudioBuffer` e como URL `blob:` na memória, para o toque responder na hora no Safari do iPhone.
- O primeiro toque em **Toque para ativar o som** usa `click` (com `touch-action: manipulation`) para liberar o áudio no iPhone, inclusive com o modo Silencioso ligado.
- Tocar de novo no mesmo card enquanto o som toca só faz um “squish”, sem empilhar áudio.
- Tocar em outro card interrompe o som anterior e começa o novo.

## Arquivos de áudio

Os MP3 combinados ficam em `assets/audio/<id>.mp3`.

Para gerar de novo:

```bash
python3 -m pip install edge-tts numpy
python3 lab-animais/scripts/build_audio.py
python3 lab-animais/scripts/verify_assets.py
```

A voz usa `edge-tts` com `pt-BR-FranciscaNeural`. O som do animal vem de `joguinfantil2/assets/sounds/<id>.mp3`, com silêncio inicial removido e volume normalizado. O script **não altera** `joguinfantil2/`.

## Teste no navegador

```bash
python3 -m pip install playwright
python3 -m playwright install webkit chromium
python3 lab-animais/tests/test_lab.py
```

O teste abre a página em Chromium e WebKit no viewport 390×844, confere o desbloqueio por `click`, a latência do toque e o fallback `blob:` quando o `AudioContext` está suspenso.
