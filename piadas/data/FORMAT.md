# Formato do catálogo (`data/jokes.json`)

A página lê só este arquivo. Um cartão novo entra com a entrada JSON, a narração e a imagem. HTML, CSS, JS e testes não mudam.

## Catálogo

```json
{
  "title": "Hora da Piada",
  "lead": "Toque num cartão e a história já começa.",
  "narrator": "Narradora",
  "autoAdvanceMs": 1800,
  "speakers": {
    "Narradora": {
      "background": "#F3E0B5",
      "color": "#2C2118",
      "activeBackground": "#E4C57A",
      "activeColor": "#2C2118"
    }
  },
  "palette": [
    {
      "background": "#D4E6F5",
      "color": "#1B2C3A",
      "activeBackground": "#B7D4EC",
      "activeColor": "#1B2C3A"
    }
  ],
  "jokes": []
}
```

- `narrator`: nome do narrador. A cor dele vem de `speakers[narrator]` e vale em todos os cartões.
- `palette`: cores usadas quando um falante ainda não tem cor própria. A escolha é estável pelo nome, então um falante novo não pede CSS nem JS.
- Cada cor precisa de contraste WCAG AA (4.5:1) com o texto, inclusive no estado `active`.
- `autoAdvanceMs`: pausa depois do fim, antes do próximo cartão.
- `newForDays`: quantos dias o selo “Nova piada” fica visível. Se faltar, a página usa 7.

Um cartão pode trazer `speakers` só para aquele conto. A cor da narradora continua a do catálogo.

## Cartão

```json
{
  "id": "teste",
  "title": "Cartão de teste",
  "blurb": "Duas vozes e um final guardado.",
  "image": "assets/images/teste.webp",
  "imageAlt": "Duas pessoas numa sala, uma com um livro e outra contando uma história",
  "audio": "assets/audio/teste.mp3",
  "duration": 12.4,
  "punchAt": 8.1,
  "lines": [
    {
      "speaker": "Narradora",
      "voice": "narrator",
      "text": "Esta é uma linha de teste.",
      "speak": "Esta é uma linha de teste.",
      "rate": "-6%",
      "pitch": "+1Hz",
      "volume": 1,
      "pauseBefore": 0,
      "pauseAfter": 0.28,
      "sfx": [{ "id": "chime", "when": "before", "gain": 0.16 }],
      "start": 0.12,
      "end": 2.4,
      "punch": false
    }
  ]
}
```

Campos de entrega (`speak`, `rate`, `pitch`, `volume`, pausas, `sfx`) ficam no JSON. `start`, `end`, `punchAt` e `duration` são gravados pelo script de áudio.

`voice` pode ser um apelido (`narrator`, `antonio`, `genio`…) ou o nome neural completo, como `pt-BR-AntonioNeural`.

`addedAt` é a data-hora ISO da inclusão, preenchida por `add_card.py`. Cartão sem `addedAt` conta como antigo. `new`: `true` ou `false` força o selo ligado ou desligado, mesmo fora da janela de `newForDays`.

`genres` é opcional: uma lista de ids minúsculos e estáveis, por exemplo `["caipira"]`. O rótulo visível vem de `genreLabels` no catálogo (`"caipira": "Caipira"`). Cartão sem `genres` não mostra etiqueta. O id fica no JSON para um filtro futuro; a página ainda não filtra.

## Efeitos

Cada linha pode ter `sfx`, uma lista de momentos:

| Campo | Uso |
| --- | --- |
| `id` | `chime`, `lamp`, `magic`, `waves`, `storm`, `door`, `quack`, `knock`, `clap`, `snap`, `fusca`, `ferrari`, `scooter`, `sanfona`, `ding`, `parrot`, `rooster`, `farm`, `airplane` |
| `when` | `before`, `during` ou `after` a fala |
| `gain` | volume baixo, para não cobrir a voz |

Os efeitos são originais, sintetizados no build, e entram no MP3 da narração. Assim o iPhone continua tocando um único áudio já destravado. Nem todo cartão precisa de efeito. O efeito não deve cair em cima do final.

O arquivo-fonte do cartão, sem tempos, fica em `cards/<id>.json`. O comando `python3 piadas/scripts/add_card.py piadas/cards/<id>.json` gera a narração, valida os arquivos e atualiza `data/jokes.json`.
