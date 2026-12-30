# Hora da Piada

Página em `pt-BR` com piadas narradas. O catálogo fica em `data/jokes.json`. A página não depende da quantidade de cartões nem de ids fixos.

## Incluir um cartão

1. Escreva o roteiro em `cards/<id>.json`, no formato de `data/FORMAT.md`.
2. Coloque a ilustração em `assets/images/<id>.webp`.
3. Rode:

```bash
python3 piadas/scripts/add_card.py piadas/cards/<id>.json
```

O comando gera `assets/audio/<id>.mp3`, grava os tempos das legendas, valida o cartão e atualiza `data/jokes.json`. Se faltar roteiro, imagem, falante, voz, final ou efeito conhecido, ele para com um erro claro.

Para refazer só o que mudou:

```bash
python3 piadas/scripts/build_audio.py
python3 piadas/scripts/build_audio.py teste --force
python3 piadas/scripts/verify_assets.py
python3 piadas/tests/test_piadas.py
```

`build_audio.py` sem ids reconstrói apenas cartões sem MP3 ou sem tempos. Os outros ficam como estão.

## Vozes e efeitos

A narradora usa `pt-BR-FranciscaNeural`. O personagem masculino usa `pt-BR-AntonioNeural`. Cada linha pode mudar `rate`, `pitch`, pausas e o texto falado (`speak`).

Os efeitos são sínteses originais deste repositório (`scripts/sfx.py`): sino, lâmpada, magia, ondas, tempestade, porta, grasnado e batida. Licença: obra original do projeto, livre para uso nesta página. O rimshot do final também é original. Eles entram no MP3, em volume baixo, e não devem cobrir a fala.

O Safari do iPhone destrava o som no `click`, define `navigator.audioSession.type = "playback"` e reusa o mesmo `<audio playsinline>` no avanço automático.

O crítico segue `CRITIC.md` antes de um cartão entrar no catálogo.
