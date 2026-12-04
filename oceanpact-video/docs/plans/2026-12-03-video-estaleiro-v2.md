# Vídeo OceanPact LOG, revisão v2 — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **PORTÃO DE INÍCIO:** antes da Task 1, avisar o cliente com "pronto para começar a criar" e **esperar o "pode começar"** (ele troca o modelo e o esforço da sessão). Outro portão vale depois da Task 21 (prévia 30 fps): a Task 22 só começa depois de o cliente validar a prévia.

**Goal:** Produzir a v2 do filme (145 s, 8 atos) do design `2026-12-03-video-estaleiro-v2-design.md`: prévia completa em 30 fps e, depois da validação, a final em 1920×1080 a 60 fps, com os 24 serviços do PDF.

**Architecture:** Igual à v1: três camadas, todas função pura do tempo `t`.
1. **3D:** mundo three.js procedural; `director.js › stateAt(t)` renderizado quadro a quadro pelo Playwright (SwiftShader).
2. **Motion:** composições HyperFrames (HTML + GSAP) geradas por scripts Python em `tools/`.
3. **Áudio:** WAV sintetizado por eventos.

Uma tabela, `timeline.js`, alimenta as três camadas via `timeline.json`. **Muda na v2:** o tempo de cada cena passa a ser sempre relativo ao seu beat (`rel(id, dt)`); entram um kit de realismo, um portão de integridade 3D, os modelos refeitos, a atracação própria com cerco de contenção, o sistema de motion (cartões, sonar, Maré, Eclipse, painéis) e a cartela final da especificação do cliente.

**Tech Stack:** three.js r188, GSAP, HyperFrames 0.10.10, Node 22, Playwright + Chromium, Python 3 + numpy + Pillow, ffmpeg 6, `@fontsource/montserrat` (npm, OFL).

**Spec:** `oceanpact-video/docs/specs/2026-12-03-video-estaleiro-v2-design.md` (v2) e `…-design.md` (v1: intenção, 24 serviços, segurança). O implementador lê a v2 inteira antes da Task 1; a seção 7 é a fonte de tempos, textos e códigos.

## Global Constraints

- Saída 1920×1080, 16:9, PT-BR, só texto na tela, sem narração. **`DURATION = 145`**, 8 atos. **Prévia:** 30 fps, vídeo inteiro, 3D com oclusão de ambiente em amostragem baixa e resolução do 3D de **no mínimo 1440×810**. **Final:** 60 fps, só depois da validação do cliente.
- Os **24 serviços** (1.1–6.4) aparecem com **título e condição técnica**. **Nenhum número inventado** na tela (nada de leitura de instrumento como resultado: só checks, curvas e símbolos).
- **Nenhum rebocador**, em nenhum plano, código ou som. O navio atraca e desatraca com propulsão própria. Nada de dique seco, eixo ou propulsão principal.
- **Sem explosão e sem fundo branco** ("mundo claro") em nenhum momento. Sem cena em vazio escuro: cais, céu e água sempre presentes.
- **Segurança visível** nos serviços de risco e **combinações proibidas** (`SIMOPS_FORBIDDEN`) nunca juntas (v1 §5 e §6).
- Paleta: petróleo `#01425C`, petróleo profundo `#00222F`, verde `#8fc347`, ciano `#3fd0e0`, lima `#c6f25a` (uma palavra-chave por frase), branco `#FFFFFF`, gelo `#EEF3F5`. Cores de função só em fluxos finos: diesel âmbar, água azul-claro, energia amarelo, resíduos verde-acinzentado. **Laranja só como objeto do mundo** (faísca, EPI, baleeira, sinalização), nunca em interface.
- Tipografia: **Montserrat** 400, 600 e 800, local (woff2). Instrument Serif e Inter saem. Entrada por palavra: opacidade 0→1, y 22→0 px, desfoque 6→0 px, 0,45 s `power3.out`, intervalo 0,06 s; palavra-chave escala 0,9→1 em `back.out(3)`. **No máximo 7 palavras na tela de uma vez.**
- Cartão de serviço: título Montserrat 600 de **34 px**, condição 400 de **22 px**; frases com corpo de **56 px**. Nada menor para texto de leitura.
- **Pessoas:** figura articulada com EPI, só em plano médio ou geral, **nunca close de rosto**.
- **Tudo local**: nenhuma URL externa em HTML ou JS. HDRIs CC0 e a fonte OFL vêm de `raw.githubusercontent.com` e do npm só em tempo de montagem do projeto, com licença registrada.
- **Repositório público:** não versionar o PDF do cliente, vídeos de referência nem fotos (`source/` fica no `.gitignore`).
- Determinismo: nenhum `Math.random` sem semente (`K.rng(seed)`); mesmo `t` → mesmo quadro em qualquer worker, inclusive com oclusão, desfoque e gotas. "Nada aparece do nada": objeto entra por movimento, varredura, luz ou *match cut*, nunca por *pop*.
- **Processos graduais (spec §9.6, pedido do cliente em 3/12):** todo processo tem chegada, preparação, execução, resultado e saída à vista. Material (tinta, primer, jato, solda, revestimento, spray) só aparece onde a ferramenta toca, em passadas, com acúmulo gradual. `tools/test_gradual.cjs` (Task 9b) falha em *pop*, salto ou escala de pessoa ou equipamento dentro do quadro. Cada task zera as suas entradas em `tools/gradual-exceptions.json`, e a lista só encolhe.
- **Integridade:** toda task que refaz ou cria um modelo remove as entradas dele de `tools/integrity-exceptions.json` e não cria exceção nova; `npm test` falha se a lista crescer ou se uma exceção já resolvida continuar nela.
- **Tempo de cena sempre `rel(id, dt)`** (Task 2): nenhum segundo literal de roteiro em `director.js` ou nos módulos 3D.
- Câmera 3D sempre em movimento e, em todo segundo, pelo menos um evento visível. Sem corte seco: travessia, corte de seção, Maré, Eclipse ou *whip pan*.
- SFX em todas as animações de motion, discretos e nítidos.
- Cada task roda `npm test` inteiro no fim (`task-done`). Commits pequenos em PT-BR na branch `ccr-468aa706-2us2s3`, com as linhas de coautoria da sessão, e `git push -q -u origin ccr-468aa706-2us2s3` (até 4 tentativas com espera) ao fim da task. Renders longos rodam em segundo plano com `Monitor`.
- Prévia: se a estimativa de render da prévia completa passar de **2,5 h**, parar e perguntar ao cliente. Final: se a estimativa do desfoque por subquadros passar de **~24 h**, trocar por desfoque por vetor de velocidade e informar.

## Review Focus

1. **Barreira ou barco atravessando casco, cais ou outro objeto** durante o lançamento e o recolhimento: a barreira nunca toca o casco e fecha no cais nos dois extremos. Teste: `test_boom.mjs` (Task 7) e `test_undock.mjs` (Task 16).
2. **Objeto que some num ângulo, face aberta ou textura vazia:** recorte por visão ligado e desligado, dupla face, arestas abertas, mapa sem imagem. Teste: `test_integrity.cjs` e `test_integrity_views.cjs` (Task 3), com a lista de exceções encolhendo a cada task de modelo.
3. **Quadro vazio ou preto numa transição** (Maré, Eclipse, travessia, corte de seção): a Maré e o Eclipse cobrem 100% da tela no instante do corte 3D e não deixam quadro sem assunto. Teste: `test_transitions.cjs` (Task 18) e a folha de 1 quadro por segundo na Task 21.
4. **Montserrat não carregada (fallback silencioso) e texto ilegível sobre 3D claro** (hora dourada, espuma): fonte carregada antes de qualquer decalque e cartão com contraste. Teste: `test_brand.cjs` (Task 1) e `hyperframes validate` sem avisos de contraste (Task 17).
5. **Quadros diferentes entre processos paralelos** por causa das novas passagens (oclusão, desfoque de profundidade, travessia, gotas). Teste: `test_determinism.cjs` repetido com as passagens ligadas (Task 4 e Task 13).

---

## Estrutura de arquivos (tudo em `oceanpact-video/`)

```
hf/assets/world/
  brand.js            NOVO  paleta, fontes, curvas; loadFonts()
  timeline.js         v2: 8 atos, beats, rel(), CHAPTERS, TRANSITIONS
  integrity.js        NOVO  openEdges, checkTextures, overlaps
  materials.js decals.js parts.js   NOVO kit de realismo
  crossing.js         NOVO  passe de travessia da superfície
  response.js         NOVO  barco de resposta e barreira
  bins.js             NOVO  10 lixeiras da CONAMA 275
  director.js world.js main.js      reescritos por task (sem rebocador)
  people.js interior.js xray.js quayside.js handling.js ndt.js underwater.js climax.js equipment.js   refeitos
tools/
  motion_common.py motion_cards.py motion_transitions.py motion_panels.py motion_endcard.py   NOVO (dividem o make_overlays.py)
  make_overlays.py (orquestra) make_audio.py check_render.py preview.sh   adaptados
  test_*.{mjs,cjs,py}   um por task, abaixo
```

---

### Task 1: Marca v2 (fontes, paleta, HDRIs)

**Files:**
- Create: `hf/assets/world/brand.js`, `hf/assets/fonts/Montserrat-{400,600,800}.woff2`, `hf/assets/fonts/OFL-Montserrat.txt`, `hf/assets/tex/hdri/*.hdr`, `hf/assets/tex/LICENSES.md`, `tools/fetch_assets.sh`
- Modify: `package.json` (devDependency `@fontsource/montserrat`)
- Test: `tools/test_brand.cjs`

**Interfaces:**
- Produces: `BRAND = { petroleo, deep, green, cyan, lime, white, ice, flows: {diesel, water, power, waste}, font: 'Montserrat', word: { dur: 0.45, stagger: 0.06, y: 22, blur: 6, ease: 'power3.out', pop: 'back.out(3)' } }`; `loadFonts(): Promise<void>`; `HDRI = { dawn, day, golden, dusk }` (caminhos relativos a `hf/`).

- [ ] **Step 1: Teste `test_brand.cjs`.** Afirma: os 3 woff2 existem com mais de 10 KB; `BRAND.petroleo === '#01425C'`, `green === '#8fc347'`, `cyan === '#3fd0e0'`, `lime === '#c6f25a'`; cada caminho de `HDRI` existe e começa com `#?RADIANCE`; `LICENSES.md` cita cada HDRI e "CC0"; no navegador, depois de `loadFonts()`, `document.fonts.check('800 40px Montserrat')` é verdadeiro.
- [ ] **Step 2: Rodar e ver falhar.** `node tools/test_brand.cjs` → FAIL (arquivos e `brand.js` ausentes).
- [ ] **Step 3: Implementar.** `tools/fetch_assets.sh` copia os woff2 do pacote npm e baixa HDRIs CC0 de `raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/equirectangular/` (confirmar cada nome com `curl -I`; `venice_sunset_1k.hdr` já foi verificado). Se houver menos de 4 HDRIs distintos, os humores restantes reutilizam um HDRI com rotação e intensidade diferentes (declarar no `LICENSES.md`).
- [ ] **Step 4: Rodar e ver passar.** `node tools/test_brand.cjs` → TUDO OK; `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 2: Linha do tempo v2 e retemporização mecânica

**Files:**
- Modify: `hf/assets/world/timeline.js`, `director.js`, `world.js`, `hud.js`, `yard.js`, `quayside.js`, `interior.js`, `xray.js`, `people.js`, `underwater.js`, `handling.js`, `ndt.js`, `climax.js`, `tools/export_timeline.mjs`, `tools/make_overlays.py`, `tools/make_audio.py`, todos os `tools/test_*` que citam segundos
- Test: `tools/test_timeline.mjs` (reescrito para a v2)

**Interfaces:**
- Produces: `DURATION = 145`; `ACTS` (8: `chamado 0–14, chegada 14–32, cais 32–50, por-dentro 50–78, casco 78–92, simultaneidade 92–112, prova 112–132, partida 132–145`); `BEATS`/`beat(id)`/`beatsAt(t)`/`SERVICES` como hoje; `rel(id, dt = 0): number` (= `beat(id).t0 + dt`); `CHAPTERS = [{ t0, t1, n, label }]` (7, de `01 — Chegada` a `07 — Partida`, sem capítulo no Ato 1 nem na cartela); `TRANSITIONS = [{ id, kind: 'mare' | 'eclipse', t0, t1, cut }]`; `CUTS = TRANSITIONS.map(x => x.cut)`.
- Beats `id: t0–t1`: `sonar 0–3`, `under-open 3–10`, `surface 10–14`, `dock 14–22`, `boom 22–32`, `s3.1 32–36.5`, `s3.2 36.5–40`, `s3.4 40–44`, `s3.3 44–50`, `section 50–53`, `s1.1 53–56`, `s1.2 56–60`, `s1.3 60–63`, `s1.4 63–66`, `s6.1 66–69`, `s6.2 69–72`, `s6.3 72–75`, `s6.4 75–78`, `s2.3 78–81`, `s2.1 81–84`, `s2.4 84–87`, `s2.2 87–92`, `s4.1 92–95`, `s4.2 95–98`, `s4.3 98–101`, `s4.4 101–104`, `climax 104–112`, `tide 112–113`, `s5.1 113–118`, `s5.2 118–121`, `s5.3 121–124.5`, `s5.4 124.5–128.5`, `dossier 128.5–132`, `undock 132–135`, `depart 135–140.6`, `sign 140.6–145`.
- Transições: Maré `112–113.3` corte `112.55`; Eclipse `121–121.5` corte `121.25`; Eclipse `124.5–125` corte `124.75`.

- [ ] **Step 1: Teste.** Reescrever `test_timeline.mjs`: 145 s; 8 atos nos tempos acima; 24 serviços uma vez cada, com `t0` igual à tabela de cobertura do spec §7 e título; beats contíguos de 0 a 145; cada beat dentro do seu ato; textos ≤ 7 palavras e uma palavra-chave `*…*` por frase; frases do spec §7 exatas; `rel('s5.1', 1) === 114`; `CHAPTERS.length === 7` e rótulos exatos; `TRANSITIONS` com os três cortes acima, cada `cut` dentro de `[t0, t1]`.
- [ ] **Step 2: Rodar e ver falhar.** `node tools/test_timeline.mjs` → FAIL (duração 135).
- [ ] **Step 3: Implementar `timeline.js`** com os beats, `rel`, `CHAPTERS` e `TRANSITIONS`.
- [ ] **Step 4: Retemporizar o resto (mecânico, módulo a módulo).** Trocar todo segundo literal de roteiro em `director.js` e nos módulos por `rel(id, dt)` ou por `beat(id)`; manter o conteúdo antigo nos novos tempos (cena nova ainda não existe: `dock` usa a chegada antiga, `boom`, `section`, `dossier`, `undock` ficam com o que houver). Converter os tempos dos testes (`test_quayside`, `test_xray*`, `test_ndt`, `test_underwater`, `test_climax`, `test_people`, `test_interior`, `test_director`, `test_simops`, `test_camera_paths`, `test_hud_reserved`) para `rel`. Na `make_overlays.py`, mapear `open`, frases, pilares e cartela aos novos beats (cartela em `140.6`, duração `4.4`) e **desligar** `cut108` e `seals` (voltam refeitos nas Tasks 18 e 19; registrar o ruling). No `make_audio.py`, ler a duração de `timeline.json` e expressar as seções da música por id de ato, não por segundo.
- [ ] **Step 5: Rodar e ver passar.** `node tools/test_timeline.mjs` e `npm test` → verdes. Rodar `node tools/export_timeline.mjs && python3 tools/make_overlays.py` sem erro.
- [ ] **Step 6: Commit e push.**

### Task 3: Portão de integridade 3D

**Files:**
- Create: `hf/assets/world/integrity.js`, `tools/test_integrity.cjs`, `tools/integrity_views.cjs`, `tools/test_integrity_views.cjs`, `tools/integrity-exceptions.json`

**Interfaces:**
- Produces: `openEdges(mesh, tol = 1e-4): number` (arestas usadas por um só triângulo depois de soldar vértices); convenção `mesh.userData.solid = true` (deve ser fechada) e `mesh.userData.open = true` (isenta: planos, decalques, água); `checkTextures(root): string[]`; `overlaps(items: { name: string, box: THREE.Box3 }[], pairs: [string, string][]): string[]`.
- `integrity_views.cjs <saida> [--selftest]`: renderiza 40 vistas por ato com recorte por visão ligado e desligado e com todos os materiais em dupla face; imprime diferenças de pixels e sai com código 1 acima do limite.

- [ ] **Step 1: Teste (sintético).** `test_integrity.cjs` afirma: caixa fechada → `openEdges === 0`; caixa de 5 faces → `> 0`; material com `map` de imagem 0×0 → `checkTextures` retorna o nome; duas caixas sobrepostas em `pairs` → relatadas, separadas → vazio. `test_integrity_views.cjs` roda `integrity_views.cjs --selftest` (cena com uma malha de esfera de contorno errada, que some, e uma caixa aberta) e exige código 1 com as duas descobertas.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL (módulos ausentes).
- [ ] **Step 3: Implementar** `integrity.js` e `integrity_views.cjs`. Em `test_integrity.cjs`, a parte de mundo monta o mundo em tempos de amostra e compara as malhas `solid` com abertas contra `integrity-exceptions.json`: falha se surgir ofensora nova **ou** se uma exceção já passar (a lista só encolhe). Gerar a lista inicial com o mundo atual.
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 4: Kit de realismo e pós-processamento

**Files:**
- Create: `hf/assets/world/materials.js`, `decals.js`, `parts.js`, `tools/test_parts.cjs`, `tools/test_post.cjs`
- Modify: `hf/assets/world/main.js`, `world.js`, `tools/render_world.cjs`

**Interfaces:**
- Produces: `materials.js › lib(tex): { paint(hex), galv(), inox(), rubber(), hdpe(hex), glass(), concrete(), canvas(hex) }` (cada uma devolve material PBR com variação de rugosidade e desgaste de borda); `decals.js › decal({ text, font = '800', w, h, bg, fg, icon }): THREE.CanvasTexture` e `pictogram(name, ctx, size)`; `parts.js › roundedBox(w, h, d, r, mat): Mesh` (fechado), `bolts(n, r, ringR, mat): InstancedMesh`, `flange(r, thick, boltN, mat): Group`, `catenary(a, b, sag, r, mat, segs = 48): Mesh & { setSag(s) }`, `hoseAlong(points, r, mat): Mesh`.
- `stateAt(t).light = { dawn, day, golden, dusk }` (pesos 0–1 somando 1; o mundo mistura HDRI e sol por eles) e `cam.focus` (distância de foco em m, usada pelo desfoque de profundidade).

- [ ] **Step 1: Testes.** `test_parts.cjs`: `roundedBox` com `openEdges === 0` e caixa de contorno igual a `w,h,d`; `bolts(8, …)` com `count === 8`; `catenary(a, b, 0.3, …)` com extremos exatos em `a` e `b` e flecha do ponto médio de 0,3 m ±1%; `decal` com ao menos 5% de pixels não transparentes; `lib(tex)` cria os 8 materiais. `test_post.cjs`: o mesmo quadro (`t` fixo) renderizado duas vezes em processos diferentes tem hash idêntico, em `preview`; com a oclusão ligada a imagem difere da desligada em mais de 0,5% dos pixels; `render_world` em `preview` usa escala 0,75.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** o kit. Em `main.js`: oclusão de ambiente (GTAO) também na prévia com poucas amostras, passe de desfoque de profundidade pelo `cam.focus`, mistura de HDRI por `light`; resolução do 3D da prévia em 0,75 (1440×810). `director.js` ganha `light` por ato (amanhecer no Ato 1, dia nos Atos 2 a 5, hora dourada no clímax, entardecer da Prova em diante).
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde, incluindo `test_determinism.cjs`.
- [ ] **Step 5: Commit e push.**

### Task 5: Pessoas v2 (figura articulada)

**Files:**
- Modify: `hf/assets/world/people.js`, `equipment.js › worker`
- Test: `tools/test_people.cjs`

**Interfaces:**
- Consumes: `parts.js`, `materials.js` (Task 4).
- Produces: `person({ ppe: 'weld' | 'paint' | 'inspect' | 'diver' | 'lookout' | 'crew', seed }): { group, rig, pose(name, u), height }` com `pose` em `'idle' | 'walk' | 'kneel' | 'reach' | 'carry' | 'point' | 'work'`; `people(tex)` mantém o contrato do módulo (`update(s)`, `status()`, `anchors`).

- [ ] **Step 1: Teste.** Altura entre 1,70 e 1,85 m; torso, braços e pernas de formas contínuas (sem caixa de quina viva: `openEdges === 0` e nenhuma malha do corpo é `BoxGeometry`); EPI por tipo (macacão com faixas refletivas, capacete, luvas e botas; `diver` com roupa e cilindro; `weld` com máscara); poses mudam as juntas e `walk` é periódico em `u`; **sem malha de rosto detalhada** (maior detalhe facial = nenhum); ainda passam os testes de segurança do v1 (vigia de fogo, linha de vida).
- [ ] **Step 2: Rodar e ver falhar.** `node tools/test_people.cjs` → FAIL.
- [ ] **Step 3: Implementar** (torso por revolução, membros arredondados com juntas suaves). Remover as exceções de `people` de `integrity-exceptions.json`.
- [ ] **Step 4: Rodar e ver passar; revisão visual.** `node tools/model_shot.cjs people.js peopleLineup /tmp/p.png` e olhar as 4 vistas: nada de caixa, nada de buraco. `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 6: Atracação com propulsão própria (sem rebocador)

**Files:**
- Modify: `hf/assets/world/director.js`, `world.js`, `vessels.js` (remover `tug()`), `timeline.js › MOTION_SFX` e `tools/make_audio.py` (remover sons de rebocador), `tools/test_director.mjs`, `tools/test_simops.mjs`
- Test: `tools/test_docking.mjs` (novo)

**Interfaces:**
- Produces: `stateAt(t).ship = { x, z, ry, moored, v, thrust: { bow, stern } }` (`thrust` 0–1: espuma dos azimutais e do thruster de proa); `stateAt(t).fenders = { compress }` (0–1); `stateAt(t).lines = [{ id, tension }]` (6 cabos: lançante e través de proa, dois espringues, través e lançante de popa); `DOCK = { approach: [t0, t1], contact: t, lines: [t0, t1] }` em segundos de `rel`. **Não existe** `stateAt(t).tug`.

- [ ] **Step 1: Teste `test_docking.mjs`.** `grep -riE "tug|rebocador" hf/assets/world tools/*.py tools/*.mjs` não encontra nada (fora dos próprios testes); aproximação paralela (`ry` constante igual a `BERTH.ry`), `x` decrescente sem ultrapassar `BERTH.x`; velocidade de contato (derivada de `x` por diferença finita) ≤ 0,25 m/s no instante `DOCK.contact`; `fenders.compress` 0 antes do contato, entre 0 e 1 depois; os 6 cabos com tensão 0 antes de `DOCK.lines[0]` e ≥ 0,9 em `rel('dock', 8)`; `thrust.bow > 0,3` durante o deslocamento lateral e 0 com o navio parado.
- [ ] **Step 2: Rodar e ver falhar.** `node tools/test_docking.mjs` → FAIL (rebocador presente).
- [ ] **Step 3: Implementar.** Novo `shipAt` (chegada acelerada em plano geral e velocidade natural a partir do contato; rampa de tempo do spec §6.5). `world.js`: remover rebocador, esteira e cabo de reboque; espuma dos azimutais e do thruster de proa por `ship.thrust`; defensas que comprimem; cabos de amarração com catenária (`parts.catenary`) e tensão animada.
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde (incluindo `test_camera_paths` com as chaves de câmera do `dock`).
- [ ] **Step 5: Commit e push.**

### Task 7: Barco de resposta e barreira de contenção (cerco)

**Files:**
- Create: `hf/assets/world/response.js`, `tools/test_boom.mjs`, `tools/test_response.cjs`
- Modify: `hf/assets/world/director.js`, `world.js`, `timeline.js`

**Interfaces:**
- Produces: `responseBoat(tex): Group` (cerca de 18 m, carretel de barreira na popa, marca OceanPact no costado); `boomModel(): { group, set(deploy, recover, pts) }` (flutuadores amarelos instanciados, saia, cabo de tensão, conectores); módulo `response(tex, opts): { group, update(s), status(), anchors }`.
- `stateAt(t).boat = { x, z, ry, active, speed, reel }` e `stateAt(t).boom = { deploy, recover }` (0–1); `BOOM = { pointsAt(deploy): [x, z][] }` (arco de 180° da proa à popa, fechado no cais nos dois extremos).

- [ ] **Step 1: Teste `test_boom.mjs`.** Todos os pontos do arco a mais de 1,5 m do casco (colisor do Parcel) e na água; extremos a ≤ 0,5 m da borda do cais, um perto da proa e outro perto da popa; `deploy` monotônico de 0 a 1 em `beat('boom')`, igual a 1 até `rel('undock', 0)`, e `recover` leva a barreira a 0 até `rel('undock', 3)`; a caixa do barco em toda pose não cruza o colisor do navio; o barco fica a ≤ 25 m da ponta da barreira durante o lançamento; rampa de velocidade (ponta ≤ 2,5 m/s no primeiro segundo e máximo ≥ 3× esse valor); contínuo a 60 fps.
- [ ] **Step 2: Teste `test_response.cjs`.** ≥ 40 flutuadores; saia abaixo da linha d'água; `status().floatY` varia no tempo e `|Δ| ≤ 0,4 m`; barco fechado (`openEdges === 0`).
- [ ] **Step 3: Rodar e ver falhar.** → FAIL.
- [ ] **Step 4: Implementar** o barco, a barreira, os estados do diretor (lançamento no `boom`, com a elipse do spec §6.5) e as chaves de câmera do `boom` (primeiros flutuadores em velocidade natural, zenital com o arco, nível da água).
- [ ] **Step 5: Rodar e ver passar; revisão visual** (`model_shot`: barco e trecho de barreira). `npm test` verde.
- [ ] **Step 6: Commit e push.**

### Task 8: Cais remodelado e as 10 lixeiras da CONAMA 275

**Files:**
- Create: `hf/assets/world/bins.js`, `tools/test_bins.cjs`
- Modify: `hf/assets/world/quayside.js`, `equipment.js › truck`, `tools/test_quayside.cjs`

**Interfaces:**
- Produces: `WASTE`: 10 entradas `{ id, label }` nesta ordem: `papel/PAPEL` (azul), `plastico/PLÁSTICO` (vermelho), `vidro/VIDRO` (verde), `metal/METAL` (amarelo), `madeira/MADEIRA` (preto), `perigoso/PERIGOSO` (laranja), `saude/SAÚDE` (branco), `radioativo/RADIOATIVO` (roxo), `organico/ORGÂNICO` (marrom), `naoreciclavel/NÃO RECICLÁVEL` (cinza); `wasteBins(tex): { group, update(s), status(), anchors }` com `status().bins[i] = { id, x, w, lid, ink }`.

- [ ] **Step 1: Teste `test_bins.cjs`.** 10 contentores na ordem e com os rótulos exatos; matiz e luminosidade de cada um na família da sua cor; folga entre vizinhos ≥ 25% da largura e nenhuma caixa de contorno se sobrepõe; cada decalque da frente com `ink > 0` (pictograma e rótulo desenhados); `lid` anima de 0 a 1 e volta a 0 em uma só lixeira entre `rel('s3.3', 1.5)` e `rel('s3.3', 4)`; peças fechadas (`openEdges === 0`).
- [ ] **Step 2: `test_quayside.cjs` (atualizado).** Fluxos e conexões nos tempos de `rel('s3.1')`, `rel('s3.2')`, `rel('s3.4')`, `rel('s3.3')`; bandeja de contenção só com o diesel; medidor gira; os quatro checks da energia acendem um a um e as chaminés param (`smoke` falso) no `s3.4`; mangote de diesel solto ao fim. Caminhão, mangote, hidrômetro e quadro de terra feitos com `parts.js` (sem caixas de quina viva).
- [ ] **Step 3: Rodar e ver falhar.** → FAIL.
- [ ] **Step 4: Implementar** `bins.js` (HDPE de 240 L, duas rodas, tampa com dobradiça, base de concreto e placa "Coleta seletiva") e a remodelagem do `quayside.js`. Remover as exceções desses modelos de `integrity-exceptions.json`.
- [ ] **Step 5: Rodar e ver passar; revisão visual** (`model_shot` de `bins.js` e do caminhão em 4 vistas). `npm test` verde.
- [ ] **Step 6: Commit e push.**

### Task 9: Corte de seção e interior em corte

**Files:**
- Modify: `hf/assets/world/xray.js`, `interior.js`, `world.js`, `director.js`, `tools/test_xray.mjs`, `tools/test_xray_world.cjs`, `tools/test_interior.cjs`

**Interfaces:**
- Produces: `stateAt(t).hullCut` e `sweepX` varrem **da proa para a popa** durante `beat('section')`; `X.dim ≤ 0,25` (cais, céu e água continuam visíveis); `interior(tex).rooms = ['engine', 'switchgear', 'tanks', 'hvac', 'deckshop']` com `status().rooms[id].box` (Box3 no mundo).

- [ ] **Step 1: Teste.** Sentido da varredura proa→popa (`sweepX` decrescente no eixo do navio de +44 para −49); `dim ≤ 0,25` em todo `t`; o céu nunca é trocado por fundo escuro (sem `scene.background` escuro fora do mergulho); as 5 salas existem e cada caixa fica **dentro** do colisor do casco com folga de 0,3 m; nenhum objeto interno fora do casco.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** o plano ciano que dissolve a meia-casca em linhas e revela as salas contínuas dentro do volume do casco; retirar o escurecimento do raio-X da v1 de `world.js`. Chaves de câmera do `section`.
- [ ] **Step 4: Rodar e ver passar; revisão visual** (vista do corte em 4 ângulos). `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 9b: Portão "nada do nada" e processos graduais já feitos (atracação, cerco, Ato 3)

**Files:**
- Modify: `hf/assets/world/figure.js`, `people.js`, `yard.js` e `world.js` (cabos e cabeços), `response.js`, `quayside.js`, `bins.js`, `director.js` e os demais módulos que criam equipamento móvel (só para marcar `userData.prop`)
- Create: `tools/gradual_scan.cjs`, `tools/test_gradual.cjs`, `tools/gradual-exceptions.json`

**Interfaces:**
- Consumes: `person(...)` (Task 5); `CAM_CUTS` e `stateAt` (diretor); módulos das Tasks 6–8.
- Produces: todo grupo de `person()` com `userData.actor = '<id>'`; equipamento móvel com `userData.prop = '<id>'` e `userData.vmax` (m/s); `gradual_scan.cjs <t0> <t1> [fps=30]` imprime JSON por quadro `{ t, cut, objs: { id: { vis, inFrame, pos, scale } } }`; `tools/gradual-exceptions.json` = `[{ id, kind: 'pop' | 'salto' | 'escala', t0, t1, owner: 'Task N' }]`.

- [ ] **Step 1: Teste `test_gradual.cjs`.**
  - O teste roda o filme inteiro a 30 fps. Em cada quadro sem corte de câmera e com o objeto dentro do quadro (caixa projetada > 0,05% da tela), nenhuma pessoa ou equipamento:
    - troca `visible` efetivo entre quadros;
    - anda mais que `vmax·dt` (pessoa 3 m/s);
    - muda de escala.
  - Toda pessoa criada por `person()` tem `actor`, e todo equipamento que muda de posição tem `prop`.
  - A lista de exceções só tem entradas de tasks posteriores (≥ 10), e cada uma ainda ocorre. Exceção resolvida e esquecida na lista também falha.
- [ ] **Step 2: Rodar e ver falhar** (marcações ausentes; violações atuais).
- [ ] **Step 3: Implementar** as marcações e corrigir as violações dos processos das Tasks 5–9, conforme a tabela do spec §9.6:
  - **Atracação:** amarradores caminham até os cabeços; a alça passa pela mão.
  - **Cerco:** o tripulante leva a ponta da barreira; os flutuadores pousam um a um.
  - **3.1:** o caminhão chega e o motorista conecta o mangote e abre a válvula antes da linha âmbar.
  - **3.2:** o engate é apertado e a válvula abre antes do ponteiro girar.
  - **3.4:** os cabos são puxados e encaixados antes dos checks.
  - **3.3:** o tripulante desce o portaló com o saco e volta.

  As violações em módulos que as Tasks 10–16 refazem vão para `gradual-exceptions.json`, cada uma com a sua dona.
- [ ] **Step 4: Rodar e ver passar; revisão visual.** Folha de contato a 6 quadros por segundo de cada processo das Tasks 6–8, olhando chegada, preparação, execução e saída. `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 10: Motor auxiliar explodível e quadro elétrico (1.2, 1.3)

**Files:**
- Modify: `hf/assets/world/interior.js`, `equipment.js`, `director.js`, `tools/test_interior.cjs`

**Interfaces:**
- Produces: `auxGenerator(tex): { group, setExplode(u), setRun(u), parts: string[] }` com peças nomeadas `bloco`, `cabecote-1..6`, `tampa-valvulas-1..6`, `turbo`, `coletor`, `alternador`, `base`, `filtro-oleo`, `filtro-combustivel`, `tubulacao`; `switchboard(tex): { group, setDoor(u), setThermal(u), setLock(u) }`; `status()` do módulo: `explode`, `run`, `door`, `thermal`, `lock`.

- **Processos graduais (spec §9.6):** a linha da tabela de cada processo desta task vira asserção no Step 1. Pessoas e equipamentos entram e saem andando ou rodando, e o material só cresce perto da ferramenta ativa. A task zera as suas entradas em `tools/gradual-exceptions.json`.

- [ ] **Step 1: Teste.** Todas as peças nomeadas existem; com `setExplode(1)` cada peça se desloca ≥ 0,2 m da posição montada e, com `setExplode(0)`, volta à posição inicial (erro < 1e-6); `status().explode` é 0 antes de `rel('s1.2', 0.5)`, chega a 1 por volta do meio e volta a 0 em `rel('s1.2', 3.2)`; `run > 0` depois disso (vibração de marcha lenta); quadro: portas abrem 0→1,6 rad, `thermal` varre os disjuntores de 0 a 1, `lock` (cadeado e etiqueta LOTO) acende depois da varredura; sem arestas abertas.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** com `parts.js` e `materials.js` (isolamento do coletor, aletas, parafusos instanciados) e a paleta térmica da varredura; chaves de câmera de `s1.2` e `s1.3`.
- [ ] **Step 4: Rodar e ver passar; revisão visual** (`model_shot` do gerador montado e explodido, e do quadro). `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 11: Hidráulica, incêndio, tanque, ventilação e automação (1.4, 6.1–6.4)

**Files:**
- Modify: `hf/assets/world/interior.js`, `director.js`, `tools/test_interior.cjs`

**Interfaces:**
- Produces: `hydraulicUnit`, `fireMain`, `confinedTank`, `hvacUnit`, `automationConsole`, cada um `(tex) → { group, … , status() }`. `status()` de cada: hidráulica `boltsDone` (inteiro) e `pressure`; incêndio `pressure`, `mist`, `detector`; tanque `checks` (0–4); ventilação `filterOut` (0–1); automação `sensorsLit`.

- **Processos graduais (spec §9.6):** a linha da tabela de cada processo desta task vira asserção no Step 1. Pessoas e equipamentos entram e saem andando ou rodando, e o material só cresce perto da ferramenta ativa. A task zera as suas entradas em `tools/gradual-exceptions.json`.

- [ ] **Step 1: Teste.** Hidráulica: flange de 8 parafusos recebe torque na ordem cruzada `[0, 4, 2, 6, 1, 5, 3, 7]` (`boltsDone` cresce nessa ordem em `beat('s1.4')`) e `pressure` sobe; incêndio: `pressure` 0→1, `mist` liga em `rel('s6.1', 2)`, hidrante, mangueira, aspersor, detector e extintores existem; tanque: reforços, boca de visita, vigia presente e `checks` vai de 0 a 4 em ordem, EPI do técnico e linha de vida; ventilação: `filterOut` 0→1→0 e ventilador gira; automação: ≥ 8 sensores com `sensorsLit` crescente e console com tela; todas as peças fechadas.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** com flanges e parafusos de `parts.js` e as chaves de câmera de `s1.4`, `s6.1`–`s6.4`.
- [ ] **Step 4: Rodar e ver passar; revisão visual** (4 vistas de cada unidade). `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 12: Trabalho a quente, costado e convés (1.1, 2.3, 2.1, 2.4)

**Files:**
- Modify: `hf/assets/world/handling.js`, `people.js`, `fx.js`, `director.js`, `tools/test_people.cjs`, `tools/test_coat.mjs`

**Interfaces:**
- Consumes: `person(...)` (Task 5).
- Produces: `status()` com `weld.arc`, `weld.lookout`, `weld.blanket`, `weld.extinguisher`, `weld.ptTag` (1.1); `coat.treat`, `coat.paint`, `dust` (2.3); `platform.lifeline`, `mist` (2.1); `plate.replaced`, `grinder`, `nonslip` (2.4).

- **Processos graduais (spec §9.6):** a linha da tabela de cada processo desta task vira asserção no Step 1. Pessoas e equipamentos entram e saem andando ou rodando, e o material só cresce perto da ferramenta ativa. A task zera as suas entradas em `tools/gradual-exceptions.json`.

- **Pintura do costado (spec §9.6, em detalhe):**
  - **Chegada e preparação.** A plataforma chega pelo cais (`mewp.drive` 0→1) e baixa as sapatas (`mewp.outriggers`). O pintor entra no cesto no chão e prende o talabarte (`lanyard.clipped` antes de `raise > 0`). A bomba *airless* fica no cais, com a mangueira até a pistola.
  - **Cobertura.** Cada camada tem um campo de cobertura no tempo (textura com o instante em que o bico passou por cada ponto do painel), na ordem ferrugem → metal jateado → primer → tinta.
  - **Passadas.** A trajetória do bico faz golpes horizontais de cerca de 1,2 m, de cima para baixo, com 50% de sobreposição, e a névoa corta na virada. A primeira demão é translúcida (opacidade ≈ 0,6) e a sobreposição fica opaca. O brilho úmido cai em cerca de 1,5 s.
  - **Saída.** O cesto desce e recua no fim do 2.1.
  - **Teste `test_coat.mjs`:**
    - entre quadros consecutivos, a área nova de cada camada fica a ≤ 0,8 m do `nozzleHit` daquele quadro;
    - a cobertura dentro do quadro nunca cresce com o bico desligado;
    - a ordem das camadas é respeitada em todo ponto;
    - nada é pintado abaixo da linha d'água;
    - o talabarte está preso antes da subida;
    - a plataforma chega e sai rodando, sem *pop*;
    - o brilho úmido de um ponto decresce com o tempo desde a sua passada.
  - **Revisão visual.** Folha de contato a 6 quadros por segundo de 2.3 e 2.1.
- **Solda (1.1) e chapa (2.4):** o cordão cresce só atrás do arco e esfria de laranja a cinza. O corte avança pelo contorno. O antiderrapante entra com rolo, com o mesmo campo de cobertura no tempo.

- [ ] **Step 1: Teste.** 1.1: arco só com vigia, manta, extintor e etiqueta de permissão presentes (nunca solda sem os quatro); 2.3: frentes `treat` e `paint` monotônicas, `dust` > 0 e `paint` só acima da linha d'água; 2.1: plataforma com linha de vida presa e `mist` > 0 durante o beat; 2.4: `plate.replaced` 0→1 e só depois `grinder` com faíscas; `nonslip` aparece ao fim.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** (faíscas e névoa em `fx.js`; plataforma elevatória refeita com `parts.js`); chaves de câmera dos quatro beats.
- [ ] **Step 4: Rodar e ver passar; revisão visual.** `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 13: Subaquático e travessia da superfície (abertura e 2.2)

**Files:**
- Create: `hf/assets/world/crossing.js`, `tools/test_crossing.cjs`
- Modify: `hf/assets/world/underwater.js`, `world.js`, `main.js`, `director.js`, `tools/test_underwater.cjs`

**Interfaces:**
- Produces: `stateAt(t).crossing = { k, dir, drops }` (`k` 0–1 progresso, `dir` +1 sobe e −1 desce, `drops` 0–1 gotas na lente); `stateAt(t).wet` passa a ser **contínuo** (a troca de uma vez da v1 sai); passe `crossing(renderer, ...)` de pós-processamento com menisco e refração; `status().skirtVisible`, `status().alphaFlag` no módulo subaquático.

- **Processos graduais (spec §9.6):** a linha da tabela de cada processo desta task vira asserção no Step 1. Pessoas e equipamentos entram e saem andando ou rodando, e o material só cresce perto da ferramenta ativa. A task zera as suas entradas em `tools/gradual-exceptions.json`.

- [ ] **Step 1: Testes.** `wet` contínuo: `max |Δwet| ≤ 0,08` por quadro a 60 fps em `[0, 145]`; a travessia de `beat('surface')` com `y` da câmera crescente e velocidade contínua (sem corte); `drops(rel('surface', 1.2 + fim)) ≤ 0,05` um segundo e pouco depois de a lente sair d'água; o quadro do menisco difere do mesmo quadro sem o passe (faixa de refração presente); ROV com ≥ 2 faróis, hélice, leme, thrusters e tomadas de mar parados no `s2.2`; mergulhador com umbilical ligado ao barco de apoio e `alphaFlag` verdadeiro durante `s2.2`; `skirtVisible` verdadeiro em `s2.2`; `test_determinism.cjs` com o passe ligado dá hash igual.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** o passe de travessia (menisco, refração, gotas com semente) e remodelar ROV e mergulhador; a travessia do `s2.2` em sentido inverso ao da abertura.
- [ ] **Step 4: Rodar e ver passar; revisão visual** (quadros da travessia a cada 0,25 s). `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 14: Movimentação (4.1–4.4) e clímax sem explosão

**Files:**
- Modify: `hf/assets/world/equipment.js` (reachStacker, forkliftTruck, containerModule, sparesPallet, plataforma elevatória), `climax.js`, `director.js`, `tools/test_climax.cjs`, `tools/test_simops.mjs`, `tools/test_camera_paths.mjs`

**Interfaces:**
- Produces: `RINGS = [{ t, code, anchor }]` (um anel de sonar por serviço ativo do clímax, em ordem, dentro de `beat('climax')`; `RINGS.length === CLIMAX_CODES.length`); `stateAt(t).window = { draw, slots }` (barra da janela de atracação: `draw` 0→1, `slots` com os códigos já encaixados); `export_timeline.mjs` grava `timeline.json › climax = { rings, window }` para os painéis da Task 18.

- **Processos graduais (spec §9.6):** a linha da tabela de cada processo desta task vira asserção no Step 1. Pessoas e equipamentos entram e saem andando ou rodando, e o material só cresce perto da ferramenta ativa. A task zera as suas entradas em `tools/gradual-exceptions.json`.

- [ ] **Step 1: Teste.** Reach stacker com lança que estende e garfo de contêiner; empilhadeira com garfos que sobem (0 a 1,85 m); contêineres e módulos empilhados sem sobreposição de caixas (exceto pares declarados de empilhamento); `RINGS` em ordem e dentro do clímax; `window.draw` monotônico 0→1; `light.golden > 0,8` no meio do clímax; câmera do clímax **sobe e se afasta** (altitude e distância crescentes) sem atravessar colisor; `SIMOPS_FORBIDDEN` respeitado.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** os equipamentos refeitos (`parts.js`, `materials.js`) e o clímax como recuo em hora dourada.
- [ ] **Step 4: Rodar e ver passar; revisão visual** (4 vistas de cada equipamento). `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 15: Ensaios, teste de carga, calibração e salvatagem (5.1–5.4)

**Files:**
- Modify: `hf/assets/world/ndt.js`, `director.js`, `tools/test_ndt.cjs`

**Interfaces:**
- Produces: `inspectAt(t)` com `method` (índice 0–3: VT, LP, PM, UT), `lp.stage` (0 spray vermelho, 1 revelador branco, 2 indicação), `pm.conv`, `ut.probe`, `ut.echo`; `load.fill`, `load.curve`, `load.hold`; `lab.door`, `gauge.needle`, `gauge.ref`, `calib.points` (0–5); `davit.phase` (0–3: inspeção, arriamento, liberação, recolhimento) e `davit.steps` (4 valores 0–1), `lifeboat.lowered` (0–1), `release` (evento).

- **Processos graduais (spec §9.6):** a linha da tabela de cada processo desta task vira asserção no Step 1. Pessoas e equipamentos entram e saem andando ou rodando, e o material só cresce perto da ferramenta ativa. A task zera as suas entradas em `tools/gradual-exceptions.json`.

- [ ] **Step 1: Teste.** Métodos em ordem em `beat('s5.1')` (VT, LP, PM, UT em janelas consecutivas) e cada indicação aparece no instante do resultado; `lp.stage` passa 0→1→2; bolsas d'água enchem e `load.curve` chega à linha de prova com área isolada acesa; laboratório-contêiner com porta que abre, `gauge.needle` converge para `ref` e `calib.points` chega a 5 sobre a reta (tolerância 0,02); salvatagem: fases em ordem, a baleeira desce até a linha d'água e volta (`lowered` 0→1→0), `release` cai dentro da fase 2, balsa em casulo visível; **nenhum número** em nenhum painel.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** (cordão de solda com ondulação, spray e revelador, yoke e partículas, cabeçote de ultrassom, bolsas com cintas e manilhas, laboratório, turco e baleeira detalhados); chaves de câmera de `s5.1` a `s5.4`.
- [ ] **Step 4: Rodar e ver passar; revisão visual.** `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 16: Partida (desatracação própria) e cena do dossiê

**Files:**
- Modify: `hf/assets/world/director.js`, `world.js`, `response.js`
- Test: `tools/test_undock.mjs` (novo)

**Interfaces:**
- Consumes: `boom`, `boat`, `lines` (Tasks 6 e 7).
- Produces: `UNDOCK = { recover: [t0, t1], start: t, release: [t0, t1], leave: [t0, t1] }`; `stateAt(t).smokePuff` (0–1 no instante da partida do motor).

- **Processos graduais (spec §9.6):** a linha da tabela de cada processo desta task vira asserção no Step 1. Pessoas e equipamentos entram e saem andando ou rodando, e o material só cresce perto da ferramenta ativa. A task zera as suas entradas em `tools/gradual-exceptions.json`.

- [ ] **Step 1: Teste.** Recolhimento da barreira (`recover`) termina **antes** de qualquer cabo soltar; só depois `lines[*].tension` vai de 1 a 0; `smokePuff` máximo dentro de ±0,5 s de `rel('depart', 0)` e a fumaça das chaminés volta; `thrust.bow > 0` durante o afastamento lateral e `x` monotônico para longe do cais; o navio nunca cruza o colisor do cais nem o barco cruza o navio; velocidade contínua; navio fora do enquadramento do berço a 100 m ou mais ao fim de `depart`; `dossier`: navio atracado ao entardecer (`light.dusk > 0,6`) com câmera em deriva lenta e `cam.focus` definido.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** o recolhimento pelo barco (carretel), os cabos subindo a bordo, a partida do motor e a saída sozinho, e a cena de fundo do dossiê.
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 17: Motion I (cartões, anéis de sonar, capítulos)

**Files:**
- Create: `tools/motion_common.py`, `tools/motion_cards.py`, `tools/test_cards_reserved.mjs`
- Modify: `tools/make_overlays.py` (orquestra), `tools/export_screen_tracks.mjs`, `hf/assets/world/hud.js` (a camada 3D deixa de desenhar etiquetas), `hf/assets/world/main.js`, `tools/test_overlays.py`, `tools/test_hud_reserved.mjs` (apagar, substituído)

**Interfaces:**
- Produces: `tracks.json › cards[code] = [{ t, o, box, dot }]` (como as etiquetas da v1) e `tracks.json › rings = [{ t, x, y, code }]` (projeção das `RINGS` e dos eventos de destaque); composições `cards`, `sonar`, `chapters`; `motion_common.py` com fontes, helpers de GSAP e `ev(t, kind, id)` para `motionEvents`.

- [ ] **Step 1: Teste (`test_overlays.py` e `test_cards_reserved.mjs`).** Um cartão para cada um dos 24 códigos, com chip igual ao código, título e condição iguais aos do beat; CSS do título `34px`/600 e da condição `22px`/400; caixa de ~520×150 (±10%); entrada `rotateY` −28°→−8°, x +80 px, desfoque 8 px, 0,6 s `power3.out`; o anterior recua em profundidade quando o próximo chega; cartões nunca cruzam as áreas reservadas das frases (`reserved`); anel de sonar com traço `rgba(143,195,71,0.6)` de 2 px, raio 0→R `power2.out`, opacidade 0→0,75 em 0,6 s `sine.inOut` e depois 0 em 1,5 s `power1.in`; 7 marcadores de capítulo com rótulos de `CHAPTERS`, Montserrat 600 de 18 px e linha de progresso que cresce no ato; `hyperframes validate` sem avisos de contraste.
- [ ] **Step 2: Rodar e ver falhar.** `python3 tools/test_overlays.py` → FAIL.
- [ ] **Step 3: Implementar** o módulo de cartões, anéis e capítulos e dividir o `make_overlays.py` (as composições antigas migram para `motion_*.py` nas Tasks 18 e 19). Cada elemento registra `motionEvents` para o áudio.
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde; `node tools/export_screen_tracks.mjs` e `python3 tools/make_overlays.py` sem erro.
- [ ] **Step 5: Commit e push.**

### Task 18: Motion II (Maré, Eclipse, painéis vivos, frases, dossiê)

**Files:**
- Create: `tools/motion_transitions.py`, `tools/motion_panels.py`, `tools/test_transitions.cjs`
- Modify: `tools/make_overlays.py`, `tools/test_overlays.py`, `hf/compositions/*` (geradas)

**Interfaces:**
- Consumes: `TRANSITIONS`, `CHAPTERS`, `tracks.json` (Task 17).
- Produces: composições `tide`, `eclipse`, `panels`, `phrases`, `open`, `dossier`, `pillars`; `motionEvents` de tipos `tide`, `eclipse`, `card`, `sonar`.

- [ ] **Step 1: Teste.** `test_transitions.cjs` abre a composição com a linha do tempo no instante `cut` de cada transição e confere por captura que a cobertura é **≥ 99%** dos pixels (Maré e Eclipse fecham a tela no corte) e que 0,4 s antes e depois a cobertura é parcial. `test_overlays.py`: 6 frases do spec §7 (palavra-chave lima `#c6f25a`, peso 800, `text-shadow 0 0 22px rgba(198,242,90,0.45)`, entrada de 0,45 s com 0,06 s de intervalo); abertura com anel de sonar em `0–3 s`; 7 painéis (detector com 4 checks, A-scan com portão, curva da célula de carga, gráfico instrumento × padrão, manifesto, passos da salvatagem, barra da janela de atracação) **sem nenhum dígito** no texto; dossiê com 6 cartões de evidência (relatório, certificado, laudo de END, calibração, registro fotográfico, aceite) em perspectiva com carimbo de check e pasta final; pilares palavra a palavra.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar** (Maré com as 9 ondas do símbolo em camadas com paralaxe; Eclipse com dois semicírculos em gradiente petróleo, ~0,5 s) e religar `cut108`/`seals` refeitos.
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 19: Cartela final (especificação do cliente)

**Files:**
- Create: `tools/motion_endcard.py`, `tools/make_pieces.py`, `hf/assets/brand/pieces/*.png`, `hf/assets/brand/pieces.json`, `tools/test_endcard.py`
- Modify: `tools/make_overlays.py`, `hf/compositions/endcard.html` (gerada)

**Interfaces:**
- Produces: `pieces.json = [{ id, file, x, y, w, h }]` (9 peças do símbolo, no sistema de coordenadas do logo original) mais `name.png` e `log.png`; composição `endcard` com início em `140.6` e duração `4.4`.

- [ ] **Step 1: Teste `test_endcard.py`** com os valores do spec §10 (item por item): 9 peças cujas caixas ficam dentro do símbolo e cuja união cobre ≥ 99,5% dos pixels opacos; fundo com gradiente `rgba(4,52,70,0.55)` 0% → `rgba(2,30,42,0.88)` 60% → `rgba(1,16,22,0.97)` 100% e opacidade 0→1 em 0,8 s `power2.inOut`; 4 camadas de mar de 3840 px com `yb/A/k/φ/opacidade/gradiente` da tabela, pontos a cada 24 px fechando em y = 1200, contorno igual à fórmula (o teste a calcula de forma independente em 5 pontos), crista `rgba(160,240,250,0.55)` de 2 px; subida y +420→0 em 1,1 s `power3.out` a partir de 0,05 s; deslizes −760, −1080, −1450 e −1900 px lineares em 4,4 s; assentamento de 60 px em 2,0 s `sine.inOut` aos 2,4 s; 3 anéis em (960, 420) aos 0,45 s, 0,80 s e 1,15 s, raio 0→760 em 2,1 s `power2.out`; peças com intervalo 0,08 s a partir de 0,9 s, 1,0 s `back.out(1.6)`, `x ±(120 + 18 i)`, rotação ±24°, escala 0,7, desfoque 8 px; clarão de 900 px aos 2,05 s (entrada 0,75 s) e saída aos 2,8 s (0,9 s `power2.in`); nome revelado por máscara aos 2,45 s (0,7 s `power3.inOut`); selo LOG aos 3,05 s (0,45 s `back.out(3)`); linha 300×3 px `#8fc347→#3fd0e0` em y = 640 aos 3,15 s (0,6 s `power2.inOut`); lema "Seu parceiro estratégico para operações offshore" em y = 672, Montserrat 600 de 40 px, palavra a palavra aos 3,25 s, "estratégico" em `#c6f25a`/800 aos 3,55 s com `back.out(3)`; tudo parado até 4,4 s; fundo da cena de partida visível por baixo.
- [ ] **Step 2: Rodar e ver falhar.** `python3 tools/test_endcard.py` → FAIL.
- [ ] **Step 3: Implementar** `make_pieces.py` (componentes conexos do alfa do símbolo) e `motion_endcard.py`.
- [ ] **Step 4: Rodar e ver passar; revisão visual** (quadros aos 1,0 s, 2,2 s, 3,0 s e 4,3 s da cartela). `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 20: Áudio v2

**Files:**
- Modify: `tools/make_audio.py`, `hf/assets/world/timeline.js` (`SFX_KINDS`, `MOTION_SFX`, `audioEvents`), `tools/test_audio.py`

**Interfaces:**
- Produces: novos `SFX_KINDS`: `thruster`, `mooring`, `boom_reel`, `sonar`, `card`, `tide`, `eclipse`, `engine_start`; música em 8 atos e 145 s; eventos da cartela em `140.6 + {−0,2: impacto grave e acorde D3 A3 D4 F#4 A4; 2,25: brilho (D5, D6, A6, D7); 2,85: clique do LOG; 3,45: clique da palavra-chave}` com o mar subindo na entrada.

- [ ] **Step 1: Teste.** Trilha com 145 s; cada `motionEvent` (inclui `card`, `sonar`, `tide`, `eclipse`) tem SFX; cada novo tipo gera áudio não silencioso (RMS > limiar); eventos da cartela dentro de ±1/60 s dos tempos acima; evento `thruster` acompanha `ship.thrust`; `boom_reel` acompanha `boat.reel`; ducking e respiros antes das batidas-chave mantidos (razão ≥ 1,6× do `check_render.py`); nenhum som de rebocador.
- [ ] **Step 2: Rodar e ver falhar.** `python3 tools/test_audio.py` → FAIL.
- [ ] **Step 3: Implementar** os SFX e a retemporização da música (acordes e níveis por ato, clímax mais forte, cartela com a cadência da especificação).
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde.
- [ ] **Step 5: Commit e push.**

### Task 21: Prévia v2 (30 fps) e conferência

**Files:**
- Modify: `tools/preview.sh`, `tools/check_render.py`, `tools/compose.sh`
- Create: `tools/estimate_render.py`, `tools/test_estimate.py`, `tools/contact_sheet.py`

**Interfaces:**
- Produces: `estimate_render.py <s_por_quadro_por_processo> <quadros> <processos>` imprime horas e sai com **código 3** se > 2,5 h; `contact_sheet.py <mp4>` grava 1 quadro por segundo e lista quadros vazios (variância de bordas abaixo do limiar); `check_render.py` passa a esperar **145 s**.

- [ ] **Step 1: Teste `test_estimate.py`.** `estimate(1.0, 4350, 4)` → ~0,3 h e código 0; `estimate(10, 4350, 4)` → > 2,5 h e código 3; `contact_sheet` marca um quadro sintético preto como vazio.
- [ ] **Step 2: Rodar e ver falhar.** → FAIL.
- [ ] **Step 3: Implementar.** `preview.sh` mede 12 quadros por ato antes de renderizar, chama `estimate_render.py` e **para com a mensagem** se o código for 3 (o executor pergunta ao cliente antes de seguir). Depois do 3D, `compose.sh`, `check_render.py`, `contact_sheet.py` e `integrity_views.cjs`.
- [ ] **Step 4: Rodar e ver passar.** `npm test` verde.
- [ ] **Step 5: Render da prévia.** `npm run preview` em segundo plano com `Monitor`; ao fim, `check_render.py` em TUDO OK, `contact_sheet.py` sem quadro vazio a folha de 1 quadro por segundo revisada olhando as imagens, e uma folha a 6 quadros por segundo de cada processo conferida nos cinco tempos do spec §9.6 (travessia, atracação, cerco, as 10 lixeiras, corte de seção, ensaios, calibração, salvatagem, dossiê, partida, cartela).
- [ ] **Step 6: Entrega e portão.** Enviar a prévia ao cliente com `SendUserFile`, listar os tempos medidos e **esperar a validação**. Commit e push.

### Task 22: Final Full HD 60 fps (só depois da validação)

**Files:**
- Modify: `tools/preview.sh` (variáveis `FPS=60 Q3D=final`), `tools/render_world.cjs`

- [ ] **Step 1: Estimativa.** Medir o tempo por quadro em `final` (oclusão completa, 4096 de sombra, desfoque de movimento) e rodar `estimate_render.py`; informar o cliente e, se o desfoque por subquadros passar de ~24 h, trocar por desfoque por vetor de velocidade.
- [ ] **Step 2: Render.** `FPS=60 Q3D=final OUT=out/oceanpact-estaleiro-final-1080p60.mp4 npm run preview` em segundo plano; retomável.
- [ ] **Step 3: Conferência.** `python3 tools/check_render.py <mp4> 60` em TUDO OK (1920×1080, 60 fps, 145 s ±0,1, áudio em sincronia, batidas-chave audíveis, sem quadro preto fora da abertura) e `test_determinism.cjs` em `final`.
- [ ] **Step 4: Entrega e commit.** Enviar o arquivo ao cliente com `SendUserFile` e dar push.
