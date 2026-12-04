// climax.js — clímax de simultaneidade (spec 1:39–1:48, beat 'climax'): a câmera sobe e se afasta e o estaleiro inteiro
// trabalha ao mesmo tempo, dividido em zonas separadas (ZONES do diretor: cais, popa, meia-nau, proa).
//   • cada zona vira um volume de luz: arestas que se desenham (base → colunas → topo) no tempo da zona, com uma cortina
//     que sobe da linha d'água (ou do piso do cais), um brilho ao fechar e uma pulsação lenta enquanto o clímax dura;
//   • os fluxos cais → navio (água, energia) e navio → cais (resíduos) viram arcos largos com pulsos, legíveis da aérea
//     (os fluxos finos do quayside.js somem a 150 m);
//   • as zonas de segurança dos serviços de risco acendem nos próprios módulos (safety do diretor);
//   • v2 (Task 14): um anel de sonar por serviço ativo, no tempo da música (RINGS do diretor): nasce pequeno na âncora do
//     serviço, cresce até 9 m e apaga em 1,6 s, com um eco atrasado; um ponto de luz fica marcando o serviço até o fim.
// As caixas do navio ficam no grupo do navio (acompanham o balanço); a do cais e os arcos, no mundo.
// Sonda: climaxDemo(tex) monta o Parcel + climax.
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { parcelDosReis } from './vessels.js';
import { FLOW_COLORS } from './quayside.js';
import { ZONES, SPOTS, SHIP, QUAY, BERTH, RINGS, stateAt, shipToWorld, toShipLocal } from './director.js';
import { rel } from './timeline.js';

const NEON = K.BRAND.neon;
const FADE = [rel('climax', 7.98), rel('tide', 0.55)];   // some antes do corte da Maré
// caixas das zonas. Navio em coordenadas locais (x = proa, y = acima da linha d'água, z = boreste), folga de 1,2 m entre
// as seções; alturas pelo mapa de alturas do casco (tools/colliders/parcel.json): guindaste de ré 12,3 m, superestrutura
// 21 m, heliponto 24,6 m (o mastro de 32 m fica de fora). Cais em coordenadas do mundo, do hidrante às caçambas.
export const ZONE_BOXES = {
  quay: { space: 'world', min: [-16, QUAY.topY + 0.05, -11], max: [-1.2, QUAY.topY + 5, 81] },
  stern: { space: 'ship', min: [-50.5, 0.3, -11], max: [-15.6, 13.5, 11] },
  mid: { space: 'ship', min: [-14.4, 0.3, -11], max: [14.4, 22.5, 11] },
  bow: { space: 'ship', min: [15.6, 0.3, -11], max: [50.2, 26.0, 11] },
};
// arcos dos fluxos: origem e destino (mundo) e altura do arco acima da reta
const DECK_C = SHIP.deckY + 0.8;
const ARCS = {
  water: { from: [SPOTS.waterPoint[0], QUAY.topY + 0.5, SPOTS.waterPoint[2]], to: [12, DECK_C, SPOTS.waterInlet[2]], rise: 7 },
  power: { from: [SPOTS.shoreBox[0], QUAY.topY + 1.2, SPOTS.shoreBox[2]], to: [12, DECK_C, SPOTS.shoreInlet[2]], rise: 8 },
  waste: { from: [12, DECK_C, SPOTS.wasteOutlet[2]], to: [SPOTS.skips[0], QUAY.topY + 1.5, SPOTS.skips[2]], rise: 9 },
};
const ARC_W = 0.18, ARC_SPEED = 0.9;
const RING_LIFE = 1.6, RING_R = [0.6, 9], ECHO = 0.22;   // anel de sonar: vida (s), raio inicial e final (m), atraso do eco (s)

const CURTAIN_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CURTAIN_FS = `uniform vec3 uColor; uniform float uA, uRise, uScan, uFlash; varying vec2 vUv;
  void main(){
    float y = vUv.y; if (y > uRise) discard;
    float body = 0.13 * pow(1.0 - y, 2.4);                                   // brilho que nasce na base e some no alto
    float scan = exp(-pow((y - uScan) * 26.0, 2.0)) * 0.10;                  // linha de varredura subindo
    float top = smoothstep(uRise - 0.05, uRise, y) * step(uRise, 0.999) * 0.25;   // frente da cortina enquanto sobe
    gl_FragColor = vec4(uColor * (1.0 + 1.5 * uFlash), uA * (body + scan + top + 0.10 * uFlash * (1.0 - y))); }`;

function zoneVolume(min, max, color) {
  const group = new THREE.Group();
  const [x0, y0, z0] = min, [x1, y1, z1] = max;
  const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const edge = (a, b, k) => { const f = fx.flowLine([a, b], color, { width: 0.11, pulses: 1, glow: 3.0, speed: 0.6 }); group.add(f.group); return { f, k }; };
  const edges = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    edges.push(edge([a[0], y0, a[1]], [b[0], y0, b[1]], 'base'));
    edges.push(edge([a[0], y0, a[1]], [a[0], y1, a[1]], 'col'));
    edges.push(edge([a[0], y1, a[1]], [b[0], y1, b[1]], 'top'));
  }
  // cortina nas quatro faces laterais (uv.x ao longo do contorno, uv.y para cima)
  const pos = [], uv = [], idx = []; let acc = 0; const per = 2 * (x1 - x0) + 2 * (z1 - z0);
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = pos.length / 3;
    pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    uv.push(acc / per, 0, (acc + L) / per, 0, (acc + L) / per, 1, acc / per, 1); acc += L;
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const cm = new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(1.6) }, uA: { value: 0 }, uRise: { value: 0 }, uScan: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: CURTAIN_VS, fragmentShader: CURTAIN_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  const curtain = new THREE.Mesh(g, cm); curtain.renderOrder = 3; curtain.frustumCulled = false; curtain.userData.noEdges = true; group.add(curtain);
  const RANGE = { base: [0, 0.45], col: [0.25, 0.7], top: [0.5, 1] };
  const update = (u, t, t0) => {
    group.visible = u > 0.001; if (!group.visible) return;
    edges.forEach(({ f, k }) => f.update(K.range(u, RANGE[k][0], RANGE[k][1]), t));
    const done = t0 + 0.8, flash = t > done ? Math.exp(-(t - done) / 0.35) : 0, pulse = 0.85 + 0.15 * Math.sin(2 * Math.PI * 0.8 * (t - t0));
    cm.uniforms.uA.value = K.smooth(K.range(u, 0, 0.3)) * pulse; cm.uniforms.uRise.value = K.smooth(K.range(u, 0.1, 0.9)) * 1.001;
    cm.uniforms.uScan.value = ((t - t0) * 0.45) % 1; cm.uniforms.uFlash.value = flash * u;
  };
  return { group, update };
}

const arcPoints = ({ from, to, rise }, n = 11) => Array.from({ length: n }, (_, i) => { const u = i / (n - 1); return from.map((v, k) => K.lerp(v, to[k], u) + (k === 1 ? rise * 4 * u * (1 - u) : 0)); });

export function climax(tex = {}, opts = {}) {
  const ship = opts.ship;
  const group = new THREE.Group(); group.name = 'climax';
  const onShip = new THREE.Group(); onShip.name = 'climax:navio'; onShip.userData.xraySkip = true;
  if (ship) ship.add(onShip); else group.add(onShip);
  // ---- zonas ----
  const zones = {};
  for (const [k, Z] of Object.entries(ZONE_BOXES)) {
    const v = zoneVolume(Z.min, Z.max, NEON); (Z.space === 'ship' ? onShip : group).add(v.group);
    const corners = [0, 1].flatMap(i => [0, 1].flatMap(j => [0, 1].map(l => [i ? Z.max[0] : Z.min[0], j ? Z.max[1] : Z.min[1], l ? Z.max[2] : Z.min[2]])));
    const world = Z.space === 'ship' ? corners.map(p => shipToWorld(...p)) : corners;
    const box = [[0, 1, 2].map(i => Math.min(...world.map(p => p[i]))), [0, 1, 2].map(i => Math.max(...world.map(p => p[i])))];
    zones[k] = { ...v, t0: ZONES[k].t, box, u: 0 };
  }
  // ---- arcos dos fluxos ----
  const arcs = {};
  for (const [k, A] of Object.entries(ARCS)) {
    const f = fx.flowLine(arcPoints(A), FLOW_COLORS[k], { width: ARC_W, pulses: 3, glow: 3.4, speed: ARC_SPEED }); group.add(f.group);
    arcs[k] = { f, u: 0, phase: 0, rise: A.rise };
  }
  // ---- anéis de sonar (um por serviço do clímax): no cais ficam no mundo, os do navio no grupo do navio ----
  const quayCodes = new Set(ZONES.quay.codes), AT_BERTH = { x: BERTH.x, z: BERTH.z, ry: BERTH.ry };
  const ringG = new THREE.RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2);
  const rings = RINGS.map(R => {
    const mk = () => { const m = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: new THREE.Color(NEON).multiplyScalar(2.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      m.userData.noEdges = true; m.userData.open = true; m.renderOrder = 5; m.visible = false; return m; };   // linha de luz plana (isenta do portão de malha fechada)
    const g = new THREE.Group(); g.name = `anel-sonar:${R.code}`; g.userData.fx = true;   // efeito de luz: fora do portão "nada do nada"
    const main = mk(), echo = mk(), dot = fx.glowSprite(NEON, 0.8); g.add(main, echo, dot.group);
    if (quayCodes.has(R.code)) { g.position.set(...R.anchor); group.add(g); } else { g.position.set(...toShipLocal(AT_BERTH, R.anchor)); onShip.add(g); }
    g.position.y += 0.06;
    return { ...R, main, echo, dot, u: 0, r: 0 };
  });
  // raio e intensidade de um anel com idade a (s): cresce rápido e desacelera; apaga com a idade
  const ringAt = (a) => { if (a < 0 || a >= RING_LIFE) return { u: 0, r: 0 }; const x = a / RING_LIFE; return { u: Math.min(1, a / 0.06) * (1 - x) ** 1.5, r: K.lerp(RING_R[0], RING_R[1], 1 - (1 - x) ** 2) }; };
  const drawRing = (m, { u, r }) => { m.visible = u > 0.002; if (m.visible) { m.scale.setScalar(r); m.material.opacity = u; } };

  fx.outOfAO(group); fx.outOfAO(onShip);   // volumes, anéis e arcos de luz fora da oclusão de ambiente
  let last = { t: -1 };
  function update(s) {
    const t = s.t, fade = 1 - K.smooth(K.range(t, FADE[0], FADE[1]));
    let any = false;
    for (const z of Object.values(zones)) { z.u = K.smooth(K.range(t, z.t0, z.t0 + 0.8)) * fade; z.update(z.u, t, z.t0); any ||= z.u > 0.001; }
    for (const [k, a] of Object.entries(arcs)) {
      a.u = Math.min(1, (s.flows?.[k] ?? 0) * (s.climax ?? 0) * 1.25) * fade; a.f.update(a.u, t); a.phase = t * ARC_SPEED * a.f.length / 20; any ||= a.u > 0.001;
    }
    for (const R of rings) {
      const A = ringAt(t - R.t), B = ringAt(t - R.t - ECHO);
      R.u = A.u * fade; R.r = A.r; drawRing(R.main, { u: R.u, r: A.r }); drawRing(R.echo, { u: B.u * 0.45 * fade, r: B.r * 0.72 });
      const mark = t >= R.t ? K.smooth(K.range(t, R.t, R.t + 0.25)) * fade : 0; R.dot.update(mark * (0.7 + 0.3 * Math.exp(-6 * Math.max(0, t - R.t)))); any ||= mark > 0.001;
    }
    group.visible = onShip.visible = any;
    last = { t, visible: any };
  }
  const status = () => ({
    t: last.t, visible: last.visible,
    zones: Object.fromEntries(Object.entries(zones).map(([k, z]) => [k, { u: z.u, box: z.box }])),
    arcs: Object.fromEntries(Object.entries(arcs).map(([k, a]) => [k, { u: a.u, phase: a.phase, width: ARC_W, rise: a.rise }])),
    rings: Object.fromEntries(rings.map(R => [R.code, { u: R.u, r: R.r }])),
    lightInAO: fx.lightInAO(group) + fx.lightInAO(onShip),
  });
  // âncoras para o HUD: topo central de cada caixa (navio atracado, sem balanço)
  const anchors = Object.fromEntries(Object.entries(zones).map(([k, z]) => [`zone.${k}`, [(z.box[0][0] + z.box[1][0]) / 2, z.box[1][1], (z.box[0][2] + z.box[1][2]) / 2]]));
  return { group, update, status, anchors, zones, arcs };
}

export function climaxDemo(tex = {}) {
  const group = new THREE.Group();
  const ship = parcelDosReis(tex); group.add(ship);
  const C = climax(tex, { ship }); group.add(C.group);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-60, 80, -40); group.add(sun, sun.target);
  group.add(new THREE.HemisphereLight(0xdfeaf2, 0x2b4a52, 0.6));
  const place = (s) => { const sh = s.ship, k = s.bob; ship.position.set(sh.x, k.heave, sh.z); ship.rotation.set(k.roll, sh.ry, k.pitch, 'YXZ'); };
  const update = (s) => { place(s); group.updateMatrixWorld(true); C.update(s); };
  const set = ({ t = rel('climax', 4.75) } = {}) => update(stateAt(t));
  update(stateAt(rel('climax', 4.75)));
  return { group, update, status: C.status, set, climax: C };
}
