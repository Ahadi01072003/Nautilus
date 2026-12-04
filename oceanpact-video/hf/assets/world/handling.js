// handling.js — movimentação e instalação (spec §6, ato 4, 1:26–1:39):
//   4.1 içamento: o guindaste de esteiras (yard.js) leva o guincho de convés numa lingada de 4 pernas; círculo de área isolada
//       com cones no cais e plano de içamento desenhado em linha de luz antes da subida;
//   4.2 instalação: guias de luz na fundação reformada no 2.4 (ciano no alinhamento, verde quando o guincho assenta);
//   4.3 módulos e contêineres: reach stacker leva o módulo de 20 pés e o pousa no convés de ré, a bombordo;
//   4.4 sobressalentes: empilhadeira sai do galpão e deixa o palete no costado.
// v2 (Task 14, spec §9.6): dois sinaleiros (cais e convés) fazem os gestos de içamento ASME B30.5 conforme a fase do guindaste
// (signalAt do diretor); sinaleiros e cones chegam com a câmera debaixo d'água no 2.2 e saem no corte da maré (fora do quadro).
// Cargas no convés vão para o grupo do navio (acompanham o balanço e a partida); no cais e no ar ficam no mundo.
import * as THREE from 'three';
import * as K from './kit.js';
import * as fx from './fx.js';
import { deckWinch, slingSet, WINCH_PADEYES, containerModule, reachStacker, forkliftTruck, sparesPallet } from './equipment.js';
import { seatedOperator, worker } from './people.js';
import { POSES, blend } from './figure.js';
import { BERTH, QUAY, SHIP, CARGO, LIFTS, STACKER, FORKLIFT, SIGNALERS, cargoAt, stackerAt, forkliftAt, signalAt, stateAt, toShipLocal, shipToWorld } from './director.js';
import { rel } from './timeline.js';

const Y0 = QUAY.topY, AT_BERTH = { x: BERTH.x, z: BERTH.z, ry: BERTH.ry };
export const HANDLING_COLORS = { plan: K.BRAND.neon, ok: 0x3dff8a, zone: 0xff6a1a };
// janelas visuais (s): plano de içamento, guias de instalação (verde no pouso do guincho) e trajeto do módulo
const PLAN = [rel('s2.2', 3.11), rel('s2.2', 3.89), rel('s4.2', 2.4), rel('s4.3', 0.4)], GUIDES = [rel('s4.1', 2.55), rel('s4.2', 0.2), rel('s4.3', 0.2), rel('s4.3', 1.2)],
  MODULE_PATH = [rel('s4.2', 2.2), rel('s4.3'), rel('s4.4', 0.6), rel('s4.4', 1.4)];
const fade = (t, [a, b, c, d]) => K.smooth(K.range(t, a, b)) * (1 - K.smooth(K.range(t, c, d)));
const FOUND = { c: [-32, SHIP.deckY + 0.44, 2], half: [0.85, 0.65] };   // topo da fundação (local do navio) e meia-planta do guincho
// presença em cena dos sinaleiros e dos cones: entram com a câmera submersa (2.2) e saem no corte para o 5.1 — nunca no quadro
const ON_SET = SIGNALERS.show, onSet = (t) => t >= ON_SET[0] && t < ON_SET[1];
const SIG_ORDER = ['hoist', 'swing', 'lower', 'stop'];
// pose do sinaleiro: média dos gestos pelos pesos de signalAt (rampas de 0,2 s), misturada com a pose neutra pelo peso total
function signalPose(w, u) {
  let p = null, acc = 0;
  for (const g of SIG_ORDER) { const k = w[g] || 0; if (k <= 1e-4) continue; acc += k; const q = POSES[`sig${g[0].toUpperCase()}${g.slice(1)}`](u); p = p ? blend(p, q, k / acc) : q; }
  const idle = POSES.idle();
  return p ? blend(idle, p, Math.min(1, acc)) : idle;
}

export function trafficCone() {
  const g = new THREE.Group();
  const o = K.mat(0xff5a14, { rough: 0.55 }), w = K.mat(0xf2f2ee, { rough: 0.4, emissive: 0xffffff, ei: 0.05, night: 0.6 });
  const base = K.box(0.4, 0.04, 0.4, K.mat(0x1a1a1a, { rough: 0.8 })); base.position.y = 0.02; g.add(base);
  const body = K.lathe([[0, 0.04], [0.15, 0.04], [0.035, 0.7], [0, 0.71]], o, 16); g.add(body);   // perfil fechado no eixo (sólido)
  [0.3, 0.48].forEach(y => { const r0 = 0.15 - (y - 0.04) * 0.17, b = K.cyl(r0 + 0.004, r0 - 0.012, 0.08, w, 16); b.position.y = y; b.userData.noEdges = true; g.add(b); });
  return g;
}
function roundRect(x0, x1, z0, z1, r, n = 5) {
  const p = [], c = [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 0.5], [x0 + r, z0 + r, 1], [x1 - r, z0 + r, 1.5]];
  c.forEach(([cx, cz, a0]) => { for (let i = 0; i <= n; i++) { const a = (a0 + 0.5 * i / n) * Math.PI; p.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); } });
  return p;
}
// feixe vertical de luz (base em y = 0) com halo
function beam(h) {
  const core = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const halo = core.clone();
  const g = new THREE.Group();
  [[0.025, core], [0.11, halo]].forEach(([r, m]) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10, 1, true).translate(0, h / 2, 0), m); b.userData.noEdges = true; b.renderOrder = 4; g.add(b); });
  return { group: g, set(u, color) { core.color.copy(color).multiplyScalar(2.4); halo.color.copy(color).multiplyScalar(0.9); core.opacity = 0.9 * u; halo.opacity = 0.16 * u; g.scale.y = Math.max(1e-3, K.smooth(u)); g.visible = u > 0.002; } };
}

export function handling(tex = {}, opts = {}) {
  const group = new THREE.Group(); group.name = 'movimentacao';
  let shipG = opts.ship;
  if (!shipG) { shipG = new THREE.Group(); shipG.position.set(BERTH.x, 0, BERTH.z); shipG.rotation.y = BERTH.ry; group.add(shipG); }
  const onShip = new THREE.Group(); onShip.name = 'movimentacao:conves'; shipG.add(onShip);
  // coloca o objeto no cais/ar (mundo) ou no convés (grupo do navio, coordenadas locais do navio atracado)
  const put = (o, deck, x, y, z, ry) => {
    const parent = deck ? onShip : group; if (o.parent !== parent) parent.add(o);
    if (deck) { const [lx, ly, lz] = toShipLocal(AT_BERTH, [x, y, z]); o.position.set(lx, ly, lz); o.rotation.set(0, ry - BERTH.ry, 0); }
    else { o.position.set(x, y, z); o.rotation.set(0, ry, 0); }
  };

  // ---- 4.1 içamento ----
  // vmax declarado (portão gradual): carga no gancho a até 7 m/s no giro de 52 m de raio do guindaste
  const E = CARGO.equip, winch = deckWinch(); winch.userData.prop = 'guincho-carga'; winch.userData.vmax = 7; group.add(winch);
  const sling = slingSet(WINCH_PADEYES, E.size[1]); winch.add(sling.group);
  const REST = E.size[1] + 0.06;   // anel deitado sobre o protetor (restH do diretor)
  const zc = [-4.8, 28.2], zr = 4.2;   // círculo de área isolada em volta do ponto de pega, até 0,6 m da beira do cais
  const zone41 = fx.perimeter(zr, HANDLING_COLORS.zone, { y: 0.03, width: 0.14 }); zone41.group.position.set(zc[0], Y0, zc[1]); group.add(zone41.group);
  const cones41 = Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) / 8 * Math.PI * 2, c = trafficCone(); c.position.set(zc[0] + Math.cos(a) * (zr + 0.35), Y0, zc[1] + Math.sin(a) * (zr + 0.35)); group.add(c); return c; });
  // plano de içamento: o caminho do centro da carga, da pega à fundação, amostrado do próprio diretor
  const Lf = LIFTS.equip, planPts = [];
  for (let i = 0; i <= 24; i++) { const t = K.lerp(Lf.up[0], Lf.down[1], i / 24), q = cargoAt(t).equip; planPts.push([q.x, q.y + E.size[1] / 2, q.z]); }
  const plan = fx.flowLine(planPts, HANDLING_COLORS.plan, { width: 0.05, pulses: 6, speed: 1.1, glow: 2.6 }); group.add(plan.group);

  // ---- 4.2 instalação: guias de luz na fundação (no grupo do navio) ----
  const [fx0, fy0, fz0] = FOUND.c, [hx, hz] = FOUND.half;
  const guides = new THREE.Group(); guides.name = 'guias-4.2'; onShip.add(guides);
  const beams = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => { const bm = beam(2.6); bm.group.position.set(fx0 + a * (hx + 0.08), fy0, fz0 + b * (hz + 0.08)); guides.add(bm.group); return bm; });
  const outline = [HANDLING_COLORS.plan, HANDLING_COLORS.ok].map(c => { const p = fx.perimeter([[fx0 - hx - 0.12, fz0 - hz - 0.12], [fx0 + hx + 0.12, fz0 - hz - 0.12], [fx0 + hx + 0.12, fz0 + hz + 0.12], [fx0 - hx - 0.12, fz0 + hz + 0.12]], c, { y: fy0 + 0.012, width: 0.06, fill: 0.1 }); guides.add(p.group); return p; });
  const cPlan = new THREE.Color(HANDLING_COLORS.plan), cOk = new THREE.Color(HANDLING_COLORS.ok), cTmp = new THREE.Color();

  // ---- 4.3 módulo de 20 pés na reach stacker ----
  const module = containerModule(); module.userData.prop = 'modulo-20pes'; module.userData.vmax = 7; group.add(module);
  module.userData.cargoBox = { id: 'modulo-20pes', size: [...STACKER.box.size] };   // caixa de carga (origem na base) para o teste de sobreposição
  const stacker = reachStacker(STACKER, { operator: seatedOperator({ helmet: 'white', actor: 'operador-reach' }) }); stacker.group.userData.prop = 'reach-stacker'; stacker.group.userData.vmax = 7; group.add(stacker.group);
  const zone43 = fx.perimeter(roundRect(-16, -0.6, 15.5, 23.6, 1.2), HANDLING_COLORS.zone, { y: Y0 + 0.03, width: 0.14 }); group.add(zone43.group);
  const cones43 = [[-16.35, 15.2], [-16.35, 23.9], [-8.5, 15.15], [-8.5, 23.95], [-0.95, 15.15], [-0.95, 23.95]].map(([x, z]) => { const c = trafficCone(); c.position.set(x, Y0, z); group.add(c); return c; });
  const B = STACKER.box, modPts = [];
  for (let i = 0; i <= 20; i++) { const t = K.lerp(STACKER.raise[0], STACKER.lower[1], i / 20), b = stackerAt(t).box; modPts.push([b.x, b.y + B.size[1] / 2, b.z]); }
  const modPath = fx.flowLine(modPts, HANDLING_COLORS.plan, { width: 0.05, pulses: 5, speed: 1.0, glow: 2.4 }); group.add(modPath.group);

  // ---- 4.4 empilhadeira com o palete de sobressalentes ----
  const fork = forkliftTruck({ operator: seatedOperator({ helmet: 'yellow', actor: 'operador-empilhadeira' }) }); fork.group.userData.prop = 'empilhadeira'; fork.group.userData.vmax = 5.6; group.add(fork.group);
  const pallet = sparesPallet(); pallet.userData.prop = 'palete'; pallet.userData.vmax = 5.6; group.add(pallet);

  // ---- sinaleiros de içamento: cais (fora do círculo isolado, olhando a cabine) e convés de ré (ao lado da fundação) ----
  const sigMk = (actor) => worker({ suit: 'orange', helmet: 'yellow', vest: 0xd4ff1e, gear: ['radio'], actor });
  const sig = { cais: sigMk('sinaleiro-cais'), conves: sigMk('sinaleiro-conves') };
  sig.cais.group.position.set(...SIGNALERS.cais.pos); sig.cais.group.rotation.y = SIGNALERS.cais.ry; group.add(sig.cais.group);
  sig.conves.group.position.set(...SIGNALERS.conves.local); sig.conves.group.rotation.y = SIGNALERS.conves.ry; onShip.add(sig.conves.group);
  const V3 = (a) => new THREE.Vector3(...a);
  const sigState = { cais: 'idle', conves: 'idle' };

  let last = null;
  function update(s) {
    const t = s.t, dusk = s.dusk ?? 0;
    // 4.1: guincho (cais → gancho → convés) e lingada; área isolada e plano
    const L = cargoAt(t).equip;
    put(winch, L.holder === 'deck', L.x, L.y, L.z, L.ry);
    const c = Math.cos(-L.ry), sn = Math.sin(-L.ry), dx = L.ring[0] - L.x, dz = L.ring[2] - L.z;
    const ringLocal = [dx * c - dz * sn, L.ring[1] - L.y, dx * sn + dz * c];
    sling.set(ringLocal, K.clamp01((ringLocal[1] - REST) / (E.ringH - REST)));
    zone41.update(s.safety['4.1'] ?? 0, t); cones41.forEach(k => { k.visible = onSet(t); });
    plan.update(fade(t, PLAN), t);
    // 4.2: guias acendem quando a carga desce sobre a fundação; verde no pouso
    const ug = fade(t, GUIDES), ok = K.smooth(K.range(t, Lf.down[1] - 0.05, Lf.down[1] + 0.35));
    cTmp.lerpColors(cPlan, cOk, ok); beams.forEach((b, i) => b.set(K.clamp01(ug * 1.25 - i * 0.08), cTmp));
    outline[0].update(ug * (1 - ok), t); outline[1].update(ug * ok, t);
    // 4.3: máquina, lança, spreader e módulo
    const st = stackerAt(t);
    stacker.group.position.set(st.x, Y0, st.z); stacker.group.rotation.y = st.ry;
    stacker.set({ angle: st.boom.angle, len: st.boom.len, spreader: [st.spreader[0] - st.x, st.spreader[1] - Y0], twist: st.twist, t, dusk });
    put(module, st.box.holder === 'deck', st.box.x, st.box.y, st.box.z, st.box.ry);
    zone43.update(s.safety['4.3'] ?? 0, t); cones43.forEach(k => { k.visible = onSet(t); });
    modPath.update(fade(t, MODULE_PATH), t);
    // 4.4: empilhadeira e palete (garfos dentro das aberturas do palete)
    const f = forkliftAt(t), moving = K.smooth(K.range(t, FORKLIFT.drive[0] - 0.4, FORKLIFT.drive[0])) * (1 - K.smooth(K.range(t, FORKLIFT.back[1], FORKLIFT.back[1] + 0.6)));
    fork.group.position.set(f.x, Y0, f.z); fork.group.rotation.y = f.ry;
    fork.set({ lift: f.lift, t, dusk, moving });
    pallet.position.set(f.pallet.x, f.pallet.y - (f.pallet.on === 'fork' ? 0.005 : 0), f.pallet.z); pallet.rotation.y = f.pallet.ry;
    // sinaleiros: gesto pela fase do guindaste; ciclo dos dedos (içar/baixar) a 1,2 volta por segundo
    const sg = signalAt(t), u = (t * 1.2) % 1;
    for (const who of ['cais', 'conves']) {
      const S = sig[who]; S.group.visible = onSet(t); sigState[who] = sg[who];
      if (!S.group.visible) continue;
      const p = signalPose(sg.w[who], u); S.setPose(p); S.setHands({ l: V3(p.hands.l), r: V3(p.hands.r) });
    }
    last = { t, L, st, f, ug, ok };
  }
  update(stateAt(0));
  const status = () => ({
    load: { holder: last.L.holder, onShip: winch.parent === onShip, taut: last.L.taut }, module: { holder: last.st.box.holder, onShip: module.parent === onShip },
    pallet: last.f.pallet.on, zones: { '4.1': zone41.group.visible, '4.3': zone43.group.visible }, plan: plan.group.visible, guides: { on: last.ug > 0.01, green: last.ok > 0.5 },
    cones: { '4.1': cones41.filter(k => k.visible).length, '4.3': cones43.filter(k => k.visible).length, n41: cones41.length, n43: cones43.length },
    signal: (() => {   // sinaleiro ativo (o do convés tem a vez quando os dois sinalizam): mão direita − ombro direito e abertura dos pulsos
      const who = sigState.conves !== 'idle' ? 'conves' : 'cais', A = sig[who].arms;
      return { who, gesture: sigState[who], hand: A.r.wrist.y - A.r.up.position.y, spread: A.l.wrist.distanceTo(A.r.wrist) };
    })(),
  });
  const q88 = cargoAt(rel('s4.1', 0.75)).equip, b945 = stackerAt(rel('s4.3', 1.5)).box, p99 = forkliftAt(rel('s4.4', 3)).pallet;
  const anchors = {
    '4.1': [q88.x, q88.y + E.size[1] + 0.6, q88.z], '4.2': shipToWorld(fx0, fy0 + 1.6, fz0),
    '4.3': [b945.x, b945.y + B.size[1] + 0.5, b945.z], '4.4': [p99.x, Y0 + 1.6, p99.z],
  };
  const set = ({ t = rel('s4.2') } = {}) => update(stateAt(t));   // model_shot: pose num instante
  return { group, update, set, status, anchors, parts: { winch, module, stacker, fork, pallet, signalers: sig } };
}
