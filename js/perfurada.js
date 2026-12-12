/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Do esquema para a placa perfurada (padrão 10 × 10 cm, furos a cada 2,54 mm): pegadas dos componentes, posicionamento
 * automático, ligações (fios na grade de furos, roteados por busca em largura) e o desenho da face dos componentes (top)
 * em SVG na escala 1:1 para imprimir. Unidade interna: furo (0,1").
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const Circ = nodeJS ? require('./circuito.js') : raiz.Circuito;
    const P = nodeJS ? require('./placas.js') : raiz.Placas;
    const S = nodeJS ? require('./spice.js') : raiz.Spice;
    const MCU = () => (nodeJS ? require('./mcu.js') : raiz.MCU);

    const PASSO = 2.54; // mm entre furos
    const PLACA_MM = 100;
    const N_FUROS = 34;
    /*
     * Barramentos (como na placa 10-10 comum): 4 faixas de cobre, uma em cada lado, fora da matriz. Cada faixa tem um furo em
     * cada ponta, e em cada canto ficam 2 furos (um da faixa de cima/baixo e um da faixa do lado) a 5,08 mm: cabe um borne de
     * 2 vias. Coordenadas em furos, a partir do 1º furo da matriz (fora da matriz = −2 ou N+1).
     */
    function barramentos(N) {
        return {
            cima: { furos: [[-2, -2], [N + 1, -2]], borda: (x, y) => y === 0 },
            baixo: { furos: [[-2, N + 1], [N + 1, N + 1]], borda: (x, y) => y === N - 1 },
            esq: { furos: [[-2, 0], [-2, N - 1]], borda: (x) => x === 0 },
            dir: { furos: [[N + 1, 0], [N + 1, N - 1]], borda: (x) => x === N - 1 }
        };
    }
    // cantos: [faixa do + , faixa do −] e posição do borne (pad 0 em cima, pad 1 dois furos abaixo)
    const CANTOS = {
        se: { faixas: ['cima', 'esq'], pos: (N) => [-2, -2], nome: 'canto superior esquerdo' },
        id: { faixas: ['dir', 'baixo'], pos: (N) => [N + 1, N - 1], nome: 'canto inferior direito' },
        sd: { faixas: ['cima', 'dir'], pos: (N) => [N + 1, -2], nome: 'canto superior direito' },
        ie: { faixas: ['esq', 'baixo'], pos: (N) => [-2, N - 1], nome: 'canto inferior esquerdo' }
    }; // matriz comum das placas de 10 × 10 cm: 34 × 34 = 1.156 furos de ~1 mm (margem de ~8 mm em volta)

    // ------------------------------------------------------------ pegadas (pads em furos; corpo para o desenho)
    const pad = (dx, dy, pino, rotulo, num) => ({ dx, dy, pino, rotulo: rotulo || '', num });
    function axial(span, pinos, rot) { return { pads: [pad(0, 0, pinos[0], rot && rot[0]), pad(span, 0, pinos[1], rot && rot[1])], corpo: { t: 'rect', x0: 0.8, y0: -0.45, x1: span - 0.8, y1: 0.45 } }; }
    function radial(span, r, pinos, rot) { return { pads: [pad(0, 0, pinos[0], rot && rot[0]), pad(span, 0, pinos[1], rot && rot[1])], corpo: { t: 'circ', cx: span / 2, cy: 0, r } }; }
    function emLinha(pinos, rotulos, alt = 0.7, nome) { const n = pinos.length; return { pads: pinos.map((p, i) => pad(i, 0, p, rotulos && rotulos[i], i + 1)), corpo: { t: 'rect', x0: -0.6, y0: -alt, x1: n - 0.4, y1: 0.6 }, nomeCorpo: nome }; }
    /** DIP horizontal visto de cima: pinos 1..n/2 embaixo (esq→dir), n/2+1..n em cima (dir→esq). mapa: nº do pino físico → índice do pino do elemento */
    function dipPeg(n, largura, mapa, rotulos) {
        const meia = n / 2, pads = [];
        for (let k = 1; k <= n; k++) {
            const x = k <= meia ? k - 1 : n - k, y = k <= meia ? 0 : -largura;
            pads.push(pad(x, y, mapa[k] !== undefined ? mapa[k] : null, rotulos && rotulos[k], k));
        }
        return { pads, corpo: { t: 'rect', x0: -0.6, y0: -largura + 0.6, x1: meia - 0.4, y1: -0.6, entalhe: true } };
    }
    /** Módulo (Arduino, ESP32...) a partir da pinagem física: y da placa cresce para cima, o da grade para baixo. */
    function moduloPeg(pl) {
        const fis = P.pinosFisicos(pl), ct = P.contorno(pl);
        if (pl.dip) {
            const mapa = {}, rot = {};
            fis.forEach((q, i) => { mapa[q.num] = i; rot[q.num] = q.rotulo.split('/')[0]; });
            return dipPeg(pl.n, pl.largura, mapa, rot);
        }
        const pads = fis.map((q, i) => pad(q.x, ct.h - q.y, i, q.rotulo.split('/')[0], q.num));
        const xs = pads.map((p) => p.dx), ys = pads.map((p) => p.dy);
        const x0 = Math.min(0, ...xs) - 0.6, x1 = Math.max(ct.w, ...xs) + 0.6, y0 = Math.min(0, ...ys) - 0.6, y1 = Math.max(ct.h, ...ys) + 0.6;
        return { pads, corpo: { t: 'rect', x0, y0, x1, y1, modulo: true } };
    }
    const DIP_ENC = { 'DIP-4': [4, 3], 'DIP-6': [6, 3], 'DIP-8': [8, 3], 'DIP-8-LARGO': [8, 4], 'DIP-14': [14, 3], 'DIP-16': [16, 3] };
    const PORTA_CI = {
        porta_not: ['74HC04', { 1: 1, 2: 0 }], porta_and: ['74HC08', { 1: 1, 2: 2, 3: 0 }], porta_nand: ['74HC00', { 1: 1, 2: 2, 3: 0 }],
        porta_or: ['74HC32', { 1: 1, 2: 2, 3: 0 }], porta_nor: ['74HC02', { 2: 1, 3: 2, 1: 0 }], porta_xor: ['74HC86', { 1: 1, 2: 2, 3: 0 }], porta_xnor: ['CD4077', { 1: 1, 2: 2, 3: 0 }]
    };

    /**
     * Pegada de um elemento. Devolve { pads, corpo, valor, pecas: nome do encapsulamento, extras: { nº: 'GND'|'VCC'... }, nota } ou null.
     * pad.pino = índice do pino do elemento (C.pinos), ou null (pino sem ligação no esquema).
     */
    function pegada(el, lib) {
        const d = C.DEFS[el.tipo], p = el.props || {};
        const v = (x, u) => S.formatar(S.valor(x), u).replace(' ', '');
        switch (el.tipo) {
            case 'resistor': return Object.assign(axial(4, [0, 1]), { valor: v(p.R, 'Ω'), enc: 'axial 10 mm' });
            case 'indutor': return Object.assign(axial(4, [0, 1]), { valor: v(p.L, 'H'), enc: 'axial 10 mm' });
            case 'diodo': return Object.assign(axial(4, [0, 1], ['A', 'K']), { valor: p.modelo || 'diodo', enc: 'DO-41', faixa: true });
            case 'zener': return Object.assign(axial(4, [0, 1], ['A', 'K']), { valor: p.modelo || 'zener', enc: 'DO-35', faixa: true });
            case 'capacitor': return Object.assign(radial(2, 0.9, [0, 1]), { valor: v(p.C, 'F'), enc: 'cerâmico 5 mm' });
            case 'eletrolitico': return Object.assign(radial(1, 1.25, [0, 1], ['+', '−']), { valor: v(p.C, 'F'), enc: 'radial 2,5 mm' });
            case 'led': return Object.assign(radial(1, 1, [0, 1], ['A', 'K']), { valor: 'LED ' + (p.modelo || p.cor || ''), enc: 'LED 5 mm' });
            case 'lampada': return Object.assign(radial(2, 1.4, [0, 1]), { valor: `${p.Vn}V ${p.Pn}W`, enc: 'lâmpada' });
            case 'chave': return Object.assign(emLinha([0, 1], null, 1.2), { valor: 'chave', enc: 'chave 2 pinos' });
            case 'chave2': return Object.assign(emLinha([1, 0, 2], ['A', 'C', 'B'], 1.2), { valor: 'chave 1P2T', enc: 'SPDT 3 pinos' });
            case 'potenciometro': return Object.assign(emLinha([0, 2, 1], ['1', '2', '3'], 1.6), { valor: v(p.R, 'Ω'), enc: 'trimpot 3296' });
            case 'fonteV': return Object.assign(emLinha([1, 0], ['+', '−'], 1.3), { valor: 'entrada ' + (p.forma === 'dc' ? v(p.V, 'V') : 'sinal'), enc: 'borne 2 vias' });
            case 'fonteI': return Object.assign(emLinha([0, 1], null, 1.3), { valor: 'fonte de corrente', enc: 'borne 2 vias' });
            case 'trilho': return Object.assign(emLinha([0, 'GND'], ['+', 'G'], 1.3), { valor: (p.forma === 'dc' ? v(p.V, 'V') : 'sinal'), enc: 'borne 2 vias' });
            case 'transformador': return Object.assign(emLinha([0, 1, 2, 3], ['P1', 'P2', 'S1', 'S2'], 1.3), { valor: `1:${p.n}`, enc: 'borne 4 vias (trafo fora da placa)' });
            case 'entradaLogica': return Object.assign(emLinha([0, 'GND'], ['S', 'G'], 1), { valor: 'entrada lógica', enc: 'barra 2 pinos' });
            case 'saidaLogica': return Object.assign(emLinha([0], ['S'], 1), { valor: 'ponto de teste', enc: 'barra 1 pino' });
            case 'rele': return Object.assign(emLinha([0, 1, 2, 3, 4], ['B1', 'B2', 'C', 'NA', 'NF'], 3), { valor: 'relé', enc: 'relé (confira o gabarito do seu relé)' });
            case 'npn': case 'pnp': {
                const m = String(p.modelo || '').toUpperCase(), cbe = /^BC/.test(m);
                return Object.assign(emLinha(cbe ? [0, 1, 2] : [2, 1, 0], cbe ? ['C', 'B', 'E'] : ['E', 'B', 'C'], 0.9), { valor: p.modelo || el.tipo.toUpperCase(), enc: 'TO-92', meiaLua: true });
            }
            case 'nmos': case 'pmos': {
                const m = String(p.modelo || '').toUpperCase(), to92 = /2N7000|BS170|BS250|TP06|VP0/.test(m);
                return to92 ? Object.assign(emLinha([2, 1, 0], ['S', 'G', 'D'], 0.9), { valor: p.modelo, enc: 'TO-92', meiaLua: true })
                    : Object.assign(emLinha([1, 0, 2], ['G', 'D', 'S'], 1.8), { valor: p.modelo || el.tipo.toUpperCase(), enc: 'TO-220' });
            }
            case 'ampop': return Object.assign(dipPeg(8, 3, { 2: 2, 3: 1, 6: 0, 4: 'V-', 7: 'V+' }, { 2: '−', 3: '+', 6: 'S', 4: 'V−', 7: 'V+' }), { valor: 'amp-op (741/TL071)', enc: 'DIP-8', nota: 'ligue V+ (7) e V− (4) na alimentação' });
            case 'caixa': {
                const s = p.modelo && lib && lib.subckt(p.modelo);
                if (s && s.encapsulamento) {
                    const e = s.encapsulamento;
                    if (DIP_ENC[e.tipo]) { const [n, larg] = DIP_ENC[e.tipo], mapa = {}, rot = {}; e.pinos.forEach((num, i) => { mapa[num] = i; rot[num] = s.pinos[i].slice(0, 4); }); return Object.assign(dipPeg(n, larg, mapa, rot), { valor: s.nome, enc: e.tipo, nota: e.nota }); }
                    if (e.tipo === 'TO-220' || e.tipo === 'TO-92') { const ord = []; e.pinos.forEach((num, i) => { ord[num - 1] = i; }); return Object.assign(emLinha(ord, ord.map((i) => s.pinos[i].slice(0, 3)), e.tipo === 'TO-92' ? 0.9 : 1.8), { valor: s.nome, enc: e.tipo }); }
                }
                const geo = d.geometria(el, lib);
                if (geo.ampop) {
                    const pos = { inm: 2, inp: 3, out: 6, vcc: 7, vee: 4 }, mapa = {};
                    geo.papeis.forEach((pp, i) => { mapa[pos[pp]] = i; });
                    return Object.assign(dipPeg(8, 3, mapa, { 2: '−', 3: '+', 6: 'S', 4: 'V−', 7: 'V+' }), { valor: p.modelo, enc: 'DIP-8 (pinagem 741/TL071)' });
                }
                const nomes = d.nomesPinosDe(el, lib);
                return Object.assign(emLinha(nomes.map((_, i) => i), nomes.map((x) => x.slice(0, 3)), 1.2), { valor: p.modelo || 'caixa', enc: `barra ${nomes.length} pinos` });
            }
            case 'mcu': case 'arduino': {
                const pl = el.tipo === 'arduino' ? P.PLACAS.uno : (MCU().placaDe ? MCU().placaDe(el) : null);
                if (!pl) { const nomes = d.nomesPinosDe(el, lib); return Object.assign(emLinha(nomes.map((_, i) => i), nomes, 1.2), { valor: 'microcontrolador', enc: 'barra' }); }
                const pl2 = P.comLargura(pl, p.fileiras), lg = P.largura(pl2);
                return Object.assign(moduloPeg(pl2), { valor: pl.nome, enc: pl.dip ? `DIP-${pl.n} (use soquete)` : `módulo (barras fêmea${lg ? `, fileiras a ${(lg / 10).toFixed(1).replace('.', ',')}"` : ''})`,
                    nota: pl.larguras ? null : pl.conferir, placa: pl2, larguras: pl.larguras, largura: lg });
            }
            default:
                if (PORTA_CI[el.tipo]) {
                    const [ci, m] = PORTA_CI[el.tipo], mapa = Object.assign({ 7: 'GND', 14: 'VCC' }, m);
                    return Object.assign(dipPeg(14, 3, mapa), { valor: ci, enc: 'DIP-14', nota: `${ci}: usa uma das portas; ligue o pino 14 em ${p.VDD || 5} V` });
                }
                return null; // fio, terra, rótulo, texto, instrumentos: não vão para a placa
        }
    }

    // ------------------------------------------------------------ redes elétricas da placa
    function redes(els, lib) {
        const r = Circ.nos(els, lib);
        const pai = {};
        const raizDe = (k) => { while (pai[k] !== undefined && pai[k] !== k) k = pai[k]; return k; };
        const juntar = (a, b) => { a = raizDe(a); b = raizDe(b); if (a !== b) pai[a] = b; };
        // fios e amperímetros não vão para a placa: viram a mesma rede
        els.forEach((el) => { if ((el.tipo === 'fio' || el.tipo === 'amperimetro') && r.pinos[el.id]) juntar(r.pinos[el.id][0], r.pinos[el.id][1]); });
        // pinos GND de placas/chips são a rede do terra
        els.forEach((el) => {
            if (el.tipo !== 'mcu' && el.tipo !== 'arduino') return;
            const pl = el.tipo === 'arduino' ? P.PLACAS.uno : MCU().placaDe(el);
            if (!pl) return;
            P.pinosFisicos(pl).forEach((q, i) => { if (P.tipoPino(q.rotulo, pl) === 'gnd' && r.pinos[el.id]) juntar(r.pinos[el.id][i], 0); });
        });
        const rede = (no) => { const k = raizDe(no); return raizDe(0) === k ? 'GND' : 'N' + k; };
        return { r, rede };
    }

    // ------------------------------------------------------------ geometria das peças na placa
    function girarPad(dx, dy, rot) { for (let i = 0; i < ((rot % 4) + 4) % 4; i++) [dx, dy] = [-dy, dx]; return [dx, dy]; }
    function extensao(peg, rot) {
        const pts = peg.pads.map((p) => girarPad(p.dx, p.dy, rot));
        const c = peg.corpo;
        if (c.t === 'rect') [[c.x0, c.y0], [c.x1, c.y1], [c.x0, c.y1], [c.x1, c.y0]].forEach(([x, y]) => pts.push(girarPad(x, y, rot)));
        else [[c.cx - c.r, c.cy - c.r], [c.cx + c.r, c.cy + c.r], [c.cx - c.r, c.cy + c.r], [c.cx + c.r, c.cy - c.r]].forEach(([x, y]) => pts.push(girarPad(x, y, rot)));
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        return { x0: Math.floor(Math.min(...xs) + 0.01), y0: Math.floor(Math.min(...ys) + 0.01), x1: Math.ceil(Math.max(...xs) - 0.01), y1: Math.ceil(Math.max(...ys) - 0.01) };
    }

    /**
     * Monta a placa: pegadas, redes, posições (as que já existirem em el.perf são mantidas, a não ser com auto = true),
     * ligações e avisos.
     */
    function montar(els, lib, opcoes = {}) {
        const N = opcoes.furos || N_FUROS;
        const { r, rede } = redes(els, lib);
        const pecas = [], avisos = [], semPegada = [];
        els.forEach((el) => {
            const peg = pegada(el, lib);
            if (!peg) { if (!['fio', 'terra', 'rotuloNo', 'texto', 'voltimetro', 'amperimetro'].includes(el.tipo)) semPegada.push(el.id); return; }
            const nos = r.pinos[el.id] || [];
            peg.pads.forEach((p) => { p.rede = typeof p.pino === 'number' ? rede(nos[p.pino]) : p.pino === 'GND' ? 'GND' : null; if (typeof p.pino === 'string' && p.pino !== 'GND') p.livre = p.pino; });
            pecas.push({ el, peg, ref: el.id, x: null, y: null, rot: 0 });
            if (peg.nota) avisos.push(`${el.id}: ${peg.nota}`);
        });
        if (semPegada.length) avisos.push('Sem pegada na placa (ficam fora): ' + semPegada.join(', '));

        // alimentação pelos barramentos: as fontes contínuas (até 2) vão num borne no canto; cada faixa fica com uma rede
        const faixas = {}, rotFaixa = {}; // lado → rede; lado → texto (ex.: +5V, GND)
        const usaBarr = opcoes.barramentos !== false;
        if (usaBarr) {
            const dc = pecas.filter((pc) => (pc.el.tipo === 'fonteV' || pc.el.tipo === 'trilho') && pc.el.props.forma === 'dc' && pc.peg.pads.every((p) => p.rede) && pc.peg.pads[0].rede !== pc.peg.pads[1].rede);
            dc.sort((a, b) => (b.peg.pads.some((p) => p.rede === 'GND') - a.peg.pads.some((p) => p.rede === 'GND')) || Math.abs(S.valor(b.el.props.V)) - Math.abs(S.valor(a.el.props.V)));
            ['se', 'id'].forEach((canto, k) => {
                const pc = dc[k];
                if (!pc) return;
                const [fMais, fMenos] = CANTOS[canto].faixas;
                let [pm, pn] = pc.peg.pads; // + e −
                // o terra vai para a faixa da esquerda/de baixo (as duas se encontram no canto inferior esquerdo)
                if (pm.rede === 'GND') [pm, pn] = [pn, pm];
                const [x, y] = CANTOS[canto].pos(N);
                pm.dx = 0; pm.dy = 0; pn.dx = 0; pn.dy = 2;
                pc.peg.pads = [pm, pn];
                pc.peg.corpo = { t: 'rect', x0: -0.9, y0: -0.7, x1: 0.9, y1: 2.7 };
                pc.peg.enc = 'borne 2 vias 5,08 mm (' + CANTOS[canto].nome + ')';
                pc.x = x; pc.y = y; pc.rot = 0; pc.canto = canto;
                faixas[fMais] = pm.rede; faixas[fMenos] = pn.rede;
                // texto da faixa: tensão do terminal em relação ao outro terminal do borne (com sinal)
                const V = S.valor(pc.el.props.V) || 0, mais = pc.peg.pads.find((q) => q.rotulo === '+') || pc.peg.pads[0];
                const txt = (q) => { if (q.rede === 'GND') return 'GND'; const v = q === mais ? V : -V; return (v < 0 ? '−' : '+') + S.formatar(Math.abs(v), 'V').replace(' ', ''); };
                rotFaixa[fMais] = txt(pm); rotFaixa[fMenos] = txt(pn);
            });
        }
        // posições guardadas
        pecas.forEach((pc) => { const s = pc.el.perf; if (s && !opcoes.auto && !pc.canto) { pc.x = s.x; pc.y = s.y; pc.rot = s.rot || 0; } });
        posicionar(pecas, N, avisos);
        // se sobrou jumper, tenta de novo roteando primeiro as redes que falharam (até 4 vezes) e fica com o melhor resultado
        let lig = rotear(pecas, N, [], faixas), prio = [];
        for (let k = 0; k < 4 && lig.jumpers.length; k++) {
            prio = [...new Set(lig.jumpers.map((j) => j.rede).concat(prio))];
            const outra = rotear(pecas, N, prio, faixas);
            if (outra.jumpers.length < lig.jumpers.length) lig = outra;
        }
        if (lig.jumpers.length) avisos.push(`${lig.jumpers.length} ligação(ões) sem caminho na grade: ficam como jumper por cima (tracejado vermelho)`);
        // faixas com a mesma rede (ex.: terra à esquerda e embaixo) ligadas por um jumper no canto em que se encontram
        const ladosRede = {};
        Object.entries(faixas).forEach(([l, r]) => (ladosRede[r] = ladosRede[r] || []).push(l));
        const B = barramentos(N), pontes = [];
        Object.entries(ladosRede).forEach(([r, ls]) => {
            for (let i = 1; i < ls.length; i++) {
                const a = B[ls[0]].furos, b = B[ls[i]].furos;
                let melhor = null;
                a.forEach((p) => b.forEach((q) => { const d = Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); if (!melhor || d < melhor.d) melhor = { d, de: p, para: q }; }));
                pontes.push({ rede: r, de: melhor.de, para: melhor.para, faixas: true });
            }
        });
        if (pontes.length) avisos.push('Faixas do barramento com a mesma rede: ligue-as com um fio no canto (tracejado azul).');
        return { N, pecas, trilhas: lig.trilhas, jumpers: lig.jumpers, avisos, redes: lig.redes, faixas, barras: lig.barras, pontes, barramentos: usaBarr, rotFaixa };
    }

    function ocupacao(pecas, N, exceto) {
        const occ = Array.from({ length: N }, () => new Array(N).fill(null));
        pecas.forEach((pc) => {
            if (pc === exceto || pc.x === null) return;
            const e = extensao(pc.peg, pc.rot);
            for (let x = pc.x + e.x0 - 1; x <= pc.x + e.x1 + 1; x++) for (let y = pc.y + e.y0 - 1; y <= pc.y + e.y1 + 1; y++) if (x >= 0 && y >= 0 && x < N && y < N) occ[x][y] = pc;
        });
        return occ;
    }
    function cabe(pc, x, y, rot, N, occ) {
        const e = extensao(pc.peg, rot);
        if (x + e.x0 < 0 || y + e.y0 < 0 || x + e.x1 >= N || y + e.y1 >= N) return false;
        for (let i = x + e.x0; i <= x + e.x1; i++) for (let j = y + e.y0; j <= y + e.y1; j++) if (occ[i][j]) return false;
        return true;
    }
    /** Posições automáticas: peças grandes primeiro; cada uma vai para o lugar livre mais perto dos pinos já postos da mesma rede. */
    function posicionar(pecas, N, avisos) {
        const area = (pc) => { const e = extensao(pc.peg, 0); return (e.x1 - e.x0 + 1) * (e.y1 - e.y0 + 1); };
        const pend = pecas.filter((pc) => pc.x === null).sort((a, b) => area(b) - area(a));
        const fixas = pecas.filter((pc) => pc.x !== null);
        const postos = fixas.slice();
        pend.forEach((pc, idx) => {
            const occ = ocupacao(postos, N);
            const alvos = [];
            postos.forEach((q) => q.peg.pads.forEach((p) => { if (p.rede && pc.peg.pads.some((m) => m.rede === p.rede)) { const [dx, dy] = girarPad(p.dx, p.dy, q.rot); alvos.push([q.x + dx, q.y + dy, p.rede]); } }));
            let melhor = null;
            for (const rot of [0, 1, 2, 3]) {
                for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
                    if (!cabe(pc, x, y, rot, N, occ)) continue;
                    let custo = 0;
                    pc.peg.pads.forEach((p) => {
                        const [dx, dy] = girarPad(p.dx, p.dy, rot), px = x + dx, py = y + dy;
                        const mesmos = alvos.filter((a) => a[2] === p.rede);
                        custo += mesmos.length ? Math.min(...mesmos.map((a) => Math.abs(a[0] - px) + Math.abs(a[1] - py))) : 0.15 * (Math.abs(px - N / 2) + Math.abs(py - N / 2));
                    });
                    const e = extensao(pc.peg, rot);
                    if (idx === 0 && !postos.length) custo = Math.abs(x + e.x0 - 1) + Math.abs(y + e.y0 - 2) + rot; // 1ª peça (a maior) num canto
                    if (y + e.y0 < 2) custo += 40; // a referência (R1, U1…) vai escrita acima da peça: não encostar na borda de cima
                    if (!melhor || custo < melhor.custo) melhor = { x, y, rot, custo };
                }
            }
            if (melhor) { pc.x = melhor.x; pc.y = melhor.y; pc.rot = melhor.rot; postos.push(pc); }
            else { avisos.push(`${pc.ref} (${pc.peg.enc}) não coube na placa de ${N} × ${N} furos`); pc.fora = true; }
        });
    }

    /** Liga os pads de cada rede por caminhos na grade de furos (busca em largura); o que não achar caminho vira jumper. */
    function rotear(pecas, N, prioridade = [], faixas = {}) {
        const B = barramentos(N), barras = [];
        const dono = Array.from({ length: N }, () => new Array(N).fill(null));
        const padsPorRede = {};
        pecas.forEach((pc) => {
            if (pc.x === null || pc.fora) return;
            pc.peg.pads.forEach((p) => {
                const [dx, dy] = girarPad(p.dx, p.dy, pc.rot), x = pc.x + dx, y = pc.y + dy;
                if (x < 0 || y < 0 || x >= N || y >= N) return;
                dono[x][y] = p.rede || '#' + pc.ref + p.num; // pad sem rede ainda ocupa o furo
                if (p.rede) (padsPorRede[p.rede] = padsPorRede[p.rede] || []).push([x, y]);
            });
        });
        const trilhas = [], jumpers = [];
        const ladosDe = (rede) => Object.keys(faixas).filter((l) => faixas[l] === rede);
        const ordem = Object.entries(padsPorRede).filter(([nome, ps]) => ps.length > 1 || (ps.length && ladosDe(nome).length))
            .sort((a, b) => { const pa = prioridade.indexOf(a[0]), pb = prioridade.indexOf(b[0]); if (pa !== pb) return (pa < 0 ? 1e9 : pa) - (pb < 0 ? 1e9 : pb); return (a[0] === 'GND') - (b[0] === 'GND') || caixaDe(a[1]) - caixaDe(b[1]); });
        ordem.forEach(([nome, ps]) => {
            // rede num barramento: a árvore começa nos furos livres da borda da matriz junto da faixa (um fio curto liga o furo à faixa)
            const lados = ladosDe(nome), virtuais = new Map();
            lados.forEach((l) => { for (let i = 0; i < N; i++) { const c = l === 'cima' ? [i, 0] : l === 'baixo' ? [i, N - 1] : l === 'esq' ? [0, i] : [N - 1, i]; if (dono[c[0]][c[1]] === null || dono[c[0]][c[1]] === nome) virtuais.set(c.join(','), l); } });
            const comBarra = virtuais.size > 0;
            const arvore = comBarra ? [...virtuais.keys()].map((k) => k.split(',').map(Number)) : [ps[0]], resta = comBarra ? ps.slice() : ps.slice(1);
            const naArvore = new Set(arvore.map((p) => p.join(',')));
            const marcaBarra = (c) => { const k = c.join(','); if (virtuais.has(k)) { barras.push({ rede: nome, lado: virtuais.get(k), furo: c }); virtuais.delete(k); } };
            // pad que já está na borda junto da faixa: liga direto
            for (let i = resta.length - 1; i >= 0; i--) if (virtuais.has(resta[i].join(','))) { marcaBarra(resta[i]); resta.splice(i, 1); }
            while (resta.length) {
                // busca em largura a partir da árvore até o pad mais próximo ainda não ligado
                const alvo = new Set(resta.map((p) => p.join(',')));
                const ant = new Map(), fila = [];
                arvore.forEach((p) => { ant.set(p.join(','), null); fila.push(p); });
                let achou = null;
                for (let i = 0; i < fila.length && !achou; i++) {
                    const [x, y] = fila[i];
                    for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const nx = x + ddx, ny = y + ddy, k = nx + ',' + ny;
                        if (nx < 0 || ny < 0 || nx >= N || ny >= N || ant.has(k)) continue;
                        const d = dono[nx][ny];
                        if (d !== null && d !== nome) continue;
                        ant.set(k, x + ',' + y);
                        if (alvo.has(k)) { achou = k; break; }
                        fila.push([nx, ny]);
                    }
                }
                if (!achou) {
                    // sem caminho: jumper do pad que falta até o ponto mais perto da árvore
                    const p = resta.shift();
                    const q = arvore.reduce((m, a) => (Math.abs(a[0] - p[0]) + Math.abs(a[1] - p[1]) < Math.abs(m[0] - p[0]) + Math.abs(m[1] - p[1]) ? a : m), arvore[0]);
                    marcaBarra(q);
                    jumpers.push({ rede: nome, de: q, para: p });
                    arvore.push(p);
                    continue;
                }
                const cam = [];
                for (let k = achou; k; k = ant.get(k)) cam.push(k.split(',').map(Number));
                cam.reverse();
                marcaBarra(cam[0]);
                cam.forEach(([x, y]) => { dono[x][y] = nome; const k = x + ',' + y; if (!naArvore.has(k)) { naArvore.add(k); arvore.push([x, y]); } });
                trilhas.push({ rede: nome, pontos: simplificar(cam) });
                const i = resta.findIndex((p) => p.join(',') === achou);
                resta.splice(i, 1);
            }
        });
        return { trilhas, jumpers, barras, redes: Object.keys(padsPorRede) };
    }
    function caixaDe(ps) { const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]); return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys); }
    /** Tira os pontos do meio dos trechos retos. */
    function simplificar(c) {
        if (c.length < 3) return c;
        const out = [c[0]];
        for (let i = 1; i < c.length - 1; i++) {
            const [a, b, d] = [out[out.length - 1], c[i], c[i + 1]];
            if ((a[0] === b[0] && b[0] === d[0]) || (a[1] === b[1] && b[1] === d[1])) continue;
            out.push(b);
        }
        out.push(c[c.length - 1]);
        return out;
    }

    // ------------------------------------------------------------ desenho (SVG 1:1 em mm)
    const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    /**
     * SVG da placa. opcoes: { lado: 'componentes' | 'solda', ligacoes: true, selecionada: ref, titulo }
     * Na face dos componentes (top) as ligações aparecem finas (elas ficam por baixo); na face da solda o desenho é espelhado.
     */
    function svg(placa, opcoes = {}) {
        const N = placa.N, m = (PLACA_MM - (N - 1) * PASSO) / 2;
        const solda = opcoes.lado === 'solda';
        const X = (i) => m + (solda ? N - 1 - i : i) * PASSO, Y = (j) => m + j * PASSO;
        const L = [];
        L.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${PLACA_MM}mm" height="${PLACA_MM}mm" viewBox="0 0 ${PLACA_MM} ${PLACA_MM}" font-family="Arial, Helvetica, sans-serif">`);
        L.push(`<rect x="0.1" y="0.1" width="${PLACA_MM - 0.2}" height="${PLACA_MM - 0.2}" rx="1.5" fill="#fff" stroke="#000" stroke-width="0.2"/>`);
        // marcas de canto e numeração da grade (a cada 5 furos)
        for (let i = 0; i < N; i += 5) {
            L.push(`<text x="${X(i)}" y="${m - 0.45}" font-size="1.1" text-anchor="middle" fill="#888">${i + 1}</text>`);
            L.push(`<text x="0.25" y="${Y(i) + 0.4}" font-size="0.9" fill="#888">${i + 1}</text>`);
        }
        let furos = '';
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) furos += `<circle cx="${X(i).toFixed(2)}" cy="${Y(j).toFixed(2)}" r="0.5"/>`;
        L.push(`<g fill="none" stroke="#b9c2c0" stroke-width="0.12">${furos}</g>`);
        // barramentos: 4 faixas de cobre (as de cima e de baixo de ponta a ponta), furo em cada ponta; furos de fixação nos cantos
        if (placa.barramentos !== false) {
            const B = barramentos(N), f = placa.faixas || {};
            const faixa = (l) => {
                const r = f[l], cor = r ? (r === 'GND' ? '#2f5d55' : '#b3541e') : '#c9cfcd';
                const [a, b] = B[l].furos, [xa, ya] = [X(a[0]), Y(a[1])], [xb, yb] = [X(b[0]), Y(b[1])];
                const hz = l === 'cima' || l === 'baixo';
                const x0 = hz ? 0.7 : Math.min(xa, xb) - 1.9, x1 = hz ? PLACA_MM - 0.7 : Math.max(xa, xb) + 1.9;
                const y0 = hz ? ya - 1.9 : Math.min(ya, yb) - 2.1, y1 = hz ? ya + 1.9 : Math.max(ya, yb) + 2.1;
                const t = r ? esc((placa.rotFaixa && placa.rotFaixa[l]) || r) : '';
                return `<rect x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${(x1 - x0).toFixed(2)}" height="${(y1 - y0).toFixed(2)}" rx="1.9" fill="${solda ? cor : 'none'}" fill-opacity="${solda ? 0.35 : 0}" stroke="${cor}" stroke-width="0.25"><title>barramento ${l}${r ? ': ' + esc(r) : ' (livre)'}</title></rect>`
                    + B[l].furos.map((q) => `<circle cx="${X(q[0]).toFixed(2)}" cy="${Y(q[1]).toFixed(2)}" r="0.5" fill="#fff" stroke="${cor}" stroke-width="0.25"/>`).join('')
                    + (t ? `<text x="${((x0 + x1) / 2).toFixed(2)}" y="${((y0 + y1) / 2 + 0.45).toFixed(2)}" font-size="1.2" text-anchor="middle" fill="${cor}" ${hz ? '' : `transform="rotate(-90 ${((x0 + x1) / 2).toFixed(2)} ${((y0 + y1) / 2).toFixed(2)})"`}>${t}</text>` : '');
            };
            L.push(['cima', 'baixo', 'esq', 'dir'].map(faixa).join(''));
            [[9.6, 5.9], [PLACA_MM - 9.6, 5.9], [9.6, PLACA_MM - 5.9], [PLACA_MM - 9.6, PLACA_MM - 5.9]].forEach(([x, y]) => L.push(`<circle cx="${x}" cy="${y}" r="1" fill="none" stroke="#999" stroke-width="0.15"><title>furo de fixação</title></circle>`));
        }
        if (opcoes.ligacoes !== false) {
            const larg = solda ? 0.9 : 0.45, cor = solda ? '#222' : '#5b8f86';
            placa.trilhas.forEach((t) => L.push(`<polyline points="${t.pontos.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join(' ')}" fill="none" stroke="${t.rede === 'GND' ? (solda ? '#000' : '#2f5d55') : cor}" stroke-width="${larg}" stroke-linecap="round" stroke-linejoin="round" ${solda ? '' : 'stroke-dasharray="1.2 0.6"'}><title>${esc(t.rede)}</title></polyline>`));
            (placa.barras || []).forEach((b) => { // fio do furo da borda até a faixa
                const x = X(b.furo[0]), y = Y(b.furo[1]), lado = b.lado;
                const [x2, y2] = lado === 'cima' ? [x, Y(-2)] : lado === 'baixo' ? [x, Y(N + 1)] : lado === 'esq' ? [X(-2), y] : [X(N + 1), y];
                L.push(`<line x1="${x.toFixed(2)}" y1="${y.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${b.rede === 'GND' ? '#2f5d55' : '#b3541e'}" stroke-width="${solda ? 0.9 : 0.5}" stroke-linecap="round"><title>fio até o barramento (${esc(b.rede)})</title></line>`);
            });
            (placa.pontes || []).forEach((j) => L.push(`<line x1="${X(j.de[0])}" y1="${Y(j.de[1])}" x2="${X(j.para[0])}" y2="${Y(j.para[1])}" stroke="#1565c0" stroke-width="0.4" stroke-dasharray="0.8 0.5"><title>fio entre faixas (${esc(j.rede)})</title></line>`));
            placa.jumpers.forEach((j) => L.push(`<line x1="${X(j.de[0])}" y1="${Y(j.de[1])}" x2="${X(j.para[0])}" y2="${Y(j.para[1])}" stroke="#c62828" stroke-width="0.35" stroke-dasharray="0.8 0.5"><title>jumper ${esc(j.rede)}</title></line>`));
        }
        placa.pecas.forEach((pc) => {
            if (pc.x === null || pc.fora) return;
            const sel = opcoes.selecionada === pc.ref;
            const pt = (dx, dy) => { const [a, b] = girarPad(dx, dy, pc.rot); return [X(pc.x + a), Y(pc.y + b)]; };
            const c = pc.peg.corpo;
            const g = [`<g data-ref="${esc(pc.ref)}" style="cursor:move">`];
            const cor = sel ? '#409580' : '#000', w = sel ? 0.35 : 0.22;
            if (c.t === 'rect') {
                const cs = [pt(c.x0, c.y0), pt(c.x1, c.y0), pt(c.x1, c.y1), pt(c.x0, c.y1)];
                g.push(`<polygon points="${cs.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="${c.modulo ? 'rgba(18,60,62,.06)' : 'rgba(255,255,255,.75)'}" stroke="${cor}" stroke-width="${w}"/>`);
                if (c.entalhe) { const [ex, ey] = pt(c.x0, (c.y0 + c.y1) / 2); g.push(`<circle cx="${ex}" cy="${ey}" r="0.6" fill="none" stroke="${cor}" stroke-width="${w}"/>`); }
            } else {
                const [cx, cy] = pt(c.cx, c.cy);
                g.push(`<circle cx="${cx}" cy="${cy}" r="${c.r * PASSO}" fill="rgba(255,255,255,.75)" stroke="${cor}" stroke-width="${w}"/>`);
            }
            if (pc.peg.faixa) { const [a, b] = [pt(pc.peg.pads[1].dx - 1.1, -0.45), pt(pc.peg.pads[1].dx - 1.1, 0.45)]; g.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${cor}" stroke-width="0.5"/>`); }
            pc.peg.pads.forEach((p, i) => {
                const [x, y] = pt(p.dx, p.dy);
                const quad = (p.num === 1 && pc.peg.pads.length > 3) || (i === 0 && pc.peg.pads.length > 3 && !p.num);
                g.push(quad ? `<rect x="${(x - 0.8).toFixed(2)}" y="${(y - 0.8).toFixed(2)}" width="1.6" height="1.6" fill="none" stroke="${cor}" stroke-width="0.3"/>`
                    : `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="0.8" fill="none" stroke="${cor}" stroke-width="0.3"/>`);
                g.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="0.35" fill="${p.rede ? '#000' : '#c62828'}"><title>${esc(pc.ref)} ${esc(p.rotulo || p.num || '')}: ${esc(p.rede || p.livre || 'sem ligação')}</title></circle>`);
                if (p.rotulo && pc.peg.pads.length <= 40) g.push(`<text x="${(x + 0.95).toFixed(2)}" y="${(y - 0.75).toFixed(2)}" font-size="0.85" fill="#555">${esc(p.rotulo)}</text>`);
            });
            const e = extensao(pc.peg, pc.rot);
            const tx = X(pc.x + (solda ? e.x1 : e.x0)), ty = Y(pc.y + e.y0) - 0.6;
            g.push(`<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" font-size="1.5" font-weight="bold" fill="${cor}">${esc(pc.ref)}</text>`);
            g.push(`<text x="${tx.toFixed(2)}" y="${(Y(pc.y + e.y1) + 1.9).toFixed(2)}" font-size="1.15" fill="#333">${esc(pc.peg.valor || '')}</text>`);
            g.push('</g>');
            L.push(g.join(''));
        });
        L.push(`<text x="${PLACA_MM - 1.5}" y="${PLACA_MM - 1.2}" font-size="1.4" text-anchor="end" fill="#666">${esc(opcoes.titulo || '')} · ${solda ? 'lado da solda (espelhado)' : 'lado dos componentes'} · ${N} × ${N} furos · 100 × 100 mm · imprima em 100 %</text>`);
        L.push('</svg>');
        return L.join('\n');
    }

    /** Lista de materiais. */
    function listaMateriais(placa) {
        return placa.pecas.map((pc) => ({ ref: pc.ref, valor: pc.peg.valor || '', enc: pc.peg.enc || '', pos: pc.canto ? CANTOS[pc.canto].nome : pc.x === null || pc.fora ? 'fora' : `${pc.x + 1},${pc.y + 1}` }));
    }

    const API = { pegada, redes, montar, svg, listaMateriais, extensao, girarPad, cabe, ocupacao, N_FUROS, PASSO, PLACA_MM };
    if (nodeJS) module.exports = API;
    else raiz.Perfurada = API;
})(typeof window !== 'undefined' ? window : globalThis);
