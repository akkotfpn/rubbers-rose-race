# Prompt — Polimento e fechamento da Fase 1

> Cole tudo abaixo numa nova mensagem para o Claude.

---

Vamos fechar a Fase 1 do **Rubber Hose Race** com uma rodada de **polimento e jogabilidade**.
O jogo está em `D:\Projetos\rubber rose race` e é publicado no GitHub Pages
(https://akkotfpn.github.io/rubbers-rose-race/). Leia `README.md`, `docs/ARQUITETURA.md`,
`docs/DIRECAO.md` e `IDEIAS.md` antes de começar.

## Regras que continuam valendo

- Só o **estilo** de época (desenho animado anos 1930, preto e branco, granulado, noir chuvoso).
  Nada de personagens ou marcas de ninguém (Disney, *MOUSE: P.I. For Hire* etc.).
- Arte e som **gerados em código**. Nada de imagens, modelos ou áudios de terceiros.
- Three.js local (sem CDN), funcionando offline e empacotável em Electron/Tauri depois. Sem .exe ainda.
- Comentários em português.
- **Cada mudança terminada e testada vai para o GitHub (commit + push na main).**
- Não piorar o desempenho: medir o fps antes e depois (meta: 60 fps em 1080p).

## 1. Jogabilidade (prioridade)

- **Sensação de direção no teclado:** testar de verdade com teclas (não só com o piloto automático).
  Ajustar a resposta do volante, a ajuda de curva (`curveCarry`), a frenagem e o freio de mão até
  ficar gostoso e previsível. Opção de sensibilidade do volante.
- **Rivais na pista:** 3 a 5 carros controlados pelo computador, com nomes e "personalidades" de
  desenho animado (originais), largada em grid, ultrapassagens e disputa de posição.
  Dificuldade escolhível (fácil / normal / difícil).
- **Corrida de verdade:** número de voltas escolhível (1 / 3 / 5), posição na corrida no HUD,
  tela de resultado com a classificação.
- **Contra o relógio:** melhor volta salva e um **carro-fantasma** da melhor volta.
- **Recuperação:** botão para voltar à pista quando o carro ficar preso ou virado ao contrário.
- **Sensação de velocidade:** o campo de visão da câmera abre com a velocidade, a tela treme de
  leve nas batidas e na trepidação, e o turbo tem um efeito visual mais forte.
- **Batidas:** colisão carro com carro que fique justa e divertida (empurrão de desenho animado,
  sem travar o jogo).

## 2. Polimento

- Menu de **opções**: volume (música e efeitos separados), sensibilidade do volante, qualidade
  gráfica (baixa / média / alta), tela cheia, mostrar o fps.
- Música de fundo gerada em código (jazz/swing de época), com volume separado.
- Telas de título, pausa e resultado mais caprichadas, no mesmo estilo.
- Controle (gamepad) testado e com os comandos aparecendo na tela.
- Revisar o som: mixagem final sem estouro, com o motor, os rivais e os efeitos equilibrados.
- Revisar a iluminação e a chuva em todos os trechos da pista.

## 3. QA (o 12º agente que não rodou)

- Rodar uma bateria de testes: voltas completas com o piloto automático em cada dificuldade,
  aviso de contramão, ré, freio de mão, recuperação, pausa/retomar, troca de volume, gamepad.
- Medir o fps em 1080p no começo, no meio e no fim da volta.
- Abrir o jogo no GitHub Pages num navegador limpo e confirmar que carrega e roda.
- Listar os bugs encontrados, corrigir e publicar.

## 4. Preparar o multiplayer (só a base, sem rede ainda)

- Separar bem a **entrada** (teclas/controle) do **estado do carro**, para que um carro possa
  ser dirigido por um jogador local, pela IA ou, no futuro, pela rede.
- Física em passo fixo e determinística (mesma entrada → mesmo resultado).
- Grid de largada para até 8 carros na pista larga.
- Documentar em `docs/ARQUITETURA.md` o que falta para o multiplayer online.

## 5. Fechamento da Fase 1

- Atualizar `IDEIAS.md` (marcar com ✅ o que foi feito) e o `README.md` (controles, como rodar,
  como jogar).
- Resumo final do que ficou pronto, do que ficou de fora e uma proposta para a **Fase 2**
  (multiplayer online, novas pistas, novos carros).

Pode trabalhar com vários agentes em paralelo onde fizer sentido, e me pergunte só o que for
realmente decisão minha.
