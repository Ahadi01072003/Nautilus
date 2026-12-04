# Vídeo de Serviços de Estaleiro OceanPact LOG — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **PORTÃO DE INÍCIO:** antes da Task 1, avisar o cliente e **esperar o "pode começar"**. Nesse intervalo ele troca o modelo de IA e a potência da sessão. O mesmo portão vale entre a Task 16 (prévia 30 fps) e a Task 17 (final 1080p60): a Task 17 só começa depois de o cliente validar a prévia.

**Goal:** Produzir o filme de ~135 s do design aprovado: prévia completa em 30 fps e, após validação, versão final 1920×1080 a 60 fps, com os 24 serviços do PDF.

**Architecture:** São três camadas, todas função pura do tempo `t` (segundos).
1. **Camada 3D:** um mundo three.js procedural (kit Base Açu adaptado). O `director.js › stateAt(t)` é renderizado quadro a quadro pelo Playwright, em SwiftShader.
2. **Camada de motion:** composições HyperFrames (HTML + GSAP), geradas por script.
3. **Camada de áudio:** WAV sintetizado por eventos.

Uma única tabela, `timeline.js`, alimenta as três camadas via `timeline.json`.

**Tech Stack:** three.js r188 (local), GSAP (local), HyperFrames 0.10.10 (npm, telemetria desligada), skills `heygen-com/hyperframes` (instaladas no projeto), Node 22, Playwright + Chromium, Python 3 + numpy, ffmpeg 6.

**Spec:** `oceanpact-video/docs/specs/2026-12-03-video-estaleiro-design.md`. O implementador lê o spec inteiro antes da Task 1. A seção 6 (roteiro) é a fonte dos tempos, textos e códigos.

## Global Constraints

- Saída 1920×1080, 16:9. **Prévia: 30 fps**, com 3D em `quality=preview` (meia resolução, sem GTAO, menos amostras), vídeo inteiro e pronto. **Final: 60 fps**, `quality=final`, só após validação do cliente.
- Duração `DURATION = 135` s. Os tempos dos beats são os da seção 6 do spec. A montagem pode variar ±10%, mas `timeline.js` é a única fonte.
- Os 24 códigos de serviço (1.1–6.4) aparecem, cada um com **título e condição** (seção 6).
- **Nenhum número inventado** na tela: comprimento, capacidade, equipe, certificações. Leituras de instrumento (detector de gás, medidor) são gráficas e genéricas.
- Nada de dique seco, retirada de eixo ou propulsão principal (spec §2).
- **Segurança visível** em cada serviço de risco (spec §5). Combinações proibidas em operações simultâneas nunca acontecem juntas (spec §6, clímax).
- Paleta: `#01425C`, `#00222F`, `#EEF3F5`, `#15191C`; acento único `#FF6A1A`. Cores de função só nos fluxos: diesel âmbar, água azul-claro, energia amarelo, resíduos verde-acinzentado.
- Tipografia: Inter (Light, Regular, SemiBold), com uma palavra por frase em Instrument Serif itálico. No máximo 7 palavras na tela de uma vez. Todo texto em PT-BR.
- Assinatura final OceanPact LOG (`source/brand/logo-oceanpact-log-*.png`). Casco do Parcel dos Reis: logo corporativa horizontal quando o cliente enviar; até lá, só o símbolo.
- **Tudo local:** nenhuma URL externa em HTML ou JS (a rede bloqueia CDNs). Fontes, GSAP e three.js ficam dentro de `hf/`.
- Determinismo: nenhum `Math.random` sem semente (use `K.rng(seed)`). Mesmo `t` → mesmo quadro em qualquer worker.
- "Nada aparece do nada" (regra do kit): objeto entra por movimento, varredura, *fade* de luz ou *match cut*, nunca por *pop*.
- SFX em **todas** as animações de motion: discretos e nítidos, nunca cartunescos (spec §5, Som).
- Commits pequenos na branch `ccr-468aa706-2us2s3`, mensagens em PT-BR, com as linhas de coautoria da sessão.

## Review Focus

1. **Texto ou etiqueta ilegível sobre 3D claro** (céu, espuma, faísca): todo texto precisa de contraste AA. Teste: `hyperframes validate` sem avisos de contraste (Task 14) e etiquetas HUD sem cruzar áreas reservadas aos títulos (`test_hud_reserved.mjs`, Task 13).
2. **Câmera atravessando casco, cais ou guindaste fora das janelas de raio-X e mergulho:** o espectador vê o interior vazio dos modelos. Teste: `test_camera_paths.mjs` (Task 3).
3. **Objetos que "pulam" de um quadro para o outro** (visibilidade, posição ou luz com degrau a 60 fps): teste de continuidade de todos os escalares de `stateAt` a 60 fps (Task 3).
4. **Áudio fora de sincronia na final de 60 fps:** eventos de áudio e motion vêm de `timeline.json` em segundos, nunca em quadros. Teste: cada evento colocado cai a ±1 quadro (1/60 s) do seu `t`, e todo `motionEvent` tem SFX (`test_audio.py`, Task 15).
5. **Quadros diferentes entre workers paralelos** (ruído do GTAO, partículas): teste com o mesmo `t` renderizado em dois processos e hash idêntico (`test_determinism.cjs`, Task 5, repetido em `quality=final` na Task 17).

---

## Estrutura de arquivos (tudo em `oceanpact-video/`)

```
source/                      PDF, vídeos de referência, logos (cópia das uploads da sessão)
package.json                 devDependency hyperframes@0.10.10; scripts test/preview/final
.claude/skills/hyperframes*  skills do HyperFrames (projeto)
hf/
  index-3d.html              harness da camada 3D (kit, READY_KEY 'estaleiro-world')
  index.html                 raiz HyperFrames: world.mp4 + compositions + trilha
  model-view.html            revisão de modelo em 4 vistas (kit)
  compositions/              gerado: titles.html, endcard.html
  assets/
    vendor/ tex/             do kit (three r188, gsap, PBR/HDRI)
    fonts/                   Inter*.woff2, InstrumentSerif-Italic.woff2 (+ OFL.txt)
    brand/                   symbol-white.png, logo-light.webp, logo-oceanpact-log-{white,teal}.png, hull-logo.png (quando chegar)
    timeline.json            gerado por tools/export_timeline.mjs
    audio/trilha.wav         gerado por tools/make_audio.py
    world/
      kit.js vessels.js equipment.js galpoes.js   kit (vessels.js: logo do casco)
      timeline.js            tabela de beats (fonte única)
      director.js            stateAt(t), câmera, navio, fases
      fx.js                  faíscas, névoa de tinta, bolhas, linhas de fluxo, perímetros de luz, modo raio-X
      yard.js                estaleiro estilizado
      quayside.js            caminhão-tanque, mangotes, quadro de terra, caçambas, empilhadeira, skid, caixas
      interior.js            praça de máquinas, quadro elétrico, UH, incêndio, tanque, ventilação, sensores/IHM
      people.js              soldador, vigia de fogo, pintor + plataforma, técnico + vigia de escotilha, mergulhador
      underwater.js          superfície vista de baixo, cáusticas, raios, névoa, ROV, apêndices do casco
      ndt.js                 yoke PM + partículas, sonda US, peso de teste + célula, manômetro + calibrador, turco
      world.js               monta tudo e aplica stateAt
      hud.js                 etiquetas 3D (título + condição) a partir de timeline.js
      main.js                renderer/pós do kit, laço hf-seek
tools/
  render_world.cjs model_shot.cjs          kit (READY_KEY parametrizado)
  export_timeline.mjs                      novo
  make_overlays.py make_audio.py           reescritos
  compose.sh                               adaptado (fps + qualidade)
  test_timeline.mjs test_director.mjs test_camera_paths.mjs test_simops.mjs test_hud_reserved.mjs test_determinism.cjs test_audio.py
```

O código do Base Açu que não serve aqui é removido na Task 1: `site.js`, layout da planta, logos da Equinor e da CBO, galpão 5.000 e as cenas de bobina e SPMT do diretor. Também sai o `tools/test_collisions.mjs`, que é específico daquela planta.

---

### Task 1: Projeto base e verificação da cadeia

**Files:**
- Create: `oceanpact-video/package.json`, `oceanpact-video/tools/smoke.sh`, `oceanpact-video/source/**`, `oceanpact-video/hf/assets/brand/*`, `oceanpact-video/hf/assets/fonts/*`
- Copy from kit (`scratchpad/kit/kit-3d-procedural`): `hf/` (sem `site.js`), `tools/render_world.cjs`, `tools/model_shot.cjs`, `tools/compose.sh`
- Modify: `hf/index-3d.html` (título, sem refs a `compositions/` ou `audio/`), `hf/model-view.html`

**Interfaces:**
- Produces: `npm test` (roda todos os `tools/test_*`); `tools/smoke.sh` (exit 0 = cadeia ok); `READY_KEY = 'estaleiro-world'`, lido por `render_world.cjs` via env `READY_KEY`, com padrão `estaleiro-world`.

- [ ] **Step 1:** Copiar as uploads para `source/`: o PDF, os 5 vídeos e as 2 logos. Gerar `hf/assets/brand/symbol-white.png` (recorte `crop=520:460:345:30` da logo branca) e `logo-light.webp`, como na verificação de 03/12.
- [ ] **Step 2:** Baixar as fontes de `raw.githubusercontent.com/google/fonts/main/ofl/` (`inter/`, `instrumentserif/`) para `hf/assets/fonts/`, com o OFL.txt junto.
- [ ] **Step 3:** `npm i -D hyperframes@0.10.10`. Rodar `npx hyperframes telemetry disable` e `npx -y skills add heygen-com/hyperframes -p -y -a claude-code`.
- [ ] **Step 4:** Escrever `tools/smoke.sh`. Ele roda (a) `node tools/model_shot.cjs vessels.js parcelDosReis /tmp/smoke.png '["$tex"]'` sem `[pageerror]` e (b) `npx hyperframes render` de uma composição de 1 s com GSAP local, gerando um MP4 de 1920×1080.
- [ ] **Step 5:** Rodar `bash tools/smoke.sh`. Esperado: exit 0, PNG e MP4 gerados.
- [ ] **Step 6:** Commit `"Cria projeto do vídeo a partir do kit e verifica a cadeia"`.

### Task 2: Tabela de beats (`timeline.js`) e exportação

**Files:**
- Create: `hf/assets/world/timeline.js`, `tools/export_timeline.mjs`, `tools/test_timeline.mjs`

**Interfaces:**
- Produces:
  - `export const DURATION = 135`
  - `export const ACTS: {id:1..5, name, t0, t1}[]` com os atos 1–5 do spec: `[0,14] [14,36] [36,86] [86,108] [108,135]`
  - `export const BEATS: Beat[]`, onde `Beat = { id: string, t0: number, t1: number, act: 1..5, code: string|null, title: string|null, cond: string|null, text: string|null }`. Os valores são **copiados da seção 6 do spec**. `title` e `cond` vêm da coluna "texto na tela", e `text` guarda as frases-tese.
  - `export const beat = id => Beat`
  - `export const beatsAt = t => Beat[]`
  - `export const SERVICES = BEATS.filter(b => b.code)`
  - `export const CUTS: number[]`: instantes de *match cut* (inicialmente `[8]`, a passagem pela linha d'água), onde o teste de continuidade da câmera tolera salto
  - `tools/export_timeline.mjs` grava `hf/assets/timeline.json = { duration, acts, beats, events }`. `events` vem da Task 15 (`audioEvents()` em `timeline.js`, inicialmente `[]`).

- [ ] **Step 1: Teste que falha** (`tools/test_timeline.mjs`)
```js
const CODES = ['1.1','1.2','1.3','1.4','2.1','2.2','2.3','2.4','3.1','3.2','3.3','3.4','4.1','4.2','4.3','4.4','5.1','5.2','5.3','5.4','6.1','6.2','6.3','6.4'];
ok(DURATION === 135, 'duração 135 s');
ok(CODES.every(c => SERVICES.filter(b => b.code === c).length === 1), '24 serviços, cada um uma vez');
ok(SERVICES.every(b => b.title && b.t1 - b.t0 >= 2.0), 'todo serviço com título e ≥ 2 s');
ok(BEATS.every((b, i) => i === 0 || b.t0 >= BEATS[i-1].t0), 'beats em ordem');
ok(beat('climax').t0 === 99 && beat('climax').t1 === 108, 'clímax 1:39–1:48');
ok(beat('s2.2').t0 === 77 && beat('s2.2').t1 === 86, 'mergulho 1:17–1:26');
ok(BEATS.flatMap(b => [b.title, b.cond, b.text]).filter(Boolean).every(s => s.split(/\s+/).length <= 7 || s.includes('·')), 'textos ≤ 7 palavras');
```
- [ ] **Step 2:** `node tools/test_timeline.mjs`. Esperado: FAIL (módulo inexistente).
- [ ] **Step 3:** Escrever `timeline.js` com os 40 beats da seção 6. O id de serviço segue o padrão `s<code>` (`s1.1`); os outros são `spark`, `symbol`, `under-open`, `yard`, `xray-in`, `climax`, `seals`, `depart`, `sign`.
- [ ] **Step 4:** Rodar o teste. Esperado: todos PASS. Rodar `node tools/export_timeline.mjs` e conferir que `hf/assets/timeline.json` tem 40 beats.
- [ ] **Step 5:** Commit `"Tabela de beats do roteiro e exportação timeline.json"`.

### Task 3: Diretor (`stateAt`), câmera e regras de operações simultâneas

**Files:**
- Modify (reescrever): `hf/assets/world/director.js` (manter `arcPath`, `timedPath`, `poseOn` e `trapezoid` do kit)
- Create: `tools/test_director.mjs`, `tools/test_camera_paths.mjs`, `tools/test_simops.mjs`

**Interfaces:**
- Consumes: `timeline.js` (`DURATION`, `BEATS`, `beat`).
- Produces: `export function stateAt(t): State`, com
```
State = { t, act,
  cam: { pos:[x,y,z], target:[x,y,z], fov },
  ship: { x, z, ry, moored: 0..1 }, tug: { x, z, ry, active: 0..1 },
  bob: { roll, pitch, heave },
  under: 0..1,          // câmera abaixo da linha d'água
  xray: 0..1, sweepX,   // casco translúcido; plano da varredura (kit.setSweep)
  dusk: 0..1, dawn: 0..1,
  flows: { diesel, water, power, waste },   // 0..1
  svc: { '1.1': 0..1, ... '6.4': 0..1 },    // atividade de cada serviço (0 fora do beat; ramps de 0,4 s)
  safety: { '1.1': 0..1, ... },             // controle de segurança visível do serviço
  climax: 0..1, seals: 0..1, sign: 0..1 }
export const SPOTS  // posições-chave no mundo: berth, truck, shoreBox, skips, crane, warehouse, divers, …
export const ZONES = { bow, mid, stern, quay }  // zonas do clímax
export const SIMOPS_FORBIDDEN = [['1.1','3.1'], ['2.2','4.1'], ['2.2','4.3'], ['2.2','thrusters']]
```
- Mundo: x = leste, mar a partir de x ≈ 0 (o cais corre ao longo do eixo z em x = 0), y para cima, nível d'água y = 0.

- [ ] **Step 1: Testes que falham**
  - `test_director.mjs`:
    - continuidade a 60 fps em `cam.pos` (passo < 6 m, exceto nos instantes de `CUTS` de `timeline.js`, ±1 quadro) e em todos os escalares 0..1 (passo < 0,08);
    - determinismo: `JSON.stringify(stateAt(t))` igual em duas chamadas;
    - `ship.moored === 1` em `[beat('s3.1').t0, beat('s5.4').t1]`;
    - `dusk > 0.8` em `t = 132`;
    - `under === 1` em `t = 11` e em `t = 80`; `under === 0` em `t = 30` e em `t = 120`;
    - para todo serviço, `svc[code] > 0.9` no meio do seu beat.
  - `test_simops.mjs`: para todo `t` em passos de 1/60 s, nenhum par de `SIMOPS_FORBIDDEN` tem ambos > 0 ao mesmo tempo. No clímax, o mergulho fica em 0.
  - `test_camera_paths.mjs`: a câmera entra no volume do casco (caixa de 98,6 × 21,1 m do modelo, em `ship`) só quando `xray > 0.5`. Fica abaixo de y = 0 só quando `under > 0.5`. Nunca fica a menos de 2 m da lança do guindaste.
- [ ] **Step 2:** Rodar os três testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar `stateAt`:
  - câmera em spline de Hermite por chaves ancoradas nos beats;
  - navio por `timedPath` (chegada 0:08–0:20, atracado, saída 2:04–2:10);
  - `svc` e `safety` por rampas `smooth` nos limites dos beats;
  - no clímax, `svc` ativo por zonas, respeitando `SIMOPS_FORBIDDEN`.
- [ ] **Step 4:** Rodar os testes. Esperado: todos PASS.
- [ ] **Step 5:** Commit `"Diretor: câmera, navio, fases e regras de operações simultâneas"`.

### Task 4: Efeitos reutilizáveis (`fx.js`)

**Files:**
- Create: `hf/assets/world/fx.js`
- Test: revisão visual com `tools/model_shot.cjs fx.js <função>`

**Interfaces:**
- Produces (cada função devolve `{ group: THREE.Object3D, update(u: number, t: number): void }`, com `u` = intensidade 0..1):
  - `sparks({ seed, rate, color = 0xff6a1a })`: faíscas de solda ou esmeril (pontos com rastro, gravidade, quique);
  - `paintMist({ seed })`;
  - `bubbles({ seed })`;
  - `flowLine(points: [x,y,z][], color, width)`: pulso luminoso viajando pela curva; `update(u)` controla preenchimento e pulso;
  - `perimeter(radius | polygon, color = 0xff6a1a)`: anel ou polígono de luz no chão (zona isolada);
  - `xrayMaterial(baseColor)`: material translúcido de bordas (fresnel) para o modo raio-X;
  - `glowSprite(color, size)`.
- Todas as partículas usam `K.rng(seed)` e são função de `t`, sem estado entre quadros, para manter o determinismo.

- [ ] **Step 1:** Implementar as funções acima.
- [ ] **Step 2:** Rodar `node tools/model_shot.cjs fx.js sparks /tmp/fx_sparks.png '[{"seed":3,"rate":1}]' 'set={"u":1,"t":2.3}'`. Esperado: faíscas laranja com rastro e sem `[pageerror]`. Repetir para `paintMist`, `bubbles`, `flowLine` e `perimeter`.
- [ ] **Step 3:** Determinismo: renderizar `sparks` em `t = 2.3` duas vezes. Esperado: PNGs idênticos (`cmp`).
- [ ] **Step 4:** Commit `"Efeitos: faíscas, névoa, bolhas, fluxos, perímetros e raio-X"`.

### Task 5: Estaleiro estilizado, mundo e laço de render

**Files:**
- Create: `hf/assets/world/yard.js`, `tools/test_determinism.cjs`
- Modify (reescrever): `hf/assets/world/world.js` (manter HDRI, sol, céu, névoa, água e o carregamento PBR do kit), `hf/assets/world/main.js` (READY_KEY, tempos de aquecimento a partir de `BEATS`), `hf/assets/world/vessels.js` (decalque do casco: usa `hull-logo.png` se existir; senão, só o símbolo, sem o "O" cortado)

**Interfaces:**
- Consumes: `stateAt`, `SPOTS` (Task 3); `fx` (Task 4); `parcelDosReis(tex)`, `tug()` (kit).
- Produces:
  - `yard(tex): { group, update(s) }`: cais (concreto, cabeços, defensas), 2 a 3 oficinas (`galpoes.js` adaptado e sem logos de terceiros), pátio, guindaste treliçado (`crawlerCrane`), fachada "Estaleiro São Tomé" atrás da flag `SHOW_YARD_NAME` (spec, pendência 2).
  - `createWorld(renderer, { width, height, quality }) → { scene, camera, update(s), bloomFor(s), bloomThreshold(s), project(x,y,z) → {x,y,visible}, hudExtra }`. Cada módulo novo (Tasks 6–13) se registra em `world.js` com `{ group, update(s) }`.

- [ ] **Step 1: Teste que falha** (`tools/test_determinism.cjs`): renderiza `t = 18.0` com `render_world.cjs` em dois processos separados. Espera SHA-256 igual dos JPEGs.
- [ ] **Step 2:** `node tools/test_determinism.cjs`. Esperado: FAIL (mundo não existe).
- [ ] **Step 3:** Implementar `yard.js`, o novo `world.js`, os ajustes de `main.js` e `vessels.js`.
- [ ] **Step 4:** Rodar `node tools/model_shot.cjs yard.js yard /tmp/yard.png '["$tex"]'` e revisar as 4 vistas: crível, sem logos de terceiros.
- [ ] **Step 5:** Para cada t em {10, 18, 30, 60, 100, 130}: `node tools/render_world.cjs out/check $t $t 1` (com fps = 1, o índice do quadro é o segundo). Esperado: sem `[pageerror]`, navio chegando, atracado e saindo nos tempos certos. **Anotar segundos por quadro** em preview e em final.
- [ ] **Step 6:** `node tools/test_determinism.cjs`. Esperado: PASS.
- [ ] **Step 7:** Commit `"Estaleiro estilizado, mundo e laço de render"`.

### Task 6: Serviços de cais (3.1–3.4)

**Files:**
- Create: `hf/assets/world/quayside.js`
- Modify: `hf/assets/world/world.js` (registrar)

**Interfaces:**
- Consumes: `s.flows`, `s.svc['3.x']`, `s.safety['3.1']`, `SPOTS.truck/shoreBox/skips`; `fx.flowLine`, `fx.perimeter`; `truck()` do kit.
- Produces: `quayside(tex): { group, update(s) }` com:
  - caminhão-tanque, mangote e flowLine âmbar, bandeja de contenção e kit de emergência;
  - mangote azul com medidor, cujo número é gráfico, girando sem valor real;
  - quadro de terra com 3 cabos amarelos e flowLine amarela; as chaminés param de soltar fumaça quando `flows.power > 0.9`;
  - 4 caçambas segregadas por cor e flowLine verde-acinzentada.

  As cores e os tempos vêm do spec §5 e da seção 6 (0:20–0:36).

- [ ] **Step 1:** Implementar `quayside.js` e registrá-lo no mundo.
- [ ] **Step 2:** `model_shot` de `quayside` em 4 vistas e revisão: escala correta ao lado do Parcel dos Reis e realismo de PBR.
- [ ] **Step 3:** Renderizar t = 22, 25.5, 29 e 34. Esperado: cada fluxo visível no seu beat e os quatro juntos em 34.
- [ ] **Step 4:** Commit `"Serviços de cais: combustível, água, energia de terra e resíduos"`.

### Task 7: Raio-X e sistemas internos (1.2, 1.3, 1.4, 6.1, 6.2, 6.3, 6.4)

**Files:**
- Create: `hf/assets/world/interior.js`
- Modify: `hf/assets/world/world.js` (modo raio-X no casco: materiais do navio fazem *crossfade* para `fx.xrayMaterial` por `s.xray`; varredura neon com `K.setSweep` em 0:36–0:40)

**Interfaces:**
- Consumes: `s.xray`, `s.sweepX`, `s.svc`, `s.safety['6.2']`; `fx.flowLine`, `fx.glowSprite`.
- Produces: `interior(tex): { group, update(s) }`, posicionado dentro do volume do casco, com:
  - praça de máquinas: grupo gerador auxiliar, bomba e compressor, em vista explodida por `svc['1.2']`;
  - quadro elétrico com portas e caminhos de luz, mais etiqueta LOTO;
  - unidade hidráulica com cilindro que estende;
  - rede de incêndio vermelha que "pressuriza";
  - tanque com técnico e vigia de escotilha (personagens da Task 8);
  - dutos, ventilador e unidade de ar-condicionado com partículas de ar;
  - sensores como esferas, ligados por linhas a uma tela de supervisão (IHM) com gráfico genérico.

- [ ] **Step 1:** Implementar `interior.js` e o modo raio-X.
- [ ] **Step 2:** `model_shot interior.js interior` e revisão.
- [ ] **Step 3:** Renderizar t = 38, 46, 49.5, 52.5, 56, 60, 63.5 e 66.5. Esperado: cada sistema legível no seu beat e casco translúcido entre 0:40 e 1:08.
- [ ] **Step 4:** Commit `"Raio-X e sistemas internos"`.

### Task 8: Pessoas, trabalho a quente e manutenção externa (1.1, 2.1, 2.3, 2.4)

**Files:**
- Create: `hf/assets/world/people.js`
- Modify: `hf/assets/world/world.js`, `hf/assets/world/vessels.js` (camada de ferrugem e pintura no costado, controlada por um segundo plano de corte, `K.setSweep` em material dedicado, em 1:08–1:14)

**Interfaces:**
- Consumes: `worker()` do kit (base); `fx.sparks`, `fx.paintMist`, `fx.perimeter`; `s.svc`, `s.safety`.
- Produces: `people(tex): { group, update(s), at: { welder, fireWatch, painter, tankTech, hatchWatch, diver } }`. Inclui:
  - soldador com máscara e faíscas;
  - vigia de fogo com extintor, mais manta e etiqueta de PT (`safety['1.1']`);
  - pintor em plataforma com linha de vida;
  - técnico de espaço confinado e vigia de escotilha (usados pela Task 7);
  - modelo do mergulhador com capacete e umbilical (usado pela Task 9);
  - cena de convés (2.4): piso, base, escada e defensa recuperados em três planos.

- [ ] **Step 1:** Implementar `people.js` e a camada de ferrugem e pintura.
- [ ] **Step 2:** `model_shot people.js people` e revisão: EPI completo e proporções humanas.
- [ ] **Step 3:** Renderizar t = 42, 69.5, 72.5 e 75.5. Esperado: faíscas com vigia de fogo ao lado; ferrugem→tratado→pintado só acima da linha d'água.
- [ ] **Step 4:** Commit `"Pessoas, solda com vigia de fogo, anticorrosivo, pintura e convés"`.

### Task 9: Subaquático (abertura 0:08–0:14 e 2.2)

**Files:**
- Create: `hf/assets/world/underwater.js`
- Modify: `hf/assets/world/world.js` (quando `s.under > 0`: névoa azul, cor do sol, desliga o céu), `hf/assets/world/main.js` (bloom e etalonagem submersos)

**Interfaces:**
- Consumes: `s.under`, `s.svc['2.2']`, `s.ship`, `people.at.diver`; `fx.bubbles`.
- Produces: `underwater(tex): { group, update(s) }` com:
  - superfície vista de baixo (normal map animado em função de `t`);
  - cáusticas projetadas no casco;
  - raios de luz e partículas em suspensão;
  - ROV com luzes;
  - hélice, leme, thrusters e tomadas de água detalhados no casco;
  - linhas de varredura (scan) passando pelas peças em 2.2;
  - bandeira Alfa na superfície.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** Renderizar t = 9, 12, 79, 82 e 85. Esperado: abertura olhando para cima com o casco passando; mergulhador com umbilical e ROV no casco; sem thrusters girando (`test_simops`).
- [ ] **Step 3:** Commit `"Subaquático: abertura e inspeção por mergulhador e ROV"`.

### Task 10: Movimentação e instalação (4.1–4.4)

**Files:**
- Modify: `hf/assets/world/quayside.js` (empilhadeira, caixas, skid), `hf/assets/world/world.js`

**Interfaces:**
- Consumes: `crawlerCrane()` do kit (lança, gancho e cabos vivos); `s.svc['4.x']`, `s.safety['4.1']`; `fx.perimeter`, `fx.flowLine` (plano de içamento em linhas).
- Modify: `hf/assets/world/director.js`, `tools/test_director.mjs`
- Produces: novo campo de `State`, `s.load = { holder: 'quay'|'hook'|'deck', x, y, z }`, que é o único acréscimo à interface da Task 3.

- [ ] **Step 1:** Escrever o teste em `test_director.mjs`: o conjunto de `s.load.holder` em 86–93 s contém `quay`, `hook` e `deck`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar o içamento:
  - círculo de área isolada no chão;
  - guias de alinhamento na instalação;
  - skid do cais para o convés;
  - empilhadeira do galpão ao costado.
- [ ] **Step 4:** Rodar os testes (`npm test`). Esperado: PASS. Renderizar t = 88, 91.5, 94.5 e 97.5.
- [ ] **Step 5:** Commit `"Movimentação: içamento, instalação, módulos e sobressalentes"`.

### Task 11: Inspeções e ensaios (5.1–5.4)

**Files:**
- Create: `hf/assets/world/ndt.js`
- Modify: `hf/assets/world/world.js`

**Interfaces:**
- Consumes: `s.svc['5.x']`; `fx`; o modelo da baleeira já existente no Parcel dos Reis.
- Produces: `ndt(tex): { group, update(s) }` com:
  - macro do yoke de PM com partículas magnéticas que **convergem para a linha da trinca** em função de `svc['5.1']`;
  - sonda de ultrassom com forma de onda;
  - peso de teste com célula de carga e área isolada (leitura gráfica sem número);
  - manômetro com calibrador, cujo ponteiro estabiliza;
  - turco da baleeira inspecionado.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** Renderizar t = 49.5 (não deve aparecer nada), 109.5, 112.5, 115 e 117.5.
- [ ] **Step 3:** Commit `"Inspeções e ensaios: END, teste de carga, calibração e salvatagem"`.

### Task 12: Clímax, entardecer e partida

**Files:**
- Modify: `hf/assets/world/director.js` (chaves de câmera do clímax e da partida; `dusk`), `hf/assets/world/world.js` (luzes noturnas `night` do kit acendendo; perímetros de todas as zonas)

**Interfaces:**
- Consumes: `ZONES`, `SIMOPS_FORBIDDEN`, todos os módulos.

- [ ] **Step 1:** Implementar o clímax: câmera sobe e se afasta, zonas ativas, perímetros e fluxos pulsando. Implementar também a partida: cabos soltos, rebocador e navio saindo.
- [ ] **Step 2:** `npm test`. Esperado: PASS (inclui `test_simops` e `test_camera_paths`).
- [ ] **Step 3:** Renderizar t = 100, 104, 107, 125 e 130. Esperado: muitos serviços visíveis em zonas separadas, sem mergulho; entardecer quente na saída.
- [ ] **Step 4:** Commit `"Clímax de simultaneidade e partida ao entardecer"`.

### Task 13: Etiquetas 3D (HUD)

**Files:**
- Modify (reescrever): `hf/assets/world/hud.js`

**Interfaces:**
- Consumes: `SERVICES` (`title`, `cond`, `t0`, `t1`); âncoras 3D por código, definidas em `world.hudExtra.anchors: { [code]: (s) => [x,y,z] }`, que cada módulo exporta.
- Produces: `createHud(root, extra)` e `update(s, project)`, com o mesmo contrato do kit. O painel tem duas linhas: título e condição em itálico. Áreas reservadas vêm de `timeline.json › reserved`, que a Task 14 exporta (até lá, lista vazia).

- [ ] **Step 1:** Implementar o HUD com os estilos do spec (petróleo, acento laranja só no ponto) e as fontes locais.
- [ ] **Step 2:** Renderizar t = 22, 46, 79 e 88. Esperado: etiqueta segue o objeto, entra e sai com *fade* e nunca sai da tela.
- [ ] **Step 3:** Escrever `tools/test_hud_reserved.mjs` sobre o `tracks.json` de `export_screen_tracks.mjs` (do kit, adaptado às âncoras novas). Para t em passos de 0,5 s, a caixa de cada etiqueta visível fica dentro de 1920×1080 com margem de 48 px e não cruza nenhum `reserved` ativo. Rodar depois da Task 14 também (`npm test` inclui o teste). Esperado: PASS.
- [ ] **Step 4:** Commit `"Etiquetas 3D com título e condição de cada serviço"`.

### Task 14: Motion graphics HyperFrames (títulos, selos, cortinas, assinatura)

**Files:**
- Create (reescrever): `tools/make_overlays.py`; geram `hf/compositions/titles.html` e `hf/compositions/endcard.html`
- Create: `hf/index.html` (raiz: `assets/world.mp4` como clip 3D, compositions, `assets/audio/trilha.wav`)

**Interfaces:**
- Consumes: `hf/assets/timeline.json` (beats com `text`, `title`, `cond`); `hf/assets/brand/*`; `hf/assets/fonts/*`; `gsap.min.js` local.
- Produces: em `timeline.json`, `reserved: [{ rect:[x0,y0,x1,y1], win:[t0,t1] }]` (áreas dos títulos, consumidas pelo HUD) e `motionEvents: [{ t, kind }]` (cada entrada de palavra, selo, cortina etc., consumidos pela Task 15). Os momentos:
  - abertura: faísca → símbolo → linha d'água (*match cut* com o 3D em 0:08);
  - frases-tese palavra por palavra (desfoque→nítido, uma palavra em Instrument Serif itálico);
  - mundo claro dos selos (1:59–2:04) com esferas e linhas à maneira Labuan;
  - pilares (2:04–2:10);
  - cortina com as faixas do símbolo e assinatura OceanPact LOG (2:10–2:15).

- [ ] **Step 1:** Implementar `make_overlays.py` e `index.html`.
- [ ] **Step 2:** Rodar `python3 tools/make_overlays.py && npx hyperframes lint && npx hyperframes validate` dentro de `hf/`. Esperado: zero erros, zero avisos de contraste e nenhuma URL externa.
- [ ] **Step 3:** Rodar `npx hyperframes snapshot` em t = 2, 6, 12, 16, 37, 101, 120, 128 e 133. Revisar: tipografia, respiro e ≤ 7 palavras.
- [ ] **Step 4:** Commit `"Motion graphics: abertura, frases, selos, pilares e assinatura"`.

### Task 15: Trilha temporária e SFX

**Files:**
- Create (reescrever): `tools/make_audio.py`, `tools/test_audio.py`
- Modify: `hf/assets/world/timeline.js` (`audioEvents()`: une beats, eventos 3D e `motionEvents`)

**Interfaces:**
- Consumes: `timeline.json › events` = `[{ t: number, kind: 'whoosh'|'tick'|'riser'|'impact'|'stamp'|'hum'|'bubbles'|'weld'|'crane'|'water'|'clank'|'splash'|'underwater_in'|'underwater_out', gain?, pan? }]`.
- Produces: `hf/assets/audio/trilha.wav` (48 kHz, estéreo, 135 s) e `hf/assets/audio/events_rendered.json` (o que foi colocado, para o teste).

- [ ] **Step 1: Teste que falha** (`tools/test_audio.py`)
```python
assert abs(dur - 135.0) < 0.05                    # duração
assert peak_dbfs <= -1.0                           # sem clipping
assert all(abs(e['placed'] - e['t']) <= 1/60 for e in rendered)   # ±1 quadro a 60 fps
assert {'whoosh','tick','riser','impact','stamp','weld','bubbles'} <= kinds   # catálogo mínimo usado
assert every motionEvent has a rendered SFX        # SFX em todas as animações de motion
```
- [ ] **Step 2:** `python3 tools/test_audio.py`. Esperado: FAIL.
- [ ] **Step 3:** Implementar:
  - música temporária: pulso industrial sutil, colchão nos respiros, subida para o clímax;
  - SFX procedurais por tipo, a partir dos `whoosh`, `impact`, `click` e `hiss` do kit, mais `stamp`, `tick`, `weld`, `bubbles`, `hum` e `underwater_in/out` (filtro passa-baixa quando `under`);
  - mixagem com a música abaixando sob os impactos.
- [ ] **Step 4:** Rodar `node tools/export_timeline.mjs && python3 tools/make_audio.py && python3 tools/test_audio.py`. Esperado: PASS.
- [ ] **Step 5:** Commit `"Trilha temporária e SFX sincronizados por evento"`.

### Task 16: Montagem e prévia 30 fps

**Files:**
- Modify: `tools/compose.sh` (args `<fps> <quality>`; skill local em `.claude/skills/hyperframes/scripts/plugin-cli.mjs`; recompõe `world.mp4` em 30 ou 60), `package.json` (`"preview"`: render 3D em `quality=preview` a 30 fps com 4 processos paralelos, depois compose)

- [ ] **Step 1:** Rodar `npm test`. Esperado: todos PASS.
- [ ] **Step 2:** Rodar `npm run preview`. Esperado: `out/oceanpact-estaleiro-previa-30fps.mp4`, com 1920×1080, 30 fps, 135 s ±0,1 e áudio. Anotar o tempo total e os segundos por quadro.
- [ ] **Step 3:** Conferência: assistir de ponta a ponta em `ffmpeg -vf fps=1,tile` (folha de contato) e conferir os 24 serviços pelas etiquetas, os textos e a sincronia de 6 SFX-chave.
- [ ] **Step 4:** Commit dos scripts. O MP4 não é commitado: é entregue ao cliente por arquivo, junto com a versão leve.
- [ ] **Step 5:** **PARAR.** Entregar a prévia e esperar a validação do cliente. Ajustes de conteúdo pedidos entram aqui, antes de travar a imagem.

### Task 17: Final Full HD 60 fps (só após validação)

- [ ] **Step 1:** Se o cliente já tiver enviado a música definitiva, trocar `trilha.wav`: mixar SFX e música definitiva no mesmo script, e se preciso reajustar os beats **antes** do render. Também aplicar `hull-logo.png`, se tiver chegado.
- [ ] **Step 2:** Rodar `npm test` e `node tools/test_determinism.cjs` em `quality=final`. Esperado: PASS.
- [ ] **Step 3:** Render 3D em `quality=final` a 60 fps (8.100 quadros, processos paralelos, retomável) e depois `bash tools/compose.sh <frames> 60 out/oceanpact-estaleiro-final-60fps.mp4 high`.
- [ ] **Step 4:** Verificar 1920×1080, 60 fps, 135 s ±0,1, sem quadros pretos (`ffmpeg blackdetect`) e com áudio.
- [ ] **Step 5:** Entregar ao cliente.
