// Diretor v5: tudo o que aparece é função do tempo t (s). Puro, sem three.js, testável em node.
// Mundo: x = leste (mar a partir de x ≈ 237), z = sul. Plano → mundo: x - 167, -(y - 7).
// O conteúdo da v4 (aprovado) roda num "tempo de história" t4; o tempo do vídeo t5 é mapeado em t4 por trechos
// (pausa na evolução da base, desenho 2D 1,8× mais rápido, setorização 1,2× mais rápida, cenas novas no fim).
const DURATION4 = 115.0;

const clamp01 = t => Math.max(0, Math.min(1, t));
const range = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
const smoother = t => { t = clamp01(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

// ---------- marcos da linha do tempo (exportados para HUD, overlays e trilha) ----------
const OP = 24.6;   // v5b: a operação de flexíveis no Ilha do Mosqueiro começa quando a câmera chega do norte pelo cais
export const T = {
  iris: [6.7, 7.6],          // a íris da abertura abre sobre a folha técnica
  draw: [7.8, 15.6],         // desenho da planta 2D (mesma duração da v3)
  paperDark: [16.2, 18.2], wire: [16.4, 17.6], rise: [17.2, 22.4],
  twin: [18.0, 23.0],        // "Cada área pensada para a operação."
  ships: [16.4, 26.8],       // manobra de atracação dos 3 navios (antes da varredura)
  real: [27.0, 33.2],        // varredura wireframe → realista
  loc: [33.2, 37.4],         // BASE AÇU sobre o aéreo
  zones: [37.4, 44.2],       // setorização da base
  area: [42.0, 44.6],        // 125.282 m²
  op: OP,
  // v5b: rota única norte → sul → oeste (sem ir e voltar)
  crane2: [46.4, 51.0],      // 1º navio (Parcel das Paredes, o mais ao norte): descomissionamento de uma bobina pelo 2º guindaste
  quay: [51.0, 54.6],        // a câmera desce o cais do 1º ao último navio
  cardA: [46.8, 60.4],       // card "Descomissionamento" do 1º navio até o SPMT sair do Ilha do Mosqueiro
  cardB: [64.8, 69.8],       // comissionamento (bobina nova embarcada) visto do alto, com o SPMT 1 a caminho do corte
  cardC: [70.0, 74.0],       // pátio de corte
  store: [74.0, 79.0],       // armazenagem: a câmera segue as baias para oeste até a entrada do galpão principal
  galMain: [79.0, 89.2],     // galpão principal: entra pela porta oeste, percorre todo o interior e sai pela porta leste (cais)
  gal5000: [89.2, 106.0],    // galpão 5.000 (O11): obra camada por camada, entrada pelo oitão sul, pórtico leva a ANM ao quadrante e sai pelo portão norte
  dusk: [106.0, 110.6],
  end: 110.6,                // cartela final (4,4 s)
};

// ---------- trajetos: retas + arcos circulares, pose por dois eixos (frente/trás) ----------
// pts: vértices; radii[i]: raio do arco no vértice i (1..n-2)
function arcPath(pts, radii) {
  const dense = [], kap = [];   // kap[i] = curvatura do trecho dense[i] → dense[i+1]
  const push = (p, k) => { if (dense.length) kap[dense.length - 1] = k; dense.push(p); };
  push(pts[0], 0);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], c = pts[i], b = pts[i + 1], R = radii[i] || 0;
    const ua = [(a[0] - c[0]), (a[1] - c[1])], la = Math.hypot(...ua), ub = [(b[0] - c[0]), (b[1] - c[1])], lb = Math.hypot(...ub);
    ua[0] /= la; ua[1] /= la; ub[0] /= lb; ub[1] /= lb;
    const th = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1])));   // ângulo interno
    const tl = R / Math.tan(th / 2);                                                   // distância do vértice ao ponto de tangência
    const p0 = [c[0] + ua[0] * tl, c[1] + ua[1] * tl], p2 = [c[0] + ub[0] * tl, c[1] + ub[1] * tl];
    const bis = [ua[0] + ub[0], ua[1] + ub[1]], bl = Math.hypot(...bis), dC = R / Math.sin(th / 2);
    const C = [c[0] + bis[0] / bl * dC, c[1] + bis[1] / bl * dC];
    const a0 = Math.atan2(p0[1] - C[1], p0[0] - C[0]); let a1 = Math.atan2(p2[1] - C[1], p2[0] - C[0]);
    let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    push(p0, 0);   // reta até o ponto de tangência
    const n = Math.max(6, Math.ceil(Math.abs(da) * R / 0.8));
    for (let k = 1; k <= n; k++) { const ang = a0 + da * k / n; push([C[0] + R * Math.cos(ang), C[1] + R * Math.sin(ang)], 1 / R); }
  }
  push(pts[pts.length - 1], 0);
  // reamostra a cada 0,5 m (curvatura por trecho)
  const acc = [0]; for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const L = acc[acc.length - 1];
  const at = (s) => {
    if (s <= 0) { const d = [dense[1][0] - dense[0][0], dense[1][1] - dense[0][1]], l = Math.hypot(...d); return [dense[0][0] + d[0] / l * s, dense[0][1] + d[1] / l * s]; }
    if (s >= L) { const n = dense.length, d = [dense[n - 1][0] - dense[n - 2][0], dense[n - 1][1] - dense[n - 2][1]], l = Math.hypot(...d); return [dense[n - 1][0] + d[0] / l * (s - L), dense[n - 1][1] + d[1] / l * (s - L)]; }
    let lo = 0, hi = acc.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] < s) lo = m; else hi = m; }
    const u = (s - acc[lo]) / Math.max(1e-9, acc[hi] - acc[lo]); return [dense[lo][0] + (dense[hi][0] - dense[lo][0]) * u, dense[lo][1] + (dense[hi][1] - dense[lo][1]) * u];
  };
  const kappaAt = (s) => { let lo = 0, hi = acc.length - 1; s = Math.max(0, Math.min(L, s)); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] < s) lo = m; else hi = m; } return kap[lo] || 0; };
  return { L, pts: dense, at, kappaAt };
}
// tempo "pesado": o veículo desacelera nas curvas (peso 1 + k·curvatura suavizada) e acelera/freia nas pontas
function timedPath(path, t0, t1, ramp = 2, slow = 13, reach = 5) {
  const ds = 0.5, n = Math.ceil(path.L / ds), w = [], tau = [0];
  const raw0 = []; for (let i = 0; i <= n; i++) raw0.push(path.kappaAt(i * ds));
  // dilata a curvatura pela meia distância entre eixos (o rumo gira enquanto qualquer eixo está na curva) e suaviza ±4 m
  const dil = Math.round(reach / ds), raw = raw0.map((_, i) => { let m = 0; for (let k = -dil; k <= dil; k++) { const j = i + k; if (j >= 0 && j <= n) m = Math.max(m, raw0[j]); } return m; });
  const win = 8;
  for (let i = 0; i <= n; i++) { let s = 0, c = 0; for (let k = -win; k <= win; k++) { const j = i + k; if (j < 0 || j > n) continue; const g = Math.exp(-(k * k) / (2 * (win / 2) ** 2)); s += raw[j] * g; c += g; } w.push(1 + slow * s / c); }
  for (let i = 1; i <= n; i++) tau.push(tau[i - 1] + 0.5 * (w[i - 1] + w[i]) * ds);
  const TT = tau[n];
  return (t) => {
    const g = trapezoid(t, t0, t1, TT, ramp);
    let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tau[m] < g) lo = m; else hi = m; }
    const u = (g - tau[lo]) / Math.max(1e-9, tau[hi] - tau[lo]); return Math.min(path.L, (lo + u) * ds);
  };
}
// pose de um veículo com dois eixos sobre o trajeto: centro entre os eixos, rumo do eixo traseiro ao dianteiro
function poseOn(path, s, half = 7) {
  const f = path.at(s + half), r = path.at(s - half);
  return { x: (f[0] + r[0]) / 2, z: (f[1] + r[1]) / 2, dx: f[0] - r[0], dz: f[1] - r[1] };
}
// distância percorrida em [t0, t1] com aceleração e frenagem de `ramp` segundos (velocidade contínua)
function trapezoid(t, t0, t1, L, ramp = 2) {
  if (t <= t0) return 0; if (t >= t1) return L;
  const TT = t1 - t0, r = Math.min(ramp, TT / 2), vmax = L / (TT - r), u = t - t0;
  if (u < r) return 0.5 * vmax * u * u / r;
  if (u < TT - r) return 0.5 * vmax * r + vmax * (u - r);
  const w = TT - u; return L - 0.5 * vmax * w * w / r;
}
const yawOf = (dx, dz) => Math.atan2(-dz, dx);   // eixo local x do veículo/navio alinhado ao deslocamento

// ---------- posições ----------
export const BERTH_X = 248.7;
export const SPOTS = {
  crane: [215, 0.4, 112],
  mosq: { x: BERTH_X, z: 92, ry: Math.PI / 2 },
  parcel: { x: 249.5, z: -6, ry: Math.PI / 2 },
  third: { x: 249.5, z: -109.5, ry: Math.PI / 2 },
  reelShip: [248.7, 10.9, 96],
  drop: [228, 7.65, 88],
  spmtWait: [228, 0.25, 88],
  floorY: 0.25,
};
// rotas (mundo, x/z) sobre o asfalto da planta salva
const SPMT1_PTS = [[228, 88], [228, 70], [202.8, 70], [202.8, 99.5], [178, 99.5]];   // z = 70: folga para o poste do cais
export const ROUTES = {
  // SPMT 1: da vaga de troca, segue o cais para o norte, entra na rua (z = 71), desce por x = 203 e vira na rua inferior (z = 99,5) até a zona de corte
  spmt1: arcPath(SPMT1_PTS, [0, 11, 8, 12.5]),   // 2º raio = raio da via no layout (8 m)
  // SPMT 2: vem reto pelo cais, do sul (a leste do guindaste), até a vaga de troca, seguindo o SPMT 1 à distância
  spmt2: arcPath([[228, 130], [228, 88]], []),
  // caminhões no anel viário central (trecho norte pela faixa sul: P23 invade a metade norte)
  truckLoop: arcPath([[121, -40.6], [202.7, -40.6], [202.7, 28.5], [39, 28.5], [39, -40.6], [121, -40.6]], [0, 5, 5, 5, 5]),
};
const SPMT1_T = [35.0 + OP, 52.5 + OP], SPMT2_T = [36.0 + OP, 40.8 + OP];   // o SPMT 2 vem logo atrás e ocupa a vaga quando o SPMT 1 sai
const spmt1S = timedPath(ROUTES.spmt1, SPMT1_T[0], SPMT1_T[1], 2.4, 12, 0);   // 17,5 s: desacelera nas curvas (guinada ≤ 30°/s)
// zona de corte (duas últimas células das baias, x 153–205, z 109–147), tramos esticados na horizontal para oeste (vista de cima)
export const CUT = {
  lineA: { z: 124, reelX: 197, cutX: 168, standTo: 156.5, feedV: 1.4, cuts: [39.4, 42.0, 44.6, 47.2, 49.8].map(c => c + OP), piece: 3.64, feed0: 36.8 + OP },   // um corte a cada 2,6 s
  lineB: { z: 139, reelX: 197, endX0: 181, standTo: 156.5, feedV: 0.5, feed0: 30 + OP },
  excavator: { x: 170, z: 113.4 },                    // ao norte da linha A, braço voltado para o sul
  stack: { x: 163.5, z0: 128.4 },                     // peças cortadas entre as linhas A e B
  park1: [178, 0.25, 99.5],
  reelD: 8,
};
export const FLOWS = {
  decom: { pts: [[248.7, 1.2, 96], [215, 1.2, 112], [228, 1.2, 88], ...ROUTES.spmt1.pts.slice(1).map(p => [p[0], 1.2, p[1]])], t0: 30.5 + OP, t1: 48.0 + OP },
  com: { pts: [[228, 1.2, 130], [228, 1.2, 88], [215, 1.2, 112], [248.7, 1.2, 96]], t0: 36.0 + OP, t1: 45.2 + OP },
};

// ---------- setorização: categorias e ordem de destaque ----------
export const ZONES = [
  { key: 'cais', label: 'Cais', color: 0x3fd0e0, t: 37.6 },
  { key: 'armaz', label: 'Armazenagem aberta', color: 0x8fc347, t: 38.4 },
  { key: 'baias', label: 'Baias de armazenagem', color: 0xc6f25a, t: 39.2 },
  { key: 'galpoes', label: 'Galpões', color: 0xf2b134, t: 40.0 },
  { key: 'predios', label: 'Prédios de apoio', color: 0x7cc4ff, t: 40.8 },
  { key: 'corte', label: 'Pátio de corte de tramos', color: 0xff8a5c, t: 41.6 },
];
export function zoneLevel(t, z) {   // 0 → 1 ao entrar; mantém; some no fim da setorização
  return smooth(range(t, z.t, z.t + 0.7)) * (1 - smooth(range(t, T.zones[1] - 0.2, T.zones[1] + 0.8)));
}

// ---------- câmera ----------
const CAM = [
  [0, [24, 640, 7], [24, 0, 4], 34],
  [7.6, [24, 660, 7], [24, 0, 4], 34],       // planta 2D: vista de cima, norte para cima e mar à direita
  [15.8, [24, 600, 7], [24, 0, 4], 34],
  [18.8, [-300, 330, 360], [10, 0, 10], 38],  // a planta se ergue em wireframe
  [22.8, [-150, 300, 520], [150, 0, -10], 40], // os navios chegam do mar, giram e atracam de lado
  [26.6, [-90, 245, 450], [60, 0, 0], 40],
  [30.0, [40, 235, 470], [60, 0, 5], 40],     // varredura: a câmera acompanha a barra
  [33.4, [250, 215, 400], [70, 0, 15], 40],
  [36.6, [330, 175, 330], [90, 0, 20], 40],   // BASE AÇU sobre o aéreo
  [39.6, [140, 520, 300], [70, 0, 10], 38],   // setorização: vista alta
  [43.4, [-10, 500, 260], [80, 0, 0], 38],
  // v5b: do alto da setorização desce sobre o 1º navio (norte) e segue numa rota única: cais → SPMT → corte → baias → galpão principal → 5.000
  [45.0, [96, 250, -20], [212, 0, -84], 40],
  [46.8, [180, 52, -152], [236, 8, -88], 40],   // 2º guindaste: bobina descomissionada do Parcel das Paredes
  [48.8, [190, 36, -112], [234, 8, -84], 41],   // içamento e giro: a lança fica de lado, sem cruzar a frente da câmera
  [50.8, [194, 30, -62], [225, 5, -78], 42],    // bobina pousa nos calços do cais (vista do sudoeste)
  [52.6, [202, 36, -36], [246, 6, -4], 42],     // desce o cais: Parcel dos Reis
  [54.6, [194, 42, 48], [234, 8, 96], 42],      // chega ao Ilha do Mosqueiro: guindaste na bobina do convés
  [56.6, [184, 46, 62], [230, 10, 100], 42],
  [58.8, [186, 44, 64], [226, 7, 92], 42],      // bobina pousa no SPMT 1
  [61.0, [168, 60, 50], [216, 4, 92], 44],      // a câmera sobe: SPMT 1 sai pelo cais, SPMT 2 chega com a bobina nova
  [63.4, [156, 64, 62], [212, 4, 104], 44],     // SPMT 2 entra na vaga; SPMT 1 desce por x = 203
  [66.0, [150, 54, 74], [210, 5, 108], 44],     // comissionamento: bobina nova içada
  [68.4, [146, 40, 84], [200, 4, 114], 43],     // gira até o navio; a câmera começa a descer sobre o pátio de corte
  [70.2, [145, 24, 90], [180, 3, 121], 41],
  [72.0, [148, 16, 101], [176, 2, 129], 38],    // tesoura e reel driver de perto (corte às 71,8 s)
  [74.0, [150, 18, 97], [183, 3, 113], 40],     // SPMT 1 entra na rua inferior rumo ao corte
  [75.0, [118, 25, 104], [62, 4, 117], 42],     // armazenagem: segue as baias para oeste
  [76.8, [62, 22, 101], [10, 5, 98], 42],
  [78.1, [2, 16, 99], [20, 11, 72], 44],        // contorna a quina sudoeste: a fachada de projeto entra no quadro
  [79.0, [-22, 10.5, 74], [20.3, 12.8, 71], 46], // fachada inteira (23 m de beiral): OceanPact LOG · Subsea Base · Equinor
  [79.7, [-6, 6.6, 71.1], [40, 5.8, 71], 46],   // avança para o portão oeste (7,2 × 7,1 m), que sobe
  // passeio interno de oeste para leste (mesmo trajeto da v5, invertido; termina no portão leste, voltado ao cais)
  [80.4, [21, 6.2, 71.0], [70, 4.4, 71.0], 46],
  [81.8, [42, 6.6, 71.2], [80, 3.6, 68.0], 48],
  [83.4, [66, 7.4, 71.4], [100, 2.4, 67.0], 50],
  [85.0, [90, 8.0, 71.2], [124, 1.6, 66.0], 52],
  [86.6, [114, 8.0, 71.0], [150, 3.0, 69.0], 50],
  [88.0, [140, 7.0, 71.0], [176, 5.2, 71.0], 48],
  [88.9, [161, 6.2, 71.0], [200, 6.2, 71.0], 46], // atravessa o portão leste (7,2 × 7,1 m)
  [89.4, [170, 6.6, 70.6], [208, 8.0, 64], 46],
  [90.0, [184, 20, 68], [222, 12, 44], 46],     // fora, junto ao cais: sobe e vira para o norte
  [91.6, [170, 72, 22], [84, 0, -36], 44],      // vira para noroeste sobre a base
  [93.6, [64, 92, -26], [-61, 4, 13.4], 42],     // voa até o galpão 5.000, que se ergue camada por camada
  [95.4, [-8, 52, 101.4], [-55, 5, 39.4], 42],      // contorna pelo sudeste: os 3 portões da fachada A voltados para a base
  [96.6, [-51.8, 8, 67], [-51.8, 6.6, 39.4], 46],  // alinhada com o oitão sul (eixo 1, vão A–B), cujo portão sobe
  // interior: entra pelo oitão sul (vão A–B), cruza a linha B entre os eixos 2 e 3 e segue pelo vão B–C, atrás do pórtico, até o portão norte
  [97.8, [-54.4, 7.4, 59.5], [-67.4, 5.5, 23.5], 46],
  [98.8, [-65.9, 8.2, 46.5], [-73.4, 4, -1.4], 46],
  [99.6, [-67.9, 8.8, 29.5], [-75.4, 3.4, -1.4], 48],  // pórtico chega com a ANM sobre o quadrante demarcado
  [101.0, [-67.4, 9.2, 21.5], [-77.3, 2.4, -1.4], 48], // o carro desloca para a fila C e a ANM desce no quadrante
  [101.8, [-67.9, 9.2, 16.5], [-77.3, 2.6, -1.4], 48], // ANM solta: o quadrante trava em amarelo
  [102.6, [-69.4, 9.2, 10.5], [-70.4, 7, -26.5], 48], // o pórtico vazio volta para o norte; a câmera vai atrás
  [104.0, [-70.9, 9, -6.5], [-71.4, 7.4, -46.5], 48],
  [105.4, [-71, 8.6, -34.7], [-71.4, 8, -66.5], 48], // atravessa o portão norte atrás do pórtico
  [106.0, [-70.8, 9.6, -43.6], [-78.8, 13, -90.6], 48],       // passa sob a viga do pórtico parado na área de troca, ainda olhando para o norte (só vira depois de passar as pernas)
  [106.8, [-70, 24, -66.6], [10, 2, -4.6], 46],            // sobe e vira: área de troca, galpão e a base
  [108.0, [-80, 70, -170], [20, 0, -40], 42],
  [109.6, [-120, 150, -270], [50, 0, -20], 40],
  [115.0, [-190, 250, -380], [70, 0, 0], 38],
];
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return p1.map((_, i) => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3));
}
// v5c: spline de Hermite no TEMPO (tangente = diferença central em segundos) — a velocidade é contínua nas chaves,
// sem o "anda e para" de antes (que freava a cada ponto-chave); as chaves e os enquadramentos são os mesmos
const PLAN_END = 15.8;
function camTan(j, c) {   // derivada (unidades/s) do componente c na chave j
  const k = CAM[j];
  if (k[0] <= PLAN_END) return Array.isArray(k[c]) ? k[c].map(() => 0) : 0;   // sai da planta 2D a partir do repouso
  const a = CAM[Math.max(0, j - 1)], b = CAM[Math.min(CAM.length - 1, j + 1)], dt = b[0] - a[0];
  return Array.isArray(k[c]) ? k[c].map((_, i) => (b[c][i] - a[c][i]) / dt) : (b[c] - a[c]) / dt;
}
function camAt(t) {
  let i = 0; while (i < CAM.length - 2 && t > CAM[i + 1][0]) i++;
  const k1 = CAM[i], k2 = CAM[i + 1];
  const u = clamp01((t - k1[0]) / (k2[0] - k1[0]));
  // trechos da planta 2D (câmera parada): interpolação linear sem curvas
  if (k2[0] <= PLAN_END) return { pos: lerp3(k1[1], k2[1], smooth(u)), target: lerp3(k1[2], k2[2], smooth(u)), fov: lerp(k1[3], k2[3], smooth(u)) };
  const h = k2[0] - k1[0], u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const herm = (c) => {
    const m1 = camTan(i, c), m2 = camTan(i + 1, c);
    if (!Array.isArray(k1[c])) return h00 * k1[c] + h10 * h * m1 + h01 * k2[c] + h11 * h * m2;
    return k1[c].map((v, d) => h00 * v + h10 * h * m1[d] + h01 * k2[c][d] + h11 * h * m2[d]);
  };
  return { pos: herm(1), target: herm(2), fov: herm(3) };
}

// ---------- guindaste ----------
const BOOM = { L: 52, footX: 2.2, footY: 6.0, sling: 4.2 };
function aimAt(target) {
  const [cx, cy, cz] = SPOTS.crane, dx = target[0] - cx, dz = target[2] - cz, r = Math.hypot(dx, dz);
  const slew = Math.atan2(-dz, dx), boom = Math.acos(Math.max(-1, Math.min(1, (r - BOOM.footX) / BOOM.L)));
  return { slew, boom, tipY: cy + BOOM.footY + BOOM.L * Math.sin(boom) };
}
const angLerp = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };
export const HANDOFFS = [31.0, 34.8, 41.8, 45.2].map(h => h + OP);

function operation(t) {
  const ship = SPOTS.reelShip, drop = SPOTS.drop, R = 5;
  const A = aimAt(ship), B = aimAt(drop);
  const pickDrop = (aim, c) => aim.tipY - c[1] - R - BOOM.sling;
  const highDrop = aim => aim.tipY - 38.5;
  const rest = { slew: A.slew, drop: 10 };
  const P = [
    [28.0, 30.0, rest.slew, A.slew, rest.drop, highDrop(A)],
    [30.0, 31.0, A.slew, A.slew, highDrop(A), pickDrop(A, ship)],      // desce na bobina do navio
    [31.0, 32.2, A.slew, A.slew, pickDrop(A, ship), highDrop(A)],      // iça (descomissionamento)
    [32.2, 33.8, A.slew, B.slew, highDrop(A), highDrop(B)],            // gira até o SPMT 1
    [33.8, 34.8, B.slew, B.slew, highDrop(B), pickDrop(B, drop)],      // pousa no SPMT 1
    [34.8, 35.8, B.slew, B.slew, pickDrop(B, drop), highDrop(B)],      // solta e sobe
    [35.8, 41.0, B.slew, B.slew, highDrop(B), highDrop(B)],            // aguarda o SPMT 2 (entra na vaga quando o SPMT 1 já virou)
    [41.0, 41.8, B.slew, B.slew, highDrop(B), pickDrop(B, drop)],      // desce na bobina nova
    [41.8, 42.8, B.slew, B.slew, pickDrop(B, drop), highDrop(B)],      // iça (comissionamento)
    [42.8, 44.2, B.slew, A.slew, highDrop(B), highDrop(A)],            // gira até o navio
    [44.2, 45.2, A.slew, A.slew, highDrop(A), pickDrop(A, ship)],      // pousa no berço do navio
    [45.2, 63.4, A.slew, A.slew, pickDrop(A, ship), highDrop(A)],
  ].map(p => [p[0] + OP, p[1] + OP, ...p.slice(2)]);
  let ph = P[0]; for (const p of P) if (t >= p[0]) ph = p;
  const u = smoother(range(t, ph[0], ph[1]));
  const slew = t < P[0][0] ? rest.slew : angLerp(ph[2], ph[3], u);
  const drop_ = t < P[0][0] ? rest.drop : lerp(ph[4], ph[5], u);
  const o = t - OP;
  const towardB = (o >= 32.2 && o < 42.8) ? (o < 33.8 ? smoother(range(o, 32.2, 33.8)) : 1) : (o >= 42.8 && o < 44.2 ? 1 - smoother(range(o, 42.8, 44.2)) : 0);
  const boom = lerp(A.boom, B.boom, towardB);
  const reelA = o < 31.0 ? 'ship' : o < 34.8 ? 'hook' : 'spmt1';
  const reelB = o < 41.8 ? 'spmt2' : o < 45.2 ? 'hook' : 'ship';
  // SPMT 1: espera na vaga (bobina pousada), sai e chega à zona de corte desacelerando nas curvas
  const p1 = poseOn(ROUTES.spmt1, spmt1S(t), 5);
  // SPMT 2: estacionado no cais ao sul desde o início (z = 130); segue reto até a vaga logo atrás do SPMT 1
  const p2 = ROUTES.spmt2.at(trapezoid(t, SPMT2_T[0], SPMT2_T[1], ROUTES.spmt2.L, 1.2));
  return {
    slew, boom, drop: drop_, reelA, reelB,
    spmt1: [p1.x, 0.25, p1.z], spmt1Ry: yawOf(p1.dx, p1.dz),
    spmt2: [p2[0], 0.25, p2[1]], spmt2Ry: Math.PI / 2,
    loaded: reelA === 'hook' || reelB === 'hook',
  };
}

// pêndulo amortecido da carga (física de time-lapse: operação ~9× acelerada → gravidade aparente 81×)
const G = 9.81 * 81, DT = 1 / 120, T0 = 27.9 + OP;
let swayCache = { k: -1, th: 0, om: 0 };
function swayAt(t) {
  const K = Math.max(0, Math.floor((t - T0) / DT));
  let { k, th, om } = swayCache;
  if (k < 0 || K < k) { k = 0; th = 0; om = 0; }
  for (; k < K; k++) {
    const tt = T0 + k * DT, h = 1 / 240;
    const sA = operation(tt - h).slew, sB = operation(tt).slew, sC = operation(tt + h).slew;
    let d2 = (sC - 2 * sB + sA); while (d2 > Math.PI) d2 -= 2 * Math.PI; while (d2 < -Math.PI) d2 += 2 * Math.PI;
    const acc = 32 * d2 / (h * h), op = operation(tt), Lc = Math.max(4, op.drop + (op.loaded ? 9.2 : 1.5));
    const alpha = -(G / Lc) * Math.sin(th) - (acc / Lc) * Math.cos(th) - 0.55 * om;
    om += alpha * DT; th += om * DT;
  }
  swayCache = { k: K, th, om };
  const op = operation(t), Lc = Math.max(4, op.drop + (op.loaded ? 9.2 : 1.5));
  const steady = HANDOFFS.reduce((m, h) => Math.min(m, smooth(Math.abs(t - h) / 0.9)), 1);
  return { off: 0.55 * Lc * Math.sin(th) * steady, angle: th * steady };
}

// ---------- corte de tramos ----------
function cutting(t) {
  const A = CUT.lineA, B = CUT.lineB;
  const feedA = A.feedV * Math.max(0, t - A.feed0);      // metros desenrolados desde o início da alimentação
  const done = A.cuts.filter(c => t >= c);
  const last = done.length ? done[done.length - 1] : A.feed0;
  const freeLen = Math.min(A.piece, A.feedV * (t - last)); // trecho além do ponto de corte
  // mandíbulas: fecham 0,5 s antes de cada corte e abrem em 0,6 s
  let jaw = 0; A.cuts.forEach(c => { if (t > c - 0.5 && t <= c) jaw = Math.max(jaw, smooth((t - (c - 0.5)) / 0.5)); else if (t > c && t < c + 0.6) jaw = Math.max(jaw, 1 - smooth((t - c) / 0.6)); });
  const reach = A.cuts.reduce((m, c) => Math.max(m, smooth(1 - Math.abs(t - (c - 0.3)) / 1.2)), 0); // braço desce para o corte
  const pieces = done.map((c, k) => ({ k, u: smoother((t - c) / 0.8) }));  // 0 = no ponto de corte, 1 = na pilha
  const feedB = B.feedV * Math.max(0, t - B.feed0);
  return { feedA, freeLen, jaw, reach, pieces, feedB };
}

// ---------- 2º guindaste (v5b): alinhado ao Parcel das Paredes (1º navio, ao norte), descomissiona uma bobina para os calços do cais ----------
// bobina (Ø 10 × 5 m) no convés de ré, entre o guindaste de bordo e os contêineres: centro local (−28; 8,4; 2,5); convés no mundo a y ≈ 2,7
export const CRANE2 = { pos: [215, 0.4, -90], pick: [252, 2.7, -81.5], pickLocal: [-28, 8.4, 2.5], place: [225, 0.25, -76], anmH: 10, sling: 4.2 };
function aimFrom(c, target) {
  const dx = target[0] - c[0], dz = target[2] - c[2], r = Math.hypot(dx, dz);
  const slew = Math.atan2(-dz, dx), boom = Math.acos(Math.max(-1, Math.min(1, (r - BOOM.footX) / BOOM.L)));
  return { slew, boom, tipY: c[1] + BOOM.footY + BOOM.L * Math.sin(boom) };
}
function crane2(t) {
  const C = CRANE2, A = aimFrom(C.pos, C.pick), B = aimFrom(C.pos, C.place);
  const pickDrop = (aim, y) => aim.tipY - (y + C.anmH) - C.sling;
  const high = aim => aim.tipY - 30;
  const t0 = T.crane2[0];
  const P = [   // [t0, t1, slew0, slew1, drop0, drop1, boom0→1 (0 = navio, 1 = cais)]
    [-0.6, 0.5, A.slew, A.slew, high(A), pickDrop(A, C.pick[1]), 0, 0],    // desce o gancho sobre a ANM no convés
    [0.5, 1.3, A.slew, A.slew, pickDrop(A, C.pick[1]), high(A), 0, 0],     // iça
    [1.3, 3.0, A.slew, B.slew, high(A), high(B), 0, 1],                    // gira e recolhe a lança até o cais
    [3.0, 3.8, B.slew, B.slew, high(B), pickDrop(B, C.place[1]), 1, 1],    // pousa sobre os calços
    [3.8, 4.6, B.slew, B.slew, pickDrop(B, C.place[1]), high(B), 1, 1],    // solta e sobe
  ].map(p => [p[0] + t0, p[1] + t0, ...p.slice(2)]);
  let ph = P[0]; for (const p of P) if (t >= p[0]) ph = p;
  const u = smoother(range(t, ph[0], ph[1]));
  const before = t < P[0][0];
  const slew = before ? A.slew : angLerp(ph[2], ph[3], u);
  const drop = before ? high(A) : lerp(ph[4], ph[5], u);
  const boom = lerp(A.boom, B.boom, before ? 0 : lerp(ph[6], ph[7], u));
  const anm = t < t0 + 0.5 ? 'ship' : t < t0 + 3.8 ? 'hook' : 'quay';   // (bobina)
  // balanço curto da carga: amortecido, ligado à aceleração do giro (forma fechada, sem estado)
  const g = range(t, t0 + 1.3, t0 + 3.0), sw = anm === 'hook' ? 0.9 * Math.sin(Math.PI * g) * Math.exp(-2.2 * g) - 0.35 * Math.sin(5.5 * Math.max(0, t - (t0 + 3.0))) * Math.exp(-3 * Math.max(0, t - (t0 + 3.0))) : 0;
  return { slew, boom, drop, sway: { off: sw, angle: sw / 18 }, anm };
}

// ---------- galpões (v5b) ----------
// galpão 5.000 no O11 da planta: centro (−61,4; −45,9), girado 90° (eixo 1 ao sul, eixo 15 e área de troca ao norte, fachada A a oeste)
// local (x ao longo do galpão, z da linha B para a C) → mundo (cx + z, cz − x)
// v5c: espelhado (escala z = −1) para a fachada A (3 portões) ficar voltada para dentro da base (leste), mantendo o eixo 15 ao norte
// local (x, z) → mundo (cx − z, cz − x) · v5c: lote 59,4 m ao sul (cz −45,9 → 13,5), fora da expansão futura
export const G5 = { cx: -61.4, cz: 13.5, ry: Math.PI / 2, mirror: true, length: 97.4, xExchange: 53.5, xDest: 14.93, dest: 26, lane: 10.25, rowDest: 15.9, rb: 1.25 };
export const g5World = (x, y, z) => [G5.cx - z, y, G5.cz - x];
export const J5 = { in: [95.8, 99.6], shift: [99.6, 100.4], low: [100.4, 101.4], rel: [101.4, 101.7], up: [101.7, 102.4], out: [102.4, 105.6] };
function job5(t) {   // pórtico 50 t: vem carregado da área de troca, pousa a ANM no quadrante e sai vazio pelo portão norte
  const XE = G5.xExchange, XD = G5.xDest, TL = G5.lane - G5.rb, TS = G5.rowDest - G5.rb, HUP = 8.3, HENG = 5.2, HCAR = 7.6;
  const x = t < J5.out[0] ? lerp(XE, XD, trapezoid(t, J5.in[0], J5.in[1], 1, 1.0)) : lerp(XD, XE, trapezoid(t, J5.out[0], J5.out[1], 1, 1.0));
  const trolley = lerp(TL, TS, smoother(range(t, J5.shift[0], J5.shift[1])));
  const hook = t < J5.low[1] ? lerp(HCAR, HENG, smoother(range(t, J5.low[0], J5.low[1]))) : lerp(HENG, HUP, smoother(range(t, J5.up[0], J5.up[1])));
  const load = t < J5.rel[0] + 0.15 ? 1 : 0;
  return { x, trolley, hook, load, atDest: !load, mark: smooth(range(t, J5.in[1] - 2.2, J5.in[1] - 0.8)), lock: smooth(range(t, J5.rel[0], J5.rel[1] + 0.3)), t };
}
function galpoes(t) {
  const M = T.galMain, G = T.gal5000;
  return {
    main: {
      cut: 0,                                                                               // v5b: a cobertura não abre; entra e sai pelos portões
      doorW: smooth(range(t, M[0] - 0.6, M[0] + 0.7)), doorE: smooth(range(t, M[1] - 1.9, M[1] - 0.7)),
      lights: smooth(range(t, M[0] + 0.5, M[0] + 1.2)) * (1 - smooth(range(t, M[1] - 0.4, M[1] + 0.4))),
      t: t - (M[0] + 0.2),                                                                  // relógio da ponte rolante: a ANM é içada quando a câmera passa
    },
    g5: {
      // a câmera vem do galpão principal: o galpão pronto se desfaz em camadas (0,6 s) e é erguido de novo, da fundação à cobertura
      build: smoother(range(t, 92.8, 96.2)),   // v5c: até ser apresentado é só a área demarcada; ergue-se da fundação à cobertura
      cut: 0,
      doorW: smooth(range(t, 95.8, 96.8)), doorE: 1, doorA: [0, 1, 2].map(k => smooth(range(t, 96.0 + 0.25 * k, 96.6 + 0.25 * k))),
      lights: smooth(range(t, 96.4, 97.0)) * (1 - smooth(range(t, G[1] - 0.4, G[1] + 0.6))),
      job: job5(t),
      gantry: job5(t),
    },
  };
}
// ---------- navios: os três chegam pelo mesmo rumo (de leste para oeste), giram 90° para boreste e atracam de lado ----------
const TURN_R = 55, SLIDE = 42, APPROACH = 260, SAIL = 6.6, HOLD = 0.3, SLIDE_T = 2.9, SHIP_T0 = { third: 16.3, parcel: 16.8, mosq: 17.3 };
function berthing(spot, t0, sail = SAIL, hold = HOLD, slide = SLIDE_T) {
  const xs = spot.x + SLIDE, zb = spot.z;
  const A = [xs + TURN_R, zb + TURN_R], C = [xs + TURN_R, zb];
  const Lstraight = APPROACH, Larc = Math.PI / 2 * TURN_R, L = Lstraight + Larc;
  const t1 = t0 + sail, t2 = t1 + hold, t3 = t2 + slide;
  const at = (s) => {   // s em [0, L]: reta (rumo oeste) e arco (rumo oeste → norte)
    if (s < Lstraight) return { x: A[0] + (Lstraight - s), z: A[1], ry: Math.PI };
    const th = (s - Lstraight) / TURN_R;   // 0 → π/2
    return { x: C[0] - TURN_R * Math.sin(th), z: C[1] + TURN_R * Math.cos(th), ry: Math.PI - th };
  };
  return (t) => {
    if (t <= t1) {
      const u = range(t, t0, t1), s = L * (1 - Math.pow(1 - u, 1.5));   // entra navegando e desacelera até parar no fim do giro
      const p = at(s), v = 1.5 * Math.pow(1 - u, 0.5);                                 // velocidade relativa (esteira)
      return { ...p, v: Math.min(1, v), phase: s < Lstraight ? 0 : 1, slide: 0 };
    }
    const k = smoother(range(t, t2, t3));                                  // deslocamento lateral até o cais (propulsores)
    return { x: xs - SLIDE * k, z: zb, ry: Math.PI / 2, v: 0, phase: t < t2 ? 1 : (k < 1 ? 2 : 3), slide: k };
  };
}
const BERTH = {   // ordem norte → sul: a popa de quem gira se afasta de quem ainda vem
  third: berthing(SPOTS.third, SHIP_T0.third),
  parcel: berthing(SPOTS.parcel, SHIP_T0.parcel),
  mosq: berthing(SPOTS.mosq, SHIP_T0.mosq),
};
export const SHIP_ROUTES = Object.fromEntries(Object.entries({ third: SPOTS.third, parcel: SPOTS.parcel, mosq: SPOTS.mosq }).map(([k, sp]) => {
  const xs = sp.x + SLIDE, zb = sp.z, pts = [];
  for (let i = 0; i <= 40; i++) pts.push([xs + TURN_R + APPROACH * (1 - i / 40), zb + TURN_R]);
  for (let i = 1; i <= 24; i++) { const th = i / 24 * Math.PI / 2; pts.push([xs + TURN_R - TURN_R * Math.sin(th), zb + TURN_R * Math.cos(th)]); }
  return [k, { pts, berth: [sp.x, zb], slideFrom: xs }];
}));
// rebocador do Parcel das Paredes (coordenadas locais do navio: x = proa, z = boreste)
function tugLocal(t, b) {
  const t0 = SHIP_T0.third, tPush0 = t0 + SAIL - 1.6, tPush1 = t0 + SAIL, tBack = t0 + SAIL + HOLD + SLIDE_T;
  // escolta a boreste; no fim do giro vira a proa para o casco e empurra durante o deslocamento lateral; depois se afasta
  // gira a 31 m do eixo (a quina mais próxima passa a 15 m do costado) e só então encosta
  const a = smoother(range(t, tPush0, tPush0 + 1.1)), d = smoother(range(t, tPush0 + 1.0, tPush1 + 0.25)), c = smoother(range(t, tBack, tBack + 2.2));
  const x = lerp(-30, 4, a), ry = lerp(0, Math.PI / 2, a), z = lerp(31, 25.2, d);
  return { x, z: lerp(z, 62, c), ry, v: b.v };
}
function ships(t) {
  const out = {};
  for (const k of ['mosq', 'parcel', 'third']) out[k] = BERTH[k](t);
  out.tug = tugLocal(t, out.third);
  return out;
}
// varredura: plano vertical perpendicular ao rumo lateral da câmera; a barra entra fora do quadro e sai do outro lado
export const SWEEP = { dir: [0.968, 0, 0.25], from: -1150, to: 1350 };
function sweepAt(t) {
  const u = range(t, T.real[0], T.real[1]);
  if (u <= 0) return SWEEP.from - 5000;
  if (u >= 1) return SWEEP.to + 5000;
  // rápida fora do quadro, calma sobre a base: senh com o meio lento
  const k = 2.6, g = 0.5 + 0.5 * Math.sinh(k * (2 * smooth(u) - 1)) / Math.sinh(k);
  return lerp(SWEEP.from, SWEEP.to, g);
}

function story(t) {
  t = Math.max(0, Math.min(DURATION4, t));
  const real = smooth(range(t, T.real[0], T.real[1]));
  const trucks = [0, 0.5].map(ph => { const s = (t * 7 + ph * ROUTES.truckLoop.L) % ROUTES.truckLoop.L; const p = poseOn(ROUTES.truckLoop, s, 3.5); return { x: p.x, z: p.z, ry: yawOf(p.dx, p.dz) }; });
  const flowOut = 1 - smooth(range(t, T.cardC[1] - 0.4, T.cardC[1] + 1.0));
  return {
    t,
    cam: camAt(t),
    paper: smooth(range(t, 0, 1.2)),
    paperDark: smooth(range(t, T.paperDark[0], T.paperDark[1])),
    draw: range(t, T.draw[0], T.draw[1]),     // a ordem e o ritmo do traço ficam no world.js (grupos)
    wire: smooth(range(t, T.wire[0], T.wire[1])),
    rise: smoother(range(t, T.rise[0], T.rise[1])),
    real,
    sweepX: sweepAt(t),
    wireMix: 1 - smooth(range(t, T.real[0] + 0.3, T.real[0] + 1.6)),   // brilho do neon some antes da barra chegar à base (o lado real não estoura)
    sweepGlow: smooth(range(t, T.real[0], T.real[0] + 0.25)) * (1 - smooth(range(t, T.real[1] - 0.25, T.real[1]))),
    dusk: smoother(range(t, T.dusk[0], T.dusk[1])),
    flowDecom: smooth(range(t, FLOWS.decom.t0, FLOWS.decom.t1)) * flowOut,
    flowCom: smooth(range(t, FLOWS.com.t0, FLOWS.com.t1)) * flowOut,
    routes: smooth(range(t, 16.6, 17.6)) * (1 - smooth(range(t, 26.4, 27.2))),
    zones: ZONES.map(z => zoneLevel(t, z)),
    ships: ships(t),
    trucks,
    op: { ...operation(t), sway: swayAt(t) },
    cut: cutting(t),
    bob: { roll: 0.003 * Math.sin(0.7 * t + 1.1), pitch: 0.0018 * Math.sin(0.52 * t), heave: 0.04 * Math.sin(0.61 * t) },
    crane2: crane2(t),
    gal: galpoes(t),
  };
}

// ---------- tempo do vídeo (v5) → tempo da história (v4) ----------
// [t5_início, t5_fim, t4_início, t4_fim]; fora dos trechos, deslocamento constante do último
const REMAP = [
  [0, 7.6, 0, 7.6],          // abertura
  [7.6, 12.6, 7.6, 7.6],     // evolução da base (overlay sobre a folha; o 3D fica parado)
  [12.6, 17.0, 7.6, 15.6],   // desenho da planta 2D, 1,8× mais rápido
  [17.0, 38.8, 15.6, 37.4],  // wireframe, navios, varredura, título
  [38.8, 44.4, 37.4, 44.2],  // setorização, 1,2× mais rápida
  [44.4, 115.2, 44.2, 115.0],// cais (norte → sul), operação, corte, armazenagem, galpões, entardecer, cartela
];
export const DURATION = 115.2;
function toStoryLinear(t5) {
  for (const [a, b, c, d] of REMAP) if (t5 <= b) return t5 <= a ? c : c + (d - c) * (t5 - a) / (b - a);
  const [, b, , d] = REMAP[REMAP.length - 1]; return d + (t5 - b);
}
// v5c: nas emendas do REMAP o ritmo muda numa rampa linear de ±0,4 s (área preservada: fora das rampas o mapa é idêntico),
// sem o tranco de velocidade que havia de um quadro para o outro (ex.: fim da setorização, 1,2× → 1×)
const RAMP = 0.4, STEP = 1 / 600;
const RATE = REMAP.map(([a, b, c, d]) => (d - c) / (b - a));
function rateAt(t5) {
  for (let i = 0; i < REMAP.length; i++) {
    const [a, b] = REMAP[i];
    if (i > 0 && Math.abs(t5 - a) < RAMP) return lerp(RATE[i - 1], RATE[i], (t5 - (a - RAMP)) / (2 * RAMP));
    if (t5 <= b - (i < REMAP.length - 1 ? RAMP : -1e9)) return RATE[i];
  }
  return RATE[RATE.length - 1];
}
const STORY_TAB = (() => { const n = Math.ceil(REMAP[REMAP.length - 1][1] / STEP) + 2, tab = new Float64Array(n); tab[0] = toStoryLinear(0);
  for (let k = 1; k < n; k++) { const t0 = (k - 1) * STEP; tab[k] = tab[k - 1] + 0.5 * (rateAt(t0) + rateAt(t0 + STEP)) * STEP; } return tab; })();
export function toStory(t5) {
  if (t5 <= 0) return toStoryLinear(0);
  const x = t5 / STEP, k = Math.floor(x);
  if (k + 1 >= STORY_TAB.length) return toStoryLinear(t5);
  return STORY_TAB[k] + (STORY_TAB[k + 1] - STORY_TAB[k]) * (x - k);
}
export function toVideo(t4) {   // inverso (para exportar marcos aos overlays/trilha); na pausa devolve o fim da pausa
  for (const [a, b, c, d] of REMAP) if (t4 <= d && d > c) return t4 <= c ? a : a + (b - a) * (t4 - c) / (d - c);
  const [, b, , d] = REMAP[REMAP.length - 1]; return b + (t4 - d);
}
export const EVO = [7.6, 12.6];
export function stateAt(t5) {
  t5 = Math.max(0, Math.min(DURATION, t5));
  const s = story(toStory(t5));
  s.t5 = t5;
  s.evo = range(t5, EVO[0], EVO[1]);
  return s;
}
export { arcPath, poseOn, timedPath };
// exporta os marcos para os overlays (python) e a trilha: node tools/export_timeline.mjs
