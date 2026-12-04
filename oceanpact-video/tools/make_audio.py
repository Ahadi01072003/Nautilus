# python3 tools/make_audio.py — trilha temporária + SFX sincronizados por evento (spec §5 Som).
#   Lê hf/assets/timeline.json (events, audioEnv.under, motionEvents) e hf/assets/tracks.json (posição dos cartões,
#   para o pan dos tiques do HUD). Escreve hf/assets/audio/trilha.wav (48 kHz, estéreo, 16 bits, duração de timeline.json) e
#   hf/assets/audio/events_rendered.json (onde cada som caiu: o ponto de sincronia de fato colocado no buffer).
#   Só numpy; determinístico (cada som tem semente derivada do tipo e do instante).
#
#   Ponto de sincronia (t do evento): riser → termina em t (com um respiro de 40 ms antes da batida); whoosh → pico em t
#   (a varredura 'scan' começa em t); hum/bubbles/weld/crane/water → começam em t e duram dur; demais → ataque em t.
#   Barramentos: música e sons do mundo 3D passam pelo passa-baixa de 600 Hz quando a câmera está debaixo d'água
#   (audioEnv.under); interface (tiques, whooshes dos títulos, impactos, carimbos, risers) e transições de água ficam
#   secos. A música abaixa ~6 dB sob impactos e carimbos e abre um vazio de 0,2 s antes do impacto do clímax.
#
#   A música é TEMPORÁRIA (a do cliente entra no lugar): 100 BPM, Ré menor, Dm(add9)–B♭maj7–F–C/E, com seções presas
#   aos momentos do filme (as batidas fortes caem nas revelações) e cadência final B♭–C–Ré maior na assinatura.
import json, wave, zlib
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
HF = ROOT / 'hf'
OUT = HF / 'assets' / 'audio'
SR = 48000
TL = json.loads((HF / 'assets' / 'timeline.json').read_text())
DUR = float(TL['duration'])
BEATS_ = {b['id']: b for b in TL['beats']}
ACTS_ = {a['key']: a for a in TL['acts']}
def rel(bid, dt=0.0):
    """Tempo do roteiro: início do beat + dt (como timeline.js › rel); nenhum segundo literal de roteiro aqui."""
    return BEATS_[bid]['t0'] + dt
def act(key): return ACTS_[key]['t0']
OPEN_K = rel('under-open') / 8.0          # a abertura foi desenhada em 8 s e cabe antes de under-open (make_overlays.py)
N = int(round(DUR * SR))
TR = json.loads((HF / 'assets' / 'tracks.json').read_text()) if (HF / 'assets' / 'tracks.json').exists() else {}


# ---------------------------------------------------------------- utilidades
def rng(*key):
    return np.random.default_rng(zlib.crc32(repr(key).encode()))

def tt(d):
    return np.arange(max(1, int(round(d * SR)))) / SR

def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)

def filt(x, lo=None, hi=None, order=2):
    """Filtro de magnitude Butterworth por FFT (fase zero). Usar em ruído estacionário ANTES do envelope."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    g = np.ones_like(f)
    if hi: g = g / np.sqrt(1 + (f / hi) ** (2 * order))
    if lo: g = g / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    X = np.fft.rfft(x, axis=0)
    return np.fft.irfft(X * (g if x.ndim == 1 else g[:, None]), n, axis=0)

def noise(r, d, lo=None, hi=None, order=2):
    n = max(1, int(round(d * SR)))
    x = r.standard_normal(n + 2048)
    y = filt(x, lo, hi, order)[1024:1024 + n]
    return y / (np.std(y) + 1e-12)

def sweep(r, d, f0, f1, q=1.0, shape=None):
    """Ruído numa banda (gaussiana em oitavas, largura q) cujo centro anda de f0 a f1 seguindo shape(x∈[0,1])∈[0,1]."""
    n = max(1, int(round(d * SR)))
    nf, hop = 1024, 256
    x = r.standard_normal(n + nf)
    fr = 1 + (len(x) - nf) // hop
    idx = np.arange(nf)[None, :] + hop * np.arange(fr)[:, None]
    win = np.hanning(nf)
    F = np.fft.rfft(x[idx] * win, axis=1)
    fq = np.fft.rfftfreq(nf, 1 / SR)
    pos = np.linspace(0, 1, fr)
    pos = shape(pos) if shape else pos
    fc = f0 * (f1 / f0) ** pos
    G = np.exp(-0.5 * (np.log2(np.maximum(fq, 1)[None, :] / fc[:, None]) / q) ** 2)
    y = np.zeros(len(x))
    np.add.at(y, idx, np.fft.irfft(F * G, nf, axis=1) * win)
    y = y[nf // 2:nf // 2 + n]
    return y / (np.std(y) + 1e-12)

def fades(x, a=0.005, b=0.01):
    n = len(x); x = x.copy()
    na, nb = min(n, int(a * SR)), min(n, int(b * SR))
    if na > 1: x[:na] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, na))
    if nb > 1: x[-nb:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, nb))
    return x

def dec(d, tau, att=0.0015):
    t = tt(d)
    e = np.exp(-t / tau)
    na = int(att * SR)
    if na > 1: e[:na] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, na))
    return e

def osc(f, d, phase=0.0):
    """Senoide com frequência constante ou curva (array) — fase integrada."""
    if np.isscalar(f):
        return np.sin(2 * np.pi * f * tt(d) + phase)
    return np.sin(2 * np.pi * np.cumsum(f) / SR + phase)

def pad_to(x, n):
    return x[:n] if len(x) >= n else np.concatenate([x, np.zeros(n - len(x))])

def norm(x, peak=1.0):
    m = np.abs(x).max()
    return x * (peak / m) if m > 0 else x

def pan2(x, p):
    """Mono → estéreo, pan de potência constante; p ∈ [−1, 1] (escalar ou curva)."""
    if x.ndim == 2: return x
    a = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], axis=1) * np.sqrt(2)


# ---------------------------------------------------------------- SFX (cada um devolve (som, índice de sincronia))
def sfx_tick(r, v):
    if v == 'hud':        # dois tons de interface (subida curta)
        a = osc(1320, 0.07) * dec(0.07, 0.022)
        b = osc(1980, 0.09) * dec(0.09, 0.03)
        x = pad_to(a, 4800); x[1680:1680 + len(b)] += 0.8 * b[:4800 - 1680]
        return x, 0
    if v == 'land':       # pouso: baque grave + toque
        x = osc(140 * (1 + 0.6 * np.exp(-tt(0.18) / 0.02)), 0.18) * dec(0.18, 0.05) + 0.35 * osc(2400, 0.18) * dec(0.18, 0.015)
        return x, 0
    if v == 'pump':       # bomba de teste: sopro pneumático
        x = noise(r, 0.16, 300, 1500) * dec(0.16, 0.04, 0.004) * 0.6 + osc(92, 0.16) * dec(0.16, 0.05)
        return x, 0
    if v == 'ok':         # confirmação: duas notas (Ré6 → Lá6)
        a = (osc(1175, 0.25) + 0.2 * osc(2350, 0.25)) * dec(0.25, 0.07)
        b = (osc(1760, 0.35) + 0.2 * osc(3520, 0.35)) * dec(0.35, 0.11)
        x = pad_to(a, int(0.42 * SR)); x[3360:3360 + len(b)] += b[:len(x) - 3360]
        return x * 0.8, 0
    if v in ('zone', 'ping'):   # sonar: ping com leve queda de altura e eco
        f0 = 1400 if v == 'zone' else 2100
        d = 0.6
        p = osc(f0 * (1 - 0.03 * tt(d) / d), d) * dec(d, 0.12 if v == 'zone' else 0.08)
        x = pad_to(p, int(0.9 * SR)); k = int(0.19 * SR); x[k:k + len(p)] += 0.32 * p[:len(x) - k]
        return x, 0
    if v == 'pillar':     # toque metálico (parciais inarmônicos)
        d = 0.6
        x = sum(g * osc(1180 * m, d) * dec(d, tau) for m, g, tau in ((1, 1, 0.22), (2.71, 0.4, 0.12), (5.43, 0.15, 0.06)))
        return x * 0.8, 0
    if v == 'spark':      # faísca de luz: brilho curto
        d = 0.3
        x = (osc(4200, d) + 0.4 * osc(6300, d)) * dec(d, 0.06) + 0.25 * noise(r, d, 3000, 9000) * dec(d, 0.01)
        return x * 0.7, 0
    if v == 'line':       # linha d'água que se acende
        d = 0.5
        x = (osc(2600, d) + 0.3 * osc(2600 * 2.76, d)) * dec(d, 0.15)
        return x * 0.7, 0
    if v == 'node':
        return osc(2900, 0.06) * dec(0.06, 0.012, 0.002), 0
    # 'word' e padrão: blip macio, quase todo abaixo de 3 kHz
    return (osc(1850, 0.08) + 0.12 * osc(3700, 0.08)) * dec(0.08, 0.018, 0.002), 0

def sfx_whoosh(r, d, v):
    d = max(0.25, d or 0.8)
    if v == 'scan':       # varredura sustentada do raio-X: banda que sobe devagar + brilho tonal trêmulo (começa em t)
        t = tt(d)
        nz = sweep(r, d, 600, 4200, 0.8, lambda x: x ** 0.8)
        tone = (osc(880, d) + 0.6 * osc(1320, d) + 0.25 * osc(2640, d)) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t))
        x = 0.55 * nz + 0.18 * tone
        e = np.minimum(1, t / 0.35) * np.minimum(1, (d - t) / 0.7)
        return pan2(x * e, np.linspace(-0.6, 0.6, len(x))), 0
    p = {'air': 0.55, 'long': 0.55, 'soft': 0.5, 'cam': 0.6}.get(v, 0.62)
    lo, hi, q = {'air': (500, 5000, 1.0), 'long': (280, 3600, 0.8), 'soft': (800, 2600, 0.9), 'cam': (240, 2800, 0.9)}.get(v, (400, 4500, 0.9))
    x01 = np.linspace(0, 1, int(round(d * SR)))
    sh = np.where(x01 < p, (x01 / p) ** 2, ((1 - x01) / (1 - p)) ** 1.6)
    nz = sweep(r, d, lo, hi, q, lambda u: np.interp(u, x01, sh))
    body = noise(r, d, 60, 260) * 0.35 if v in ('long', 'cam') else 0
    x = (nz + body) * sh
    k = int(p * len(x))
    return pan2(x, np.linspace(-0.55, 0.55, len(x)) * (1 if r.random() < 0.5 else -1)), k

def sfx_riser(r, d):
    d = max(0.3, d)
    t = tt(d); n = len(t); x01 = t / d
    nz = sweep(r, d, 250, 7000, 0.7, lambda u: u ** 1.5)
    f = mtof(50) * 2 ** x01
    tone = sum(osc(f * c, d) for c in (0.9965, 1.0, 1.0035)) / 3 + 0.3 * osc(2 * f, d)
    e = x01 ** 2.2
    cut = np.clip((d - t - 0.04) / 0.08, 0, 1)        # cai a zero 40 ms antes da batida (o respiro)
    x = (0.7 * nz + 0.35 * tone) * e * cut
    return pan2(x, 0.25 * np.sin(2 * np.pi * 0.7 * t)), n

def sfx_impact(r, v):
    if v == 'deep':
        d = 3.0
        f = 38 + 72 * np.exp(-tt(d) / 0.09)
        sub = osc(f, d) * dec(d, 1.1, 0.001)
        body = osc(180 * (1 + 0.5 * np.exp(-tt(d) / 0.02)), d) * dec(d, 0.12, 0.001)
        crack = noise(r, d, 80, 1400) * dec(d, 0.25, 0.001)
        rumble = noise(r, d, 20, 160) * dec(d, 1.6, 0.02)
        x = np.tanh(1.4 * (1.0 * sub + 0.5 * body + 0.45 * crack + 0.5 * rumble))
        return pan2(x, 0), 0
    if v == 'soft':
        d = 1.2
        f = 55 + 45 * np.exp(-tt(d) / 0.05)
        x = osc(f, d) * dec(d, 0.4, 0.001) + 0.4 * osc(230 * (1 + 0.4 * np.exp(-tt(d) / 0.01)), d) * dec(d, 0.06, 0.0008) + 0.4 * noise(r, d, 100, 2500) * dec(d, 0.06, 0.0008) + 0.12 * noise(r, d, 4000, 10000) * dec(d, 0.3, 0.003)
        return pan2(np.tanh(1.2 * x), 0), 0
    d = 1.8
    f = 45 + 60 * np.exp(-tt(d) / 0.06)
    x = osc(f, d) * dec(d, 0.55, 0.001) + 0.5 * noise(r, d, 120, 2500) * dec(d, 0.11, 0.001) + 0.15 * noise(r, d, 5000, 11000) * dec(d, 0.45, 0.004)
    return pan2(np.tanh(1.3 * x), 0), 0

def sfx_stamp(r):
    d = 0.5
    thump = osc(90 + 50 * np.exp(-tt(d) / 0.015), d) * dec(d, 0.07, 0.0008)
    click = noise(r, d, 1500, 9000) * dec(d, 0.006, 0.0003)
    slap = noise(r, d, 300, 1600) * dec(d, 0.04, 0.0005)
    ring = (osc(640, d) + 0.6 * osc(1530, d)) * dec(d, 0.11)
    return np.tanh(1.2 * (thump + 0.5 * click + 0.6 * slap + 0.12 * ring)), 0

def sfx_hum(r, d, v):
    d = max(0.3, d)
    t = tt(d)
    if v == 'engine':
        x = sum(osc(55 * k * (1 + 0.002 * r.standard_normal()), d) / k ** 0.6 for k in range(1, 13)) * (1 + 0.2 * np.sin(2 * np.pi * 7 * t))
        x = filt(x, 70, 1500) * 0.35 + 0.4 * noise(r, d, 60, 500)
        return fades(x, 0.6, 0.8), 0
    if v == 'electric':
        x = sum(osc(60 * k, d) * (1.0 if k % 2 else 0.4) / k ** 0.7 for k in range(1, 13))
        x = filt(x, 100, 1500) * (1 + 0.15 * noise(r, d, None, 12))
        return fades(x, 0.25, 0.35), 0
    if v == 'magnet':
        f = 420 * (880 / 420) ** (t / d)
        x = (osc(f, d) + 0.35 * osc(2 * f, d)) * (0.7 + 0.3 * np.sin(2 * np.pi * 12 * t))
        return fades(x, 0.15, 0.2), 0
    x = (osc(1250, d) + 0.5 * osc(1875, d)) * (0.65 + 0.35 * np.sin(2 * np.pi * 9 * t))   # 'scan'
    return fades(x, 0.2, 0.25), 0

def blips(r, d, rate, f_lo, f_hi, tau=(0.012, 0.05), rise=0.6):
    """Bolhas/gotas: senoides curtas que sobem de altura, em instantes de Poisson."""
    n = int(round(d * SR)); x = np.zeros(n)
    k = r.poisson(rate * d)
    for t0 in np.sort(r.uniform(0, d, k)):
        f = np.exp(r.uniform(np.log(f_lo), np.log(f_hi))); ta = r.uniform(*tau); dd = min(5 * ta, d - t0)
        if dd <= 0.003: continue
        s = osc(f * (1 + rise * tt(dd) / (5 * ta)), dd) * dec(dd, ta, 0.001) * r.uniform(0.3, 1.0)
        i = int(t0 * SR); x[i:i + len(s)] += s[:n - i]
    return x

def sfx_bubbles(r, d):
    d = max(0.3, d)
    x = 0.8 * blips(r, d, 14, 320, 1300) + 0.35 * noise(r, d, 60, 500) * (0.7 + 0.3 * noise(r, d, None, 3))
    return fades(x, 0.4, 0.6), 0

def sfx_weld(r, d, v):
    d = max(0.2, d)
    n = int(round(d * SR))
    rate = 260 if v == 'sizzle' else 420
    imp = np.zeros(n); k = r.poisson(rate * d)
    imp[r.integers(0, n, k)] = r.pareto(2.2, k) * np.sign(r.standard_normal(k))
    crackle = filt(np.concatenate([imp, np.zeros(2048)]), 1800, 9000)[:n]
    crackle /= np.std(crackle) + 1e-12
    hiss = noise(r, d, 2500, 8000) * (0.5 + 0.5 * np.abs(noise(r, d, None, 30)))
    arc = sum(osc(100 * k_, d) / k_ for k_ in (1, 2, 3)) * (0.08 if v == 'sizzle' else 0.25)
    x = 0.6 * crackle + 0.35 * hiss + arc
    return fades(x, 0.08, 0.25), 0

def sfx_crane(r, d):
    d = max(0.4, d)
    t = tt(d)
    f = 72 * (1 + 0.03 * np.sin(2 * np.pi * 0.35 * t))
    motor = filt(sum(osc(f * k, d) / k for k in range(1, 11)), None, 1200)
    gear = 0.15 * osc(f * 9, d)
    ratchet = np.zeros(len(t))
    click = noise(r, 0.02, 1000, 4000) * dec(0.02, 0.004)
    for i in range(0, len(t) - len(click), int(SR / 11)): ratchet[i:i + len(click)] += click * 0.25
    creak = np.zeros(len(t))
    for t0 in np.arange(r.uniform(0.3, 1.2), d - 0.4, 2.5):
        c = osc(np.linspace(300, 520, int(0.35 * SR)) * (1 + 0.02 * np.sin(2 * np.pi * 23 * tt(0.35))), 0.35) * np.hanning(int(0.35 * SR))
        i = int(t0 * SR); creak[i:i + len(c)] += 0.2 * c[:len(t) - i]
    x = 0.6 * motor + gear + ratchet + creak + 0.2 * noise(r, d, 40, 300)
    return fades(x, 0.5, 0.6), 0

def sfx_water(r, d, v):
    d = max(0.3, d)
    lo, hi = (150, 1100) if v == 'fuel' else (300, 2600)
    gurgle = 0.4 + 0.6 * np.clip(noise(r, d, 6, 20) * 0.5 + 0.5, 0, 1.5)
    x = noise(r, d, lo, hi) * gurgle + 0.5 * blips(r, d, 9, lo * 1.5, hi * 0.8, (0.008, 0.03)) + 0.3 * noise(r, d, 40, 250)
    return fades(x, 0.35, 0.6), 0

def sfx_clank(r, v):
    if v == 'rope':       # amarração: rangido + cabo que estica (vibra) + baque
        d = 1.0
        creak = osc(np.linspace(180, 240, int(0.35 * SR)) * (1 + 0.03 * noise(r, 0.35, None, 40)), 0.35) * np.hanning(int(0.35 * SR))
        twang = sum(osc(98 * k * (1 + 0.004 * k), d) / k for k in range(1, 7)) * dec(d, 0.3, 0.002)
        thump = osc(70, d) * dec(d, 0.08, 0.001)
        x = 0.7 * twang + 0.8 * thump; x[:len(creak)] += 0.3 * creak
        return x, 0
    s, tau_s, th = {'heavy': (0.55, 1.6, 1.4), 'light': (1.5, 0.6, 0.3)}.get(v, (1.0, 1.0, 0.7))
    d = 1.6 * tau_s
    det = 1 + 0.01 * r.standard_normal(5)
    parts = sum(g * osc(f * s * dt_, d) * dec(d, tau * tau_s, 0.0008) for (f, tau, g), dt_ in zip(((312, 0.5, 1), (741, 0.35, 0.7), (1290, 0.25, 0.5), (1980, 0.18, 0.35), (2870, 0.12, 0.25)), det))
    trans = noise(r, d, 1000, 6000) * dec(d, 0.008, 0.0004)
    thud = osc(55 + 40 * np.exp(-tt(d) / 0.02), d) * dec(d, 0.08 * tau_s, 0.0008)
    return np.tanh(0.5 * parts + 0.5 * trans + th * thud), 0

def sfx_splash(r):
    d = 1.2
    burst = noise(r, d, 300, 6000) * dec(d, 0.3, 0.005)
    plunge = osc(120 * (1 + 0.8 * np.exp(-tt(d) / 0.03)), d) * dec(d, 0.12, 0.002)
    drops = blips(r, d, 9, 1500, 4000, (0.005, 0.02), 0.3) * np.clip((tt(d) - 0.15) / 0.2, 0, 1)
    return 0.7 * burst + 0.5 * plunge + 0.35 * drops, 0

def sfx_under_in(r):
    d = 1.4
    whoomp = noise(r, d, 80, 700) * dec(d, 0.45, 0.02)
    drop = osc(260 * (70 / 260) ** np.clip(tt(d) / 0.5, 0, 1), d) * dec(d, 0.35, 0.004)
    return 0.7 * whoomp + 0.6 * drop + 0.4 * blips(r, d, 18, 300, 1100) * dec(d, 0.5), 0

def sfx_under_out(r):
    d = 1.2
    x01 = np.linspace(0, 1, int(d * SR))
    sh = np.where(x01 < 0.25, x01 / 0.25, np.exp(-(x01 - 0.25) / 0.25))
    rush = sweep(r, d, 300, 5000, 0.9, lambda u: np.interp(u, x01, np.minimum(1, x01 / 0.25))) * sh
    return 0.7 * rush + 0.4 * blips(r, d, 22, 400, 1600) * (1 - x01), 0

def make_sfx(e):
    r = rng(e['kind'], e['t'], e.get('variant'), e.get('ref'))
    k, v, d = e['kind'], e.get('variant'), e.get('dur')
    if k == 'tick': return sfx_tick(r, v)
    if k == 'whoosh': return sfx_whoosh(r, d, v)
    if k == 'riser': return sfx_riser(r, d or 1.0)
    if k == 'impact': return sfx_impact(r, v)
    if k == 'stamp': return sfx_stamp(r)
    if k == 'hum': return sfx_hum(r, d or 1.0, v)
    if k == 'bubbles': return sfx_bubbles(r, d or 1.0)
    if k == 'weld': return sfx_weld(r, d or 1.0, v)
    if k == 'crane': return sfx_crane(r, d or 1.0)
    if k == 'water': return sfx_water(r, d or 1.0, v)
    if k == 'clank': return sfx_clank(r, v)
    if k == 'splash': return sfx_splash(r)
    if k == 'underwater_in': return sfx_under_in(r)
    if k == 'underwater_out': return sfx_under_out(r)
    raise ValueError(f'tipo de SFX desconhecido: {k}')

# nível de cada tipo na mixagem (o gain do evento multiplica)
LEVEL = {'tick': 0.55, 'whoosh': 0.5, 'riser': 0.42, 'impact': 0.9, 'stamp': 0.85, 'hum': 0.3, 'bubbles': 0.35, 'weld': 0.32,
         'crane': 0.3, 'water': 0.3, 'clank': 0.55, 'splash': 0.5, 'underwater_in': 0.5, 'underwater_out': 0.45}
WORLD = {'hum', 'weld', 'crane', 'water', 'clank'}           # diegéticos: abafados debaixo d'água

def hud_pan(code, t):
    # v2: posição do cartão do serviço (tracks.json › cards; o ponto 3D, ou o centro do cartão se o ponto está fora da tela)
    rows = [r for r in (TR.get('cards') or {}).get(code, []) if r.get('o', 0) > 0]
    if not rows: return 0.0
    row = min(rows, key=lambda r: abs(r['t'] - t))
    x = row['dot'][0] if row.get('dot') else (row['box'][0] + row['box'][2]) / 2
    return float(np.clip((x / 1920 - 0.5) * 1.3, -0.65, 0.65))


# ---------------------------------------------------------------- música temporária
BEAT, BAR = 0.6, 2.4
# seções da música pelos atos e beats do roteiro (timeline.json): a faísca acende em 2,95 s da abertura de 8 s, a
# superfície é cruzada em surface + 1,58 s, a varredura do corte vai de section + 0,15 a + 2,85 s, o impacto do clímax é
# climax + 0,38 s e o corte da Maré é tide + 0,55 s
_B = [0.0, 2.95 * OPEN_K, rel('under-open'), rel('surface', 1.58), rel('section', 0.15), rel('section', 2.85), rel('s6.2'),
      act('simultaneidade'), rel('climax', 0.38), rel('tide', 0.55), rel('dossier'), act('partida'), rel('sign'), DUR]
SECTIONS = list(zip(_B[:-1], _B[1:], ['void', 'intro', 'under', 'yard', 'xray', 'tourA', 'tourB', 'build', 'climax', 'act5', 'seals', 'depart', 'sign']))
CH = {'Dm9': (38, [50, 57, 64, 65, 69]), 'Bbmaj7': (34, [53, 58, 62, 65, 69]), 'F': (41, [53, 57, 60, 65, 69]),
      'C/E': (40, [52, 55, 60, 64, 67]), 'C': (36, [55, 60, 64, 67, 72]), 'D': (38, [54, 57, 62, 64, 66, 69])}
LOOP = ['Dm9', 'Bbmaj7', 'F', 'C/E']
PROG = {'void': (['Dm9'], 8), 'intro': (['Dm9'], 8), 'under': (['Dm9', 'Bbmaj7'], 2), 'yard': (LOOP, 1), 'xray': (['Bbmaj7', 'C'], 1),
        'tourA': (LOOP, 1), 'tourB': (LOOP, 1), 'build': (['Bbmaj7', 'C', 'Dm9', 'C/E'], 1.5), 'climax': (['Dm9', 'Bbmaj7', 'F', 'C'], 1),
        'act5': (['Dm9', 'Bbmaj7'], 2), 'seals': (['Bbmaj7', 'F', 'C', 'Dm9'], 0.5), 'depart': (['Bbmaj7', 'F', 'C', 'Dm9'], 0.6)}
SIGN = [(rel('sign'), 'Bbmaj7'), (rel('sign', 0.85), 'C'), (rel('sign', 1.45), 'D')]
# níveis por camada e seção: valor ou (início, fim) em rampa
LV = {
    'pad':     {'void': 0, 'intro': (0.25, 0.85), 'under': 0.8, 'yard': 0.8, 'xray': 0.95, 'tourA': 0.75, 'tourB': 0.8, 'build': (0.8, 1.2), 'climax': 1.2, 'act5': 0.6, 'seals': 0.75, 'depart': 0.95, 'sign': 0.75},
    'bright':  {'void': 0, 'intro': (0.0, 0.5), 'under': 0.2, 'yard': 0.55, 'xray': 0.85, 'tourA': 0.55, 'tourB': 0.6, 'build': (0.25, 1.0), 'climax': 1.0, 'act5': 0.2, 'seals': 0.8, 'depart': 0.9, 'sign': 0.75},
    'strings': {'void': 0, 'intro': (0.2, 0.8), 'under': 0.6, 'yard': 0, 'xray': 0.8, 'tourA': 0, 'tourB': 0.15, 'build': (0.2, 0.8), 'climax': 0.8, 'act5': 0.15, 'seals': 0.55, 'depart': 0.8, 'sign': 0.7},
    'arp':     {'yard': 0.5, 'tourA': 0.6, 'tourB': 0.7, 'build': (0.7, 1.0), 'climax': 1.0, 'act5': 0.22, 'depart': 0.6},
    'bass':    {'void': 0.25, 'intro': 0.35, 'under': 0.5, 'yard': 0.8, 'xray': 0.3, 'tourA': 0.8, 'tourB': 0.9, 'build': 0.9, 'climax': 1.0, 'act5': 0.45, 'seals': 0.5, 'depart': 0.85, 'sign': 0.6},
}
DRUMS = {   # padrões em semicolcheias (16 por compasso): kick, caixa/palmas, chimbal, bigorna(compasso%n, passo)
    'yard':   dict(k=[0, 8, 11], s=[8], h=[2, 6, 10, 14], hv=0.5, anvil=(4, 3, 14), lvl=0.75),
    'tourA':  dict(k=[0, 6, 8, 11], s=[8], h=[2, 6, 10, 14], hv=0.55, anvil=(2, 1, 14), lvl=0.8),
    'tourB':  dict(k=[0, 6, 8, 11], s=[4, 12], h=list(range(0, 16, 2)), gh=[3, 7, 11, 15], hv=0.6, anvil=(2, 1, 14), tom=[13, 15], lvl=0.85),
    'build':  dict(k=[0, 4, 8, 12], s=[4, 12], h=list(range(16)), hv=0.45, roll=True, lvl=0.9),
    'climax': dict(k=[0, 4, 8, 12], s=[4, 12], h=[2, 6, 10, 14], open=True, hv=0.8, anvil=(1, 0, 15), lvl=1.0),
    'act5':   dict(k=[0], h=list(range(0, 16, 2)), hv=0.25, lvl=0.45),
    'seals':  dict(k=[0, 8], sh=list(range(0, 16, 2)), hv=0.4, lvl=0.5),
    'depart': dict(k=[0, 8, 11], s=[4, 12], h=[2, 6, 10, 14], hv=0.55, lvl=0.75),
}

def level_curve(layer, t):
    y = np.zeros_like(t)
    for a, b, name in SECTIONS:
        v = LV[layer].get(name, 0)
        m = (t >= a) & (t < b)
        if isinstance(v, tuple): y[m] = v[0] + (v[1] - v[0]) * (t[m] - a) / (b - a)
        else: y[m] = v
    k = int(0.12 * SR)                    # suaviza as viradas de seção (o clímax e o corte de 1:48 ficam secos: 120 ms)
    return np.convolve(y, np.ones(k) / k, mode='same')

def chord_segments():
    segs = []
    for a, b, name in SECTIONS:
        if name == 'sign':
            for i, (t0, c) in enumerate(SIGN): segs.append((t0, SIGN[i + 1][0] if i + 1 < len(SIGN) else DUR, c))
            continue
        prog, bars = PROG[name]
        t0, i = a, 0
        while t0 < b - 1e-6:
            t1 = min(b, t0 + bars * BAR); segs.append((t0, t1, prog[i % len(prog)])); t0, i = t1, i + 1
    return segs

def saw(f, d, ph):
    return 2 * ((f * tt(d) + ph) % 1.0) - 1

def bell(f, d=1.4, idx=3.5):
    t = tt(d)
    return np.sin(2 * np.pi * f * t + idx * np.exp(-t / 0.25) * np.sin(2 * np.pi * 3.5 * f * t)) * dec(d, 0.5, 0.002)

def drum_kick(r):
    d = 0.45; t = tt(d)
    x = osc(48 + 110 * np.exp(-t / 0.03), d) * dec(d, 0.16, 0.0008) + 0.35 * osc(185, d) * dec(d, 0.04, 0.0008) + 0.3 * noise(r, d, 2000, 8000) * dec(d, 0.004, 0.0003)
    return np.tanh(1.6 * x)

def drum_snare(r):
    d = 0.35
    x = 0.8 * noise(r, d, 900, 6000) * dec(d, 0.11, 0.0008) + 0.6 * osc(190, d) * dec(d, 0.05, 0.0008)
    for k in (0.011, 0.022):              # palmas: duas réplicas curtas
        i = int(k * SR); x[i:] += 0.4 * noise(r, d - k, 1000, 5000) * dec(d - k, 0.02, 0.0005)
    return x

def drum_hat(r, opened=False):
    d = 0.3 if opened else 0.08
    metal = sum(np.sign(osc(f, d)) for f in (3140, 4410, 5230, 6170, 7650, 8800)) / 6
    x = filt(0.6 * noise(r, d) + 0.4 * metal, 6500, None) * dec(d, 0.12 if opened else 0.022, 0.0005)
    return x

def drum_anvil(r):
    d = 0.9
    return sum(g * osc(f, d) * dec(d, tau, 0.0005) for f, tau, g in ((1180, 0.5, 1), (2765, 0.3, 0.6), (4170, 0.18, 0.4), (5630, 0.1, 0.25))) + 0.4 * noise(r, d, 2000, 8000) * dec(d, 0.005, 0.0003)

def drum_tom(r):
    d = 0.4
    return osc(95 + 50 * np.exp(-tt(d) / 0.04), d) * dec(d, 0.15, 0.0008) + 0.2 * noise(r, d, 200, 2000) * dec(d, 0.03)

def drum_crash(r):
    d = 2.6
    return filt(noise(r, d), 3500, None) * dec(d, 0.9, 0.001) * 0.7

def shaker(r):
    d = 0.1
    return noise(r, d, 5000, 10000) * np.hanning(int(d * SR)) ** 2

def music(motion):
    t = np.arange(N) / SR
    padL, padR, strings, bass = (np.zeros(N) for _ in range(4))
    for a, b, c in chord_segments():
        root, notes = CH[c]
        i0, i1 = int(a * SR), min(N, int((b + 0.45) * SR))
        d = (i1 - i0) / SR
        e = np.minimum(1, tt(d) / 0.25) * np.clip((b + 0.45 - a - tt(d)) / 0.45, 0, 1)   # sobreposição de 0,45 s entre acordes
        for j, m in enumerate(notes):
            f = mtof(m)
            for cents, side in ((-7, 0), (7, 1)):
                ff = f * 2 ** (cents / 1200)
                v = (0.55 * saw(ff, d, 0.13 * j + side * 0.5) + 0.45 * osc(ff, d, j)) * e
                (padL if side == 0 else padR)[i0:i1] += v[:i1 - i0]
            vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * tt(d) + j)
            strings[i0:i1] += (osc(2 * f * vib, d) * (np.minimum(1, tt(d) / 0.8) * e))[:i1 - i0] * (0.5 if j < 2 else 1)
        fb = mtof(root)
        bass[i0:i1] += ((osc(fb, d) + 0.5 * osc(2 * fb, d) + 0.3 * osc(3 * fb, d)) * e)[:i1 - i0]   # harmônicos: o baixo aparece em alto-falante pequeno
    pad = np.stack([padL, padR], axis=1) / 6.5
    br = level_curve('bright', t)[:, None]
    pad = (1 - br) * filt(pad, None, 1400) + br * filt(pad, None, 6000)
    pad *= level_curve('pad', t)[:, None]
    strings = pan2(filt(strings, None, 6000) / 7, 0.0) * level_curve('strings', t)[:, None]
    # baixo: pulso em colcheias nas seções com bateria, sustentado nas demais; abaixa sob o bumbo
    pulse = np.ones(N)
    kick_env = np.zeros(N)
    drums = np.zeros((N, 2))
    for a, b, name in SECTIONS:
        P = DRUMS.get(name)
        if not P: continue
        r = rng('drums', name)
        k_s, s_s, h_s, h_o, a_s, t_s, crash = drum_kick(r), drum_snare(r), drum_hat(r), drum_hat(r, True), drum_anvil(r), drum_tom(r), drum_crash(r)
        sh_s = shaker(r)
        lvl = P['lvl']
        step = BEAT / 4
        nsteps = int((b - a) / step + 1e-6)
        ia, ib = int(a * SR), int(b * SR)
        pulse[ia:ib] = 0
        for s in range(nsteps):
            t0 = a + s * step; pos = s % 16; bar = s // 16
            def put(x, g, p=0.0):
                i = int(round(t0 * SR)); j = min(N, i + len(x), ib + int(0.3 * SR))
                drums[i:j] += pan2(x[:j - i] * g * lvl, p)
            if pos in P.get('k', []):
                put(k_s, 0.45); i = int(t0 * SR); kick_env[i:i + int(0.25 * SR)] = np.maximum(kick_env[i:i + int(0.25 * SR)], np.exp(-tt(0.25)[:min(int(0.25 * SR), N - i)] / 0.08))
            if pos in P.get('s', []): put(s_s, 0.55, 0.1)
            if pos in P.get('h', []): put(h_o if P.get('open') and pos % 4 == 2 else h_s, 0.4 * P['hv'], 0.3)
            if pos in P.get('gh', []): put(h_s, 0.08, -0.3)
            if pos in P.get('sh', []): put(sh_s, 0.12, 0.35)
            if pos in P.get('tom', []) and bar % 2 == 1: put(t_s, 0.45, -0.4)
            an = P.get('anvil')
            if an and bar % an[0] == an[1] and pos == an[2]: put(a_s, 0.16, -0.2)
            if pos % 2 == 0 and name not in ('act5', 'seals'):   # baixo em colcheias
                i = int(t0 * SR); n8 = min(int(BEAT / 2 * SR), N - i)
                pulse[i:i + n8] = np.maximum(pulse[i:i + n8], np.exp(-tt(BEAT / 2)[:n8] / 0.22))
            elif name in ('act5', 'seals'): pulse[int(t0 * SR):int((t0 + step) * SR)] = 1
        if P.get('roll'):                 # caixa acelerando nos dois últimos compassos, crescendo até o vazio antes do clímax
            t0 = b - 2 * BAR
            while t0 < b - 0.22:
                x01 = (t0 - (b - 2 * BAR)) / (2 * BAR)
                i = int(t0 * SR); j = min(N, i + len(s_s)); drums[i:j] += pan2(s_s[:j - i] * (0.15 + 0.5 * x01 ** 1.5), 0.05)
                t0 += BEAT / (2 if x01 < 0.4 else 4 if x01 < 0.75 else 8)
        if name == 'climax':
            i = int(a * SR); drums[i:i + len(crash)] += pan2(crash[:N - i] * 0.6, 0)
    bass_lvl = level_curve('bass', t)
    bass = bass * np.where(pulse > 0, 0.35 + 0.65 * pulse, 1.0) * (1 - 0.6 * kick_env) * bass_lvl
    bass = pan2(np.tanh(1.2 * bass) * 0.14, 0)
    # arpejo em semicolcheias (pluck de serra) nas seções com movimento: dá o pulso de 'indústria em marcha' nos médios
    arp = np.zeros((N, 2))
    segs = chord_segments()
    for a, b, name in SECTIONS:
        if not LV['arp'].get(name): continue
        step, k = BEAT / 4, 0
        while a + k * step < b - 1e-6:
            t0 = a + k * step
            c = next(c for s0, s1, c in segs if s0 <= t0 < s1)
            notes = CH[c][1]
            m = [notes[1], notes[2], notes[3], notes[4], notes[3], notes[2], notes[1], notes[4] + 12 - 12 * (k % 32 < 16)][k % 8] + 12
            d = 0.32; f = mtof(m)
            x = (0.6 * saw(f, d, 0) + 0.4 * osc(f, d)) * dec(d, 0.09 if k % 4 else 0.13, 0.002) * (1.0 if k % 4 == 0 else 0.7)
            i = int(round(t0 * SR)); j = min(N, i + len(x)); arp[i:j] += pan2(x[:j - i], 0.35 if k % 2 else -0.35)
            k += 1
    arp = filt(arp, 220, 3800) * 0.25 * level_curve('arp', t)[:, None]
    # sinos: um por selo carimbado (escada ascendente), um por pilar, arpejo suave no raio-X e na assinatura
    bells = np.zeros((N, 2))
    def put_bell(t0, m, g, p=0.0, d=1.6):
        x = bell(mtof(m), d); i = int(round(t0 * SR)); j = min(N, i + len(x)); bells[i:j] += pan2(x[:j - i] * g, p)
    seals = [m['t'] for m in motion if m['kind'] == 'seal']
    for i, t0 in enumerate(seals): put_bell(t0, [74, 77, 81, 84, 86, 89][i % 6], 0.16, -0.5 + 0.2 * i)
    for i, t0 in enumerate(m['t'] for m in motion if m['kind'] == 'pillar'): put_bell(t0, [69, 72, 76, 81][i % 4], 0.12, -0.3 + 0.2 * i)
    for k, t0 in enumerate(np.arange(rel('section', 0.15), rel('section', 2.85), BEAT / 2)): put_bell(t0, [70, 74, 77, 81, 79, 77][k % 6], 0.06, 0.4 * np.sin(k), 1.0)
    for t0, m, g in ((rel('sign', 0.85), 72, 0.1), (rel('sign', 1.45), 78, 0.14), (rel('sign', 1.45), 74, 0.1), (rel('sign', 2.05), 81, 0.09), (rel('sign', 2.65), 86, 0.08)): put_bell(t0, m, g, 0.0, 2.6)
    # vazio (0–2,95): drone grave e vento
    drone = np.zeros(N)
    V = 3.6 * OPEN_K; i1 = int(V * SR); r = rng('void')   # drone do vazio da abertura (3,6 s na abertura de 8 s)
    drone[:i1] = (osc(mtof(38), V) * 0.5 + osc(mtof(50), V) * 0.25 + 0.4 * noise(r, V, 80, 700)) * np.minimum(1, tt(V) / (1.5 * OPEN_K)) * np.clip((V - tt(V)) / (0.8 * OPEN_K), 0, 1)
    out = pad + strings + bass + arp + drums * 0.55 + bells + pan2(drone * 0.25, 0)
    # final: some nos últimos 2 s
    out *= np.clip((DUR - t) / 2.0, 0, 1)[:, None] ** 1.5
    return out


# ---------------------------------------------------------------- mixagem
def main():
    events = TL.get('events') or []
    motion = TL.get('motionEvents') or []
    env = TL.get('audioEnv') or {'step': 0.02, 'under': [0]}
    t = np.arange(N) / SR
    under = np.interp(t, np.arange(len(env['under'])) * env['step'], env['under'])
    k = int(0.15 * SR); under = np.convolve(under, np.ones(k) / k, mode='same')

    mus = music(motion)
    ui = np.zeros((N, 2)); world = np.zeros((N, 2))
    duck = np.ones(N)
    rendered = []
    for e in events:
        x, sync = make_sfx(e)
        g = e.get('gain', 0.5) * LEVEL[e['kind']]
        p = hud_pan(e.get('ref'), e['t']) if e.get('src') == 'hud' else float(e.get('pan', 0.0))
        x = pan2(x * g, p)
        ts = int(round(e['t'] * SR))
        i0 = ts - sync
        a, b = max(0, i0), min(N, i0 + len(x))
        if b > a: (world if e['kind'] in WORLD else ui)[a:b] += x[a - i0:b - i0]
        if e['kind'] in ('impact', 'stamp'):
            depth = {'deep': 0.4, 'soft': 0.6}.get(e.get('variant'), 0.45 if e['kind'] == 'impact' else 0.5)
            dshape = np.interp(t[max(0, ts - 4800):min(N, ts + 30000)] - e['t'], [-0.08, -0.01, 0.12, 0.5], [1, depth, depth, 1])
            duck[max(0, ts - 4800):min(N, ts + 30000)] = np.minimum(duck[max(0, ts - 4800):min(N, ts + 30000)], dshape)
        rendered.append({**e, 'placed': (i0 + sync) / SR, 'start': round(i0 / SR, 5), 'bus': 'world' if e['kind'] in WORLD else 'ui',
                         'sync': 'end' if e['kind'] == 'riser' else 'peak' if e['kind'] == 'whoosh' and e.get('variant') != 'scan' else 'onset'})
    # respiros: a música some 0,2 s antes do impacto do clímax e abaixa antes do corte de 1:48 e do logo (a batida cai inteira)
    I, C, G = rel('climax', 0.38), rel('tide', 0.55), rel('sign', 0.85)   # impacto do clímax, corte da Maré, logo
    duck *= np.interp(t, [I - 0.25, I - 0.15, I, I + 0.001], [1, 0.08, 0.08, 1])
    duck *= np.interp(t, [C - 0.2, C - 0.1, C, C + 0.001], [1, 0.25, 0.25, 1])
    duck *= np.interp(t, [G - 0.25, G - 0.1, G, G + 0.001], [1, 0.35, 0.35, 1])
    mus *= duck[:, None]

    # debaixo d'água: música e mundo passam pelo passa-baixa de 600 Hz (e perdem ~2 dB)
    u = under[:, None]
    mus = (1 - u) * mus + u * 0.8 * filt(mus, None, 600, 3)
    world = (1 - u) * world + u * 0.8 * filt(world, None, 600, 3)

    # reverberação sintética (sala grande, 2,2 s) num envio comum
    r = rng('reverb')
    L = int(2.2 * SR); ti = np.arange(L) / SR
    ir = np.stack([filt(r.standard_normal(L), None, 6000), filt(r.standard_normal(L), None, 6000)], axis=1) * np.exp(-ti / 0.45)[:, None]
    ir[:int(0.02 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(axis=0))
    send = 0.22 * mus + 0.12 * ui + 0.16 * world
    nfft = 1 << int(np.ceil(np.log2(N + L)))
    rev = np.stack([np.fft.irfft(np.fft.rfft(send[:, c], nfft) * np.fft.rfft(ir[:, c], nfft), nfft)[:N] for c in range(2)], axis=1)

    mix = mus * 0.9 + ui + world + rev * 0.6
    # limitador suave e normalização de pico em −1,5 dBFS
    ref = np.percentile(np.abs(mix), 99.97)
    mix *= 0.7 / max(ref, 1e-9)
    mix = 0.86 * np.tanh(mix / 0.86)
    mix *= 10 ** (-1.5 / 20) / np.abs(mix).max()

    OUT.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(np.round(mix * 32767), -32768, 32767).astype('<i2')
    with wave.open(str(OUT / 'trilha.wav'), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    (OUT / 'events_rendered.json').write_text(json.dumps({'sr': SR, 'events': rendered}, ensure_ascii=False, indent=1))
    rms = 20 * np.log10(np.sqrt((mix ** 2).mean()) + 1e-12)
    print(f'trilha.wav: {DUR:.0f} s, {len(rendered)} SFX, pico −1,5 dBFS, RMS {rms:.1f} dBFS → {OUT / "trilha.wav"}')

if __name__ == '__main__':
    main()
