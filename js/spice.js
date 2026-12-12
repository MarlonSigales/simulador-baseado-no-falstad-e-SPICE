/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Leitura de modelos SPICE (.model e .subckt), valores com sufixo SPICE e expansão de subcircuitos em primitivos do motor.
 * Funciona no navegador (global Spice) e no Node (require).
 */

'use strict';

(function (raiz) {
    const SUFIXOS = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, mil: 25.4e-6, m: 1e-3, u: 1e-6, 'µ': 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };

    /** "10k" → 10000; "2.2uF" → 2.2e-6; "1meg" → 1e6. Devolve NaN se não for número. */
    function valor(txt) {
        if (typeof txt === 'number') return txt;
        const s = String(txt ?? '').trim().toLowerCase().replace(',', '.');
        const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|mil|[tgkmuµnpf])?/);
        if (!m) return NaN;
        return parseFloat(m[1]) * (m[2] ? SUFIXOS[m[2]] : 1);
    }

    /** 0.0047 → "4,7m"; usado nas telas. */
    function formatar(v, unidade = '') {
        if (v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) return '—';
        if (v === 0) return '0 ' + unidade;
        const a = Math.abs(v);
        const tab = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];
        for (const [f, p] of tab) {
            if (a >= f * 0.9995) {
                const n = v / f;
                const casas = Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2;
                let t = n.toFixed(casas);
                if (t.includes('.')) t = t.replace(/\.?0+$/, '');
                return t.replace('.', ',') + ' ' + p + unidade;
            }
        }
        return v.toExponential(2).replace('.', ',') + ' ' + unidade;
    }

    /** Junta linhas "+", tira comentários; devolve [{linha, comentariosAntes:[...]}]. */
    function linhas(texto) {
        const brutas = String(texto).replace(/\r/g, '').split('\n');
        const out = [];
        let coment = [];
        for (let l of brutas) {
            const t = l.trim();
            if (!t) { coment = []; continue; }
            if (t[0] === '*') { coment.push(t.slice(1).trim()); continue; }
            if (t[0] === '+' && out.length) { out[out.length - 1].linha += ' ' + limpaInline(t.slice(1)); continue; }
            out.push({ linha: limpaInline(t), comentarios: coment });
            coment = [];
        }
        return out.filter((x) => x.linha);
    }
    function limpaInline(t) { return t.replace(/\s;.*$|^;.*$|\s\$\s.*$/, '').trim(); }

    /** Separa em palavras, mantendo "SIN(1 2 3)" e "D(IS=1n N=2)" juntos quando houver parênteses. */
    function tokens(l) {
        return l.replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').replace(/\s*=\s*/g, '=').split(/\s+/).filter(Boolean);
    }

    function lerParametros(lista) {
        const p = {};
        // só parâmetros numéricos (as bibliotecas do LTspice têm mfg=, type= ... em texto)
        lista.forEach((t) => { const i = t.indexOf('='); if (i > 0) { const v = valor(t.slice(i + 1)); if (isFinite(v)) p[t.slice(0, i).toUpperCase()] = v; } });
        return p;
    }

    const TIPOS_MODELO = ['D', 'NPN', 'PNP', 'NMOS', 'PMOS', 'NJF', 'PJF', 'SW', 'CSW', 'R', 'C', 'L'];

    /**
     * .model NOME TIPO(params). Aceita também o que as bibliotecas do LTspice (ex.: as de Alexander Bordodynov) usam:
     * "ako:BASE" (herda outro modelo) e VDMOS (MOSFET de potência; vira NMOS/PMOS nível 1 aproximado no tempo real).
     */
    function lerModelo(l) {
        const t = tokens(l).filter((x) => x !== '(' && x !== ')');
        if (t.length < 3) return null;
        const nome = t[1].toUpperCase();
        let i = 2, ako = null;
        if (/^ako:/i.test(t[2])) { ako = t[2].slice(4).toUpperCase(); i = 3; }
        let tipo = (t[i] || '').toUpperCase();
        const resto = t.slice(i + 1);
        const params = lerParametros(resto);
        if (params.LEVEL === undefined) delete params.LEVEL;
        let original = null;
        if (tipo === 'VDMOS') {
            original = 'VDMOS';
            tipo = resto.some((x) => /^pchan$/i.test(x)) ? 'PMOS' : 'NMOS';
            // VDMOS do LTspice: Vto, Kp, Lambda, Rd, Rs, Cgs, Cgdmax → nível 1 com RD/RS e capacitâncias fixas
            if (params.CGDMAX !== undefined && params.CGD === undefined) params.CGD = params.CGDMAX;
            if (params.KP === undefined) params.KP = 1;
            if (params.VTO === undefined) params.VTO = 0;
            if (tipo === 'PMOS' && params.VTO > 0) params.VTO = -params.VTO;
        }
        return { nome, tipo, params, ako, original, suportado: ['D', 'NPN', 'PNP', 'NMOS', 'PMOS'].includes(tipo) };
    }

    /** "* encapsulamento: DIP-8 1 2 3 4 5 6" → { tipo: 'DIP-8', pinos: [1..6], nota } (pino físico de cada nó do .subckt). */
    function encapsulamentoDosComentarios(coments, n) {
        for (const c of coments) {
            const m = c.match(/^encapsulamento\s*:\s*(\S+)\s+([\d\s]+)(.*)$/i);
            if (m) { const p = m[2].trim().split(/\s+/).map(Number); if (p.length === n) return { tipo: m[1].toUpperCase(), pinos: p, nota: m[3].trim().replace(/^\(|\)$/g, '') }; }
        }
        return null;
    }

    /** Nomes dos pinos a partir de comentários como "* pinos: IN+ IN- VCC VEE OUT". */
    function pinosDosComentarios(coments, n) {
        for (const c of coments.slice().reverse()) {
            const m = c.match(/^(?:pinos?|pins?|connections?|conex(?:ões|oes)|nodes?|n[óo]s)\s*[:=]?\s*(.+)$/i);
            if (m) { const p = m[1].split(/[\s,]+/).filter(Boolean); if (p.length === n) return p; }
        }
        return null;
    }

    /**
     * Lê um arquivo de biblioteca (.lib, .mod, .sub, .cir, .txt).
     * Devolve { modelos: [...], subckts: [...], avisos: [...] }.
     */
    function lerBiblioteca(texto, arquivo = '') {
        const L = linhas(texto);
        const modelos = [], subckts = [], avisos = [];
        let atual = null;
        L.forEach(({ linha, comentarios }) => {
            const low = linha.toLowerCase();
            if (low.startsWith('.subckt')) {
                const t = tokens(linha).filter((x) => x !== '(' && x !== ')');
                const nome = (t[1] || '').toUpperCase();
                const nos = [];
                let temParams = false;
                for (const x of t.slice(2)) {
                    if (/^params:?$/i.test(x) || x.includes('=')) { temParams = true; break; }
                    nos.push(x.toUpperCase());
                }
                const nomesPinos = pinosDosComentarios(comentarios, nos.length) || nos;
                atual = { nome, nos, pinos: nomesPinos, corpo: [], modelos: [], arquivo, temParams, texto: linha, encapsulamento: encapsulamentoDosComentarios(comentarios, nos.length) };
                return;
            }
            if (low.startsWith('.ends')) {
                if (atual) { atual.texto += '\n' + atual.corpo.join('\n') + '\n.ENDS'; subckts.push(atual); }
                atual = null;
                return;
            }
            if (low.startsWith('.model')) {
                const m = lerModelo(linha);
                if (m) { m.arquivo = arquivo; m.texto = linha; (atual ? atual.modelos : modelos).push(m); if (atual) atual.corpo.push(linha); }
                return;
            }
            if (atual) { atual.corpo.push(linha); return; }
        });
        if (atual) avisos.push(`${arquivo}: subcircuito ${atual.nome} sem .ENDS`);
        subckts.forEach((s) => { s.suporte = verificarSuporte(s); });
        return { modelos, subckts, avisos };
    }

    const SUPORTADOS = 'RCLVIDEGFHQMXB';
    /** Lista o que o motor em tempo real ainda não roda dentro do subcircuito. */
    function verificarSuporte(sub) {
        const falta = new Set();
        if (sub.temParams) falta.add('parâmetros (PARAMS:)');
        sub.corpo.forEach((l) => {
            const c = l[0].toUpperCase();
            if (c === '.') { if (!/^\.model/i.test(l)) falta.add(l.split(/\s/)[0].toUpperCase()); return; }
            if (!SUPORTADOS.includes(c)) falta.add(`elemento ${c}`);
            if (l.includes('{') && !/^[BEG]/i.test(l)) falta.add('expressões {…}');
            if ((c === 'E' || c === 'G') && /\b(poly|table|laplace)\b/i.test(l)) falta.add(`${c} com POLY/TABLE/LAPLACE`);
            if (c === 'B' || ((c === 'E' || c === 'G') && /\bvalue\b/i.test(l))) { const m = l.match(/(?:[IV]\s*=|value\s*=?)\s*\{?(.+?)\}?\s*$/i); try { compilarExpressao(m ? m[1].replace(/\s+(tc1|tc2|temp|ic)\s*=.*$/i, '') : ''); } catch (e) { falta.add(`${c}: ${e.message}`); } }
        });
        return { ok: falta.size === 0, falta: [...falta] };
    }

    /** Lê a fonte: "DC 5", "5", "SIN(0 1 60)", "PULSE(0 5 0 1n 1n 1m 2m)". */
    function lerFonte(resto) {
        const t = resto.filter((x) => x !== '(' && x !== ')');
        const f = { forma: 'dc', dc: 0 };
        for (let i = 0; i < t.length; i++) {
            const u = t[i].toUpperCase();
            if (u === 'DC') { f.dc = valor(t[++i]); continue; }
            if (u === 'AC') { i++; continue; }
            if (u === 'SIN') { const a = t.slice(i + 1).map(valor); Object.assign(f, { forma: 'seno', offset: a[0] || 0, amplitude: a[1] || 0, freq: a[2] || 0, atraso: a[3] || 0, fase: a[5] || 0 }); break; }
            if (u === 'PULSE') { const a = t.slice(i + 1).map(valor); Object.assign(f, { forma: 'pulso', v1: a[0] || 0, v2: a[1] || 0, td: a[2] || 0, tr: a[3] || 1e-9, tf: a[4] || 1e-9, pw: a[5] || 1, per: a[6] || 2 }); break; }
            if (!isNaN(valor(t[i])) && f.forma === 'dc') f.dc = valor(t[i]);
        }
        return f;
    }

    /**
     * Expande um subcircuito em primitivos.
     * ctx: { no(nomeGlobal) → índice, prims: [], buscarModelo(nome, locais), buscarSubckt(nome), avisos: [] }
     */
    // ------------------------------------------------------------ expressões das fontes comportamentais (B, E/G VALUE)
    const FUNCOES = {
        abs: 'Math.abs', sqrt: 'Math.sqrt', exp: '_exp', ln: 'Math.log', log: 'Math.log', log10: 'Math.log10', pow: 'Math.pow', pwr: '_pwr',
        min: 'Math.min', max: 'Math.max', tanh: 'Math.tanh', sinh: 'Math.sinh', cosh: 'Math.cosh', sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan',
        atan: 'Math.atan', atan2: 'Math.atan2', asin: 'Math.asin', acos: 'Math.acos', sgn: 'Math.sign', sign: 'Math.sign', floor: 'Math.floor', ceil: 'Math.ceil',
        round: 'Math.round', int: 'Math.trunc', limit: '_limit', if: '_se', u: '_u', uramp: '_uramp', buf: '_buf', inv: '_inv'
    };
    const AUX = {
        _exp: (x) => Math.exp(Math.min(x, 80)), _pwr: (x, y) => Math.sign(x) * Math.pow(Math.abs(x), y), _limit: (x, a, b) => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b)),
        _se: (c, a, b) => (c ? a : b), _u: (x) => (x > 0 ? 1 : 0), _uramp: (x) => (x > 0 ? x : 0), _buf: (x) => (x > 0.5 ? 1 : 0), _inv: (x) => (x > 0.5 ? 0 : 1)
    };
    /**
     * Compila uma expressão do SPICE (V(a), V(a,b), I(Vx), time, números com sufixo, + − * / ^ **, comparações, &&, ||, ?: e as
     * funções da tabela) numa função JS. Só gera código a partir dos símbolos conhecidos; qualquer outro nome é erro.
     * Devolve { f(a, t), deps: [{ t: 'v', a, b } | { t: 'i', ref }] }.
     */
    function compilarExpressao(txt) {
        const deps = [], chave = new Map();
        const dep = (d) => { const k = JSON.stringify(d); if (!chave.has(k)) { chave.set(k, deps.length); deps.push(d); } return `a[${chave.get(k)}]`; };
        const tk = [];
        const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?[a-z]*|\.\d+(?:e[+-]?\d+)?[a-z]*)|([A-Za-z_][\w.$]*)|(\*\*|<=|>=|==|!=|&&|\|\||[-+*/^(),<>?:!]))/iy;
        let m, pos = 0;
        txt = String(txt).trim();
        while (pos < txt.length) {
            re.lastIndex = pos; m = re.exec(txt);
            if (!m) throw new Error(`expressão inválida perto de "${txt.slice(pos, pos + 12)}"`);
            pos = re.lastIndex;
            if (m[1]) { const v = valor(m[1]); if (isNaN(v)) throw new Error(`número inválido: ${m[1]}`); tk.push({ n: v }); }
            else if (m[2]) tk.push({ id: m[2] }); else tk.push({ op: m[3] });
        }
        let i = 0;
        const ve = () => tk[i], op = (o) => tk[i] && tk[i].op === o, pega = (o) => { if (!op(o)) throw new Error(`esperava "${o}" na expressão`); i++; };
        const nomeNo = () => { const t = tk[i++]; if (!t || (t.id === undefined && t.n === undefined)) throw new Error('nó inválido em V()'); return String(t.id !== undefined ? t.id : (txt.match(/V\s*\(\s*([^,)\s]+)/i) || [])[1] || t.n).toUpperCase(); };
        function prim() {
            const t = ve();
            if (!t) throw new Error('expressão incompleta');
            if (t.n !== undefined) { i++; return `(${t.n})`; }
            if (t.op === '(') { i++; const e = ternario(); pega(')'); return `(${e})`; }
            if (t.op === '-') { i++; return `(-${prim()})`; }
            if (t.op === '+') { i++; return prim(); }
            if (t.op === '!') { i++; return `(${prim()} ? 0 : 1)`; }
            if (t.id !== undefined) {
                i++;
                const id = t.id.toLowerCase();
                if ((id === 'v' || id === 'i') && op('(')) {
                    i++;
                    if (id === 'v') { const a = nomeNo(); let b = null; if (op(',')) { i++; b = nomeNo(); } pega(')'); return dep({ t: 'v', a, b }); }
                    const r = tk[i++]; pega(')'); return dep({ t: 'i', ref: String(r.id).toUpperCase() });
                }
                if (id === 'time') return 't';
                if (id === 'pi') return String(Math.PI);
                if (FUNCOES[id] && op('(')) { i++; const args = []; if (!op(')')) { args.push(ternario()); while (op(',')) { i++; args.push(ternario()); } } pega(')'); return `${FUNCOES[id]}(${args.join(',')})`; }
                throw new Error(`nome desconhecido na expressão: ${t.id}`);
            }
            throw new Error(`símbolo inesperado: ${t.op}`);
        }
        function pot() { let e = prim(); while (op('^') || op('**')) { i++; e = `Math.pow(${e},${prim()})`; } return e; }
        function mul() { let e = pot(); while (op('*') || op('/')) { const o = tk[i++].op; e = `(${e}${o}${pot()})`; } return e; }
        function som() { let e = mul(); while (op('+') || op('-')) { const o = tk[i++].op; e = `(${e}${o}${mul()})`; } return e; }
        function cmp() { let e = som(); while (['<', '>', '<=', '>=', '==', '!='].some(op)) { const o = tk[i++].op; e = `((${e}${o === '==' ? '===' : o === '!=' ? '!==' : o}${som()})?1:0)`; } return e; }
        function e_() { let e = cmp(); while (op('&&')) { i++; e = `((${e})&&(${cmp()})?1:0)`; } return e; }
        function ou() { let e = e_(); while (op('||')) { i++; e = `((${e})||(${e_()})?1:0)`; } return e; }
        function ternario() { const c = ou(); if (op('?')) { i++; const a = ternario(); pega(':'); const b = ternario(); return `((${c})?(${a}):(${b}))`; } return c; }
        const corpo = ternario();
        if (i < tk.length) throw new Error('sobrou texto na expressão');
        const f = new Function('a', 't', 'X', `const {${Object.keys(AUX).join(',')}} = X; return ${corpo};`);
        return { f: (a, t) => f(a, t, AUX), deps };
    }

    function expandir(sub, nosExternos, prefixo, ctx, profundidade = 0) {
        if (profundidade > 20) throw new Error('Subcircuitos aninhados demais (laço?)');
        const mapa = {};
        sub.nos.forEach((n, i) => { mapa[n] = nosExternos[i]; });
        const no = (nome) => {
            const u = nome.toUpperCase();
            if (mapa[u] !== undefined) return mapa[u]; // pino do subcircuito (mesmo se chamar GND) vem antes do terra global
            if (u === '0' || u === 'GND') return 0;
            mapa[u] = ctx.no(prefixo + '.' + u);
            return mapa[u];
        };
        sub.corpo.forEach((l) => {
            if (l[0] === '.') return;
            const t = tokens(l);
            const nome = prefixo + '.' + t[0].toUpperCase();
            const c = t[0][0].toUpperCase();
            const limpos = t.filter((x) => x !== '(' && x !== ')');
            const modelo = (n) => ctx.buscarModelo(n, sub.modelos);
            switch (c) {
                case 'R': ctx.prims.push({ tipo: 'R', nome, nos: [no(t[1]), no(t[2])], valor: valor(limpos[3]) }); break;
                case 'C': ctx.prims.push({ tipo: 'C', nome, nos: [no(t[1]), no(t[2])], valor: valor(limpos[3]) }); break;
                case 'L': ctx.prims.push({ tipo: 'L', nome, nos: [no(t[1]), no(t[2])], valor: valor(limpos[3]) }); break;
                case 'V': case 'I': ctx.prims.push({ tipo: c, nome, nos: [no(t[1]), no(t[2])], fonte: lerFonte(t.slice(3)) }); break;
                case 'B': case 'E': case 'G': {
                    // fonte comportamental: B n+ n- I=expr | V=expr ; E/G n+ n- VALUE={expr}
                    const mB = c === 'B' ? l.match(/^\S+\s+(\S+)\s+(\S+)\s+([IV])\s*=\s*(.+)$/i) : l.match(/^\S+\s+(\S+)\s+(\S+)\s+value\s*=?\s*\{(.+)\}\s*$/i);
                    if (c !== 'B' && !mB) { ctx.prims.push({ tipo: c, nome, nos: [no(limpos[1]), no(limpos[2]), no(limpos[3]), no(limpos[4])], valor: valor(limpos[5]) }); break; }
                    if (!mB) { ctx.avisos.push(`${nome}: fonte B não reconhecida`); break; }
                    const modo = c === 'B' ? mB[3].toUpperCase() : c === 'E' ? 'V' : 'I';
                    let ex = (c === 'B' ? mB[4] : mB[3]).replace(/^\{|\}$/g, '').replace(/\s+(tc1|tc2|temp|ic)\s*=.*$/i, '');
                    let cmp;
                    try { cmp = compilarExpressao(ex); } catch (e) { ctx.avisos.push(`${nome}: ${e.message}`); break; }
                    const deps = cmp.deps.map((d) => (d.t === 'v' ? { t: 'v', a: no(d.a), b: d.b ? no(d.b) : 0 } : { t: 'i', ref: prefixo + '.' + d.ref }));
                    ctx.prims.push({ tipo: 'B', nome, nos: [no(mB[1]), no(mB[2])], modo, f: cmp.f, deps });
                    break;
                }
                case 'F': case 'H': ctx.prims.push({ tipo: c, nome, nos: [no(limpos[1]), no(limpos[2])], ref: prefixo + '.' + limpos[3].toUpperCase(), valor: valor(limpos[4]) }); break;
                case 'D': ctx.prims.push({ tipo: 'D', nome, nos: [no(limpos[1]), no(limpos[2])], modelo: modelo(limpos[3]) }); break;
                case 'Q': {
                    // Q c b e [s] modelo
                    let mi = 4; if (limpos[5] && !limpos[5].includes('=') && isNaN(valor(limpos[5]))) mi = 5;
                    ctx.prims.push({ tipo: 'Q', nome, nos: [no(limpos[1]), no(limpos[2]), no(limpos[3])], modelo: modelo(limpos[mi]) });
                    break;
                }
                case 'M': {
                    const p = lerParametros(limpos.slice(6));
                    ctx.prims.push({ tipo: 'M', nome, nos: [no(limpos[1]), no(limpos[2]), no(limpos[3])], modelo: modelo(limpos[5]), W: p.W, L: p.L });
                    break;
                }
                case 'X': {
                    const resto = limpos.slice(1).filter((x) => !x.includes('=') && !/^params:?$/i.test(x));
                    const s = ctx.buscarSubckt(resto[resto.length - 1]);
                    if (!s) throw new Error(`Subcircuito ${resto[resto.length - 1]} não encontrado (usado em ${nome})`);
                    expandir(s, resto.slice(0, -1).map(no), nome, ctx, profundidade + 1);
                    break;
                }
                default: ctx.avisos.push(`${nome}: elemento ${c} ignorado no modo tempo real`);
            }
        });
    }

    const API = { valor, formatar, linhas, tokens, lerBiblioteca, lerModelo, lerFonte, verificarSuporte, expandir, compilarExpressao, TIPOS_MODELO };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    else raiz.Spice = API;
})(typeof window !== 'undefined' ? window : globalThis);
