// De https://github.com/joseruimemory/tiny-voca-pt-pt (docs/subida.js), Apache-2.0. Sem alterações além desta linha.
// A subida das perguntas de sim ou não e o reforço da voz no fim delas, em JavaScript (28 Nov 2026), para a
// demonstração da 2.0 falar como o Python mede: o mesmo cálculo que o TinyVoca.question_rise, o _rise_heard e o
// _boost_lost_rise do src/tiny_voca/model.py, sobre as saídas do ONNX exportado com --rise-inputs (o tom, o
// vozeamento, a energia e a razão voz/ruído previstos, e o F0 do oscilador). Os números vêm do config.json do modelo
// (as secções «rise» e «voice_boost»). O test/conferir_subida.mjs confere-o com o Python, quadro a quadro.
//
// Serve como script clássico (importScripts no worker: fica em self.SubidaPT) e como módulo do Node (require).
(function (raiz) {
  "use strict";
  const f32 = Math.fround;

  // As perguntas que não sobem no fim, como o tiny_voca.infer.yes_no_question: com palavra interrogativa à cabeça,
  // depois de uma vírgula ou no fim («é o quê?»), e as alternativas com «ou».
  const QU = "(quem|onde|aonde|donde|como|quando|porqu[eê]|por\\s+qu[eê]|qual|quais|quant[oa]s?|o\\s+qu[eê]|qu[eê])";
  const MARCA = "(e|mas|então|afinal|ora|bem|enfim|agora|pois|olha|olhe|diz-me|diga-me)";
  const PREP = "((a|de|para|por|em|com|até|desde|sobre|contra|entre|sem)\\s+)?";
  const B = "(?![\\p{L}\\p{N}_])";            // o \b do Python, com letras acentuadas
  const WH_HEAD = new RegExp(`^[^\\p{L}\\p{N}_]*(${MARCA}${B}[\\s,]*)*${PREP}${QU}${B}`, "iu");
  const WH_AFTER_COMMA = new RegExp("[,;:–—-]\\s*(e\\s+|mas\\s+)?(quem|onde|aonde|como|quando|porqu[eê]|por\\s+qu[eê]|qual|quais|" +
                                    `quant[oa]s?|o\\s+qu[eê])${B}`, "iu");
  const WH_END = new RegExp(`(?<![\\p{L}\\p{N}_])(qu[eê]|porqu[eê]|quem|onde|quando|como|quant[oa]s?|qual|quais)\\s*\\?$`, "iu");
  const ALTERNATIVA = new RegExp(`(?<![\\p{L}\\p{N}_])ou${B}`, "iu");
  const FECHO = "\"'”’)]»";

  function simNao(texto) {
    let t = texto.trim();
    while (t && FECHO.includes(t[t.length - 1])) t = t.slice(0, -1);
    if (!t.endsWith("?") || t.split("?").length - 1 !== 1 || t.includes("!")) return false;
    const ultima = t.split(/(?<=[.…:;])\s+/u).pop();
    return !(WH_HEAD.test(ultima) || WH_AFTER_COMMA.test(ultima) || WH_END.test(ultima) || ALTERNATIVA.test(ultima));
  }

  const medianaBaixa = (xs) => { const s = Float64Array.from(xs).sort(); return s[(s.length - 1) >> 1]; };
  function quantil(xs, q) {            // o torch.quantile e o numpy.quantile, interpolação linear
    const s = Float64Array.from(xs).sort(), pos = q * (s.length - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, s.length - 1);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  }
  const roundPython = (x) => { const r = Math.round(x); return (Math.abs(x % 1) === 0.5 && r % 2) ? r - 1 : r; };

  // O desvio do log F0 que a pergunta leva (TinyVoca.question_rise), ou null se a frase não o leva. «o» são as
  // saídas da primeira passagem: pitch, voicing, energy, voice_ratio (Float32Array por quadro) e durations (por ficha).
  function desvioSubida(o, ids, acento, cfg) {
    const R = cfg.rise, hop = cfg.hop, sr = cfg.sample_rate, fs = hop / sr;
    const decibeis = 20 / Math.log(10) * R.energy_scale, meioTom = Math.log(2) / 12;
    const vogal = new Set(R.vowel_tokens);
    const pontos = R.points.map(f32), alvo = R.target.map((t) => f32(f32(f32(t) * f32(meioTom)) * f32(R.scale)));
    const dur = Array.from(o.durations, Number), inicio = [];
    let soma = 0;
    for (const d of dur) { inicio.push(soma); soma += d; }
    const tonicas = ids.map((t, k) => (vogal.has(Number(t)) && Number(acento[k]) === 1 ? k : -1)).filter((k) => k >= 0);
    const n = o.pitch.length, vozeados = [];
    for (let i = 0; i < n; i++) if (o.voicing[i] > 0) vozeados.push(i);
    if (!tonicas.length || vozeados.length < 3) return null;
    const forte = f32(quantil(o.energy, 0.95));
    const corte = f32(forte - f32(R.gate_db / decibeis));
    const ouvidos = vozeados.filter((i) => o.energy[i] > corte && o.voice_ratio[i] > R.voice_db);
    const primeiro = inicio[tonicas[tonicas.length - 1]], ultimo = ouvidos.length ? ouvidos[ouvidos.length - 1] : vozeados[vozeados.length - 1];
    if ((ultimo - primeiro) * fs <= R.shortest) return null;
    const suave = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) { s = f32(s + o.pitch[j]); c++; }
      suave[i] = f32(s / c);
    }
    const mediana = f32(medianaBaixa(vozeados.map((i) => o.pitch[i])));
    const desvio = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const tau = f32(Math.min(1, Math.max(0, f32((i - primeiro) / (ultimo - primeiro)))));
      let direita = pontos.findIndex((p) => p >= tau);
      if (direita < 0) direita = pontos.length;
      direita = Math.min(Math.max(direita, 1), pontos.length - 1);
      const peso = f32(f32(tau - pontos[direita - 1]) / f32(pontos[direita] - pontos[direita - 1]));
      const quer = f32(f32(mediana + alvo[direita - 1]) + f32(peso * f32(alvo[direita] - alvo[direita - 1])));
      desvio[i] = Math.max(f32(quer - suave[i]), 0);
    }
    const entrada = Math.max(1, roundPython(R.lead / fs)), noPrimeiro = desvio[primeiro], noUltimo = desvio[ultimo];
    for (let i = 0; i < n; i++) {
      if (i < primeiro) desvio[i] = f32(Math.min(1, Math.max(0, f32((i - (primeiro - entrada)) / entrada))) * noPrimeiro);
      else if (i > ultimo) desvio[i] = noUltimo;
    }
    return { desvio, troco: [primeiro, ultimo] };
  }

  // Se o fim da subida se ouve com voz (TinyVoca._rise_heard): a mediana da aperiodicidade do YIN no período previsto,
  // na segunda metade dos quadros vozeados do troço. «onda» é o áudio da passagem com a subida, antes do limitador.
  function ouveSe(onda, f0, troco, voicing, cfg) {
    const hop = cfg.hop, sr = cfg.sample_rate, V = cfg.voice_boost;
    let quadros = [];
    for (let i = troco[0]; i <= troco[1]; i++) if (voicing[i] > 0) quadros.push(i);
    quadros = quadros.slice(quadros.length >> 1);
    const valores = [];
    for (const i of quadros) {
      const lag = Math.max(2, roundPython(sr / f0[i])), centro = i * hop + (hop >> 1);
      const x = Float64Array.from(onda.subarray(Math.max(0, centro - 512), centro + 512));
      if (x.length <= lag + 2) continue;
      const d = new Float64Array(lag + 1);
      for (let k = 1; k <= lag + 1; k++) { let s = 0; for (let j = 0; j + k < x.length; j++) { const e = x[j] - x[j + k]; s += e * e; } d[k - 1] = s; }
      let acum = 0, menor = Infinity;
      for (let k = 1; k <= lag + 1; k++) {
        acum += d[k - 1];
        const v = d[k - 1] * k / Math.max(acum, 1e-12);
        if (k >= lag - 1 && k <= lag + 1) menor = Math.min(menor, v);
      }
      valores.push(menor);
    }
    return !valores.length || f32(medianaBaixa(valores)) <= V.aperiodicity;   // o torch guarda a mediana em float32
  }

  // O reforço por quadro, antes da escala (TinyVoca._boost_lost_rise): até VOICE_TARGET_DB de razão voz/ruído nos
  // quadros vozeados do troço, no máximo VOICE_MAX_DB, suavizado em cinco quadros.
  function reforcoQuadros(ratio, voicing, troco, cfg) {
    const V = cfg.voice_boost, n = ratio.length, a = troco[0];
    let b = troco[1];
    for (let i = a; i < n; i++) if (voicing[i] > 0) b = i;
    const cru = new Float32Array(n);
    for (let i = a; i <= b; i++) if (voicing[i] > 0) cru[i] = Math.min(Math.max(f32(V.target_db - ratio[i]), 0), V.max_db);
    const fora = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { s = f32(s + cru[j]); c++; }
      fora[i] = f32(s / c);
    }
    return fora;
  }

  // O fim reforçado, sem passar o pico do resto da frase: «w0» é o áudio sem reforço e «falar(escala)» devolve (uma
  // promessa d')o áudio com o reforço nessa escala. Fora do troço que muda, fica cada amostra de «w0».
  async function reforcar(w0, falar, cfg) {
    const n = w0.length, w1 = await falar(1.0);
    let lo = -1, hi = -1;
    for (let i = 0; i < n; i++) if (w1[i] !== w0[i]) { if (lo < 0) lo = i; hi = i + 1; }
    if (lo < 0) return { onda: w0, escala: null };
    let resto = 0, dentro = 0;
    for (let i = 0; i < n; i++) { const v = Math.abs(w0[i]); if (i < lo || i >= hi) resto = Math.max(resto, v); else dentro = Math.max(dentro, v); }
    if (dentro > resto) return { onda: w0, escala: null };
    for (const escala of cfg.voice_boost.scales) {
      const w = escala === 1.0 ? w1 : await falar(escala);
      let pico = 0;
      for (let i = lo; i < hi; i++) pico = Math.max(pico, Math.abs(w[i]));
      if (pico <= resto) {
        const onda = Float32Array.from(w0);
        onda.set(w.subarray(lo, hi), lo);
        return { onda, escala, lo, hi };
      }
    }
    return { onda: w0, escala: null };
  }

  const API = { simNao, desvioSubida, ouveSe, reforcoQuadros, reforcar };
  if (typeof module === "object" && module.exports) module.exports = API;
  else raiz.SubidaPT = API;
})(typeof self !== "undefined" ? self : this);
