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

    const TIPOS_MODELO = ['D', 'NPN', 'PNP', 'NMOS', 'PMOS', 'NJF', 'PJF', 'SW', 'CSW', 'VSWITCH', 'ISWITCH', 'R', 'C', 'L'];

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
        return { nome, tipo, params, ako, original, suportado: ['D', 'NPN', 'PNP', 'NMOS', 'PMOS', 'NJF', 'PJF', 'SW', 'CSW', 'VSWITCH', 'ISWITCH'].includes(tipo) };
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
        const modelos = [], subckts = [], avisos = [], globais = [];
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
                // valores padrão dos parâmetros: .subckt X a b PARAMS: R=1k G={2*R}
                const params = {};
                const cab = linha.replace(/^\S+\s+\S+/, '');
                for (const m of cab.matchAll(/([A-Za-z_]\w*)\s*=\s*(\{[^}]*\}|[^\s{}]+)/g)) params[m[1].toUpperCase()] = m[2];
                atual = { nome, nos, pinos: nomesPinos, corpo: [], modelos: [], arquivo, temParams, params, globais, texto: linha, encapsulamento: encapsulamentoDosComentarios(comentarios, nos.length) };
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
            if (/^\.(param|func)\b/i.test(linha)) globais.push(linha); // .param/.func do arquivo valem nos subcircuitos dele
        });
        if (atual) avisos.push(`${arquivo}: subcircuito ${atual.nome} sem .ENDS`);
        subckts.forEach((s) => { s.suporte = verificarSuporte(s); });
        return { modelos, subckts, avisos };
    }

    const SUPORTADOS = 'RCLVIDEGFHQMXBSWJKA';
    const PORTAS_A = ['AND', 'OR', 'XOR', 'INV', 'BUF', 'NAND', 'NOR', 'XNOR', 'DFLOP', 'SRFLOP', 'SCHMITT', 'SCHMTBUF', 'SCHMTINV'];
    const COM_ESTADO_A = ['DFLOP', 'SRFLOP', 'SCHMITT', 'SCHMTBUF', 'SCHMTINV'];
    /** Lista o que o motor em tempo real ainda não roda dentro do subcircuito. */
    function verificarSuporte(sub) {
        const falta = new Set();
        // nomes de parâmetros e funções conhecidos (valor fictício 1), para checar as expressões das fontes B
        const amb = { vars: {}, funcs: {} };
        Object.keys(sub.params || {}).forEach((k) => { amb.vars[k.toLowerCase()] = 1; });
        (sub.globais || []).concat(sub.corpo).forEach((l) => {
            if (/^\.params?/i.test(l)) for (const m of l.matchAll(/([A-Za-z_]\w*)\s*=/g)) amb.vars[m[1].toLowerCase()] = 1;
            const f = l.match(/^\.func\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*=?\s*\{?(.+?)\}?\s*$/i);
            if (f) amb.funcs[f[1].toLowerCase()] = { args: f[2].split(',').map((x) => x.trim().toLowerCase()), corpo: f[3] };
        });
        sub.corpo.forEach((l) => {
            const cB = l[0].toUpperCase();
            if (cB === 'B' || ((cB === 'E' || cB === 'G') && /\bvalue\b/i.test(l))) {
                const m = l.match(/(?:\s[IVR]\s*=|value\s*=?)\s*(.+)$/i);
                try { compilarExpressao(m ? limparExprB(m[1]).ex : '', amb); } catch (e) { falta.add(`${cB}: ${e.message}`); }
            }
        });
        sub.corpo.forEach((l) => {
            const c = l[0].toUpperCase();
            if (c === '.') { if (!/^\.(model|params?|func|ic|nodeset|options?)\b/i.test(l)) falta.add(l.split(/\s/)[0].toUpperCase()); return; }
            if (!SUPORTADOS.includes(c)) falta.add(`elemento ${c}`);
            if ((c === 'E' || c === 'G' || c === 'F' || c === 'H') && /\blaplace\b|\bfreq\b/i.test(l)) falta.add(`${c} com LAPLACE/FREQ`);
            if (c === 'A') { const t = l.split(/\s+/); const tipo = (t[9] || '').toUpperCase(); if (!PORTAS_A.includes(tipo)) falta.add(`A (${tipo || '?'})`); }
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

    // ------------------------------------------------------------ expressões das fontes comportamentais (B, E/G VALUE)
    const FUNCOES = {
        abs: 'Math.abs', sqrt: 'Math.sqrt', exp: '_exp', ln: 'Math.log', log: 'Math.log', log10: 'Math.log10', pow: 'Math.pow', pwr: '_pwr',
        min: 'Math.min', max: 'Math.max', tanh: 'Math.tanh', sinh: 'Math.sinh', cosh: 'Math.cosh', sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan',
        atan: 'Math.atan', atan2: 'Math.atan2', asin: 'Math.asin', acos: 'Math.acos', sgn: 'Math.sign', sign: 'Math.sign', floor: 'Math.floor', ceil: 'Math.ceil',
        round: 'Math.round', int: 'Math.trunc', asinh: 'Math.asinh', acosh: 'Math.acosh', atanh: 'Math.atanh', arcsinh: 'Math.asinh', arccosh: 'Math.acosh',
        arctanh: 'Math.atanh', arctan: 'Math.atan', pwrs: '_pwr', tbl: '_tab', uplim: '_uplim', dnlim: '_dnlim', hypot: 'Math.hypot', table: '_tab', ln10: 'Math.log10', limit: '_limit', if: '_se', u: '_u', uramp: '_uramp', buf: '_buf', inv: '_inv'
    };
    const AUX = {
        _exp: (x) => Math.exp(Math.min(x, 80)), _pwr: (x, y) => Math.sign(x) * Math.pow(Math.abs(x), y), _limit: (x, a, b) => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b)),
        _se: (c, a, b) => (c ? a : b), _u: (x) => (x > 0 ? 1 : 0), _uramp: (x) => (x > 0 ? x : 0), _buf: (x) => (x > 0.5 ? 1 : 0), _inv: (x) => (x > 0.5 ? 0 : 1),
        _uplim: (x, l) => Math.min(x, l), // limites do LTspice (aqui sem a suavização)
        _dnlim: (x, l) => Math.max(x, l),
        _tab: (x, ...p) => { // tabela de pontos (x1, y1, x2, y2...): interpolação linear, constante fora
            if (p.length < 2) return 0;
            if (x <= p[0]) return p[1];
            for (let k = 2; k < p.length - 1; k += 2) if (x <= p[k]) { const x0 = p[k - 2], y0 = p[k - 1]; return p[k] > x0 ? y0 + (p[k + 1] - y0) * (x - x0) / (p[k] - x0) : p[k + 1]; }
            return p[p.length - 1];
        }
    };
    /**
     * Compila uma expressão do SPICE (V(a), V(a,b), I(Vx), time, números com sufixo, + − * / ^ **, comparações, &&, ||, ?: e as
     * funções da tabela) numa função JS. Só gera código a partir dos símbolos conhecidos; qualquer outro nome é erro.
     * Devolve { f(a, t), deps: [{ t: 'v', a, b } | { t: 'i', ref }] }.
     */
    function compilarExpressao(txt, amb = {}) {
        const deps = [], chave = new Map();
        const dep = (d) => { const k = JSON.stringify(d); if (!chave.has(k)) { chave.set(k, deps.length); deps.push(d); } return `a[${chave.get(k)}]`; };
        const vars = amb.vars || {}, funcs = amb.funcs || {};
        const corpo = analisar(txt, {});
        const f = new Function('a', 't', 'X', `const {${Object.keys(AUX).join(',')}} = X; return ${corpo};`);
        return { f: (a, t) => f(a, t, AUX), deps };

        function analisar(txt, subst) {
        const tk = [];
        const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?[a-z]*|\.\d+(?:e[+-]?\d+)?[a-z]*)|([A-Za-z_][\w.$]*)|(\*\*|<=|>=|==|!=|&&|\|\||[-+*/^(),<>?:!{}]))/iy;
        let m, pos = 0;
        // V(nó) / V(nó,nó) / I(fonte) primeiro, pelo texto: nomes de nó podem ter + − ou começar com número (VC+, 1, N001)
        const marcas = {};
        txt = String(txt).trim().replace(/(^|[^\w.$])([VvIi])\s*\(\s*([^,()\s]+)\s*(?:,\s*([^,()\s]+)\s*)?\)/g, (all, pre, f, x, y) => {
            const k = `__d${Object.keys(marcas).length}`;
            marcas[k.toLowerCase()] = f.toLowerCase() === 'v' ? dep({ t: 'v', a: x.toUpperCase(), b: y ? y.toUpperCase() : null }) : dep({ t: 'i', ref: x.toUpperCase() });
            return pre + k;
        });
        while (pos < txt.length) {
            re.lastIndex = pos; m = re.exec(txt);
            if (!m) throw new Error(`expressão inválida perto de "${txt.slice(pos, pos + 12)}"`);
            pos = re.lastIndex;
            if (m[1]) { const v = valor(m[1]); if (isNaN(v)) throw new Error(`número inválido: ${m[1]}`); tk.push({ n: v }); }
            else if (m[2]) tk.push({ id: m[2] }); else tk.push({ op: m[3] === '{' ? '(' : m[3] === '}' ? ')' : m[3] });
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
                if (marcas[id] !== undefined) return marcas[id];
                if (subst[id] !== undefined) return subst[id];
                if (id === 'time') return 't';
                if (id === 'temp' && !op('(')) return '27';
                if (id === 'pi') return String(Math.PI);
                if (id === 'table' && op('(')) { i++; const args = [ternario()]; while (op(',')) { i++; args.push(ternario()); } pega(')'); return `_tab(${args.join(',')})`; }
                if (funcs[id] && op('(')) { // .func do usuário: o corpo é analisado com os argumentos no lugar
                    i++; const args = []; if (!op(')')) { args.push(ternario()); while (op(',')) { i++; args.push(ternario()); } } pega(')');
                    const fu = funcs[id], s2 = {}; fu.args.forEach((n, k) => { s2[n] = `(${args[k] ?? 0})`; });
                    return `(${analisar(fu.corpo, s2)})`;
                }
                if (vars[id] !== undefined && !op('(')) return `(${vars[id]})`;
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
        const cod = ternario();
        if (i < tk.length) throw new Error('sobrou texto na expressão');
        return cod;
        }
    }
    /** Tira da expressão de uma fonte B os parâmetros do elemento (Rpar=, Cpar=, tripdt=...) e comentários; devolve {ex, extras}. */
    const EXTRAS_B = /\s+(tc1|tc2|temp|ic|rpar|cpar|vprxy|iprxy|tripdv|tripdt|rser|lser|noiseless|window|nfft|mtol)\s*=/i;
    function limparExprB(ex) {
        ex = String(ex).replace(/\}\s*;.*$/, '}').replace(/^\s*\{(.*)\}\s*$/, '$1');
        const extras = {};
        const k = ex.search(EXTRAS_B);
        if (k >= 0) { for (const m of ex.slice(k).matchAll(/([A-Za-z]\w*)\s*=\s*(\{[^}]*\}|[^\s]+)/g)) extras[m[1].toLowerCase()] = m[2]; ex = ex.slice(0, k); }
        return { ex: ex.trim().replace(/^\{(.*)\}$/, '$1'), extras };
    }
    /** Valor numérico de uma expressão de parâmetros ({R*2}, 1k, sqrt(L*C)...). */
    function avaliar(txt, amb) {
        const t = String(txt).trim().replace(/^\{|\}$/g, '').replace(/^'|'$/g, '');
        const v = valor(t);
        if (isFinite(v) && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?[a-zµΩ]*$/i.test(t)) return v; // só um número (com sufixo)
        const c = compilarExpressao(t, amb);
        if (c.deps.length) throw new Error(`parâmetro depende de tensão/corrente: ${t}`);
        return c.f([], 0);
    }

    /** Ambiente de parâmetros: .param/.func do arquivo, padrões do .subckt, valores da instância e .param do corpo, nessa ordem. */
    function ambienteDe(sub, paramsInst, pai) {
        const amb = { vars: Object.assign({}, pai ? pai.vars : {}), funcs: Object.assign({}, pai ? pai.funcs : {}) };
        const linhaParam = (l) => {
            let m = l.match(/^\.func\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*=?\s*\{?(.+?)\}?\s*$/i);
            if (m) { amb.funcs[m[1].toLowerCase()] = { args: m[2].split(',').map((x) => x.trim().toLowerCase()).filter(Boolean), corpo: m[3] }; return; }
            const resto = l.replace(/^\.params?\s+/i, '');
            for (const p of resto.matchAll(/([A-Za-z_]\w*)\s*=\s*(\{[^}]*\}|'[^']*'|[^\s{}']+)/g)) {
                try { amb.vars[p[1].toLowerCase()] = avaliar(p[2], amb); } catch (e) { /* fica sem: o erro aparece no uso */ }
            }
        };
        (sub.globais || []).forEach(linhaParam);
        Object.entries(sub.params || {}).forEach(([k, v]) => { try { amb.vars[k.toLowerCase()] = avaliar(v, amb); } catch (e) { /* idem */ } });
        Object.entries(paramsInst || {}).forEach(([k, v]) => { amb.vars[k.toLowerCase()] = v; });
        sub.corpo.forEach((l) => { if (/^\.(params?|func)\b/i.test(l)) linhaParam(l); });
        return amb;
    }
    /** Troca {expressão} pelo número (fora das fontes comportamentais). */
    function substituirChaves(l, amb) { return l.replace(/\{([^{}]*)\}/g, (m, e) => String(avaliar(e, amb))).replace(/'([^']*)'/g, (m, e) => String(avaliar(e, amb))); }
    /** POLY(n) do SPICE vira expressão: p0 + Σ pi·xi + Σ pij·xi·xj + ... (ordem dos coeficientes do SPICE). */
    function polyExpr(vars, coef) {
        const n = vars.length, termos = [];
        let k = 0;
        const usa = (c, fat) => { if (k < coef.length) { const v = coef[k++]; if (v) termos.push(fat.length ? `${v}*${fat.join('*')}` : `${v}`); } };
        usa(null, []);
        for (let grau = 1; k < coef.length && grau <= 4; grau++) {
            const rec = (ini, acc) => { if (acc.length === grau) { usa(null, acc.map((x) => vars[x])); return; } for (let a = ini; a < n; a++) rec(a, acc.concat(a)); };
            rec(0, []);
        }
        return termos.join('+') || '0';
    }

    function expandir(sub, nosExternos, prefixo, ctx, profundidade = 0, paramsInst = null, ambPai = null) {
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
        const amb = ambienteDe(sub, paramsInst, ambPai);
        const temAmb = Object.keys(amb.vars).length || Object.keys(amb.funcs).length;
        // modelos do subcircuito com {parâmetros}: relidos com os valores desta instância
        const locais = temAmb ? sub.modelos.map((m) => (m.texto && /[{']/.test(m.texto) ? Object.assign(lerModelo(substituirChaves(m.texto, amb)) || m, { arquivo: m.arquivo }) : m)) : sub.modelos;
        const acoplamentos = [];
        sub.corpo.forEach((l0) => {
            if (l0[0] === '.') return;
            const c = l0[0].toUpperCase();
            const comportamental = c === 'B' || ((c === 'E' || c === 'G') && /\bvalue\b|\btable\b/i.test(l0));
            let l = l0;
            try { if (!comportamental && /[{']/.test(l)) l = substituirChaves(l, amb); } catch (e) { ctx.avisos.push(`${prefixo}.${l0.split(/\s/)[0]}: ${e.message}`); return; }
            const t = tokens(l);
            const nome = prefixo + '.' + t[0].toUpperCase();
            const limpos = t.filter((x) => x !== '(' && x !== ')');
            const modelo = (n) => ctx.buscarModelo(n, locais);
            const num = (x) => avaliar(x, amb);
            switch (c) {
                case 'R': case 'C': case 'L': {
                    let v; try { v = num(limpos[3]); } catch (e) { ctx.avisos.push(`${nome}: valor ${limpos[3]} não entendido`); break; }
                    ctx.prims.push({ tipo: c, nome, nos: [no(t[1]), no(t[2])], valor: v });
                    break;
                }
                case 'V': case 'I': ctx.prims.push({ tipo: c, nome, nos: [no(t[1]), no(t[2])], fonte: lerFonte(t.slice(3)) }); break;
                case 'B': case 'E': case 'G': case 'F': case 'H': {
                    // POLY(n): vira fonte comportamental
                    const pm = l.match(/^\S+\s+(\S+)\s+(\S+)\s+POLY\s*\(\s*(\d+)\s*\)\s*(.+)$/i);
                    if (pm) {
                        const n = +pm[3], it = pm[4].replace(/[(),]/g, ' ').trim().split(/\s+/), vars = [];
                        let k = 0;
                        for (let q = 0; q < n; q++) { if (c === 'E' || c === 'G') { vars.push(`V(${it[k]},${it[k + 1]})`); k += 2; } else vars.push(`I(${it[k++]})`); }
                        const coef = it.slice(k).map((x) => num(x));
                        const ex = polyExpr(vars, coef);
                        pushB(nome, no(pm[1]), no(pm[2]), c === 'E' || c === 'H' ? 'V' : 'I', ex);
                        break;
                    }
                    if (c === 'F' || c === 'H') { ctx.prims.push({ tipo: c, nome, nos: [no(limpos[1]), no(limpos[2])], ref: prefixo + '.' + limpos[3].toUpperCase(), valor: num(limpos[4]) }); break; }
                    // TABLE: E1 o 0 TABLE {expr} = (x1,y1) (x2,y2) ...
                    const tm = l.match(/^\S+\s+(\S+)\s+(\S+)\s+TABLE\s*\{(.+?)\}\s*=?\s*(.+)$/i);
                    if (tm) {
                        const pts = tm[4].replace(/[()=,]/g, ' ').trim().split(/\s+/).map((x) => num(x));
                        pushB(nome, no(tm[1]), no(tm[2]), c === 'E' ? 'V' : 'I', `table(${tm[3]},${pts.join(',')})`);
                        break;
                    }
                    const mB = c === 'B' ? l.match(/^\S+\s+(\S+)\s+(\S+)\s+([IVR])\s*=\s*(.+)$/i) : l.match(/^\S+\s+(\S+)\s+(\S+)\s+value\s*=?\s*(\{.+)$/i);
                    if (c !== 'B' && !mB) { ctx.prims.push({ tipo: c, nome, nos: [no(limpos[1]), no(limpos[2]), no(limpos[3]), no(limpos[4])], valor: num(limpos[5]) }); break; }
                    if (!mB) { ctx.avisos.push(`${nome}: fonte B não reconhecida`); break; }
                    let modo = c === 'B' ? mB[3].toUpperCase() : c === 'E' ? 'V' : 'I';
                    const lp = limparExprB(c === 'B' ? mB[4] : mB[3]);
                    let ex = lp.ex;
                    // Rpar/Cpar: resistor e capacitor em paralelo com a fonte (do LTspice)
                    try {
                        if (lp.extras.rpar) ctx.prims.push({ tipo: 'R', nome: nome + '.RPAR', nos: [no(mB[1]), no(mB[2])], valor: avaliar(lp.extras.rpar, amb) });
                        if (lp.extras.cpar) ctx.prims.push({ tipo: 'C', nome: nome + '.CPAR', nos: [no(mB[1]), no(mB[2])], valor: avaliar(lp.extras.cpar, amb) });
                    } catch (e) { ctx.avisos.push(`${nome}: Rpar/Cpar não entendido`); }
                    if (modo === 'R') { modo = 'I'; ex = `V(${mB[1]},${mB[2]})/(${ex})`; } // B com R=: resistor comportamental
                    pushB(nome, no(mB[1]), no(mB[2]), modo, ex);
                    break;
                }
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
                case 'J': { // J d g s modelo [área]
                    const m = modelo(limpos[4]);
                    if (!m) { ctx.avisos.push(`${nome}: modelo ${limpos[4]} não encontrado`); break; }
                    const area = limpos[5] && !limpos[5].includes('=') ? num(limpos[5]) : 1;
                    ctx.prims.push({ tipo: 'J', nome, nos: [no(limpos[1]), no(limpos[2]), no(limpos[3])], modelo: m, area: area > 0 ? area : 1 });
                    break;
                }
                case 'S': case 'W': { // chaves: S n+ n- nc+ nc- modelo [on|off] ; W n+ n- Vcontrole modelo [on|off]
                    const m = modelo(c === 'S' ? limpos[5] : limpos[4]);
                    const ini = /\bon\b/i.test(l.split(/\s+/).slice(c === 'S' ? 6 : 5).join(' '));
                    const pr = (m && m.params) || {}, tp = m ? m.tipo : (c === 'S' ? 'SW' : 'CSW');
                    const nos = [no(limpos[1]), no(limpos[2])];
                    const ctrl = c === 'S' ? `V(${limpos[3]},${limpos[4]})` : `I(${limpos[3]})`;
                    if (tp === 'VSWITCH' || tp === 'ISWITCH') {
                        // PSpice: transição suave (resistência interpolada em log) entre VOFF/ION e VON/IOFF
                        const ron = pr.RON ?? 1, roff = pr.ROFF ?? 1e6, on = tp === 'VSWITCH' ? (pr.VON ?? 1) : (pr.ION ?? 1e-3), off = tp === 'VSWITCH' ? (pr.VOFF ?? 0) : (pr.IOFF ?? 0);
                        const lm = Math.log(Math.sqrt(ron * roff)), lr = Math.log(ron / roff), vm = (on + off) / 2, vd = on - off;
                        const x = `((limit(${ctrl},${Math.min(on, off)},${Math.max(on, off)})-(${vm}))/(${vd}))`;
                        pushB(nome, nos[0], nos[1], 'I', `V(${limpos[1]},${limpos[2]})/exp(${lm}+1.5*(${lr})*${x}-2*(${lr})*${x}*${x}*${x})`);
                        break;
                    }
                    // SW/CSW (LTspice, ngspice): liga acima de VT+VH, desliga abaixo de VT−VH (histerese)
                    const prim = { tipo: 'SWH', nome, nos, ron: pr.RON ?? 1, roff: pr.ROFF ?? 1e12, vt: (tp === 'CSW' ? pr.IT : pr.VT) ?? 0, vh: Math.abs((tp === 'CSW' ? pr.IH : pr.VH) ?? 0), ligado: ini };
                    if (c === 'S') prim.ctrl = [no(limpos[3]), no(limpos[4])]; else prim.ref = prefixo + '.' + limpos[3].toUpperCase();
                    ctx.prims.push(prim);
                    break;
                }
                case 'K': { // acoplamento: K1 L1 L2 k  (aplicado depois de ler os indutores)
                    const ls = limpos.slice(1, -1).map((x) => prefixo + '.' + x.toUpperCase());
                    acoplamentos.push({ nome, ls, k: num(limpos[limpos.length - 1]) });
                    break;
                }
                case 'A': { // portas lógicas do LTspice: A in1..in5 /saída saída comum modelo [Vhigh= Vlow= Ref= Rout=]
                    const tk = l.split(/\s+/), tipo = (tk[9] || '').toUpperCase();
                    if (!PORTAS_A.includes(tipo)) { ctx.avisos.push(`${nome}: elemento A do tipo ${tipo} ignorado no tempo real`); break; }
                    const pp = {}; for (const m of l.matchAll(/([A-Za-z]\w*)\s*=\s*([^\s]+)/g)) pp[m[1].toLowerCase()] = num(m[2]);
                    const vh = pp.vhigh ?? 1, vl = pp.vlow ?? 0, ref = pp.ref ?? 0.5, com = tk[8]; // padrões do LTspice
                    if (COM_ESTADO_A.includes(tipo)) {
                        // flip-flops e Schmitt: estado guardado entre passos (avaliado no fim de cada passo, como as portas do app)
                        const est = { q: false, clk: false };
                        const vt = pp.vt ?? ref, vhh = Math.abs(pp.vh ?? 0);
                        const proximo = (v) => {
                            const b = v.map((x) => x > ref);
                            if (tipo === 'DFLOP') { if (b[3]) est.q = false; else if (b[2]) est.q = true; else if (b[1] && !est.clk) est.q = b[0]; est.clk = b[1]; }
                            else if (tipo === 'SRFLOP') { if (b[0] && !b[1]) est.q = true; else if (b[1] && !b[0]) est.q = false; }
                            else { if (!est.q && v[0] > vt + vhh) est.q = true; else if (est.q && v[0] < vt - vhh) est.q = false; }
                            return tipo === 'SCHMTINV' ? !est.q : est.q;
                        };
                        const entradas = tk.slice(1, 6).map(no), rout = pp.rout ?? 1;
                        [[7, proximo], [6, () => (tipo === 'SCHMTINV' ? est.q : !est.q)]].forEach(([k, fn]) => {
                            const ni = ctx.no(prefixo + '.' + t[0].toUpperCase() + '_' + k);
                            ctx.prims.push({ tipo: 'VD', nome: nome + '_' + k, nos: [ni, no(com)], vdd: vh, vbaixo: vl, func: 'fn', fn, entradas, com: no(com), saida: vl });
                            if (no(tk[k]) !== 0) ctx.prims.push({ tipo: 'R', nome: nome + '_R' + k, nos: [ni, no(tk[k])], valor: rout > 0 ? rout : 1e-3 });
                        });
                        break;
                    }
                    const ents = tk.slice(1, 6).filter((x) => no(x) !== 0).map((x) => `(V(${x},${com})>${ref})`);
                    const base = { NAND: 'AND', NOR: 'OR', XNOR: 'XOR', INV: 'BUF' }[tipo] || tipo, nega = tipo !== base;
                    let f = !ents.length ? '0' : base === 'AND' ? ents.join('&&') : base === 'OR' ? ents.join('||') : base === 'XOR' ? `((${ents.join('+')})%2)` : ents[0];
                    if (nega) f = `!(${f})`;
                    const rout = pp.rout ?? 1;
                    [[7, f], [6, `!(${f})`]].forEach(([k, fx]) => {
                        if (no(tk[k]) === 0) return;
                        const interno = prefixo + '.' + t[0].toUpperCase() + '_' + k;
                        const ni = ctx.no(interno);
                        pushBnos(nome + '_' + k, ni, no(com), 'V', `${vl}+(${vh - vl})*((${fx})?1:0)`);
                        ctx.prims.push({ tipo: 'R', nome: nome + '_R' + k, nos: [ni, no(tk[k])], valor: rout > 0 ? rout : 1e-3 });
                    });
                    break;
                }
                case 'X': {
                    const semPar = l0.replace(/\bparams:\s*/i, '').replace(/([A-Za-z_]\w*)\s*=\s*(\{[^}]*\}|'[^']*'|[^\s{}']+)/g, '');
                    const resto = tokens(semPar).filter((x) => x !== '(' && x !== ')' && !x.includes('=')).slice(1);
                    const s = ctx.buscarSubckt(resto[resto.length - 1]);
                    if (!s) throw new Error(`Subcircuito ${resto[resto.length - 1]} não encontrado (usado em ${nome})`);
                    const pi = {};
                    for (const m of l0.matchAll(/([A-Za-z_]\w*)\s*=\s*(\{[^}]*\}|'[^']*'|[^\s{}']+)/g)) { try { pi[m[1].toUpperCase()] = avaliar(m[2], amb); } catch (e) { ctx.avisos.push(`${nome}: ${m[1]} = ${m[2]} não entendido`); } }
                    expandir(s, resto.slice(0, -1).map(no), nome, ctx, profundidade + 1, pi, { vars: {}, funcs: amb.funcs });
                    break;
                }
                default: ctx.avisos.push(`${nome}: elemento ${c} ignorado no modo tempo real`);
            }
        });
        // indutores acoplados (K): dois indutores viram o par acoplado do motor (K2); com três ou mais, acopla o 1º com cada um
        acoplamentos.forEach(({ nome, ls, k }) => {
            const ind = ls.map((n) => ctx.prims.find((p) => p.nome === n && p.tipo === 'L'));
            if (ind.some((x) => !x) || ind.length < 2) { ctx.avisos.push(`${nome}: indutores do acoplamento não encontrados`); return; }
            if (ind.length > 2) ctx.avisos.push(`${nome}: acoplamento de ${ind.length} indutores aproximado par a par`);
            const [a, b] = ind;
            ctx.prims.splice(ctx.prims.indexOf(a), 1); ctx.prims.splice(ctx.prims.indexOf(b), 1);
            ctx.prims.push({ tipo: 'K2', nome, nos: [a.nos[0], a.nos[1], b.nos[0], b.nos[1]], L1: a.valor, L2: b.valor, M: Math.min(0.99999, Math.abs(k)) * Math.sign(k || 1) * Math.sqrt(a.valor * b.valor) });
        });

        function pushB(nomeB, p, q, modo, ex) {
            let cmp;
            try { cmp = compilarExpressao(ex, amb); } catch (e) { ctx.avisos.push(`${nomeB}: ${e.message}`); return; }
            const deps = cmp.deps.map((d) => (d.t === 'v' ? { t: 'v', a: no(d.a), b: d.b ? no(d.b) : 0 } : { t: 'i', ref: prefixo + '.' + d.ref }));
            ctx.prims.push({ tipo: 'B', nome: nomeB, nos: [p, q], modo, f: cmp.f, deps });
        }
        function pushBnos(nomeB, p, q, modo, ex) { pushB(nomeB, p, q, modo, ex); }
    }

    const API = { valor, formatar, linhas, tokens, lerBiblioteca, lerModelo, lerFonte, verificarSuporte, expandir, compilarExpressao, avaliar, TIPOS_MODELO };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    else raiz.Spice = API;
})(typeof window !== 'undefined' ? window : globalThis);
