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

Na primeira inclusão, o script grava `addedAt` com a hora atual em America/Sao_Paulo. Se o cartão já existia, esse valor permanece. A página mostra os cartões com `addedAt` primeiro, do mais novo para o mais antigo; os sem data ficam depois, na ordem do arquivo. O selo “Nova piada” aparece por `newForDays` dias (padrão 7). Um cartão pode forçar o selo com `"new": true` ou escondê-lo com `"new": false`.

Um cartão pode trazer `"genres": ["caipira"]`. O id é minúsculo e estável, para um filtro depois. O texto da etiqueta vem de `genreLabels` no catálogo. Sem `genres`, o cartão não mostra etiqueta. O selo “Nova piada” e a etiqueta de gênero podem aparecer juntos.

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

Os efeitos são sínteses originais deste repositório (`scripts/sfx.py`): sino, lâmpada, magia, ondas, tempestade, porta, grasnado, batida, palma, estalo, motores, sanfona, campainha de elevador, papagaio, galo, terreiro e avião. Licença: obra original do projeto, livre para uso nesta página. O rimshot do final também é original. Eles entram no MP3, em volume baixo, e não devem cobrir a fala.

O Safari do iPhone destrava o som no `click`, define `navigator.audioSession.type = "playback"` e reusa o mesmo `<audio playsinline>` no avanço automático. O áudio da próxima piada fica pronto antes do fim da atual. Se o Safari recusar o `play()`, aparece o botão “Toque para continuar”.

A legenda da fala atual permanece visível na caixa enquanto a narração segue. Um toque, a roda do mouse ou as setas podem pausar esse acompanhamento por alguns segundos; depois ele volta sozinho. Trocar de piada também retoma o acompanhamento.

O crítico segue `CRITIC.md` antes de um cartão entrar no catálogo.

Cada cartão pode trazer `quality.stars` (de 1 a 5, com meio ponto) e `quality.note`. A nota fica só no JSON e neste README: a página mostra apenas “Qualidade do áudio”, as estrelas e uma palavra tirada do número. Essas notas são provisórias, porque a revisão usou transcrição e medidas, sem escuta direta. Um cartão sem `quality` continua funcionando e não mostra estrelas.

Para medir uma narração sem depender só do ouvido:

```bash
python3 piadas/scripts/measure_card.py teste
```

O arquivo offline, com catálogo, imagens e áudio embutidos, sai em `/opt/cursor/artifacts/piadas-narradas.html`:

```bash
python3 piadas/scripts/build_offline.py
```
