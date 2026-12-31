# Webtoons

Leitor estático de webtoons e web novels, publicado em:

https://jairojrgrok.github.io/webtoons/

O site é **100% orientado a dados**. Para incluir uma série nova ou um capítulo novo, você só adiciona arquivos. Não precisa editar HTML, CSS nem JavaScript.

## Como abrir

Na pasta do repositório:

```bash
python3 -m http.server 8000
```

Depois abra `http://127.0.0.1:8000/webtoons/`.

Rotas (compartilháveis):

- Biblioteca: `/webtoons/` ou `/webtoons/#/`
- Série: `/webtoons/#/kothe`
- Capítulo: `/webtoons/#/kothe/1`

## Adicionar uma série nova

1. Crie a pasta `webtoons/series/<id>/` (exemplo: `webtoons/series/kothe/`).
2. Coloque a capa em `webtoons/series/<id>/cover.webp` (proporção 2:3 funciona melhor).
3. Crie `webtoons/series/<id>/series.json`:

```json
{
  "id": "kothe",
  "title": "Kothe",
  "subtitle": "O Peso do Silêncio",
  "synopsis": "Texto curto da série.",
  "cover": "cover.webp",
  "chapters": []
}
```

Os caminhos em `series.json` são relativos à pasta da série.

4. Inclua a série em `webtoons/data/library.json`:

```json
{
  "series": [
    {
      "id": "kothe",
      "title": "Kothe",
      "subtitle": "O Peso do Silêncio",
      "synopsis": "Texto curto da série.",
      "cover": "series/kothe/cover.webp",
      "genres": ["dark fantasy", "isekai"],
      "status": "em andamento",
      "index": "series/kothe/series.json"
    }
  ]
}
```

Os caminhos em `library.json` são relativos à pasta `webtoons/`.

Campos opcionais podem ser acrescentados. Não renomeie os campos acima.

## Adicionar um capítulo novo

1. Crie a pasta `webtoons/series/<id>/cap-00N/` (exemplo: `cap-003`).
2. Coloque as imagens em `webtoons/series/<id>/cap-00N/img/01.webp`, `02.webp`, etc.
3. Crie `webtoons/series/<id>/cap-00N/chapter.json`:

```json
{
  "number": 3,
  "title": "Título do capítulo",
  "blocks": [
    { "type": "image", "src": "img/01.webp", "alt": "Descrição da arte", "layout": "hero", "caption": "Legenda opcional" },
    { "type": "text", "text": "Parágrafo de narração." },
    { "type": "dialogue", "text": "— Fala de personagem." },
    { "type": "emphasis", "text": "Uma linha dramática." },
    { "type": "system", "text": "O sistema despertou." },
    {
      "type": "status",
      "title": "STATUS",
      "rows": [
        { "label": "Nome", "value": "Kothe" },
        { "label": "Classe", "value": "Combatente" },
        { "label": "HP", "value": "130 / 130", "bar": 1.0 },
        { "label": "Sorte", "value": "Sorte (Único)" }
      ],
      "sections": [
        { "title": "Habilidades", "items": ["Combate Desarmado (Nv. 1)"] }
      ],
      "highlight": ["Sorte"],
      "note": "Texto pequeno opcional no rodapé."
    },
    { "type": "break" },
    { "type": "end", "text": "Fim do Capítulo 3" }
  ]
}
```

O `src` da imagem é relativo à pasta do capítulo.

4. Acrescente o capítulo em `series.json`, no array `chapters`:

```json
{
  "number": 3,
  "id": "cap-003",
  "title": "Título do capítulo",
  "file": "cap-003/chapter.json",
  "publishedAt": "2026-12-31T14:30:00-03:00"
}
```

O selo **Novo** aparece na biblioteca quando o capítulo mais recente tem menos de 7 dias.

## Tipos de bloco

| Tipo | Função |
| --- | --- |
| `text` | Parágrafo de narração |
| `dialogue` | Fala, visualmente distinta |
| `image` | Ilustração. `layout`: `hero`, `full`, `panel` ou `tall`. `caption` é opcional |
| `emphasis` | Linha dramática isolada |
| `system` | Aviso curto do sistema, numa caixa holográfica |
| `status` | Janela de status no estilo RPG / isekai |
| `break` | Ornamento de troca de cena |
| `end` | Encerramento do capítulo |

Tipos desconhecidos são ignorados. O leitor não quebra por causa deles. Campos extras também são ignorados.

### Bloco `system`

```json
{ "type": "system", "text": "Você adquiriu uma habilidade." }
```

### Bloco `status`

```json
{
  "type": "status",
  "title": "STATUS",
  "rows": [
    { "label": "Nome", "value": "Kothe" },
    { "label": "Classe", "value": "Combatente" },
    { "label": "HP", "value": "130 / 130", "bar": 1.0 },
    { "label": "MP", "value": "40 / 80", "bar": 0.5 }
  ],
  "sections": [
    { "title": "Habilidades", "items": ["Combate Desarmado (Nv. 1)"] }
  ],
  "highlight": ["Sorte"],
  "note": "Texto pequeno opcional no rodapé."
}
```

- `title` é o cabeçalho da janela. Se faltar, o leitor usa `STATUS`.
- `rows` são as linhas rotuladas. `bar` é opcional, de `0` a `1`, e desenha uma barra fina (HP, MP, stamina).
- `sections` é opcional: cada seção tem `title` e `items`.
- `highlight` lista rótulos (ou valores) que recebem o tratamento anômalo, com brilho dourado/violeta.
- `note` é um rodapé pequeno e opcional.
- A janela permanece azul/ciano nos temas escuro, sépia e claro.

## Script opcional: texto → chapter.json

Se o capítulo estiver em texto puro com marcadores de arte, use:

```bash
python3 webtoons/scripts/new_chapter.py \
  --input capitulo.txt \
  --output webtoons/series/kothe/cap-003/chapter.json \
  --number 3 \
  --title "Título do capítulo"
```

Formato do texto:

```text
[DIREÇÃO DE ARTE 1 — plano geral]
Um corredor de pedra molhada, lanternas baixas.

O silêncio pesava no peito de Kothe.

— Quem está aí? — perguntou.

***

*O silêncio respondeu primeiro.*

Fim do Capítulo 3
```

Regras do script:

- A linha depois de cada `[DIREÇÃO DE ARTE N — ...]` vira o `alt` da imagem, com `src` `img/0N.webp`.
- Linhas em branco separam parágrafos.
- Linhas que começam com `—` viram `dialogue`.
- `***` ou `---` viram `break`.
- Uma linha entre `*asteriscos*` vira `emphasis`.
- Se não houver linha de fim, o script acrescenta `Fim do Capítulo N`.

Depois de gerar o JSON, salve as imagens nos nomes `img/01.webp`, `img/02.webp`, etc., e registre o capítulo em `series.json`.

## Leitura

- Tema escuro (padrão), sépia e claro
- Tamanho da letra A− / A+
- Continuar de onde parou (capítulo e rolagem)
- Tudo isso fica no `localStorage` do navegador
