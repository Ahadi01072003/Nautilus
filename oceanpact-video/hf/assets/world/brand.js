// Marca v2 (paleta A do cliente): petróleo de base, verde e ciano de acento, lima só na palavra-chave.
// Fonte única: Montserrat 400/600/800 local (OFL). HDRIs CC0 por hora do dia. Ver hf/assets/tex/LICENSES.md.
export const BRAND = Object.freeze({
  petroleo: '#01425C',
  deep: '#00222F',
  green: '#8fc347',
  cyan: '#3fd0e0',
  lime: '#c6f25a',
  white: '#FFFFFF',
  ice: '#EEF3F5',
  // cores de função: só em fluxos finos e luminosos do cais
  flows: Object.freeze({ diesel: '#f2a93b', water: '#7fd4ff', power: '#ffd84a', waste: '#9fb3a5' }),
  font: 'Montserrat',
  // entrada por palavra (curva da cartela, usada no filme inteiro)
  word: Object.freeze({ dur: 0.45, stagger: 0.06, y: 22, blur: 6, ease: 'power3.out', pop: 'back.out(3)' }),
});

// HDRIs (caminhos relativos a hf/). Quatro humores distintos, todos Poly Haven CC0.
export const HDRI = Object.freeze({
  dawn: 'assets/tex/hdri/blouberg_sunrise_2_1k.hdr',
  day: 'assets/tex/hdri/quarry_01_1k.hdr',
  golden: 'assets/tex/hdri/venice_sunset_1k.hdr',
  dusk: 'assets/tex/hdri/kiara_1_dawn_1k.hdr',
});

const WEIGHTS = [400, 600, 800];
let fontsReady = null;

// Registra e carrega os três pesos antes de qualquer decalque em canvas ou texto do HUD.
// Fora do navegador (testes em Node) não há o que carregar.
export function loadFonts() {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return Promise.resolve();
  if (!fontsReady) {
    fontsReady = Promise.all(WEIGHTS.map(w => {
      const url = new URL(`../fonts/Montserrat-${w}.woff2`, import.meta.url).href;
      const face = new FontFace(BRAND.font, `url(${url}) format('woff2')`, { weight: String(w), style: 'normal' });
      document.fonts.add(face);
      return face.load();
    })).then(() => document.fonts.ready).then(() => undefined);
  }
  return fontsReady;
}
