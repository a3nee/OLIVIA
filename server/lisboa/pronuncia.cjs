// De https://github.com/joseruimemory/tiny-voca-pt-pt (docs/pronuncia.js), Apache-2.0. Sem alterações além desta linha.
// pronuncia-pt em JavaScript (23 Nov 2026; 0.4.2 a 28 Nov 2026; 0.4.3 a 29 Nov 2026): a mesma passagem de texto em português europeu para
// fonemas que o pacote Python pronuncia-pt 0.4.2 (pronuncia-pt-0.4/pronuncia_pt/), regra a regra, para a demonstração correr no
// navegador sem Python. Os vectores de teste (test/vectores.json, feitos com o Python) conferem as duas, fonema a
// fonema: quem mudar uma, muda a outra e refaz os vectores.
//
// Serve como script clássico (importScripts no worker: fica em self.PronunciaPT) e como módulo do Node (require).
// As abertas medidas no áudio (abertas.txt) dão-se com definirAbertas(texto), e as tabelas da 0.4 (o mapa do Acordo,
// as consoantes ditas, o trema, as grafias do Brasil e os acentos, os ficheiros de pronuncia_pt/) com definirTabelas.
(function (raiz) {
  "use strict";

  const VERSAO = "0.4.6";
  const CONSOANTES = ["p", "b", "t", "d", "k", "ɡ", "f", "v", "s", "z", "ʃ", "ʒ",
    "m", "n", "ɲ", "l", "ʎ", "ɾ", "ʁ", "j", "w"];
  const VOGAIS = ["i", "e", "ɛ", "a", "ɐ", "ɔ", "o", "u", "ɨ", "ĩ", "ẽ", "ɐ̃", "õ", "ũ", "ɐ̃ʊ̃"];
  const PONTUACAO = [",", ".", "?", "!", ";", ":", '"', "'", "(", ")", "—", "…"];

  const ACENTOS = {
    "á": ["a", "´"], "à": ["a", "`"], "â": ["a", "^"], "ã": ["a", "~"],
    "é": ["e", "´"], "ê": ["e", "^"], "í": ["i", "´"], "ó": ["o", "´"],
    "ô": ["o", "^"], "õ": ["o", "~"], "ú": ["u", "´"], "ü": ["u", "¨"], "è": ["e", "´"],
    "y": ["i", null],
  };
  const VOZEADAS = new Set("bdɡvzʒmnɲlʎɾʁ");
  const VOGAL_LETRA = new Set("aeiou");
  // «x in "abc"» do Python, com strings: é um teste de substring (e a string vazia está sempre lá)
  const em = (texto, x) => typeof x === "string" && texto.includes(x);
  const igual = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);

  const EXCECOES = {
    "quero": "k ˈɛ ɾ u", "quer": "k ˈɛ ɾ",
    "beja": "b ˈɛ ʒ ɐ",
    "o": "u", "a": "ɐ", "os": "u S", "as": "ɐ S", "e": "i", "é": "ˈɛ", "de": "d ɨ",
    "do": "d u", "da": "d ɐ", "dos": "d u S", "das": "d ɐ S", "que": "k ɨ", "se": "s ɨ",
    "me": "m ɨ", "te": "t ɨ", "lhe": "ʎ ɨ", "lhes": "ʎ ɨ S", "nos": "n u S", "vos": "v u S",
    "no": "n u", "na": "n ɐ", "nas": "n ɐ S", "ao": "a w", "aos": "a w S", "à": "a", "às": "a S",
    "em": "ɐ̃ j", "com": "k õ", "por": "p u ɾ", "para": "p ɐ ɾ ɐ", "pelo": "p ɨ l u",
    "pela": "p ɨ l ɐ", "pelos": "p ɨ l u S", "pelas": "p ɨ l ɐ S", "mas": "m ɐ S",
    "nem": "n ɐ̃ j", "sem": "s ɐ̃ j", "um": "ˈũ", "uns": "ˈũ S", "num": "n ũ", "numa": "n ˈu m ɐ",
    "ou": "ˈo", "lo": "l u", "la": "l ɐ", "los": "l u S", "las": "l ɐ S", "no-lo": "n u l u",
    "muito": "m ˈũ j t u", "muita": "m ˈũ j t ɐ", "muitos": "m ˈũ j t u S", "muitas": "m ˈũ j t ɐ S",
    "ele": "ˈe l ɨ", "eles": "ˈe l ɨ S", "ela": "ˈɛ l ɐ", "elas": "ˈɛ l ɐ S",
    "este": "ˈe ʃ t ɨ", "esta": "ˈɛ ʃ t ɐ", "estes": "ˈe ʃ t ɨ S", "estas": "ˈɛ ʃ t ɐ S",
    "esse": "ˈe s ɨ", "essa": "ˈɛ s ɐ", "isto": "ˈi ʃ t u", "isso": "ˈi s u",
    "aquele": "ɐ k ˈe l ɨ", "aquela": "ɐ k ˈɛ l ɐ", "aquilo": "ɐ k ˈi l u",
    "qualquer": "k w a l k ˈɛ ɾ", "quaisquer": "k w a j ʃ k ˈɛ ɾ",   // 24 Nov 2026: saía «qualquêr»
    // as contracções levam a vogal do pronome («delas» e não «dêlas», «daquela» e não «daquêla»)
    "dele": "d ˈe l ɨ", "deles": "d ˈe l ɨ S", "dela": "d ˈɛ l ɐ", "delas": "d ˈɛ l ɐ S",
    "deste": "d ˈe ʃ t ɨ", "destes": "d ˈe ʃ t ɨ S", "desta": "d ˈɛ ʃ t ɐ", "destas": "d ˈɛ ʃ t ɐ S",
    "desse": "d ˈe s ɨ", "desses": "d ˈe s ɨ S", "dessa": "d ˈɛ s ɐ", "dessas": "d ˈɛ s ɐ S",
    "daquele": "d ɐ k ˈe l ɨ", "daqueles": "d ɐ k ˈe l ɨ S", "daquela": "d ɐ k ˈɛ l ɐ", "daquelas": "d ɐ k ˈɛ l ɐ S",
    "daquilo": "d ɐ k ˈi l u", "nele": "n ˈe l ɨ", "neles": "n ˈe l ɨ S", "nela": "n ˈɛ l ɐ",
    "nelas": "n ˈɛ l ɐ S", "neste": "n ˈe ʃ t ɨ", "nestes": "n ˈe ʃ t ɨ S", "nesta": "n ˈɛ ʃ t ɐ",
    "nestas": "n ˈɛ ʃ t ɐ S", "nesse": "n ˈe s ɨ", "nesses": "n ˈe s ɨ S", "nessa": "n ˈɛ s ɐ",
    "nessas": "n ˈɛ s ɐ S", "naquele": "n ɐ k ˈe l ɨ", "naqueles": "n ɐ k ˈe l ɨ S", "naquela": "n ɐ k ˈɛ l ɐ",
    "naquelas": "n ɐ k ˈɛ l ɐ S", "naquilo": "n ɐ k ˈi l u",

    // 0.4.1 (28 Nov 2026), da 0.5.0: os números que guardam a vogal da base («novecentos» saía «nuvecentos»; o professor diz
    // «nóvecentos»). Nos compostos de «sete», «nove», «quatro» e «oito» a vogal pretónica não se reduz, porque leva o
    // acento secundário da base: Priberam «setecentos» |sè| e «dezassete» |ét|; Wiktionary pt-PT /ˌnɔ.vɨˈsẽ.tuʃ/,
    // /ˌsɛ.tɨˈsẽ.tuʃ/, /ˌkwa.tɾuˈsẽ.tuʃ/, /ˌoj.tuˈsẽ.tuʃ/, /ojˈtẽ.tɐ/, «dezanóve». Ficam reduzidas, como dizem as
    // mesmas fontes, «setenta» /sɨˈtẽ.tɐ/, «noventa» /nuˈvẽ.tɐ/, «sessenta» /sɨˈsẽ.tɐ/ e «trezentos» /tɾɨˈzẽ.tuʃ/.
    "novecentos": "n ɔ v ɨ s ˈẽ t u S", "novecentas": "n ɔ v ɨ s ˈẽ t ɐ S",
    "setecentos": "s ɛ t ɨ s ˈẽ t u S", "setecentas": "s ɛ t ɨ s ˈẽ t ɐ S",
    "quatrocentos": "k w a t ɾ u s ˈẽ t u S", "quatrocentas": "k w a t ɾ u s ˈẽ t ɐ S",
    "oitocentos": "o j t u s ˈẽ t u S", "oitocentas": "o j t u s ˈẽ t ɐ S", "oitenta": "o j t ˈẽ t ɐ",
    "dezassete": "d ɨ z ɐ s ˈɛ t ɨ", "dezanove": "d ɨ z ɐ n ˈɔ v ɨ",
    "hoje": "ˈo ʒ ɨ", "sete": "s ˈɛ t ɨ", "nove": "n ˈɔ v ɨ", "novo": "n ˈo v u", "nova": "n ˈɔ v ɐ",
    "novos": "n ˈɔ v u S", "novas": "n ˈɔ v ɐ S", "porta": "p ˈɔ ɾ t ɐ", "pedra": "p ˈɛ d ɾ ɐ",
    "festa": "f ˈɛ ʃ t ɐ", "certo": "s ˈɛ ɾ t u", "certa": "s ˈɛ ɾ t ɐ", "terra": "t ˈɛ ʁ ɐ",
    "guerra": "ɡ ˈɛ ʁ ɐ", "velho": "v ˈɐ ʎ u", "velha": "v ˈɐ ʎ ɐ", "mesmo": "m ˈe ʒ m u",
    "mesma": "m ˈe ʒ m ɐ", "fora": "f ˈɔ ɾ ɐ", "agora": "ɐ ɡ ˈɔ ɾ ɐ", "hora": "ˈɔ ɾ ɐ",
    "horas": "ˈɔ ɾ ɐ S", "cedo": "s ˈe d u", "perto": "p ˈɛ ɾ t u", "pé": "p ˈɛ", "café": "k ɐ f ˈɛ",
    "sexta": "s ˈɐ j ʃ t ɐ", "seis": "s ˈɐ j S", "dez": "d ˈɛ S", "três": "t ɾ ˈe S",
    "dois": "d ˈo j S", "doze": "d ˈo z ɨ", "treze": "t ɾ ˈe z ɨ", "dezasseis": "d ɨ z ɐ s ˈɐ j S",
    "táxi": "t ˈa k s i", "fixo": "f ˈi k s u", "fixa": "f ˈi k s ɐ", "sexo": "s ˈɛ k s u",
    "complexo": "k õ p l ˈɛ k s u", "reflexo": "ʁ ɨ f l ˈɛ k s u", "fluxo": "f l ˈu k s u",
    "tóxico": "t ˈɔ k s i k u", "próximo": "p ɾ ˈɔ s i m u", "próxima": "p ɾ ˈɔ s i m ɐ",
    "máximo": "m ˈa s i m u", "auxílio": "a w s ˈi l j u", "trouxe": "t ɾ ˈo s ɨ",
    "exame": "i z ˈɐ m ɨ", "exemplo": "i z ˈẽ p l u", "existe": "i z ˈi ʃ t ɨ",
    "existir": "i z i ʃ t ˈi ɾ", "êxito": "ˈɐ j z i t u", "exacto": "i z ˈa t u", "exacta": "i z ˈa t ɐ",
    "nunca": "n ˈũ k ɐ", "bom": "b ˈõ", "boa": "b ˈo ɐ", "boas": "b ˈo ɐ S", "bons": "b ˈõ S",
    "rio": "ʁ ˈi u", "dia": "d ˈi ɐ", "dias": "d ˈi ɐ S", "tia": "t ˈi ɐ", "tio": "t ˈi u",
    "rua": "ʁ ˈu ɐ", "lua": "l ˈu ɐ", "sua": "s ˈu ɐ", "suas": "s ˈu ɐ S", "tua": "t ˈu ɐ",
    "voo": "v ˈo u", "coelho": "k u ˈɐ ʎ u", "olho": "ˈo ʎ u", "olhos": "ˈɔ ʎ u S",
    "obra": "ˈɔ b ɾ ɐ", "onde": "ˈõ d ɨ", "homem": "ˈɔ m ɐ̃ j", "homens": "ˈɔ m ɐ̃ j S",
    "mulher": "m u ʎ ˈɛ ɾ", "flor": "f l ˈo ɾ", "flores": "f l ˈo ɾ ɨ S", "melhor": "m ɨ ʎ ˈɔ ɾ",
    "pior": "p j ˈɔ ɾ", "maior": "m ɐ j ˈɔ ɾ", "menor": "m ɨ n ˈɔ ɾ", "sol": "s ˈɔ l",
    "avó": "ɐ v ˈɔ", "avô": "ɐ v ˈo", "só": "s ˈɔ", "nós": "n ˈɔ S", "vós": "v ˈɔ S",
    "sobre": "s ˈo b ɾ ɨ", "depois": "d ɨ p ˈo j S", "também": "t ɐ̃ b ˈɐ̃ j",
    "porque": "p u ɾ k ˈe", "porquê": "p u ɾ k ˈe", "quando": "k w ˈɐ̃ d u",
    // 0.4.2 (28 Nov 2026): «amanhã» com o a inicial aberto, /a.mɐˈɲɐ̃/ (Wiktionary, Portugal)
    "amanhã": "a m ɐ ɲ ˈɐ̃",
    // 0.4.6 (1 Dez 2026): «padeiro» e «padaria» com o a pretónico aberto, «pàdeiro» e «pàdaria» (da crase de «paadeiro»);
    // o Rui, nativo: «Diz padeiro em vez de pádeiro». As regras davam pɐdˈɐjɾu e pɐdɐɾˈiɐ
    "padeiro": "p a d ˈɐ j ɾ u", "padeira": "p a d ˈɐ j ɾ ɐ", "padeiros": "p a d ˈɐ j ɾ u S", "padeiras": "p a d ˈɐ j ɾ ɐ S",
    "padaria": "p a d ɐ ɾ ˈi ɐ", "padarias": "p a d ɐ ɾ ˈi ɐ S",
  };

  const PRONUNCIADAS = /^(?:facto|pacto|compact|contact|intact|tact|impact|ficç|convicç|fricç|egípc|rapt|apt|inapt|adept|erupç|núpc|opç|opcion|eucalipt|cépt|conceptu|ruptur|corrupt|abrupt|bact|caract|dicç|seccion)/u;

  // As tabelas da 0.4 (os ficheiros de pronuncia_pt/, dados com definirTabelas): as formas em que a consoante se diz
  // (pronunciadas.txt), as grafias brasileiras que a tiram (br-pt.tsv), o u dito de qu/gu (trema.tsv), o mapa do Acordo
  // para a grafia de antes (ao90.tsv; as formas de antes dos pares estritos calam a consoante) e os acentos que o
  // Acordo tirou (ao90-acentos.tsv).
  let PRONUNCIADAS_LISTA = new Set(), CALADAS = new Set(), AO = new Map(), BR_PT = new Map(), TREMA = new Map();
  const linhas = (t) => (t || "").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  const pares = (t) => new Map(linhas(t).map((l) => l.split("\t").slice(0, 2)));
  function definirTabelas({ pronunciadas, brpt, trema, ao90, acentos } = {}) {
    PRONUNCIADAS_LISTA = new Set(linhas(pronunciadas));
    BR_PT = pares(brpt);
    TREMA = pares(trema);
    AO = new Map(); CALADAS = new Set();
    for (const c of linhas(ao90).map((l) => l.split("\t"))) {
      AO.set(c[0], c[1]);
      if (c[2] === "estrito") CALADAS.add(c[1]);
    }
    for (const c of linhas(acentos).map((l) => l.split("\t"))) if (!AO.has(c[0])) AO.set(c[0], c[1]);
  }
  const OIDE = /oi(?=(?:de|co|ca)s?$)/gu;

  function dizConsoante(p) {
    if (PRONUNCIADAS_LISTA.has(p)) return true;
    if (CALADAS.has(p)) return false;
    return PRONUNCIADAS.test(p);
  }

  function mudas(p, forcar = false) {
    // a consoante diz-se, e o e e o o antes dela ficam abertos, como em sílaba fechada («secção», «opção», «adepto»)
    if (!forcar && dizConsoante(p)) return p.replace(/[eo](?=[cp][cçt])/gu, (v) => v.toUpperCase());
    return p.replace(/(?<=[iuáéíóúâêô])[cp](?=[cçt])/gu, "").replace(/([aeo])[cp](?=[cçt])/gu, (_, v) => v.toUpperCase());
  }

  // a palavra na grafia de antes do Acordo («fatura» → «factura»), as do Brasil na de Portugal («seção» → «secção»)
  function preAo(p) {
    if (BR_PT.has(p)) return BR_PT.get(p);
    const q = AO.get(p);
    if (q === undefined) return /[áéíóúâêô]/u.test(p) ? p : p.replace(OIDE, "ói");
    return dizConsoante(q) ? mudas(q, true) : q;
  }

  // a palavra em unidades: vogais ["V", base, acento] e consoantes ["C", letra] (os dígrafos juntos)
  function unidades(p) {
    const u = [];
    let i = 0;
    while (i < p.length) {
      const c = p[i], d = p.slice(i, i + 2);
      if (["ch", "lh", "nh", "rr", "ss"].includes(d)) { u.push(["C", d]); i += 2; continue; }
      if (["qu", "gu", "qü", "gü"].includes(d) && i + 2 < p.length) {
        const seguinte = (ACENTOS[p[i + 2]] || [p[i + 2], null])[0];
        if (em("ei", seguinte) && d[1] === "u") { u.push(["C", c === "q" ? "k" : "ɡ"]); i += 2; continue; }
        if (em("aoei", seguinte)) { u.push(["C", c === "q" ? "k" : "ɡ"]); u.push(["C", "w"]); i += 2; continue; }
      }
      if (em("AEO", c)) { u.push(["V", c.toLowerCase(), "aberta"]); i += 1; continue; }
      if (VOGAL_LETRA.has(c) || c in ACENTOS) {
        const [base, acento] = ACENTOS[c] || [c, null];
        u.push(["V", base, acento]); i += 1; continue;
      }
      if (c === "h") { i += 1; continue; }
      u.push(["C", c]); i += 1;
    }
    return u;
  }

  function nucleos(u) {
    const nuc = [];
    u.forEach((x, k) => {
      if (x[0] !== "V") return;
      const ant = k ? u[k - 1] : null;
      if (ant && ant[0] === "V" && (x[2] === null || x[2] === "¨")) {
        if (ant[2] === "~" && em("oe", x[1])) return;
        if (em("iu", x[1])) {
          const seg = u.slice(k + 1, k + 3);
          const hiato = seg.length > 0 && (igual(seg[0], ["C", "nh"]) || (seg[0][0] === "C" && em("lmnrz", seg[0][1])
            && (seg.length === 1 || seg[1][0] === "C")));
          if (!hiato) return;
        }
      }
      nuc.push(k);
    });
    return nuc;
  }

  function tonica(p, u, nuc) {
    if (!nuc.length) return null;
    for (const k of nuc) if (u[k][2] === "´" || u[k][2] === "^") return k;
    for (const k of [...nuc].reverse()) if (u[k][2] === "~") return k;
    if (nuc.length === 1) return nuc[0];
    if (/(?:[aeoAEO]s?|am|em|ens)$/u.test(p)) return nuc[nuc.length - 2];
    return nuc[nuc.length - 1];
  }

  let ABERTAS = new Set();
  function definirAbertas(texto) {
    ABERTAS = new Set(texto.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
  }

  function palavra(p) {
    p = preAo(p);
    let fora = palavraRegras(p);
    // o «-el» final tónico é aberto (pronuncia-pt 0.3.0)
    const n = fora.length;
    if (p.endsWith("el") && n >= 2 && fora[n - 1][0] === "l" && fora[n - 2][0] === "e" && fora[n - 2][1] === 1)
      fora = fora.slice(0, n - 2).concat([["ɛ", 1], ["l", 0]]);
    if (ABERTAS.has(p)) fora = fora.map(([f, a]) => (a ? [({ e: "ɛ", o: "ɔ" })[f] || f, a] : [f, a]));
    return fora;
  }

  function primeiroSom(x) {
    if (x[0] === "V") return "a";
    const m = { c: "k", g: "ɡ", "ç": "s", ch: "ʃ", lh: "ʎ", nh: "ɲ", rr: "ʁ", ss: "s", j: "ʒ", q: "k", r: "ɾ" };
    return x[1] in m ? m[x[1]] : x[1];
  }

  function palavraRegras(p0) {
    if (Object.prototype.hasOwnProperty.call(EXCECOES, p0))
      return EXCECOES[p0].split(" ").map((f) => (f.startsWith("ˈ") ? [f.slice(1), 1] : [f, 0]));
    const p = mudas(TREMA.has(p0) ? TREMA.get(p0) : p0);
    const u = unidades(p), nuc = nucleos(u), ton = tonica(p, u, nuc);
    const fora = [], salta = new Set(), n = u.length;
    const vogalSeg = (k) => k + 1 < n && u[k + 1][0] === "V";
    for (let k = 0; k < n; k++) {
      if (salta.has(k)) continue;
      const x = u[k];
      const ant = k ? u[k - 1] : null, seg = k + 1 < n ? u[k + 1] : null, seg2 = k + 2 < n ? u[k + 2] : null;
      const fim = k === n - 1;
      if (x[0] === "V") {
        const base = x[1], acento = x[2], ehTonica = k === ton, t = ehTonica ? 1 : 0;
        if (!nuc.includes(k)) {
          if (base === "u" && ant && ant[1] === "o" && (ant[2] === null || ant[2] === "^")) continue;
          fora.push([em("ie", base) ? "j" : "w", 0]);
          continue;
        }
        const nasalMN = !!(seg && seg[0] === "C" && (seg[1] === "m" || seg[1] === "n") && (seg2 === null || seg2[0] === "C"));
        if (nasalMN) salta.add(k + 1);
        const nasal = acento === "~" || nasalMN;
        if (base === "e" && nasalMN && (seg2 === null || (igual(seg2, ["C", "s"]) && k + 3 === n))) {
          fora.push(["ɐ̃", t], ["j", 0]); continue;
        }
        if (base === "a" && nasalMN && seg2 === null && !ehTonica) { fora.push(["ɐ̃ʊ̃", 0]); continue; }
        if (base === "a" && acento === "~" && seg && seg[0] === "V" && seg[1] === "o") {
          fora.push(["ɐ̃ʊ̃", t]); salta.add(k + 1); continue;
        }
        if (nasal) {
          fora.push([{ a: "ɐ̃", e: "ẽ", i: "ĩ", o: "õ", u: "ũ" }[base], t]);
          if (acento === "~" && seg && seg[0] === "V" && seg[1] === "e") { fora.push(["j", 0]); salta.add(k + 1); }
          continue;
        }
        if (base === "e" && igual(seg, ["C", "x"]) && seg2 && seg2[0] === "C" && acento === null) {
          fora.push(["ɐ", t], ["j", 0], ["ʃ", 0]); salta.add(k + 1); continue;
        }
        if (base === "e" && seg && seg[0] === "V" && seg[1] === "i" && !nuc.includes(k + 1)) {
          fora.push([acento === "´" ? "ɛ" : "ɐ", t]); continue;
        }
        if (ehTonica) {
          let v;
          if (base === "a") {
            v = acento === "´" ? "a" : acento === "^" ? "ɐ"
              : (seg && seg[0] === "C" && ["m", "n", "nh"].includes(seg[1]) && seg2 && seg2[0] === "V" ? "ɐ" : "a");
          } else if (base === "e") {
            v = (acento === "´" || acento === "aberta") ? "ɛ" : acento === "^" ? "e"
              : (seg && seg[0] === "C" && ["lh", "nh", "ch", "j"].includes(seg[1]) ? "ɐ" : "e");
          } else if (base === "o") {
            v = (acento === "´" || acento === "aberta") ? "ɔ" : "o";
          } else v = base;
          fora.push([v, 1]); continue;
        }
        if (base === "o" && seg && seg[0] === "V" && seg[1] === "u" && !nuc.includes(k + 1)) { fora.push(["o", 0]); continue; }
        if (em("eiou", base) && vogalSeg(k) && nuc.includes(k + 1) && acento === null) {
          fora.push([em("ei", base) ? "j" : "w", 0]); continue;
        }
        if (acento === "`" || acento === "aberta") {
          const v = { a: "a", e: "ɛ", o: "ɔ" }[base];
          if (v === undefined) throw new Error("KeyError: " + base);
          fora.push([v, 0]); continue;
        }
        if (base === "e" && k === 0 && seg && igual(seg, ["C", "x"])) {
          if (seg2 && seg2[0] === "V") fora.push(["i", 0], ["z", 0]);
          else fora.push(["ɐ", 0], ["j", 0], ["ʃ", 0]);
          salta.add(k + 1); continue;
        }
        fora.push([{ a: "ɐ", e: "ɨ", i: "i", o: "u", u: "u" }[base], 0]); continue;
      }
      // consoantes
      const c = x[1];
      const proxV = !!(seg && seg[0] === "V");
      const frente = proxV && em("ei", seg[1]);
      if (c === "s" || c === "z") {
        if (c === "s" && k === 0) fora.push(["s", 0]);
        else if (proxV && ant && ant[0] === "V") fora.push(["z", 0]);
        else if (proxV) fora.push([c === "s" ? "s" : "z", 0]);
        else if (fim) fora.push(["S", 0]);
        else fora.push([VOZEADAS.has(primeiroSom(u[k + 1])) ? "ʒ" : "ʃ", 0]);
        continue;
      }
      if (c === "x") { if (fim) fora.push(["k", 0], ["s", 0]); else fora.push(["ʃ", 0]); continue; }
      if (c === "r") {
        fora.push([k === 0 || (ant && ant[0] === "C" && ["n", "l", "s"].includes(ant[1])) ? "ʁ" : "ɾ", 0]);
        continue;
      }
      const mapa = { c: frente ? "s" : "k", g: frente ? "ʒ" : "ɡ", "ç": "s", ch: "ʃ", lh: "ʎ", nh: "ɲ", rr: "ʁ",
        ss: "s", j: "ʒ", q: "k", k: "k", w: "w", "ɡ": "ɡ" };
      fora.push([c in mapa ? mapa[c] : c, 0]);
    }
    return fora;
  }

  // números por extenso (numeros.py), com BigInt para os números grandes darem o mesmo que no Python
  const UNIDADES = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove",
    "dez", "onze", "doze", "treze", "catorze", "quinze", "dezasseis", "dezassete", "dezoito", "dezanove"];
  const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const CENTENAS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos",
    "setecentos", "oitocentos", "novecentos"];

  function ateMil(n) {
    n = Number(n);
    if (n < 20) return UNIDADES[n];
    if (n < 100) { const d = Math.floor(n / 10), u = n % 10; return DEZENAS[d] + (u === 0 ? "" : " e " + UNIDADES[u]); }
    if (n === 100) return "cem";
    const c = Math.floor(n / 100), r = n % 100;
    return CENTENAS[c] + (r === 0 ? "" : " e " + ateMil(r));
  }

  function cardinal(n) {
    n = BigInt(n);
    if (n < 0n) return "menos " + cardinal(-n);
    if (n < 1000n) return ateMil(n);
    const grupos = [];
    for (const [um, varios, base] of [["bilião", "biliões", 10n ** 12n], ["milhão", "milhões", 10n ** 6n]]) {
      const q = n / base; n = n % base;
      if (q) grupos.push(cardinal(q) + " " + (q === 1n ? um : varios));
    }
    const q = n / 1000n; n = n % 1000n;
    if (q) grupos.push(q === 1n ? "mil" : cardinal(q) + " mil");
    if (n) grupos.push(ateMil(n));
    if (grupos.length > 1 && (n < 100n || n % 100n === 0n))
      return grupos.slice(0, -1).join(", ").split(", ").join(" ") + " e " + grupos[grupos.length - 1];
    return grupos.join(" ");
  }

  // \b e \d do Python, que contam letras e algarismos de qualquer escrita
  const W = "[\\p{L}\\p{N}\\p{M}_]";
  const B0 = `(?<!${W})`, B1 = `(?!${W})`, D = "\\p{Nd}";
  const re = (s) => new RegExp(s.replace(/\\b(?=\()/g, B0).replace(/\\bA/g, B1).replace(/\\d/g, D), "gu");
  function digito(c) {   // o valor de um algarismo de qualquer escrita (os blocos Nd do Unicode vêm em dezenas)
    const cp = c.codePointAt(0);
    if (cp >= 48 && cp <= 57) return cp - 48;
    for (let z = cp; z > cp - 10; z--) if (!/\p{Nd}/u.test(String.fromCodePoint(z - 1))) return cp - z;
    return 0;
  }
  const inteiro = (s) => BigInt([...s].map(digito).join(""));

  function porExtenso(texto) {
    texto = texto.replace(re("\\b(\\d{1,2})h(\\d{2})\\bA"), (_, a, b) => cardinal(inteiro(a)) + " e " + cardinal(inteiro(b)));
    texto = texto.replace(re("\\b(\\d{1,2})h\\bA"), (_, a) => cardinal(inteiro(a)) + " horas");
    texto = texto.replace(re("\\b(\\d{1,3}(?:\\.\\d{3})+)\\bA"), (m) => m.replace(/\./g, ""));
    texto = texto.replace(re("\\b(\\d+),(\\d{2})\\s*€"), (_, a, b) => cardinal(inteiro(a)) + (a === "1" ? " euro" : " euros")
      + (b === "00" ? "" : " e " + cardinal(inteiro(b)) + (b === "01" ? " cêntimo" : " cêntimos")));
    texto = texto.replace(re("\\b(\\d+),(\\d+)\\bA"), (_, a, b) => ([...b].length > 2
      ? cardinal(inteiro(a)) + " vírgula " + [...b].map((c) => cardinal(inteiro(c))).join(" ")
      : cardinal(inteiro(a)) + " vírgula " + cardinal(inteiro(b))));
    texto = texto.replace(re("(\\d+)\\s*%"), (_, a) => cardinal(inteiro(a)) + " por cento");
    texto = texto.replace(re("(\\d+)\\s*€"), (_, a) => cardinal(inteiro(a)) + (a === "1" ? " euro" : " euros"));
    return texto.replace(re("\\d+"), (m) => cardinal(inteiro(m)));
  }

  const ASPAS = { "‘": "'", "’": "'", "“": '"', "”": '"', "«": '"', "»": '"', "–": "—", "―": "—", "[": "(", "]": ")" };
  function normalizar(texto) {
    texto = texto.normalize("NFC").replace(/[‘’“”«»–―\[\]]/g, (c) => ASPAS[c]);
    texto = texto.replace(/\.{3,}/g, "…");
    texto = porExtenso(texto);
    return texto.replace(/\s+/gu, " ").trim();
  }

  const PARTE = /([,.?!;:"'()—…])/u;
  const palavrasDe = (parte) => parte.toLowerCase().split(/[\s\-]+/u).filter((w) => /[a-zà-ü]/u.test(w));
  const limpa = (w) => w.replace(/[^a-zà-üç]/gu, "");

  // Os homógrafos que só o contexto separa (pronuncia-pt 0.3.0, _homografo): na dúvida, a vogal fechada.
  const conj = (t) => new Set(t.split(/\s+/u).filter(Boolean));
  const TER = conj(`ter tenho tens tem temos tendes têm tinha tinhas tínhamos tinham tive tiveste teve tivemos tiveram tenha
tenhas tenhamos tenham tiver tiveres tivermos tiverem terá terás teremos terão terei teria terias teríamos teriam tendo
tido`);
  const MATAR = conj("matar mata matas matamos matam matava matavam matou matei mataram mate matem");
  const SEDE_FORTE = conj("social nacional central regional distrital episcopal oficial administrativa principal europeia");
  const SEDE_ABRE_DEPOIS = conj(`da do das dos social nacional central regional distrital episcopal oficial própria principal
europeia administrativa actual atual nova antiga`);
  const SEDE_ABRE_ANTES = conj("na à pela nova antiga cuja numa");
  const SEDE_INSTITUICAO = conj(`concelho distrito freguesia governo campanha empresa associação junta câmara partido clube
banco diocese bispado comarca sociedade cooperativa sindicato ordem misericórdia companhia federação`);
  const SECA_VERBO_ANTES = conj("se ele ela você isto isso aquilo não já também nunca sempre ainda tudo quem");
  const SECA_VERBO_DEPOIS = conj("ao à aos às depressa rapidamente devagar logo num numa sozinha sozinho");
  const SECA_NOME_ANTES = conj("a uma grande esta essa aquela da na pela numa outra nova");
  const COZINHA = conj(`tomate manteiga soja caril carne vinho natas mostarda cebola alho escabeche peixe cogumelos pimenta
iogurte queijo limão laranja mel vinagre azeite
amendoim amendoins gengibre pimento pimentos marisco camarão camarões ostra ostras cerveja leite coco caju
chocolate caramelo framboesa framboesas frutos morango morangos maracujá manga ananás ameixa ameixas cereja cerejas tamarindo
malagueta malaguetas anchova anchovas alcaparra alcaparras nata gema gemas ovo ovos açafrão cogumelo frango porco vitela
assado churrasco estufado carril curry pesto rábano wasabi`);   // 0.4.5: mais ingredientes (o resto do «molho de X» é o feixe)
  // 0.4.4 (30 Nov 2026): o verbo molhar nas formas de tónica aberta e o molhe, sempre abertos; o «de molho» só abre depois de
  // pôr, meter, deixar, ficar ou estar (como o _homografo do Python)
  const MOLHAR = conj("molha molhas molham molhe molhes molhem");
  const MOLHO_VERBO_ANTES = conj("eu me te se não");   // 0.4.5: sem o «nos» (em + os)
  const MOLHO_VERBO_DEPOIS = conj("o a os as sempre nunca bem");
  // 0.4.3 (29 Nov 2026): «colher» aberta no nome, fechada no verbo; «gosto», «almoço», «acordo» fechados nos nomes e abertos
  // no verbo na 1.ª pessoa (como o _homografo do Python)
  const DETERMINANTE = conj(`a o as os uma um umas uns da do das dos na no nas nos à ao às aos pela pelo pelas pelos numa num
duma dum esta este estas estes essa esse essas esses aquela aquele aquelas aqueles cada outra outro sua seu suas seus minha
meu minhas meus tua teu tuas teus nossa nosso vossa vosso meia meio duas dois três quatro primeira segunda última
qualquer`);
  const A_INFINITIVO = conj(`está estão estava estavam estou estamos esteve estiveram estar começa começam começou começaram
começar andam anda andava andavam continua continuam continuar voltou voltaram vai vão vamos foi foram ir ia iam
aprender aprendeu ensinar ensinou ajudar ajudou`);
  const COLHER_DE = conj(`sopa chá café sobremesa pau madeira prata plástico metal açúcar sal azeite manteiga mel farinha arroz
xarope leite iogurte`);
  const VERBO_1P_ANTES = conj("eu não já sempre nunca também só hoje quando ainda mal raramente normalmente geralmente");
  const GOSTO_NOME_ANTES = new Set([...DETERMINANTE, ...TER, ...conj(`com sem bom mau muito pouco tanto grande tal mesmo dá dava deu dão
davam dar`)]);
  const ACORDO_VERBO_DEPOIS = conj("cedo tarde às sempre todos todas muitas me");
  // 0.4.5 (30 Nov 2026): o «o» tónico aberto das formas rizotónicas de -olher e de olhar e das palavras em -ola, -ole e -olhe
  // (como o _o_aberto do Python), fora a cebola, o «controle» e a rola, a ave, depois de um determinante
  // os plurais com metafonia que o Priberam dá só abertos (como o _PLURAL_ABERTO do Python)
  const PLURAL_ABERTO = conj(`aeroportos ambiciosos ansiosos apetitosos argilosos carinhosos caroços cautelosos chuvosos compostos corvos
cremosos criminosos criteriosos cuidadosos curiosos deliciosos desportos destroços dispostos dolorosos espaçosos
estrondosos expostos famosos fornos fossos furiosos generosos grossos gulosos impostos interpostos jogos
leprosos luminosos maliciosos maravilhosos medulosos misteriosos nebulosos numerosos opostos orgulhosos ossos
paradoxos perigosos piedosos poderosos poros postos povos poços preciosos pressupostos propostos reforços
religiosos respeitosos rigorosos saudosos silenciosos sobrepostos supostos talentosos terrosos troços valiosos
vigorosos virtuosos volumosos`);
  // os adjectivos em -oso: plural e feminino abertos, fora os nomes que o Priberam dá fechados e dois apelidos
  const OSO_NOMES = conj("esposa esposas esposos raposa raposas raposos barbosa feitosa");
  const OLA_FECHADA = conj("cebola cebolas ampola ampolas autocontrole autocontroles boole pole nicholas");
  // o «controle»: nome (fechado) depois de um determinante, de uma preposição ou de um verbo; verbo (aberto) depois de um
  // sujeito, de um pronome ou de «que» (como o _o_aberto do Python)
  const VERBO_SUJEITO = conj("eu tu ele ela você nós vós eles elas vocês me te se nos vos lhe lhes que não");
  const CLITICO_O = conj("o a os as lo la los las");
  const ANTES_CLITICO = conj("que não se quem já nunca também ainda");
  const NOME_ANTES = new Set([...DETERMINANTE, ...TER, ...conj("de com sem em mais menos muito pouco bom mau tanto meio")]);
  const OBJECTO = conj("o os a as um uma uns umas");
  const A_NAO_OBJECTO = conj("mais menos gosto partir seguir");
  const CLITICO = conj("me te se nos vos lhe lhes");
  function verboO(orto, n, depoisVerbo) {
    const antes = n > 0 ? orto[n - 1] : "", antes2 = n > 1 ? orto[n - 2] : "";
    const depois = n + 1 < orto.length ? orto[n + 1] : "", depois2 = n + 2 < orto.length ? orto[n + 2] : "";
    if (NOME_ANTES.has(antes)) return false;
    if (MOLHO_VERBO_ANTES.has(antes) || antes2 === "eu" || depoisVerbo.has(depois)) return true;
    if (OBJECTO.has(depois)) return !(depois === "a" && (A_NAO_OBJECTO.has(depois2) || depois2.endsWith("r")));
    return false;
  }
  const PARA = conj("para");
  function oAberto(orto, n) {
    const w = orto[n];
    if (/[áéíóúâêô]/u.test(w)) return false;   // a tónica é outra (sêmola, pérola)
    if (PLURAL_ABERTO.has(w) || (/[a-zà-ü]{2}os(a|as|os)$/u.test(w) && !OSO_NOMES.has(w))) return true;
    if (OLA_FECHADA.has(w) || ((w === "rola" || w === "rolas") && n > 0 && NOME_ANTES.has(orto[n - 1]))) return false;
    if (w === "controle" || w === "controles") {
      const antes = n > 0 ? orto[n - 1] : "", antes2 = n > 1 ? orto[n - 2] : "";
      return VERBO_SUJEITO.has(antes) || (CLITICO_O.has(antes) && ANTES_CLITICO.has(antes2));
    }
    if (/ol(a|as|am|e|es|em)$/u.test(w) || /(?:^|[ctm]|entre|sobre)olh(e|es|em)$/u.test(w) || w === "olhas" || w === "olham") return true;
    return w === "olho" && verboO(orto, n, PARA);
  }
  const LESTE_ANTES = conj(`a de do ao no para pelo o lado vento ventos costa zona margem fronteira banda parte extremo europa
oeste norte sul nordeste sudeste`);
  function lesteCardeal(orto, n) {
    const antes = n > 0 ? orto[n - 1] : "", depois = n + 1 < orto.length ? orto[n + 1] : "";
    return LESTE_ANTES.has(antes) || ["do", "da", "dos", "das", "europeu", "europeia"].includes(depois);
  }
  function homografo(orto, n) {
    const w = orto[n], antes = n > 0 ? orto[n - 1] : "", antes2 = n > 1 ? orto[n - 2] : "";
    const depois = n + 1 < orto.length ? orto[n + 1] : "", depois2 = n + 2 < orto.length ? orto[n + 2] : "";
    if (w === "sede" || w === "sedes") {
      if (SEDE_FORTE.has(depois)) return "aberta";
      if (TER.has(antes) || ["com", "de", "muita", "pouca", "tanta"].includes(antes) || (antes === "a" && MATAR.has(antes2))) return "fechada";
      if (SEDE_ABRE_DEPOIS.has(depois) || SEDE_ABRE_ANTES.has(antes) || (depois === "de" && SEDE_INSTITUICAO.has(depois2))) return "aberta";
      return "fechada";
    }
    if (w === "seca") {
      if (SECA_NOME_ANTES.has(antes)) return "fechada";
      if (SECA_VERBO_ANTES.has(antes) || SECA_VERBO_DEPOIS.has(depois) || (antes === "que" && n > 1 && depois)
          || ["o", "os", "a", "as", "tudo", "bem", "mal"].includes(depois)) return "aberta";
      return "fechada";
    }
    if (w === "colher" || w === "colheres") {
      if (antes === "a" && A_INFINITIVO.has(antes2)) return "fechada";
      if (w === "colheres" && !["se", "quando"].includes(antes)) return "aberta";
      if (DETERMINANTE.has(antes) || ["com", "sem"].includes(antes) || (depois === "de" && COLHER_DE.has(depois2))) return "aberta";
      return "fechada";
    }
    if (w === "gosto") return GOSTO_NOME_ANTES.has(antes) ? "fechada" : "aberta";
    if (w === "almoço" || w === "acordo") {
      if (VERBO_1P_ANTES.has(antes) || (w === "acordo" && ACORDO_VERBO_DEPOIS.has(depois))) return "aberta";
      return "fechada";
    }
    if (MOLHAR.has(w)) return "aberta";
    if (w === "molho" || w === "molhos") {
      if (w === "molho" && (verboO(orto, n, CLITICO) || (n === 0 && MOLHO_VERBO_DEPOIS.has(depois)))) return "aberta";
      // 0.4.6 (1 Dez 2026): o «de molho» é sempre fechado, mesmo seguido de «de» («pôr o bacalhau de molho de véspera»)
      if (antes === "de") return "fechada";
      if (depois === "de" && !COZINHA.has(depois2)) return "aberta";
      return "fechada";
    }
    if (oAberto(orto, n)) return "aberta";
    return null;
  }

  // O texto em peças: [true, pontuação] ou [false, [palavra, ...]], cada palavra uma lista de [fonema, acento].
  function pecas(texto) {
    const norm = normalizar(texto), pedacos = [];
    for (const parte of norm.split(PARTE)) {
      if (!parte.trim()) continue;
      if (PONTUACAO.includes(parte)) { pedacos.push([true, parte]); continue; }
      pedacos.push([false, palavrasDe(parte).map((w) => palavra(limpa(w)))]);
    }
    // «leste»: o ponto cardeal é aberto (lesteCardeal)
    const orto = norm.split(PARTE).filter((parte) => parte.trim() && !PONTUACAO.includes(parte)).flatMap((parte) => palavrasDe(parte).map(limpa));
    const seq = [];
    pedacos.forEach(([pont, v], i) => { if (!pont) v.forEach((_, j) => seq.push([i, j])); });
    seq.forEach(([i, j], n) => {
      if (n < orto.length && orto[n] === "leste" && lesteCardeal(orto, n))
        pedacos[i][1][j] = pedacos[i][1][j].map(([f, a]) => (f === "e" && a ? ["ɛ", a] : [f, a]));
    });
    // os homógrafos de contexto (sede, seca, molho): a tónica abre quando a regra o pede, como no Python
    seq.forEach(([i, j], n) => {
      if (n < orto.length && homografo(orto, n) === "aberta")
        pedacos[i][1][j] = pedacos[i][1][j].map(([f, a]) => (a ? [({ e: "ɛ", o: "ɔ" })[f] || f, a] : [f, a]));
    });
    // a sibilante final: z antes de vogal, ʒ antes de consoante vozeada, ʃ no resto
    seq.forEach(([i, j], n) => {
      const pal = pedacos[i][1][j];
      if (!pal.length || pal[pal.length - 1][0] !== "S") return;
      let seguinte = null;
      if (n + 1 < seq.length && seq[n + 1][0] === i) {
        const prox = pedacos[i][1][seq[n + 1][1]];
        seguinte = prox.length ? prox[0][0] : null;
      }
      let som;
      if (seguinte === null) som = "ʃ";
      else if (VOGAIS.includes(seguinte) || seguinte === "j" || seguinte === "w") som = "z";
      else som = VOZEADAS.has(seguinte) ? "ʒ" : "ʃ";
      pal[pal.length - 1] = [som, 0];
    });
    return pedacos;
  }

  function fonemas(texto) {
    const fora = [];
    for (const [pont, v] of pecas(texto)) {
      if (pont) { fora.push(v); continue; }
      for (const pal of v) fora.push(pal.map(([f, a]) => (a ? "ˈ" : "") + f).join(""));
    }
    return fora.join(" ");
  }

  // As peças em fichas para o modelo, como tiny_voca.text.tokenize com TINY_VOCA_FRONTEND=pt: <bos>, as palavras
  // separadas por <sp>, a pontuação (sem repetir), <eos>; o acento vai num vector à parte.
  const SPECIALS = ["<pad>", "<bos>", "<eos>", "<sp>", "<unk>"];
  const PONT_MODELO = [",", ".", "?", "!", ";", ":", '"', "'", "(", ")", "—", "…"];
  const SIMBOLOS = [...SPECIALS, ...PONT_MODELO, ...CONSOANTES, ...VOGAIS];
  const ID = new Map(SIMBOLOS.map((s, i) => [s, i]));
  const FONES = new Set([...CONSOANTES, ...VOGAIS]);
  // um fonema fora do inventário (uma letra estrangeira, «ñ», «ö»): sem os sinais, se der um do inventário; senão <unk>
  function canonico(f) {
    if (FONES.has(f)) return [f];
    const sem = f.normalize("NFD").replace(/\p{M}/gu, "");
    for (const c of [sem, sem.replace(/ː/g, ""), sem + "ː"]) if (c !== f && FONES.has(c)) return [c];
    return null;
  }

  function fichas(texto) {
    if (typeof texto !== "string" || !texto.trim()) throw new Error("text must not be empty");
    const simbolos = ["<bos>"], acento = [0], desconhecidos = [];
    for (const [pont, v] of pecas(texto)) {
      if (pont) { if (simbolos[simbolos.length - 1] !== v) { simbolos.push(v); acento.push(0); } continue; }
      for (const pal of v) {
        const ult = simbolos[simbolos.length - 1];
        if (FONES.has(ult) || ult === "<unk>") { simbolos.push("<sp>"); acento.push(0); }
        for (const [f, a] of pal) {
          let m = canonico(f);
          if (m === null) { desconhecidos.push(f); m = ["<unk>"]; }
          simbolos.push(m[0]); acento.push(a);
        }
      }
    }
    simbolos.push("<eos>"); acento.push(0);
    if (!simbolos.some((s) => FONES.has(s) || s === "<unk>")) return null;   // nada para dizer
    return { simbolos, ids: simbolos.map((s) => ID.get(s)), acento, desconhecidos };
  }

  const API = { VERSAO, CONSOANTES, VOGAIS, SIMBOLOS, definirAbertas, definirTabelas, pecas, fonemas, fichas, cardinal, porExtenso };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else raiz.PronunciaPT = API;
})(typeof self !== "undefined" ? self : this);
