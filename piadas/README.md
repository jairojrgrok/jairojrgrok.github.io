# Hora da Piada

Página em `pt-BR` com 15 piadas narradas. O catálogo fica em `data/jokes.json`: para incluir outra piada, acrescente os dados, a ilustração em `assets/images/<id>.webp` e o áudio em `assets/audio/<id>.mp3`.

As narrações usam as vozes neurais `pt-BR-FranciscaNeural` e `pt-BR-AntonioNeural`, com pausa antes do final e um rimshot original no encerramento. O Safari do iPhone destrava o som no `click`, define `navigator.audioSession.type = "playback"` e toca um `<audio playsinline>`.

```bash
python3 piadas/scripts/build_audio.py
python3 piadas/scripts/verify_assets.py
python3 piadas/tests/test_piadas.py
```
