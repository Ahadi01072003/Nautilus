// HUD: etiquetas 3D dos serviços (ponto + linha-guia + painel). Reescrito na Task 13 (test_hud_reserved);
// até lá, um HUD vazio com a mesma interface usada por main.js.
export function createHud(root, extra = {}) {
  const el = root.querySelector('#hud');
  return { el, extra, update(/* s, project */) {} };
}
