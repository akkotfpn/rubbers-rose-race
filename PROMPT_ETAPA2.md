# PROMPT — Etapa 2: mundo 3D com personagens 2D

> Copie tudo abaixo da linha e envie para o Claude Code, com a pasta
> `D:\Projetos\rubber rose race` aberta como diretório de trabalho.

---

Você vai evoluir o jogo **Rubber Hose Race** (Akko's Corporation), que já existe nesta pasta. Hoje ele é uma corrida pseudo-3D estilo OutRun em Canvas 2D, com visual de desenho "rubber hose" dos anos 1930: preto e branco, granulado de filme, line boil, cidade noir à noite com chuva. Leia o `README.md` e todos os arquivos em `js/` antes de começar.

O trabalho tem **4 fases, nesta ordem**. Não pule nenhuma. Ao final de cada fase, me mostre um resumo curto.

## Regras que continuam valendo

- **Personagens 100% originais.** Nada de MOUSE: P.I. For Hire, Disney ou qualquer outra marca. Só o estilo da época. Os 4 pilotos: gato detetive de chapéu, raposa contrabandista, buldogue policial e galinha jornalista.
- **Arte e som gerados em código.** Nada de imagens, modelos ou áudios de terceiros. Texturas são desenhadas em canvas pelo próprio jogo; geometria 3D é criada por código.
- **Código comentado em português.** Estrutura organizada em `index.html`, `js/` e `assets/`.
- **60 fps em 1920x1080**, com tela cheia. Teclado e controle de Xbox continuam funcionando como hoje.
- **Funcionar offline e empacotável** em Electron/Tauri depois. Sem CDN.

## Direção visual: "mapa 3D, personagens 2D"

O ponto principal desta etapa: **o mundo passa a ser 3D de verdade, mas os carros e os personagens continuam 2D**, desenhados à mão (vetores no canvas) e exibidos como sprites "billboard" dentro do cenário 3D. É o mesmo espírito de jogos que misturam cenário 3D com sprites, mas com a cara de um desenho animado de 1933.

Na prática:

1. **Cenário 3D:** pista, calçadas, prédios, postes, pontes, morros e céu são geometria 3D real, com câmera livre de verdade: subidas, descidas, curvas inclinadas, passar por baixo de um viaduto.
2. **Look de desenho animado no 3D:** materiais chapados em tons de cinza (toon/flat), contornos pretos grossos nas bordas dos objetos (técnica de "casca invertida" ou detecção de bordas em pós-processamento) e texturas desenhadas em canvas com o traço tremido do `Pen`. O 3D não pode parecer "render moderno": tem que parecer cenário pintado de desenho animado.
3. **Personagens e carros 2D:** cada carro é um sprite plano que sempre encara a câmera. Para parecer certo de qualquer ângulo, desenhe **vistas por ângulo**: traseira, 3/4 traseira, lateral, 3/4 frontal e frente (5 desenhos; os outros 3 saem espelhados, total de 8 direções). O jogo escolhe a vista conforme o ângulo entre a câmera e a direção do carro.
4. **Line boil continua:** cada sprite e cada textura desenhada à mão tem 3 quadros de tremor, trocados a 12 desenhos por segundo, como hoje.
5. **Filme antigo por cima de tudo:** granulado, cintilação, riscos, poeira, vinheta, balanço do quadro e íris viram um shader de pós-processamento aplicado à imagem 3D final.
6. **Squash & stretch nos sprites:** o carro estica no turbo e amassa nas batidas, escalando o sprite, como hoje.

### Tecnologia

- Use **Three.js** com uma cópia local em `js/lib/` (sem CDN). Antes de baixar, me diga a versão, o arquivo e o tamanho, e espere minha aprovação. Se achar melhor WebGL puro, defenda a escolha antes de começar.
- Mantenha scripts clássicos ou passe para módulos ES; escolha o que funcionar melhor com Electron e explique a escolha.
- Reaproveite o que já existe: `Pen`, `boilFrames`, a arte em `art.js`, `audio.js`, `input.js` e as telas de `screens.js`. As texturas 3D (fachadas, letreiros, asfalto) podem nascer das funções de desenho que já temos.

## FASE 1 — Revisão do código atual

Revise todo o código existente e entregue uma lista curta de problemas, separada em:

- **Bugs**: o que está errado ou pode quebrar.
- **Desempenho**: o que pode derrubar o fps.
- **Estilo/arquitetura**: o que vai atrapalhar a migração para 3D.

Para cada item, diga o arquivo e a linha, e se a migração vai resolver, se precisa de correção separada ou se não vale a pena mexer.

## FASE 2 — 500 ideias

Crie o arquivo `IDEIAS.md` com **500 ideias numeradas** para o jogo, divididas em 10 categorias de 50:

1. Pistas e cenários 3D
2. Personagens, carros e animação 2D
3. Jogabilidade e física de cartoon
4. Itens e armadilhas de desenho animado
5. Rivais e IA
6. Modos de jogo e progressão
7. Visual de filme antigo e efeitos
8. Som e música (jazz, ragtime, efeitos)
9. Interface, menus e cartelas
10. Técnica, desempenho, acessibilidade e empacotamento

Cada ideia em uma linha: número, título curto, uma frase de descrição, e as etiquetas `[esforço: P/M/G]` e `[impacto: baixo/médio/alto]`. Nada de ideias repetidas ou genéricas ("melhorar gráficos"). Tudo deve combinar com o tema: anos 1930, rubber hose, noir, cidade na chuva.

No fim do arquivo, faça uma seção **"Escolhidas para a Etapa 2"** com as **20 ideias** que você vai implementar agora. Priorize as que servem à migração para 3D. As demais ficam como banco de ideias para as próximas etapas.

## FASE 3 — Implementação

Implemente a migração para "mapa 3D + personagens 2D", a pista nova descrita abaixo e as 20 ideias escolhidas.

### Física do carro

- Sugestão: o carro anda em coordenadas da pista, `(s, d)`, onde `s` é a distância ao longo da linha central e `d` é o deslocamento lateral. A posição 3D sai da spline (ponto, tangente, normal e inclinação). Isso deixa colisão com mureta, calçada e voltas muito mais simples e robusto do que física livre.
- O carro tem um ângulo de guinada relativo à pista, para o drift aparecer de verdade: o sprite gira e mostra a lateral.
- Preserve a sensação arcade atual: aceleração, freio, turbo com estique, drift que recarrega turbo, calçada que freia, batidas com BONK, estrelinhas e mola.

### Câmera

- Câmera de perseguição atrás e acima do carro, com atraso suave (mola), que se inclina nas curvas inclinadas e abre o campo de visão no turbo.
- A câmera nunca atravessa prédios nem o viaduto.

### Desempenho

- Orçamento: no máximo ~150 chamadas de desenho por quadro. Use instancing para postes, janelas, hidrantes e gotas de chuva.
- Geometria simples (low poly). O charme vem das texturas desenhadas, dos contornos e do pós-processamento.
- Mostre o fps no canto com a tecla F3.

## A PRIMEIRA PISTA 3D: "Avenida da Meia-Noite" (nova versão)

Circuito fechado de **~2,05 km**, pensado para voltas de 45 a 55 segundos. Ele mostra tudo o que o 3D permite: subida, descida, curva inclinada e uma passagem **por baixo do próprio viaduto**.

### Convenções

- Unidades em metros. `x` = leste, `z` = norte, `y` = altura.
- A linha central é uma **spline Catmull-Rom fechada** passando pelos pontos de controle abaixo, no sentido horário visto de cima.
- Largura padrão da pista: **14 m** (3 faixas), com calçadas de 5 m dos dois lados e meio-fio listrado preto e branco.

### Pontos de controle

| # | x | z | y | Trecho |
|---|---|---|---|---|
| P0 | 0 | 0 | 0 | **Largada/Chegada**: Praça do Relógio |
| P1 | 0 | 120 | 0 | Reta da Avenida (passa **por baixo** do viaduto) |
| P2 | 0 | 250 | 0 | Fim da reta, frenagem |
| P3 | 60 | 330 | 0 | **Curva do Teatro** (direita, média) |
| P4 | 160 | 350 | 2 | Saída da curva, Rua dos Cinemas |
| P5 | 300 | 330 | 10 | **Ladeira do Mirante** (subida) |
| P6 | 400 | 280 | 18 | Topo do Mirante: ponto mais alto, vista da cidade |
| P7 | 430 | 180 | 14 | Descida, **curva inclinada** à direita (8° de banking) |
| P8 | 400 | 90 | 9 | Fundo da descida |
| P9 | 300 | 120 | 10 | Entrada do viaduto, curva à direita |
| P10 | 150 | 125 | 12 | **Viaduto da Estação** (ponte de ferro, largura 12 m) |
| P11 | 0 | 125 | 12 | Viaduto cruza **por cima** da Reta da Avenida (12 m de vão livre) |
| P12 | -100 | 120 | 11 | Fim do viaduto |
| P13 | -180 | 60 | 6 | Descida para o porto, curva à esquerda |
| P14 | -200 | -60 | 2 | **Docas**: reta junto ao rio, guindastes e navios |
| P15 | -140 | -160 | 0 | Entrada do grampo |
| P16 | -40 | -190 | 0 | **Grampo do Farol** (curva fechada, a mais lenta) |
| P17 | 0 | -110 | 0 | Reta final de volta à Praça do Relógio |

Já conferi o traçado: ele não cruza a si mesmo em nenhum ponto, a não ser no cruzamento planejado do viaduto (P10–P12) sobre a reta (P0–P2), com 12 m de altura.

### Mapa visto de cima (aproximado)

```
              P3 ___P4
             /        ‾‾‾P5___
       P2   /                  P6
        |  /                     \
        | /                       P7
   ═P12═╪════P10═════P9           |
  /     |              ‾‾‾P8______/
 P13    P1   (viaduto passa por cima da reta)
  |     |
  |     P0  ← LARGADA (Praça do Relógio)
 P14    |
  \     P17
   P15  /
     \_P16   (Grampo do Farol)
```

### Cenário por trecho

- **Praça do Relógio (P17–P1):** torre do relógio art déco marcando meia-noite, faixa de LARGADA sobre a pista, arquibancada de madeira com plateia em silhueta, bandeirinhas.
- **Reta da Avenida (P0–P2):** prédios dos dois lados com janelas acesas (algumas com silhuetas), postes duplos, toldos listrados, letreiros verticais. A pista passa por baixo da estrutura de ferro do viaduto: sombra e eco no som.
- **Curva do Teatro (P2–P4):** fachada de teatro com marquise cheia de lâmpadas e um letreiro de filme fictício. Barreiras de fardos de feno empilhados, pura gag de cartoon.
- **Ladeira do Mirante (P4–P6):** a cidade vai ficando para baixo. No topo, mureta baixa e a lua sonolenta enorme no horizonte. Primeiro momento em que se vê a pista inteira lá embaixo.
- **Descida inclinada (P6–P8):** curva com banking, muro de pedra do lado de fora, gotas de chuva escorrendo em placas de "DEVAGAR".
- **Viaduto da Estação (P9–P12):** ponte de treliça de ferro rebitado, trilhos de bonde no chão. Um trem a vapor passa em paralelo de tempos em tempos, com fumaça em sprites 2D.
- **Docas (P13–P15):** rio escuro refletindo luzes, guindastes, caixotes, navio cargueiro ancorado, névoa baixa e poças de óleo (futuro item).
- **Grampo do Farol (P15–P17):** farol com facho de luz girando (luz volumétrica fake), barreira de pneus e o retorno à praça.

### Atmosfera

- Noite, chuva constante, relâmpagos de vez em quando.
- Neblina escura ao longe.
- Asfalto molhado com reflexos verticais das luzes (pode ser fake, com quads de brilho).
- Poças que espirram ao passar.

## FASE 4 — Testes e entrega

- Rode o jogo e teste de verdade: uma volta completa com piloto automático, colisões, turbo, drift, pausa, telas, e fps medido em 1920x1080.
- Corrija o que quebrar antes de me entregar.
- Atualize o `README.md` (estrutura nova, controles, como rodar) e marque no `IDEIAS.md` quais das 20 ideias foram feitas.
- Me entregue: o que mudou, o que ficou de fora e por quê, o fps medido, e uma sugestão para a Etapa 3.

## O que NÃO fazer nesta etapa

- Não implementar os 3 rivais com IA, a seleção de pilotos nem os itens completos. Só deixe a estrutura pronta: o sistema de sprites por ângulo já deve aceitar vários carros.
- Não empacotar em .exe ainda.
- Não usar modelos 3D, texturas ou sons baixados da internet.
