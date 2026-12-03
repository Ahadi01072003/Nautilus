// timeline.js — tabela de beats do roteiro (spec, seção 6). FONTE ÚNICA dos tempos e textos:
// o diretor 3D (director.js), as etiquetas (hud.js), os títulos HyperFrames (make_overlays.py)
// e o áudio (make_audio.py, via timeline.json) leem daqui. Tempos em segundos.
//
// Convenções de texto:
//   *palavra*  → a única palavra de ênfase da frase, em Instrument Serif itálico
//   " / "      → quebra de exibição: as partes aparecem uma após a outra (máx. 7 palavras na tela)
//   title/cond → etiqueta 3D do serviço: nome e condição técnica (linha em itálico)

export const DURATION = 135;

export const ACTS = [
  { id: 1, name: 'Faísca', t0: 0, t1: 14 },
  { id: 2, name: 'O cais conecta', t0: 14, t1: 36 },
  { id: 3, name: 'Raio-X', t0: 36, t1: 86 },
  { id: 4, name: 'Simultaneidade', t0: 86, t1: 108 },
  { id: 5, name: 'Prova e partida', t0: 108, t1: 135 },
];

// [id, t0, t1, act, code, title, cond, text]
const ROWS = [
  // Ato 1 · Faísca
  ['spark', 0, 4, 1, null, null, null, null],
  ['symbol', 4, 8, 1, null, null, null, null],
  ['under-open', 8, 14, 1, null, null, null, 'Cada dia parado / é um dia *fora* de operação.'],
  // Ato 2 · O cais conecta
  ['yard', 14, 20, 2, null, null, null, 'Manutenção completa. Com a embarcação *atracada*.'],
  ['s3.1', 20, 24, 2, '3.1', 'Abastecimento de combustível', 'por linha ou caminhão-tanque', null],
  ['s3.2', 24, 27, 2, '3.2', 'Água potável', 'com medição', null],
  ['s3.4', 27, 31, 2, '3.4', 'Energia de terra', 'shore power', null],
  ['s3.3', 31, 36, 2, '3.3', 'Resíduos', 'coleta segregada e documentada', null],
  // Ato 3 · Raio-X
  ['xray-in', 36, 40, 3, null, null, null, 'Por dentro, cada *sistema*.'],
  ['s1.1', 40, 44, 3, '1.1', 'Soldagem e reparos estruturais', 'trabalho a quente com permissão', null],
  ['s1.2', 44, 48, 3, '1.2', 'Motores auxiliares, bombas e geradores', null, null],
  ['s1.3', 48, 51, 3, '1.3', 'Manutenção elétrica', 'com bloqueio e etiquetagem', null],
  ['s1.4', 51, 54, 3, '1.4', 'Hidráulica e tubulações', null, null],
  ['s6.1', 54, 58, 3, '6.1', 'Combate a incêndio', null, null],
  ['s6.2', 58, 62, 3, '6.2', 'Limpeza de tanques', 'espaço confinado monitorado', null],
  ['s6.3', 62, 65, 3, '6.3', 'Ventilação e climatização', null, null],
  ['s6.4', 65, 68, 3, '6.4', 'Automação e instrumentação', null, null],
  ['s2.3', 68, 71, 3, '2.3', 'Tratamento anticorrosivo', null, null],
  ['s2.1', 71, 74, 3, '2.1', 'Pintura do costado', 'acima da linha d’água', null],
  ['s2.4', 74, 77, 3, '2.4', 'Reparos no convés', null, null],
  ['s2.2', 77, 86, 3, '2.2', 'Inspeção subaquática', 'mergulhadores ou ROV, em áreas autorizadas', null],
  // Ato 4 · Simultaneidade
  ['s4.1', 86, 90, 4, '4.1', 'Içamento', 'com plano de içamento', null],
  ['s4.2', 90, 93, 4, '4.2', 'Instalação de máquinas e acessórios', null, null],
  ['s4.3', 93, 96, 4, '4.3', 'Movimentação de módulos e contêineres', null, null],
  ['s4.4', 96, 99, 4, '4.4', 'Cargas e sobressalentes', null, null],
  ['climax', 99, 108, 4, null, null, null, 'Tudo em *uma* janela de atracação.'],
  // Ato 5 · Prova e partida
  ['s5.1', 108, 111, 5, '5.1', 'Ensaios não destrutivos', 'visual, LP, PM, ultrassom', null],
  ['s5.2', 111, 114, 5, '5.2', 'Teste de carga', 'com certificação', null],
  ['s5.3', 114, 116, 5, '5.3', 'Calibração de instrumentos', null, null],
  ['s5.4', 116, 119, 5, '5.4', 'Salvatagem', 'por prestador habilitado', null],
  ['seals', 119, 124, 5, null, null, null, 'Cada serviço termina em *prova*.'],
  ['depart', 124, 130, 5, null, null, null, 'Segurança · Agilidade · Equipe · Infraestrutura'],
  ['sign', 130, 135, 5, null, null, null, 'Seu parceiro estratégico para operações offshore'],
];

export const BEATS = ROWS.map(([id, t0, t1, act, code, title, cond, text]) =>
  Object.freeze({ id, t0, t1, act, code, title, cond, text }));

const BY_ID = new Map(BEATS.map(b => [b.id, b]));
export const beat = (id) => {
  const b = BY_ID.get(id);
  if (!b) throw new Error(`beat desconhecido: ${id}`);
  return b;
};
export const beatsAt = (t) => BEATS.filter(b => t >= b.t0 && t < b.t1);
export const SERVICES = BEATS.filter(b => b.code);

// Instantes de match cut, em que a câmera pode saltar de um quadro para o outro:
// 0:08 — o símbolo vira linha d'água e o plano passa para baixo d'água (a câmera já está lá: sem salto);
// 1:48 — corte por forma do clímax para o macro do ensaio (esfera de zona → ponto do ensaio, nos títulos);
// 1:49,7 — corte por forma no 5.1: a linha da trinca nas partículas magnéticas vira a linha de base do ultrassom.
export const CUTS = [8, 108, 109.7];

// Áreas da tela reservadas aos títulos HyperFrames ({ id, t0, t1, rect: [x0, y0, x1, y1] } em px de 1920×1080): quem as
// mede e grava em timeline.json › reserved é tools/make_overlays.py; as etiquetas 3D (hud.js) desviam delas.

// Eventos de áudio (preenchidos na Task 15).
export const audioEvents = () => [];
