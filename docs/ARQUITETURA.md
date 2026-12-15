# Arquitetura — Etapa 2 (mapa 3D + personagens 2D)

## Como rodar
Servidor local (módulos ES não abrem por `file://` no navegador):
`python -m http.server 8137` na raiz → http://localhost:8137
No Electron (futuro) abre direto.

## Camadas
1. **Scripts clássicos da Etapa 1 (globais):** `CONFIG`, `Util`, `Pen`, `boilFrames`, `Art`, `Sound`, `Input`, `FX` (só `FX.iris`), `HUD`, `Screens`. Módulos ES podem usá-los diretamente como globais.
2. **Three.js 0.187** local em `js/lib/` (importe com `import * as THREE from 'three'`).
3. **Módulos ES** em `js/core`, `js/world`, `js/game`, `js/sprites`.

## Unidades e coordenadas
- Metros. Three.js com y para cima; **norte = -Z** (use `toThree(x, zNorte, y)` de `trackPath.js`).
- **Coordenadas de pista:** `s` (m ao longo da linha central, 0..L, L≈2078), `d` (lateral, + = direita), `h` (altura sobre a superfície inclinada).
- `World.path.toWorld(s, d, h)` → Vector3. `World.path.sample(s, out)` → `{pos, fwd, right, up, width, bank, curvature, grade}`.
- `World.path.controlS[i]` = s do ponto de controle Pi (P0..P17). `sectionAt(s)` = nome do trecho.
- Asfalto: largura `width` (12–15 m); calçadas de `SIDEWALK` = 5 m de cada lado; o carro bate numa "parede" em |d| > width/2 + 3.8.
- O viaduto (P9–P12, y≈10–12) passa sobre a Reta da Avenida (P0–P2, y=0) perto de x=0, zNorte=125.

## Registro compartilhado (`js/core/world.js`)
`World.scene, camera, renderer, path, race, player, cars, time, boil (0..2), paused, flash`
- `World.addUpdater(fn(dt, World))` — lógica a 60 Hz (não roda pausado).
- `World.addFrameUpdater(fn(dt, World))` — antes de cada render (dt=0 pausado).
- `World.addLight(pos, strength, kind)` — fontes de luz para reflexos no asfalto molhado.
- `World.addObstacle(s, d, r, kind)` — o carro colide (BONK) com isto.
- `World.addZone(s0, s1, kind)` / `World.inZone(s, kind)` — ex.: `'tunnel'` sob o viaduto.
- `World.fx.puff/stars/splash(pos, opts)` — partículas 2D no mundo (módulo de sprites).

## Kit visual (`js/core/toon.js`)
- `toonMaterial(gray, opts)`, `flatMaterial(gray, opts)` — tons de cinza 0..255.
- `boilTextures(w, h, drawFn(ctx, pen, i), {amp, seed, repeat})` → 3 texturas com line boil (desenhadas com `Pen`).
- `boilToonMaterial(maps, gray, opts)` / `boilFlatMaterial(...)` — trocam de quadro sozinhos 12x/s.
- `addOutline(mesh, thickness, mode)` — contorno preto de casca invertida (`'normal'` ou `'scale'`).

## Pipeline do quadro (`js/core/main.js`)
cena 3D → render target (cor + profundidade, MSAA 4x) → overlay 2D (HUD/cartelas) → `Post` (shader de filme, preto e branco).

## Módulos e donos (Etapa 2)
| Arquivo(s) | Responsável |
|---|---|
| `js/world/trackMesh.js` | Pista (asfalto, meio-fio, faixas, largada, deck/pilares do viaduto, aterros, chão) |
| `js/world/city.js` | Cidade (prédios, postes, mobiliário urbano, horizonte, lua/céu) |
| `js/world/landmarks.js` | Marcos (relógio, faixa de largada, arquibancada, teatro, fardos, muros, placas, pneus) |
| `js/world/port.js` | Viaduto de ferro, trilhos, trem a vapor, docas, rio, guindastes, navio, farol |
| `js/world/weather.js` | Chuva, respingos, relâmpago, reflexos molhados, poças, neblina |
| `js/sprites/*` | Carros 2D em 8 direções, partículas 2D |
| `js/game/car.js`, `js/game/race.js` | Física e regras da corrida |
| `js/core/camera.js`, `js/core/post.js` | Câmera e pós-processamento de filme |
| `js/hud.js`, `js/screens.js`, `js/input.js`, `js/audio.js`, `js/fx.js` | HUD, telas, controles e som |
| `js/core/main.js`, `world.js`, `toon.js`, `trackPath.js` | Núcleo (não editar sem combinar) |

## Orçamento de desempenho (60 fps em 1920x1080, ~150 draw calls no total)
pista ≤ 15 · cidade ≤ 40 · marcos ≤ 25 · porto ≤ 25 · clima ≤ 10 · sprites/partículas ≤ 10 · pós 1.
Use `InstancedMesh`, geometrias mescladas, texturas-atlas. Low poly.

## Depuração
- **F3**: fps, draw calls, posição na pista, erros de módulos.
- Console: `RHR.step(n, inp)` avança n passos; `RHR_AUTOPILOT = true` dirige sozinho; `RHR.race.startRace()`.
