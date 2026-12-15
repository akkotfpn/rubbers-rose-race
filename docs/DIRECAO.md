# Direção: benchmark e modelo

## Referência: Forza Horizon (modo de direção "Padrão")

Não há documentação técnica pública do modelo de pneus do Forza. O que se sabe vem do suporte oficial e de jogadores:

- O modo "Padrão" (Normal) empilha **várias assistências** sobre a física; o modo "Simulação" desliga a maioria.
- O suporte oficial do FH5 diz que a assistência padrão **mexe na inércia de giro** do carro para manter o controle em esterçadas rápidas de um lado para o outro.
- Jogadores relatam **contra-esterço assistido** no Padrão: as rodas apontam sozinhas para onde o carro está indo quando a traseira escapa.
- Por padrão vêm ligados **ABS**, **controle de tração (TCS)** e **controle de estabilidade (STM)**.
- No FH6, jogadores relatam um modelo **focado em aderência e frenagem**, que pune o excesso de esterço.

Fontes:
- [FH5 Wheel Setup and Tuning (suporte Forza)](https://support.forza.net/hc/en-us/articles/4409761195923-FH5-Wheel-Setup-and-Tuning)
- [FH6 on Wheel — Advanced Wheel Tuning (suporte Forza)](https://support.forza.net/hc/en-us/articles/51642814113427-Forza-Horizon-6-on-Wheel-Advanced-Wheel-Tuning)
- [Normal vs. Simulation (fórum Forza)](https://forums.forza.net/t/steering-normal-or-simulation/98148)
- [FH6 steering vs FH5 (fórum Forza)](https://forums.forza.net/t/is-it-just-me-or-does-fh6-steering-feel-way-too-arcade-compared-to-fh5/827339)

## O nosso modelo (`js/game/car.js`)

**Física de bicicleta com pneus**, calculada no referencial do corpo do carro:

- **Estado:** velocidade para a frente `vx`, velocidade lateral `vy` e giro `r`. O ângulo do nariz `psi` é livre, então o carro pode dar 360°.
- **Rodas da frente esterçam** (`steerAngle`), e cada eixo tem um pneu com curva de aderência que **passa do pico e cai**. É isso que dá a sensação de limite.
- **Transferência de peso:** frear carrega a frente, acelerar carrega a traseira.
- **Tração traseira com círculo de atrito:** acelerar forte em curva solta a traseira.
- **Freio:** dividido 70/30 entre frente e traseira, com ABS que sempre deixa uma reserva de aderência para virar.
- **Freio de mão (Espaço):** tira aderência da traseira e o carro entra em drift.
- A posição continua em coordenadas de pista `(s, d)`, então muros, voltas, câmera e IA não mudaram.

**Assistências**, todas ajustáveis em `HANDLING`, com 0 desligando:

| Assistência | Campo | O que faz |
|---|---|---|
| Esterço sensível à velocidade | `steerAssist` | Em alta velocidade, o volante cheio pede só 12% além do pico de aderência da frente |
| Contra-esterço | `counterSteer` | Quando a traseira passa do pico, aponta as rodas para onde o carro vai |
| Estabilidade | `stability` | Amortece o giro que passa do que o volante e os pneus permitem |
| Controle de tração | `traction` | Corta o motor antes de soltar a traseira |
| Acerto estável | `rearGrip` | Traseira com 25% a mais de aderência: no limite o carro sai de frente, não roda |

**Câmera** (`js/core/camera.js`): segue o nariz com atraso e, em derrapagem, puxa para a direção do movimento.

**Rodas na tela** (`js/sprites/billboard.js`): 4 rodas desenhadas por shader no plano do sprite.
- Têm a largura certa para o ângulo de vista somado ao esterço real.
- A banda de rodagem e os raios giram com a velocidade.

**Testes medidos** (em pista plana e infinita):
- Volante cheio a 72, 126 e 162 km/h: cerca de 1,5 g sem rodar.
- Frenagem forte em curva a 172 km/h: no máximo 7° de deriva.
- Freio de mão a 108 km/h: drift de cerca de 40° que recupera sozinho.
