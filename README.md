# Rubber Hose Race — Akko's Corporation

Jogo de corrida pseudo-3D (estilo OutRun) com visual de desenho animado
"rubber hose" dos anos 1930: preto e branco, granulado de filme, line boil,
cidade noir à noite com chuva.

## Como rodar

Abra `index.html` direto no navegador (Chrome/Edge), ou sirva a pasta:

```powershell
python -m http.server 8137
```

e acesse http://localhost:8137.

## Controles

| Ação | Teclado | Controle Xbox |
|---|---|---|
| Acelerar | ↑ / W | RT ou A |
| Frear | ↓ / S | LT ou X |
| Dirigir | ← → / A D | Analógico esq. / direcional |
| Turbo | Shift | B |
| Pulo + drift (segure e vire; solte para o mini-turbo) | Espaço | LB / RB |
| Buzina | H | Y |
| Pausa | Esc / P | Start |
| Tela cheia | F (ou duplo clique) | — |
| Som liga/desliga | M | — |
| Volume (começa em 30%) | − / + | — |

Dica: o drift recarrega o turbo mais rápido.

## Estrutura

```
index.html        página + ordem dos scripts
js/config.js      valores ajustáveis (voltas, câmera, escala do carro...)
js/util.js        matemática, aleatório determinístico, projeção 3D
js/pen.js         "caneta tremida" (line boil) para desenhar vetores
js/art.js         toda a arte em código: carro do gato, postes, prédios...
js/audio.js       sons gerados com Web Audio API
js/input.js       teclado + Gamepad API
js/track.js       traçado da "Avenida da Meia-Noite" e decoração
js/render.js      céu, cidade, pista, objetos, carro, partículas, chuva
js/fx.js          efeitos de filme antigo e transição de íris
js/hud.js         volta, tempos, velocímetro de ponteiro, turbo
js/screens.js     cartelas: abertura, título, pausa, THE END
js/game.js        estados do jogo e física do carro
js/main.js        laço principal (lógica a 60 Hz fixos)
assets/           reservado (hoje nenhuma arte/som é arquivo externo)
```

## Etapa 1 (esta versão)

Pista completa, 1 carro (Gato Detetive), controles, turbo, drift,
colisões com squash & stretch, 1 volta, telas de abertura/título/pausa/fim.

## Próximas etapas

1. 3 voltas + 3 rivais com IA e posição no HUD
2. Seleção de piloto (raposa, buldogue, galinha) e seus carros
3. Itens: torta, bigorna, poça de óleo, buzina que assusta
4. Trilha jazz/ragtime procedural
5. Empacotar com Electron/Tauri (.exe)
