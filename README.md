# Rubber Hose Race — Akko's Corporation

Corrida com mapa 3D e carros em 2D, no estilo dos desenhos animados
"rubber hose" dos anos 1930: preto e branco, granulado de filme, traço
tremido e uma cidade noir à noite, na chuva. A cidade, o som e a música são
gerados em código; os pilotos e o pôster do título são ilustrações do autor
(`assets/`).

**Jogar agora:** https://akkotfpn.github.io/rubbers-rose-race/
(se uma versão nova não aparecer, aperte Ctrl+F5)

## Modos

- **Corrida:** contra até 4 rivais (Raposa Rubina, Bruto Buldogue, Dona Cocó e
  Toucinho), em Fácil, Normal ou Difícil, com 1, 2, 3 ou 5 voltas.
- **Contra o relógio:** sozinho, contra o fantasma da sua melhor volta (fica salvo).

## Controles

| Ação | Teclado | Controle Xbox |
|---|---|---|
| Acelerar | ↑ / W | RT ou A |
| Frear / ré | ↓ / S | LT ou X |
| Dirigir | ← → / A D | Analógico esq. / direcional |
| Turbo | Shift | B |
| Freio de mão (drift) | Espaço | LB / RB |
| Voltar à pista | R | Select |
| Buzina | H | Y |
| Pausa | Esc / P | Start |
| Tela cheia | F (ou duplo clique) | — |
| Som liga/desliga | M | — |
| Volume geral (começa em 30%) | − / + | — |
| Mostrar fps | F3 | — |

Os menus funcionam com setas + Enter, controle ou mouse.

Dicas: o drift recarrega o turbo; andar colado atrás de alguém dá vácuo.

## Rodar no computador

O jogo precisa ser servido por http (abrir o `index.html` com dois cliques não funciona):

```powershell
python -m http.server 8137
```

Depois acesse http://localhost:8137.

## Publicar

Rode `python tools/versao.py` antes do commit: ele marca cada script com a
versão do conteúdo, para o navegador não misturar arquivos velhos e novos.

## Código

Veja `docs/ARQUITETURA.md` (módulos e base do multiplayer), `docs/DIRECAO.md`
(física do carro) e `IDEIAS.md` (banco de ideias; ✅ = feita).
Valores para ajustar: `HANDLING` em `js/game/car.js`, `DIFFICULTY` em
`js/game/ai.js` e `WIDTH_SCALE` em `js/world/trackPath.js`.

## Próxima fase

Multiplayer online, escolha de piloto, itens de desenho animado e novas pistas.
