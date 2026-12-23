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
     * Tamanhos comuns de placa perfurada (ilhada). Furos (colunas × linhas) dos anúncios mais comuns; nos marcados com
     * "confira" a quantidade foi estimada pela medida (margem de ~3 mm) e pode variar de um fabricante para outro.
     */
    const TAMANHOS = {};
    [['2x8', 20, 80, 8, 28], ['3x7', 30, 70, 10, 24], ['4x6', 40, 60, 14, 20], ['5x7', 50, 70, 18, 24], ['7x9', 70, 90, 24, 30],
        ['8x12', 80, 120, 28, 42, true], ['9x15', 90, 150, 32, 56, true], ['10x10', 100, 100, 34, 34, false, true], ['10x15', 100, 150, 34, 54, false, true], ['10x15s', 100, 150, 36, 56, true], ['12x18', 120, 180, 44, 68, true]]
        .forEach(([id, w, h, N, M, confira, barramentos]) => { TAMANHOS[id] = { id, w, h, N, M, barramentos: !!barramentos, nome: `${w / 10} × ${h / 10} cm${barramentos ? ` (com barramentos, ${N} × ${M} furos)` : ' (sem barramentos)'}${confira ? ' — confira os furos' : ''}` }; });
    /**
     * Placa personalizada: furos X × Y escolhidos (passo 2,54 mm); a medida, se não for dada, é a dos furos mais 3 mm de
     * margem de cada lado. Sem barramentos.
     */
    function personalizada(pers) {
        const N = Math.max(4, Math.min(200, parseInt(pers && pers.N, 10) || 20)), M = Math.max(4, Math.min(200, parseInt(pers && pers.M, 10) || 20));
        const w = parseFloat(pers && pers.w) > 0 ? parseFloat(pers.w) : Math.round(((N - 1) * PASSO + 6) * 10) / 10;
        const h = parseFloat(pers && pers.h) > 0 ? parseFloat(pers.h) : Math.round(((M - 1) * PASSO + 6) * 10) / 10;
        return { id: 'pers', w: Math.max(w, (N - 1) * PASSO + 2), h: Math.max(h, (M - 1) * PASSO + 2), N, M, barramentos: false, nome: `personalizada ${String(w / 10).replace('.', ',')} × ${String(h / 10).replace('.', ',')} cm` };
    }
    /** Furos que cabem numa medida (mm), com ~2 mm de margem em cada borda. */
    const furosNaMedida = (mm) => Math.max(1, Math.floor((mm - 4) / PASSO) + 1);
    const comprimento = (ps) => ps.reduce((a, p, i) => (i ? a + Math.abs(p[0] - ps[i - 1][0]) + Math.abs(p[1] - ps[i - 1][1]) : 0), 0);
    /*
     * Barramentos (como na placa 10-10 comum): 4 faixas de cobre, uma em cada lado, fora da matriz. Cada faixa tem um furo em
     * cada ponta, e em cada canto ficam 2 furos (um da faixa de cima/baixo e um da faixa do lado) a 5,08 mm: cabe um borne de
     * 2 vias. Coordenadas em furos, a partir do 1º furo da matriz (fora da matriz = −2 ou N+1).
     */
    function barramentos(N, M = N) {
        return {
            cima: { furos: [[-2, -2], [N + 1, -2]] },
            baixo: { furos: [[-2, M + 1], [N + 1, M + 1]] },
            esq: { furos: [[-2, 0], [-2, M - 1]] },
            dir: { furos: [[N + 1, 0], [N + 1, M - 1]] }
        };
    }
    // cantos: [faixa do + , faixa do −] e posição do borne (pad 0 em cima, pad 1 dois furos abaixo)
    const CANTOS = {
        se: { faixas: ['cima', 'esq'], pos: (N, M) => [-2, -2], nome: 'canto superior esquerdo' },
        id: { faixas: ['dir', 'baixo'], pos: (N, M) => [N + 1, M - 1], nome: 'canto inferior direito' },
        sd: { faixas: ['cima', 'dir'], pos: (N, M) => [N + 1, -2], nome: 'canto superior direito' },
        ie: { faixas: ['esq', 'baixo'], pos: (N, M) => [-2, M - 1], nome: 'canto inferior esquerdo' }
    }; // matriz comum das placas de 10 × 10 cm: 34 × 34 = 1.156 furos de ~1 mm (margem de ~8 mm em volta)

    // ------------------------------------------------------------ pegadas (pads em furos; corpo para o desenho)
    const pad = (dx, dy, pino, rotulo, num) => ({ dx, dy, pino, rotulo: rotulo || '', num });
    function axial(span, pinos, rot) { return { pads: [pad(0, 0, pinos[0], rot && rot[0]), pad(span, 0, pinos[1], rot && rot[1])], corpo: { t: 'rect', x0: 0.8, y0: -0.45, x1: span - 0.8, y1: 0.45 } }; }
    function radial(span, r, pinos, rot) { return { pads: [pad(0, 0, pinos[0], rot && rot[0]), pad(span, 0, pinos[1], rot && rot[1])], corpo: { t: 'circ', cx: span / 2, cy: 0, r } }; }
    function emLinha(pinos, rotulos, alt = 0.7, nome) { const n = pinos.length; return { pads: pinos.map((p, i) => pad(i, 0, p, rotulos && rotulos[i], i + 1)), corpo: { t: 'rect', x0: -0.6, y0: -alt, x1: n - 0.4, y1: 0.6 }, nomeCorpo: nome }; }
    /** Barra de pinos 2,54 mm: o plástico tem 2,54 mm de largura, então o corpo é só a fileira de furos (±½ passo). */
    function barraPeg(pinos, rotulos) { const p = emLinha(pinos, rotulos); p.corpo = { t: 'rect', x0: -0.5, y0: -0.5, x1: pinos.length - 0.5, y1: 0.5 }; return p; }
    /** DIP horizontal visto de cima: pinos 1..n/2 embaixo (esq→dir), n/2+1..n em cima (dir→esq). mapa: nº do pino físico → índice do pino do elemento */
    function dipPeg(n, largura, mapa, rotulos) {
        const meia = n / 2, pads = [];
        for (let k = 1; k <= n; k++) {
            const x = k <= meia ? k - 1 : n - k, y = k <= meia ? 0 : -largura;
            pads.push(pad(x, y, mapa[k] !== undefined ? mapa[k] : null, rotulos && rotulos[k], k));
        }
        return { pads, corpo: { t: 'rect', x0: -0.6, y0: -largura + 0.6, x1: meia - 0.4, y1: -0.6, entalhe: true } };
    }
    /**
     * Relés Songle. Furos na grade de 2,54 mm o mais perto possível dos pinos reais; "mm" guarda a posição exata (em relação ao
     * comum) para a placa do KiCad e "furo" o diâmetro. Números dos furos como nas pegadas do KiCad:
     *  SRD (Relay_SPDT_SANYOU_SRD_Series_Form_C): 1 comum, 2 e 5 bobina, 3 NA, 4 NF; 19 × 15,5 mm.
     *  SLA = T90 (Relay_SPDT_RAYEX-L90): A1/A2 bobina, 11A e 11B comum, 14 NA, 12 NF; 32 × 27,4 mm.
     * Pinos do elemento: 0 e 1 bobina, 2 comum, 3 NA, 4 NF.
     */
    function relePeg(m, nome, encaixe) {
        const P = (dx, dy, pino, rot, num, mm, furo) => Object.assign(pad(dx, dy, pino, rot, num), { mm, furo });
        // "furo" (padrão): a bobina e os contatos caem nos furos (até ~0,5 mm de desvio) e o pino que fica entre dois furos
        // (o comum do SRD; os contatos do SLA) leva um furo extra marcado, a fazer com broca entre os dois furos vizinhos: o
        // pino solda nas duas ilhas (por isso as duas ficam na mesma rede; a segunda só existe na placa perfurada)
        const Q = (dx, dy, pino, rot, num) => Object.assign(pad(dx, dy, pino, rot, num), { soPerfurada: true });
        if (encaixe !== 'entortar' && m.serie === 'SRD') return {
            pads: [P(1, -2, 0, 'B1', '5', [1.95, -5.95], 1.0), P(1, 3, 1, 'B2', '2', [1.95, 6.05], 1.0), P(0, 0, 2, 'C', '1', [0, 0], 1.3), Q(0, 1, 2, 'C', '1'), P(6, 3, 3, 'NA', '3', [14.15, 6.05], 1.3), P(6, -2, 4, 'NF', '4', [14.2, -6], 1.3)],
            furosExtra: [{ dx: 0.23, dy: 0.5, d: 1.3, rot: 'C' }],
            corpo: { t: 'rect', x0: -0.9, y0: -2.55, x1: 6.6, y1: 3.55 }, valor: nome, enc: 'relé SRD (19 × 15,5 mm)',
            nota: 'SRD: fure Ø1,3 mm no ponto marcado entre os dois furos do comum (C); o pino solda nas duas ilhas. Bobina e contatos caem nos furos (desvio de até 0,5 mm)'
        };
        if (encaixe !== 'entortar' && m.serie !== 'SRD') return {
            pads: [P(1, -2, 0, 'A1', 'A1', [2.54, -5.1], 1.1), P(1, 2, 1, 'A2', 'A2', [2.54, 5.1], 1.1), P(0, 0, 2, 'C', '11A', [0, 0], 1.6), P(6, -3, 2, 'C', '11B', [15.2, -8.9], 1.6), Q(6, -4, 2, 'C', '11B'),
                P(7, 3, 3, 'NA', '14', [17.74, 8.9], 1.6), Q(7, 4, 3, 'NA', '14'), P(10, 3, 4, 'NF', '12', [25.34, 8.9], 1.6), Q(10, 4, 4, 'NF', '12')],
            furosExtra: [{ dx: 6, dy: -3.5, d: 1.7, rot: 'C' }, { dx: 7, dy: 3.5, d: 1.7, rot: 'NA' }, { dx: 10, dy: 3.5, d: 1.7, rot: 'NF' }],
            corpo: { t: 'rect', x0: -1.3, y0: -5.4, x1: 11.3, y1: 5.4 }, valor: nome, enc: 'relé SLA/T90 (32 × 27,4 mm)',
            nota: 'SLA: fure Ø1,7 mm nos 3 pontos marcados (comum 11B, NA e NF ficam entre dois furos); bobina e comum 11A caem nos furos'
        };
        if (m.serie === 'SRD') return {
            pads: [P(1, -2, 0, 'B1', '5', [1.95, -5.95], 1.0), P(1, 2, 1, 'B2', '2', [1.95, 6.05], 1.0), P(0, 0, 2, 'C', '1', [0, 0], 1.3), P(6, 2, 3, 'NA', '3', [14.15, 6.05], 1.3), P(6, -2, 4, 'NF', '4', [14.2, -6], 1.3)],
            corpo: { t: 'rect', x0: -0.9, y0: -3.05, x1: 6.6, y1: 3.05 }, valor: nome, enc: 'relé SRD (19 × 15,5 mm)',
            nota: 'pinos do SRD fora da grade de 2,54 mm (até ~1 mm): entorte levemente os terminais ou alargue os furos'
        };
        return {
            pads: [P(1, -2, 0, 'A1', 'A1', [2.54, -5.1], 1.1), P(1, 2, 1, 'A2', 'A2', [2.54, 5.1], 1.1), P(0, 0, 2, 'C', '11A', [0, 0], 1.6), P(6, -4, 2, 'C', '11B', [15.2, -8.9], 1.6), P(7, 4, 3, 'NA', '14', [17.74, 8.9], 1.6), P(10, 4, 4, 'NF', '12', [25.34, 8.9], 1.6)],
            corpo: { t: 'rect', x0: -1.3, y0: -5.4, x1: 11.3, y1: 5.4 }, valor: nome, enc: 'relé SLA/T90 (32 × 27,4 mm)',
            nota: 'SLA: terminais de 1,6 mm — alargue os furos da placa; os dois comuns (11A e 11B) são o mesmo contato'
        };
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
    const DIP_ENC = { 'DIP-4': [4, 3], 'DIP-6': [6, 3], 'DIP-8': [8, 3], 'DIP-8-LARGO': [8, 4], 'DIP-14': [14, 3], 'DIP-16': [16, 3], 'DIP-18': [18, 3] };
    const PORTA_CI = {
        porta_not: ['74HC04', { 1: 1, 2: 0 }], porta_and: ['74HC08', { 1: 1, 2: 2, 3: 0 }], porta_nand: ['74HC00', { 1: 1, 2: 2, 3: 0 }],
        porta_or: ['74HC32', { 1: 1, 2: 2, 3: 0 }], porta_nor: ['74HC02', { 2: 1, 3: 2, 1: 0 }], porta_xor: ['74HC86', { 1: 1, 2: 2, 3: 0 }], porta_xnor: ['CD4077', { 1: 1, 2: 2, 3: 0 }]
    };

    /**
     * Pegada de um elemento. Devolve { pads, corpo, valor, pecas: nome do encapsulamento, extras: { nº: 'GND'|'VCC'... }, nota } ou null.
     * pad.pino = índice do pino do elemento (C.pinos), ou null (pino sem ligação no esquema).
     */
    /**
     * Borne de N vias com o passo dado em mm: na grade de 2,54 mm ele ocupa 1 furo (2,54), pula 1 (5,0/5,08: KRE, KF301),
     * pula 2 (7,5/7,62) ou 3 (10,16). 3,5 e 3,81 mm não alinham com a grade: ficam no furo mais perto, com aviso.
     * pinos[i] = índice do pino do componente (ou 'GND'); vias além dos pinos ficam livres.
     */
    function bornePeg(vias, passoMm, pinos, rotulos) {
        const k = Math.max(1, Math.round(passoMm / PASSO));
        const pads = Array.from({ length: vias }, (_, i) => pad(i * k, 0, i < pinos.length ? pinos[i] : 'livre', rotulos && rotulos[i], i + 1));
        const nota = Math.abs(k * PASSO - passoMm) > 0.2 ? `passo de ${String(passoMm).replace('.', ',')} mm não alinha com os furos de 2,54 mm: alargue os furos ou entorte os terminais` : null;
        if (passoMm < 3) // 2,54 mm = barra de pinos (ou borne de 2,54): 2,54 mm de largura, não o corpo de um borne KRE
            return { pads, corpo: { t: 'rect', x0: -0.5, y0: -0.5, x1: (vias - 1) * k + 0.5, y1: 0.5 }, borne: true, vias, passoMm, k, nota, enc: `barra de pinos ${vias} via${vias > 1 ? 's' : ''} 2,54 mm` };
        return { pads, corpo: { t: 'rect', x0: -0.75, y0: -1.3, x1: (vias - 1) * k + 0.75, y1: 1.6 }, borne: true, vias, passoMm, k, nota, enc: `borne ${vias} via${vias > 1 ? 's' : ''} ${String(passoMm).replace('.', ',')} mm` };
    }
    /** Borne das fontes/entradas: passo e vias escolhidos na placa (el.perfBorne), padrão KRE 5,08 mm com 2 vias. */
    function borneDe(el, pinos, rotulos, valor) {
        const b = el.perfBorne || {}, vias = Math.max(pinos.length, parseInt(b.vias, 10) || pinos.length), passo = parseFloat(b.passo) || 5.08;
        return Object.assign(bornePeg(vias, passo, pinos, rotulos), { valor });
    }
    /*
     * Tamanhos das pegadas (encapsulamentos). Cada tipo tem uma lista [id, rótulo, vão em furos, corpo]; a escolha fica em
     * el.perfEnc (janela da placa) e, sem escolha, vem do valor do componente: potência nominal do resistor, C × V do
     * eletrolítico, modelo do diodo e do transistor. Medidas dos corpos: típicas de catálogo (mm → furos de 2,54 mm).
     */
    const MM = (mm) => mm / PASSO;
    // resistor axial: vão (furos), comprimento e diâmetro do corpo (mm)
    const ENC_RES = [['1/8W', '1/8 W — 3,5 × 1,8 mm, vão 7,62 mm', 3, 3.5, 1.8], ['1/4W', '1/4 W — 6,3 × 2,5 mm, vão 10,16 mm', 4, 6.3, 2.5], ['1/2W', '1/2 W — 9 × 3,2 mm, vão 12,7 mm', 5, 9, 3.2],
        ['1W', '1 W — 11 × 4,5 mm, vão 15,24 mm', 6, 11, 4.5], ['2W', '2 W — 15 × 5 mm, vão 20,32 mm', 8, 15, 5], ['3W', '3 W — 17 × 6 mm, vão 22,86 mm', 9, 17, 6], ['5W', '5 W cerâmico — 22 × 9,5 mm, vão 27,94 mm', 11, 22, 9.5],
        ['10W', '10 W cerâmico — 48 × 9,5 mm, vão 53,34 mm', 21, 48, 9.5], ['vert', 'em pé (vertical) — vão 2,54 mm', 1, 0, 2.5]];
    // capacitor cerâmico / poliéster: vão (furos), largura × espessura do corpo (mm)
    const ENC_CAP = [['d2.5', 'disco cerâmico, vão 2,54 mm', 1, 4, 2.5], ['d5', 'disco cerâmico, vão 5,08 mm', 2, 5, 2.5], ['p5', 'poliéster, vão 5 mm (7,2 × 3,5)', 2, 7.2, 3.5],
        ['p7.5', 'poliéster, vão 7,5 mm (10 × 4,5)', 3, 10, 4.5], ['p10', 'poliéster, vão 10 mm (13 × 5)', 4, 13, 5], ['p15', 'poliéster, vão 15 mm (18 × 7)', 6, 18, 7], ['p22.5', 'poliéster, vão 22,5 mm (26,5 × 9)', 9, 26.5, 9]];
    // eletrolítico radial: diâmetro (mm), vão (furos)
    const ENC_ELE = [['5', 'Ø5 mm, vão 2 mm', 5, 1], ['6.3', 'Ø6,3 mm, vão 2,5 mm', 6.3, 1], ['8', 'Ø8 mm, vão 3,5 mm', 8, 1], ['10', 'Ø10 mm, vão 5 mm', 10, 2], ['12.5', 'Ø12,5 mm, vão 5 mm', 12.5, 2],
        ['16', 'Ø16 mm, vão 7,5 mm', 16, 3], ['18', 'Ø18 mm, vão 7,5 mm', 18, 3], ['22', 'Ø22 mm (snap-in), vão 10 mm', 22, 4], ['25', 'Ø25 mm (snap-in), vão 10 mm', 25, 4], ['30', 'Ø30 mm (snap-in), vão 10 mm', 30, 4], ['35', 'Ø35 mm (snap-in), vão 10 mm', 35, 4]];
    const ENC_LED = [['3', 'LED 3 mm', 3], ['5', 'LED 5 mm', 5], ['8', 'LED 8 mm', 8], ['10', 'LED 10 mm', 10]];
    const ENC_DIO = [['DO-35', 'DO-35 (1N4148) — vão 7,62 mm', 3, 3.8, 1.9], ['DO-41', 'DO-41 (1N4007, 1N5819) — vão 10,16 mm', 4, 5.2, 2.7], ['DO-201', 'DO-201AD (1N5408, 1N5822) — vão 15,24 mm', 6, 9.5, 5.3]];
    const ENC_TR = [['TO-92', 'TO-92'], ['TO-126', 'TO-126 (BD139/140)'], ['TO-220', 'TO-220 (TIP, IRF)']];
    /** Opções de tamanho da pegada de um componente (para a janela da placa), ou null. */
    function opcoesEnc(el) {
        const L = { resistor: ENC_RES, capacitor: ENC_CAP, eletrolitico: ENC_ELE, led: ENC_LED, diodo: ENC_DIO, zener: ENC_DIO, npn: ENC_TR, pnp: ENC_TR, nmos: ENC_TR, pmos: ENC_TR }[el.tipo];
        return L ? L.map((x) => [x[0], x[1]]) : null;
    }
    function encAuto(el) {
        const p = el.props || {}, m = String(p.modelo || '').toUpperCase();
        switch (el.tipo) {
            case 'resistor': { const w = S.valor(String(p.Pn || '0.25')); return w <= 0.125 ? '1/8W' : w <= 0.25 ? '1/4W' : w <= 0.5 ? '1/2W' : w <= 1 ? '1W' : w <= 2 ? '2W' : w <= 3 ? '3W' : w <= 5 ? '5W' : '10W'; }
            case 'capacitor': return 'd5';
            case 'eletrolitico': { // pelo produto C × V (µF·V), como nos catálogos de alumínio de uso geral
                const cv = S.valor(String(p.C || '100u')) * 1e6 * (S.valor(String(p.Vn || '25')) || 25);
                return cv <= 500 ? '5' : cv <= 3000 ? '6.3' : cv <= 6000 ? '8' : cv <= 15000 ? '10' : cv <= 30000 ? '12.5' : cv <= 60000 ? '16' : cv <= 130000 ? '18' : cv <= 260000 ? '22' : cv <= 500000 ? '25' : cv <= 900000 ? '30' : '35';
            }
            case 'led': return '5';
            case 'diodo': case 'zener': return /^1N(4148|914)|^1N47|^BZX|^1N52/.test(m) || el.tipo === 'zener' && !/^1N53/.test(m) ? 'DO-35' : /^1N54|^1N58(2|3)|^1N53/.test(m) ? 'DO-201' : 'DO-41';
            case 'npn': case 'pnp': return /^TIP|^2N3055|^MJE/.test(m) ? 'TO-220' : /^BD1[34]/.test(m) ? 'TO-126' : 'TO-92';
            case 'nmos': case 'pmos': return /2N7000|BS170|BS250|TP06|VP0|BSS/.test(m) ? 'TO-92' : 'TO-220';
            default: return null;
        }
    }
    /**
     * Tamanho pela lista de materiais dimensionada (medidas da simulação × fator de segurança, mesmas tabelas da lista):
     * a pegada na placa é a da peça que vai ser comprada. Sem medidas, null (fica o automático pelo valor).
     */
    function encDimensionado(el, ctx) {
        const e = ctx && ctx.esforcos && ctx.esforcos[ctx.id || el.id], fs = (ctx && ctx.fs) || 1.25, m = medidas(e);
        if (!m) return null;
        const p = el.props || {};
        const ordem = (lista, a, b) => (lista.findIndex((x) => x[0] === a) >= lista.findIndex((x) => x[0] === b) ? a : b); // o maior dos dois
        switch (el.tipo) {
            case 'resistor': {
                const w = acima(TAB.Wres, Math.max(m.pmed * fs, 1e-6)) || 100;
                const d = w <= 0.125 ? '1/8W' : w <= 0.25 ? '1/4W' : w <= 0.5 ? '1/2W' : w <= 1 ? '1W' : w <= 2 ? '2W' : w <= 3 ? '3W' : w <= 5 ? '5W' : '10W';
                return ordem(ENC_RES, d, encAuto(el));
            }
            case 'eletrolitico': {
                const v = acima(TAB.Vcap, Math.max(m.v * fs, 1)) || 450;
                return ordem(ENC_ELE, encAuto({ tipo: 'eletrolitico', props: { C: p.C, Vn: String(v) } }), encAuto(el));
            }
            case 'capacitor': { const v = acima(TAB.Vcap, Math.max(m.v * fs, 1)) || 1000; return v > 100 ? 'p7.5' : null; } // acima de 100 V: poliéster
            case 'diodo': { const a = acima(TAB.A, m.imed * fs) || 50; return ordem(ENC_DIO, a <= 0.15 ? 'DO-35' : a <= 1 ? 'DO-41' : 'DO-201', encAuto(el)); }
            case 'zener': { const w = acima(TAB.Wzener, Math.max(m.pmed * fs, 1e-6)) || 50; return ordem(ENC_DIO, w <= 0.5 ? 'DO-35' : w <= 1.3 ? 'DO-41' : 'DO-201', encAuto(el)); }
            case 'npn': case 'pnp': case 'nmos': case 'pmos': { const w = acima(TAB.Ptr, Math.max(m.pmed * fs, 1e-6)) || 150; return ordem(ENC_TR, w <= 0.625 ? 'TO-92' : w <= 1.5 ? 'TO-126' : 'TO-220', encAuto(el)); }
            default: return null;
        }
    }
    let CTX = null; // medidas da simulação para a pegada (montar() liga durante a montagem)
    const encDe = (el) => { const o = opcoesEnc(el); const e = el.perfEnc; if (o && e && o.some(([k]) => k === e)) return e; return (CTX && encDimensionado(el, CTX)) || encAuto(el); };
    /** Axial: vão em furos, corpo comprimento × diâmetro (mm); vão 1 = em pé. */
    function axialEnc(span, compMm, diaMm, pinos, rot) {
        if (span <= 1) return { pads: [pad(0, 0, pinos[0], rot && rot[0]), pad(1, 0, pinos[1], rot && rot[1])], corpo: { t: 'circ', cx: 0, cy: 0, r: MM(diaMm) / 2 + 0.05 } };
        const c = MM(compMm) / 2, r = MM(diaMm) / 2;
        return { pads: [pad(0, 0, pinos[0], rot && rot[0]), pad(span, 0, pinos[1], rot && rot[1])], corpo: { t: 'rect', x0: span / 2 - c, y0: -r, x1: span / 2 + c, y1: r } };
    }
    /** Pegada; ctx = { esforcos, fs } usa o dimensionamento da lista para o tamanho (quando não há escolha manual). */
    function pegada(el, lib, ctx) {
        const ant = CTX; if (ctx) CTX = ctx;
        try {
            const pg = pegadaBase(el, lib);
            if (pg && opcoesEnc(el)) { pg.encId = encDe(el); pg.encAuto = !el.perfEnc; pg.encDim = !el.perfEnc && !!(CTX && encDimensionado(el, CTX)); }
            return pg;
        } finally { CTX = ant; }
    }
    function pegadaBase(el, lib) {
        const d = C.DEFS[el.tipo], p = el.props || {};
        const v = (x, u) => S.formatar(S.valor(x), u).replace(' ', '');
        switch (el.tipo) {
            case 'resistor': { const e = ENC_RES.find((x) => x[0] === encDe(el)); return Object.assign(axialEnc(e[2], e[3], e[4], [0, 1]), { valor: v(p.R, 'Ω'), enc: 'resistor ' + e[1] }); }
            case 'indutor': return Object.assign(axial(4, [0, 1]), { valor: v(p.L, 'H'), enc: 'axial 10 mm' });
            case 'diodo': case 'zener': { const e = ENC_DIO.find((x) => x[0] === encDe(el)); return Object.assign(axialEnc(e[2], e[3], e[4], [0, 1], ['A', 'K']), { valor: p.modelo || (el.tipo === 'zener' ? 'zener' : 'diodo'), enc: e[0], faixa: true }); }
            case 'capacitor': {
                const e = ENC_CAP.find((x) => x[0] === encDe(el)), disco = e[0][0] === 'd';
                const pg = disco ? radial(e[2], Math.max(MM(e[3]) / 2, e[2] / 2 + 0.35), [0, 1]) : { pads: [pad(0, 0, 0), pad(e[2], 0, 1)], corpo: { t: 'rect', x0: e[2] / 2 - MM(e[3]) / 2, y0: -MM(e[4]) / 2, x1: e[2] / 2 + MM(e[3]) / 2, y1: MM(e[4]) / 2 } };
                return Object.assign(pg, { valor: v(p.C, 'F'), enc: 'capacitor ' + e[1] });
            }
            case 'eletrolitico': { const e = ENC_ELE.find((x) => x[0] === encDe(el)); return Object.assign(radial(e[3], MM(e[2]) / 2, [0, 1], ['+', '−']), { valor: v(p.C, 'F'), enc: 'eletrolítico ' + e[1] }); }
            case 'led': { const e = ENC_LED.find((x) => x[0] === encDe(el)); return Object.assign(radial(1, Math.max(0.55, MM(e[2]) / 2), [0, 1], ['A', 'K']), { valor: 'LED ' + (p.modelo || p.cor || ''), enc: e[1] }); }
            case 'lampada': return Object.assign(radial(2, 1.4, [0, 1]), { valor: `${p.Vn}V ${p.Pn}W`, enc: 'lâmpada' });
            case 'chave': return Object.assign(emLinha([0, 1], null, 1.2), { valor: 'chave', enc: 'chave 2 pinos' });
            case 'chave2': return Object.assign(emLinha([1, 0, 2], ['A', 'C', 'B'], 1.2), { valor: 'chave 1P2T', enc: 'SPDT 3 pinos' });
            case 'potenciometro': return Object.assign(emLinha([0, 2, 1], ['1', '2', '3'], 1.6), { valor: v(p.R, 'Ω'), enc: 'trimpot 3296' });
            case 'fonteV': return borneDe(el, [1, 0], ['+', '−'], (p.forma === 'dc' ? v(p.V, 'V') : 'sinal'));
            case 'fonteI': return borneDe(el, [0, 1], ['1', '2'], 'fonte de corrente');
            case 'trilho': return borneDe(el, [0, 'GND'], ['+', 'G'], (p.forma === 'dc' ? v(p.V, 'V') : 'sinal'));
            // atuadores ficam fora da placa: borne para o motor, conector de 3 (servo) e de 5 vias (28BYJ-48, como o do ULN2003)
            case 'dcdc': { // módulo soldado pelos 4 furos dos cantos (pinos ou fios rígidos), corpo por cima
                const md = (d.MODELOS && d.MODELOS[p.modelo]) || { mm: [43, 21], furos: [15, 7], nome: 'conversor' }, [fx, fy] = md.furos, [wmm, hmm] = md.mm;
                const mx = (wmm / PASSO - fx) / 2, my = (hmm / PASSO - fy) / 2;
                return { pads: [pad(0, 0, 0, 'IN+', 1), pad(0, fy, 1, 'IN−', 2), pad(fx, 0, 2, 'OUT+', 3), pad(fx, fy, 3, 'OUT−', 4)],
                    corpo: { t: 'rect', x0: -mx, y0: -my, x1: fx + mx, y1: fy + my }, nomeCorpo: p.modelo, valor: `${p.modelo} ${p.Vout || ''} V`,
                    enc: `módulo ${wmm} × ${hmm} mm (furos dos cantos a ${fx} × ${fy} passos)`, nota: 'confira a distância dos furos no seu módulo; solde com pinos de barra ou fio rígido e ajuste a saída antes de ligar a carga' };
            }
            case 'solenoide': return Object.assign(borneDe(el, [0, 1], ['+', '−'], 'solenoide'), { nota: 'solenoide fora da placa, ligado pelo borne' });
            case 'motorcc': return Object.assign(borneDe(el, [0, 1], ['+', '−'], 'motor CC'), { nota: 'motor fora da placa, ligado pelo borne' });
            case 'servo': return Object.assign(borneDe(el, [0, 1, 2], ['GND', '+V', 'S'], `servo ${p.modelo || 'SG90'}`), { nota: 'servo fora da placa: conector de 3 vias (marrom, vermelho, laranja)' });
            case 'passo': return Object.assign(borneDe(el, [0, 1, 2, 3, 4], ['COM', 'A', 'B', 'C', 'D'], '28BYJ-48'), { nota: 'motor de passo fora da placa: conector de 5 vias' });
            case 'sensor': { // o sensor fica fora da placa: na placa entra só o borne para os fios dele
                const d = C.DEFS.sensor, nomes = d.nomesPinosDe(el);
                return Object.assign(borneDe(el, nomes.map((_, i) => i), nomes, `sensor ${p.modelo || 'PT100'}`), { nota: `sensor ${p.modelo || 'PT100'} fora da placa, ligado pelo borne` });
            }
            case 'transformador': return Object.assign(borneDe(el, [0, 1, 2, 3], ['P1', 'P2', 'S1', 'S2'], `1:${p.n}`), { nota: 'trafo fora da placa, ligado pelo borne' });
            case 'borne': { const n = Math.max(1, parseInt(p.vias, 10) || 2); return Object.assign(bornePeg(n, parseFloat(p.passo) || 5.08, Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => String(i + 1))), { valor: p.titulo || 'conector' }); }
            case 'entradaLogica': return Object.assign(barraPeg([0, 'GND'], ['S', 'G']), { valor: 'entrada lógica', enc: 'barra 2 pinos' });
            case 'saidaLogica': return Object.assign(emLinha([0], ['S'], 1), { valor: 'ponto de teste', enc: 'barra 1 pino' });
            case 'rele': {
                const m = d.RELES && d.RELES[p.modelo];
                if (m) return relePeg(m, p.modelo, p.encaixe);
                // genérico: pinagem do SRD (o mais comum nas placas)
                return Object.assign(relePeg({ serie: 'SRD' }, 'relé', p.encaixe), { enc: 'relé genérico com a pinagem do SRD (escolha o modelo nas propriedades)' });
            }
            case 'npn': case 'pnp': {
                const m = String(p.modelo || '').toUpperCase(), cbe = /^BC/.test(m), e = encDe(el), val = p.modelo || el.tipo.toUpperCase();
                // pinagens: TO-220 (TIP) B-C-E; TO-126 (BD139/140) E-C-B; TO-92 C-B-E nos BC, E-B-C nos 2N
                if (e === 'TO-220') return Object.assign(emLinha([1, 0, 2], ['B', 'C', 'E'], 1.8), { valor: val, enc: 'TO-220 (B-C-E)' });
                if (e === 'TO-126') return Object.assign(emLinha([2, 0, 1], ['E', 'C', 'B'], 1.2), { valor: val, enc: 'TO-126 (E-C-B)' });
                return Object.assign(emLinha(cbe ? [0, 1, 2] : [2, 1, 0], cbe ? ['C', 'B', 'E'] : ['E', 'B', 'C'], 0.9), { valor: val, enc: 'TO-92', meiaLua: true });
            }
            case 'njfet': case 'pjfet': { // TO-92 na ordem D-S-G (J310, J175); outros JFET mudam: confira a folha de dados
                return Object.assign(emLinha([0, 2, 1], ['D', 'S', 'G'], 0.9), { valor: p.modelo || (el.tipo === 'njfet' ? 'JFET N' : 'JFET P'), enc: 'TO-92 (confira a ordem dos pinos na folha de dados)', meiaLua: true });
            }
            case 'nmos': case 'pmos': {
                const e = encDe(el), val = p.modelo || el.tipo.toUpperCase();
                if (e === 'TO-92') return Object.assign(emLinha([2, 1, 0], ['S', 'G', 'D'], 0.9), { valor: val, enc: 'TO-92 (S-G-D)', meiaLua: true });
                if (e === 'TO-126') return Object.assign(emLinha([2, 0, 1], ['S', 'D', 'G'], 1.2), { valor: val, enc: 'TO-126 (confira a pinagem)' });
                return Object.assign(emLinha([1, 0, 2], ['G', 'D', 'S'], 1.8), { valor: val, enc: 'TO-220 (G-D-S)' });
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
                return Object.assign(barraPeg(nomes.map((_, i) => i), nomes.map((x) => x.slice(0, 3))), { valor: p.modelo || 'caixa', enc: `barra ${nomes.length} pinos` });
            }
            case 'mcu': case 'arduino': {
                const pl = el.tipo === 'arduino' ? P.PLACAS.uno : (MCU().placaDe ? MCU().placaDe(el) : null);
                if (!pl) { const nomes = d.nomesPinosDe(el, lib); return Object.assign(emLinha(nomes.map((_, i) => i), nomes, 1.2), { valor: 'microcontrolador', enc: 'barra' }); }
                const pl2 = P.comLargura(pl, p.fileiras), lg = P.largura(pl2);
                const peg = moduloPeg(pl2);
                if (el.tipo === 'arduino') { // o bloco do .hex tem os pinos D0…A5, VCC, GND: liga pelo nome
                    const nomes = d.nomesPinosDe(el, lib).map((x) => x.toUpperCase());
                    peg.pads.forEach((p) => { const nm = String(p.rotulo).toUpperCase(), k = nomes.indexOf(nm === '5V' ? 'VCC' : nm); p.pino = k >= 0 ? k : null; });
                    // só o primeiro 5V e o primeiro GND recebem a ligação (os outros são o mesmo nó na placa)
                    ['VCC', 'GND'].forEach((n) => { let ja = false; peg.pads.forEach((p) => { if (p.pino === nomes.indexOf(n)) { if (ja && n === 'VCC') p.pino = null; ja = true; } }); });
                }
                return Object.assign(peg, { valor: pl.nome, enc: pl.dip ? `DIP-${pl.n} (use soquete)` : `módulo (barras fêmea${lg ? `, fileiras a ${(lg / 10).toFixed(1).replace('.', ',')}"` : ''})`,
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

    // ------------------------------------------------------------ fora da placa
    /**
     * Para cada caixa "fora da placa" (el.tipo 'externo'): as peças com todos os pinos dentro dela saem da placa, e cada rede
     * que liga uma peça de dentro a uma de fora vira uma via de borne (até 12 por borne; mais que isso, outro borne).
     * O borne guarda a posição na própria caixa (el.perfDesac['borneN']).
     */
    function foraDaPlaca(els, lib, r, rede, pecas, avisos) {
        const caixas = els.filter((e) => e.tipo === 'externo');
        if (!caixas.length) return;
        const D = C.DEFS.externo, pinosDe = (el) => { try { return C.pinos(el, lib) || []; } catch (e) { return []; } };
        const nomes = {};
        els.forEach((el) => { if (el.tipo === 'rotuloNo' && r.pinos[el.id] && el.props.nome) nomes[rede(r.pinos[el.id][0])] = String(el.props.nome).trim(); });
        const usados = new Set(pecas.map((pc) => pc.ref));
        let nJ = 0;
        const novoRef = () => { let k; do { k = 'J' + (++nJ); } while (usados.has(k)); usados.add(k); return k; };
        caixas.forEach((cx) => {
            const dentro = els.filter((el) => el !== cx && el.tipo !== 'externo' && !['fio', 'texto', 'terra', 'rotuloNo'].includes(el.tipo) && (() => { const ps = pinosDe(el); return ps.length && ps.every((p) => D.contem(cx, p)); })());
            if (!dentro.length) return;
            const ids = new Set(dentro.map((e) => e.id));
            const fora = pecas.filter((pc) => ids.has(pc.el.id));
            fora.forEach((pc) => { pecas.splice(pecas.indexOf(pc), 1); });
            // redes dos de dentro, com o nome do primeiro pino que chega nelas
            const ordem = [], sinal = {};
            dentro.forEach((el) => {
                const nos = r.pinos[el.id] || [], d = C.DEFS[el.tipo], nm = d.nomesPinosDe ? d.nomesPinosDe(el, lib) : d.nomesPinos || (/^(led|diodo|zener)$/.test(el.tipo) ? ['A', 'K'] : []);
                nos.forEach((n, i) => { const k = rede(n); if (!k || sinal[k] !== undefined) return; ordem.push(k); sinal[k] = k === 'GND' ? 'GND' : nomes[k] || `${el.id}${nm[i] ? '.' + String(nm[i]).split('/')[0] : nos.length > 1 ? '.' + (i + 1) : ''}`; });
            });
            const naPlaca = new Set();
            pecas.forEach((pc) => pc.peg.pads.forEach((p) => { if (p.rede) naPlaca.add(p.rede); }));
            const cruzam = ordem.filter((k) => naPlaca.has(k));
            if (!cruzam.length) { avisos.push(`Fora da placa (${cx.props.nome || cx.id}): ${dentro.map((e) => e.id).join(', ')} — nenhuma ligação com a placa.`); return; }
            const passo = parseFloat(cx.props.passo) || 5.08, refs = [];
            for (let i = 0; i < cruzam.length; i += 12) {
                const grupo = cruzam.slice(i, i + 12), ref = novoRef();
                const peg = bornePeg(grupo.length, passo, grupo.map(() => null), grupo.map((k) => sinal[k]));
                peg.pads.forEach((p, j) => { p.rede = grupo[j]; p.pino = null; });
                peg.valor = `${cx.props.nome || 'saída'} (${grupo.length} via${grupo.length > 1 ? 's' : ''})`;
                const chave = 'borne' + i / 12, guard = cx.perfDesac && cx.perfDesac[chave];
                const pc = { el: { id: ref, tipo: 'externo', props: cx.props }, peg, ref, x: null, y: null, rot: 0, extra: { dono: cx, chave, v: 0, onde: cx.props.nome }, externo: { caixa: cx, dentro: dentro.map((e) => e.id) } };
                if (guard) { pc.x = guard.x; pc.y = guard.y; pc.rot = guard.rot || 0; }
                pecas.push(pc); refs.push(ref);
            }
            avisos.push(`Fora da placa (${cx.props.nome || cx.id}): ${dentro.map((e) => e.id).join(', ')} ligados pelo borne ${refs.join(', ')} (${cruzam.map((k) => sinal[k]).join(', ')}).`);
        });
    }

    // ------------------------------------------------------------ desacoplamento
    const RE_REGULADOR = /(^|[^A-Z0-9])(78\d\d|78L\d\d|79\d\d|LM317|LM337|LM1117|AMS1117|LM2940|LM2937|LD1117|LP2950|MCP1700|HT73\d\d|REG|LDO)/i;
    const RE_VCC = /^(VCC|VDD|V\+|VS\+?|VIN|AVCC|VCC\d|VDD\d)$/i;
    const RE_GND = /^(GND|VSS|0|AGND|DGND)$/i;
    const RE_VNEG = /^(V−|V-|VEE|VS-|VS−)$/i;
    /**
     * Acrescenta na placa um par de capacitores (10 µF eletrolítico + 10 nF cerâmico) entre a alimentação e o terra:
     * em cada fonte contínua (borne), nas entradas e saídas dos reguladores de tensão e na alimentação de cada CI e
     * microcontrolador. Só onde o pino está ligado a alguma coisa. Os capacitores não estão no esquema: são da montagem.
     * As posições ficam guardadas no componente dono (el.perfDesac).
     */
    function desacoplar(pecas, els, opcoes, avisos) {
        const usoRede = new Map();
        pecas.forEach((pc) => { if (!pc.fora) pc.peg.pads.forEach((p) => { if (p.rede) usoRede.set(p.rede, (usoRede.get(p.rede) || 0) + 1); }); });
        const ligado = (rede) => rede && rede !== 'GND' && (usoRede.get(rede) || 0) >= 2;
        const vMaxFontes = Math.max(5, ...pecas.filter((pc) => (pc.el.tipo === 'fonteV' || pc.el.tipo === 'trilho') && pc.el.props.forma === 'dc').map((pc) => Math.abs(S.valor(pc.el.props.V) || 0)));
        const pontos = []; // { dono, chave, rede, gnd, v, onde }
        const juntar = (pc, rede, gnd, v, onde, chave) => {
            if (!ligado(rede) || rede === gnd) return;
            if (pontos.some((q) => q.dono === pc && q.rede === rede)) return;
            pontos.push({ dono: pc, chave, rede, gnd: gnd || 'GND', v, onde });
        };
        const nomePino = (p) => String(p.rotulo || '').split('/')[0].trim();
        pecas.forEach((pc) => {
            if (pc.fora || pc.extra) return;
            const el = pc.el, t = el.tipo, pads = pc.peg.pads;
            const gndPeca = (pads.find((p) => RE_GND.test(nomePino(p)) && p.rede) || {}).rede || 'GND';
            if ((t === 'fonteV' || t === 'trilho') && el.props.forma === 'dc' && pads.length >= 2) {
                const V = S.valor(el.props.V) || 0, mais = pads.find((p) => p.rotulo === '+') || pads[0], outro = pads.find((p) => p !== mais && p.rede);
                if (outro && outro.rede === 'GND') juntar(pc, mais.rede, 'GND', V, `alimentação ${pc.ref}`, 'fonte');
                else if (mais.rede === 'GND' && outro) juntar(pc, outro.rede, 'GND', -V, `alimentação ${pc.ref}`, 'fonte');
                return;
            }
            if (t === 'mcu' || t === 'arduino') {
                const a = MCU().alimDe ? MCU().alimDe(el) : null;
                if (!a || a.modo === 'ideal') return;
                const alvo = t === 'arduino' ? ['5V'] : a.chip ? [a.vcc] : [a.entrada, a.mcu];
                for (const nome of alvo) {
                    const p = pads.find((q) => nomePino(q).toUpperCase() === String(nome).toUpperCase() && ligado(q.rede));
                    if (p) { juntar(pc, p.rede, gndPeca, a.chip ? a.faixa[1] : nome === a.entrada ? vMaxFontes : (P.PLACAS[el.props.placa] || {}).vdd || 5, `${nome} de ${pc.ref}`, 'mcu:' + nome); break; }
                }
                return;
            }
            if (t === 'caixa') {
                const reg = RE_REGULADOR.test(String(el.props.modelo || '')) || RE_REGULADOR.test(String(pc.peg.valor || ''));
                pads.forEach((p) => {
                    const nm = nomePino(p);
                    if (RE_GND.test(nm) || !p.rede) return;
                    // V+ e V− (fonte simétrica) vão cada um para o terra
                    if (!reg && RE_VNEG.test(nm)) { juntar(pc, p.rede, gndPeca, -vMaxFontes, `CI ${pc.ref} (${nm})`, 'ci:' + nm); return; }
                    if (reg ? /^(IN|VIN|OUT|VOUT|VO|VI)$/i.test(nm) : RE_VCC.test(nm)) juntar(pc, p.rede, gndPeca, vMaxFontes, `${reg ? 'regulador' : 'CI'} ${pc.ref} (${nm})`, 'ci:' + nm);
                });
            }
        });
        if (!pontos.length) return;
        let n = 0;
        const usados = new Set(pecas.map((pc) => pc.ref));
        const novoRef = () => { let r; do { r = 'CD' + (++n); } while (usados.has(r)); usados.add(r); return r; };
        pontos.forEach((q) => {
            [['eletrolitico', '10u', 'e'], ['capacitor', '10n', 'c']].forEach(([tipo, valor, k]) => {
                const ref = novoRef(), el = { id: ref, tipo, props: { C: valor }, perf: null };
                const peg = pegada(el);
                const pos = q.v >= 0 ? q.rede : q.gnd, neg = q.v >= 0 ? q.gnd : q.rede; // eletrolítico: + no lado mais alto
                peg.pads[0].rede = pos; peg.pads[1].rede = neg;
                if (tipo === 'capacitor') peg.enc = 'cerâmico 5 mm (MLCC/disco)';
                const chave = q.chave + ':' + k, guard = q.dono.el.perfDesac && q.dono.el.perfDesac[chave];
                const pc = { el, peg, ref, x: null, y: null, rot: 0, extra: { dono: q.dono.el, chave, v: Math.abs(q.v), onde: q.onde } };
                if (guard && !opcoes.auto) { pc.x = guard.x; pc.y = guard.y; pc.rot = guard.rot || 0; }
                pecas.push(pc);
            });
        });
        avisos.push(`Desacoplamento: ${pontos.length} par(es) de 10 µF eletrolítico + 10 nF cerâmico (${pontos.map((q) => q.onde).join('; ')}). Ficam o mais perto possível do pino; não estão no esquema.`);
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
            if (!r.pinos[el.id]) return;
            if (el.tipo === 'arduino') { // bloco do .hex: pinos D0…A5, VCC, GND (não é a ordem física da placa Uno)
                const k = C.DEFS.arduino.nomesPinosDe(el).indexOf('GND');
                if (k >= 0) juntar(r.pinos[el.id][k], 0);
                return;
            }
            const pl = MCU().placaDe(el);
            if (!pl) return;
            P.pinosFisicos(pl).forEach((q, i) => { if (P.tipoPino(q.rotulo, pl) === 'gnd') juntar(r.pinos[el.id][i], 0); });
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
        const tam = opcoes.tamanho === 'pers' ? personalizada(opcoes.pers) : TAMANHOS[opcoes.tamanho] || TAMANHOS['10x10'];
        const N = opcoes.furos || tam.N, M = opcoes.furos || tam.M;
        const tiras = opcoes.tipo === 'tiras';
        const { r, rede } = redes(els, lib);
        const pecas = [], avisos = [], semPegada = [];
        // rótulos de nó pelo nome (para ligar V+/V− do amp-op a "3V3", "GND"...)
        const porNome = {};
        els.forEach((el) => { if (el.tipo === 'rotuloNo' && r.pinos[el.id] && el.props.nome) porNome[String(el.props.nome).trim().toUpperCase()] = rede(r.pinos[el.id][0]); });
        const ctxDim = opcoes.esforcos ? { esforcos: opcoes.esforcos, fs: opcoes.fs || 1.25 } : null;
        els.forEach((el) => {
            const peg = pegada(el, lib, ctxDim);
            if (!peg) { if (!['fio', 'terra', 'rotuloNo', 'texto', 'voltimetro', 'amperimetro', 'externo', 'subcircuito', 'porta'].includes(el.tipo)) semPegada.push(el.id); return; }
            const nos = r.pinos[el.id] || [];
            peg.pads.forEach((p) => { p.rede = typeof p.pino === 'number' ? rede(nos[p.pino]) : p.pino === 'GND' ? 'GND' : null; if (typeof p.pino === 'string' && p.pino !== 'GND') p.livre = p.pino; });
            // amp-op com a alimentação dita nas propriedades: V+ e V− vão às redes desses rótulos
            if (el.tipo === 'ampop' && String(el.props.alimPlaca || '').trim()) {
                const [vp, vn] = String(el.props.alimPlaca).split(',').map((x) => x.trim().toUpperCase());
                const alvo = (n) => (n === 'GND' || n === '0' ? 'GND' : porNome[n] || null);
                let ok = 0;
                peg.pads.forEach((p) => { const n = p.livre === 'V+' ? vp : p.livre === 'V-' ? vn : null; const rr = n && alvo(n); if (rr) { p.rede = rr; delete p.livre; ok++; } });
                if (ok === 2) peg.nota = null;
                else peg.nota = `alimentação "${el.props.alimPlaca}": não achei ${[vp, vn].filter((n) => !alvo(n)).join(' e ')} entre os rótulos do circuito`;
            }
            pecas.push({ el, peg, ref: el.id, x: null, y: null, rot: 0 });
            if (peg.nota) avisos.push(`${el.id}: ${peg.nota}`);
        });
        if (semPegada.length) avisos.push('Sem pegada na placa (ficam fora): ' + semPegada.join(', '));

        // fontes contínuas com a mesma tensão e o mesmo negativo são a mesma alimentação na placa: um borne só
        // (os + delas viram a mesma ligação; os outros bornes saem da placa e aparecem na lista como "junto com …")
        const renomear = {};
        const nomeR = (r) => { while (renomear[r]) r = renomear[r]; return r; };
        const fontes = pecas.filter((pc) => (pc.el.tipo === 'fonteV' || pc.el.tipo === 'trilho') && pc.el.props.forma === 'dc' && pc.peg.pads.length >= 2 && pc.peg.pads[0].rede && pc.peg.pads[1].rede);
        const grupos = new Map();
        fontes.forEach((pc) => {
            const V = S.valor(pc.el.props.V), mais = pc.peg.pads[0].rede, menos = pc.peg.pads[1].rede;
            const k = (mais === 'GND' ? `-${V}` : `${V}`) + '|' + (mais === 'GND' ? mais : menos);
            if (!grupos.has(k)) { grupos.set(k, pc); return; }
            const pr = grupos.get(k), mPr = pr.peg.pads[0].rede === 'GND' ? pr.peg.pads[1].rede : pr.peg.pads[0].rede, mEu = mais === 'GND' ? menos : mais;
            if (nomeR(mEu) !== nomeR(mPr)) renomear[nomeR(mEu)] = nomeR(mPr);
            pc.fora = true; pc.unido = pr.ref;
        });
        if (Object.keys(renomear).length || fontes.some((pc) => pc.unido)) {
            pecas.forEach((pc) => pc.peg.pads.forEach((p) => { if (p.rede) p.rede = nomeR(p.rede); }));
            const unidos = fontes.filter((pc) => pc.unido);
            if (unidos.length) avisos.push('Mesma tensão, um borne só: ' + unidos.map((pc) => `${pc.ref} junto com ${pc.unido}`).join(', ') + '.');
        }

        // caixas "fora da placa": o que está dentro sai da placa; as ligações que cruzam a borda viram um borne
        foraDaPlaca(els, lib, r, rede, pecas, avisos);

        // capacitores de desacoplamento (só na placa): par 10 µF eletrolítico + 10 nF cerâmico em cada alimentação
        if (opcoes.desacoplar !== false) desacoplar(pecas, els, opcoes, avisos);

        // alimentação pelos barramentos: as fontes contínuas (até 2) vão num borne no canto; cada faixa fica com uma rede
        const faixas = {}, rotFaixa = {}; // lado → rede; lado → texto (ex.: +5V, GND)
        const usaBarr = opcoes.barramentos !== false && !!tam.barramentos && !tiras;
        if (usaBarr) {
            // só bornes de 2 vias com passo de 5,08 mm (é o que cabe nos 2 furos do canto). O usuário pode pôr qualquer borne assim
            // num canto (el.perf.canto); as fontes contínuas sem posição guardada vão sozinhas para os cantos que sobrarem.
            const cabeNoCanto = (pc) => !pc.unido && pc.peg.borne && pc.peg.vias === 2 && pc.peg.k === 2 && pc.peg.pads.every((p) => p.rede) && pc.peg.pads[0].rede !== pc.peg.pads[1].rede;
            const pedidos = opcoes.auto ? [] : pecas.filter((pc) => pc.el.perf && pc.el.perf.canto && CANTOS[pc.el.perf.canto] && cabeNoCanto(pc));
            const dc = pecas.filter((pc) => !pedidos.includes(pc) && (pc.el.tipo === 'fonteV' || pc.el.tipo === 'trilho') && pc.el.props.forma === 'dc' && cabeNoCanto(pc) && (opcoes.auto || !pc.el.perf || (pc.el.perf.x === undefined && !pc.el.perf.semCanto && !pc.el.perf.guardada)));
            dc.sort((a, b) => (b.peg.pads.some((p) => p.rede === 'GND') - a.peg.pads.some((p) => p.rede === 'GND')) || Math.abs(S.valor(b.el.props.V)) - Math.abs(S.valor(a.el.props.V)));
            const usados = new Set(), filas = [];
            pedidos.forEach((pc) => { if (!usados.has(pc.el.perf.canto)) { usados.add(pc.el.perf.canto); filas.push([pc.el.perf.canto, pc]); } });
            const livres = ['se', 'id', 'sd', 'ie'].filter((c) => !usados.has(c));
            dc.slice(0, Math.max(0, 2 - filas.length)).forEach((pc, i) => { if (livres[i]) filas.push([livres[i], pc]); });
            filas.forEach(([canto, pc]) => {
                const [fMais, fMenos] = CANTOS[canto].faixas;
                let [pm, pn] = pc.peg.pads; // + e −
                // o terra vai para a faixa da esquerda/de baixo (as duas se encontram no canto inferior esquerdo)
                if (pm.rede === 'GND') [pm, pn] = [pn, pm];
                // as duas faixas do canto são de outros cantos também: só encaixa se elas estiverem livres ou já com a mesma rede
                const livre = (f, r) => !faixas[f] || faixas[f] === r;
                if (!(livre(fMais, pm.rede) && livre(fMenos, pn.rede))) {
                    if (livre(fMais, pn.rede) && livre(fMenos, pm.rede)) [pm, pn] = [pn, pm];
                    else { avisos.push(`${pc.ref}: as faixas do ${CANTOS[canto].nome} já são de outra alimentação; o borne ficou na matriz.`); return; }
                }
                const [x, y] = CANTOS[canto].pos(N, M);
                pm.dx = 0; pm.dy = 0; pn.dx = 0; pn.dy = 2;
                pc.peg.pads = [pm, pn];
                pc.peg.corpo = { t: 'rect', x0: -0.9, y0: -0.7, x1: 0.9, y1: 2.7 };
                pc.peg.enc = 'borne 2 vias 5,08 mm (' + CANTOS[canto].nome + ')';
                pc.peg.noCanto = true;
                pc.x = x; pc.y = y; pc.rot = 0; pc.canto = canto;
                faixas[fMais] = pm.rede; faixas[fMenos] = pn.rede;
                // texto da faixa: tensão do terminal em relação ao outro terminal do borne (com sinal)
                const V = S.valor(pc.el.props.V) || 0, mais = pc.peg.pads.find((q) => q.rotulo === '+') || pc.peg.pads[0];
                const txt = (q) => { if (q.rede === 'GND') return 'GND'; if (pc.el.tipo === 'borne') return `${pc.ref}.${q.rotulo}`; const v = q === mais ? V : -V; return (v < 0 ? '−' : '+') + S.formatar(Math.abs(v), 'V').replace(' ', ''); };
                rotFaixa[fMais] = txt(pm); rotFaixa[fMenos] = txt(pn);
            });
        }
        // peças guardadas fora da placa (na bandeja, para pôr à mão): não entram no posicionamento nem no roteamento
        if (!opcoes.auto) pecas.forEach((pc) => { const s = pc.el.perf; if (!pc.extra && !pc.canto && s && s.guardada) { pc.fora = true; pc.guardada = true; pc.x = null; pc.y = null; } });
        // posições guardadas (um borne arrastado para o barramento lateral fica lá)
        pecas.forEach((pc) => { const s = pc.el.perf; if (!pc.extra && s && s.x !== undefined && !opcoes.auto && !pc.canto) { pc.x = s.x; pc.y = s.y; pc.rot = s.rot || 0; } });
        // peças na face de baixo (lado da solda): pegada espelhada, desenho em azul
        if (!opcoes.auto) pecas.forEach((pc) => {
            const s = pc.extra ? (pc.extra.dono.perfDesac || {})[pc.extra.chave] : pc.el.perf;
            if (s && s.face === 'baixo' && !pc.canto) virarPeg(pc);
        });
        posicionar(pecas, N, M, avisos, tiras);
        if (usaBarr) {
            pecas.forEach((pc) => {
                if (pc.canto || pc.x === null || pc.fora || !pc.peg.borne) return;
                pc.peg.pads.forEach((p) => {
                    const [dx, dy] = girarPad(p.dx, p.dy, pc.rot), l = ladoFaixa(pc.x + dx, pc.y + dy, N, M);
                    if (!l || !p.rede) return;
                    if (!faixas[l]) { faixas[l] = p.rede; rotFaixa[l] = p.rede === 'GND' ? 'GND' : (p.rotulo || '') + ' ' + (pc.peg.valor || ''); }
                    else if (faixas[l] !== p.rede) avisos.push(`${pc.ref}: o pino ${p.rotulo || p.num} está no barramento ${l === 'esq' ? 'da esquerda' : l === 'dir' ? 'da direita' : l === 'cima' ? 'de cima' : 'de baixo'}, que já é de outra rede`);
                });
            });
        }
        // se sobrou jumper, tenta de novo roteando primeiro as redes que falharam (até 4 vezes) e fica com o melhor resultado
        let lig;
        if (tiras) lig = rotearTiras(pecas, N, M);
        else if (opcoes.livre) { // roteamento livre: só as trilhas desenhadas à mão; o que falta aparece em linhas amarelas
            lig = rotear(pecas, N, M, [], faixas, opcoes.manuais, avisos, true);
            avisos.push(lig.ratsnest.length ? `Roteamento livre: ${lig.ratsnest.length} ligação(ões) por fazer (linhas amarelas). Clique num pino ou trilha e vá clicando até a próxima ilha.` : 'Roteamento livre: todas as ligações feitas.');
        } else {
            // se sobrou jumper: novas tentativas, primeiro priorizando as redes que falharam, depois em ordens sorteadas
            // (sorteio com semente fixa: o mesmo circuito dá sempre a mesma placa); fica a de menos jumpers e menos fio
            const custo = (l) => l.jumpers.length * 1000 + l.trilhas.filter((t) => t.camada === 'top').length * 120 + l.trilhas.reduce((a, t) => a + comprimento(t.pontos), 0);
            lig = rotear(pecas, N, M, [], faixas, opcoes.manuais, avisos);
            let prio = [], sem = 12345;
            const acaso = () => { sem = (sem * 1103515245 + 12345) % 2147483648; return sem / 2147483648; };
            for (let k = 0; k < 24 && (lig.jumpers.length || lig.trilhas.some((t) => t.camada === 'top')); k++) {
                if (k < 4) prio = [...new Set(lig.jumpers.map((j) => j.rede).concat(lig.trilhas.filter((t) => t.camada === 'top').map((t) => t.rede), prio))];
                else { prio = [...new Set(pecas.flatMap((pc) => pc.peg.pads.map((p) => p.rede)).filter(Boolean))]; for (let i = prio.length - 1; i > 0; i--) { const j = Math.floor(acaso() * (i + 1)); [prio[i], prio[j]] = [prio[j], prio[i]]; } }
                const outra = rotear(pecas, N, M, prio, faixas, opcoes.manuais, null);
                if (custo(outra) < custo(lig)) lig = outra;
            }
        }
        if (!tiras && opcoes.chanfro !== false) chanfrar(pecas, lig.trilhas, N, M);
        const nTop = lig.trilhas.filter((t) => t.camada === 'top').length;
        if (nTop) avisos.push(`${nTop} ligação(ões) sem caminho embaixo com folga: viram fio por cima, do lado dos componentes (laranja).`);
        if (tiras) avisos.push(`Stripboard: ${lig.cortes.length} corte(s) nas tiras (X vermelho) e ${lig.jumpers.length} fio(s) entre tiras (linha azul, do lado dos componentes).`);
        else if (lig.jumpers.length) avisos.push(`${lig.jumpers.length} ligação(ões) sem caminho na grade: ficam como jumper por cima (tracejado vermelho)`);
        // faixas com a mesma rede (ex.: terra à esquerda e embaixo) ligadas por um jumper no canto em que se encontram
        const ladosRede = {};
        Object.entries(faixas).forEach(([l, r]) => (ladosRede[r] = ladosRede[r] || []).push(l));
        const B = barramentos(N, M), pontes = [];
        Object.entries(ladosRede).forEach(([r, ls]) => {
            for (let i = 1; i < ls.length; i++) {
                const a = B[ls[0]].furos, b = B[ls[i]].furos;
                let melhor = null;
                a.forEach((p) => b.forEach((q) => { const d = Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); if (!melhor || d < melhor.d) melhor = { d, de: p, para: q }; }));
                pontes.push({ rede: r, de: melhor.de, para: melhor.para, faixas: true });
            }
        });
        if (pontes.length) avisos.push('Faixas do barramento com a mesma rede: ligue-as com um fio no canto (tracejado azul).');
        const nomesRede = {};
        els.forEach((el) => { if (el.tipo === 'rotuloNo' && r.pinos[el.id] && el.props.nome) { const k = rede(r.pinos[el.id][0]); if (k !== 'GND') nomesRede[k] = String(el.props.nome).trim(); } });
        if (!tiras) {
            const pt = pecasSobreTrilhas({ trilhas: lig.trilhas, pecas });
            if (pt.size) avisos.push(`${pt.size} peça(s) com trilha passando por baixo (${[...pt].map((p) => p.ref).slice(0, 6).join(', ')}${pt.size > 6 ? '…' : ''}): a trilha fica embaixo, no lado da solda (a peça aparece por cima, com o corpo meio transparente).`);
        }
        const naoCouberam = pecas.filter((pc) => pc.fora && pc.x === null && !pc.unido && !pc.guardada).map((pc) => pc.ref);
        // área que as peças ocupam (furos): para sugerir uma placa maior quando alguma não cabe
        const areaPecas = pecas.reduce((s2, pc) => { try { const e = extensao(pc.peg, 0); return s2 + (e.x1 - e.x0 + 1) * (e.y1 - e.y0 + 1); } catch (e) { return s2; } }, 0);
        const placa = { N, M, W: tam.w, H: tam.h, nome: tam.nome, tamanho: tam.id, tipo: tiras ? 'tiras' : 'ilhas', pecas, naoCouberam, areaPecas, trilhas: lig.trilhas, jumpers: lig.jumpers, cortes: lig.cortes || [],
            avisos, redes: lig.redes, faixas, barras: lig.barras || [], pontes, barramentos: usaBarr, rotFaixa, nomesRede, ratsnest: lig.ratsnest || [], livre: !!opcoes.livre && !tiras };
        // verificação da placa (sempre): curtos e ligações abertas; o resultado vai no topo dos avisos
        const vf = placa.verificacao = verificar(placa);
        avisos.unshift(vf.curtos.length || vf.abertas.length
            ? `⚠ Verificação da placa: ${vf.curtos.length ? `${vf.curtos.length} curto(s) — ${vf.curtos.slice(0, 4).join('; ')}${vf.curtos.length > 4 ? '…' : ''}` : 'sem curtos'}${vf.abertas.length ? `; ${vf.abertas.length} ligação(ões) aberta(s) — ${vf.abertas.slice(0, 6).join(', ')}${vf.abertas.length > 6 ? '…' : ''}` : ''}.`
            : '✔ Verificação da placa: sem curtos e com todas as ligações do esquema feitas.');
        return placa;
    }

    /**
     * Verificação elétrica da placa montada (DRC simples):
     *  - curto: furo com duas ligações diferentes (pinos, trilha de baixo, ponta de fio por cima) ou, no stripboard, pinos de
     *    ligações diferentes na mesma tira sem corte entre eles;
     *  - aberta: ligação do esquema cujos pinos não ficaram todos ligados (trilhas, fios por cima, jumpers, faixas do barramento).
     */
    function verificar(placa) {
        const curtos = [], abertas = [], N = placa.N, M = placa.M || N, k = (x, y) => x + ',' + y;
        const pads = [];
        placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot); pads.push({ x: pc.x + dx, y: pc.y + dy, rede: p.rede || '#' + pc.ref + '.' + (p.num || p.rotulo), nome: pc.ref + '.' + (p.rotulo || p.num || '') }); }); });
        // curtos por furo
        const em = new Map(), por = (x, y, rede, quem) => { const c = k(x, y); if (!em.has(c)) em.set(c, new Map()); if (!em.get(c).has(rede)) em.get(c).set(rede, quem); };
        pads.forEach((p) => por(p.x, p.y, p.rede, p.nome));
        const furosDoFio = (t) => (t.camada === 'top' ? (t.manual && !t.caminho ? t.pontos : [t.pontos[0], t.pontos[t.pontos.length - 1]]) : celulas(t.pontos));
        placa.trilhas.forEach((t) => furosDoFio(t).forEach(([x, y]) => por(x, y, t.rede, t.camada === 'top' ? 'fio por cima ' + t.rede : 'trilha ' + t.rede)));
        em.forEach((m, c) => { if (m.size > 1) curtos.push(`furo (${c.split(',').map((v) => +v + 1).join(', ')}): ${[...m.values()].join(' × ')}`); });
        if (placa.tipo === 'tiras') { // mesma tira sem corte
            for (let y = 0; y < M; y++) {
                const cs = placa.cortes.filter((c) => c.y === y), lin = pads.filter((p) => p.y === y).sort((a, b) => a.x - b.x);
                for (let i = 1; i < lin.length; i++) {
                    const a = lin[i - 1], b = lin[i];
                    if (a.rede !== b.rede && !cs.some((c) => (c.entre ? c.x >= a.x && c.x < b.x : c.x > a.x && c.x < b.x))) curtos.push(`tira ${y + 1}: ${a.nome} × ${b.nome}`);
                }
            }
            return { curtos, abertas };
        }
        // abertas: une furos ligados e confere cada rede
        const pai = new Map(), raiz = (a) => { while (pai.has(a) && pai.get(a) !== a) a = pai.get(a); return a; }, une = (a, b) => { a = raiz(a); b = raiz(b); if (a !== b) pai.set(a, b); };
        placa.trilhas.forEach((t) => { const fs = t.camada === 'top' ? t.pontos : celulas(t.pontos); for (let i = 1; i < fs.length; i++) une(k(...fs[i - 1]), k(...fs[i])); });
        (placa.jumpers || []).forEach((j) => { if (j.de && j.para) une(k(...j.de), k(...j.para)); });
        (placa.barras || []).forEach((b) => une(k(...b.furo), 'faixa:' + b.lado));
        Object.entries(placa.faixas || {}).forEach(([l, r]) => { if (r) une('faixa:' + l, 'rede-faixa:' + r); }); // faixas da mesma rede (ponte no canto)
        // pino fora da matriz (borne no canto/lado, em cima da faixa do barramento) é soldado na faixa da sua rede
        pads.forEach((p) => { if (p.x < 0 || p.y < 0 || p.x >= N || p.y >= M) Object.entries(placa.faixas || {}).forEach(([l, r]) => { if (r === p.rede) une(k(p.x, p.y), 'faixa:' + l); }); });
        const porRede = {};
        pads.forEach((p) => { if (!String(p.rede).startsWith('#')) (porRede[p.rede] = porRede[p.rede] || []).push(p); });
        Object.entries(porRede).forEach(([rede, ps]) => {
            if (ps.length < 2) return;
            const grupos = new Set(ps.map((p) => raiz(k(p.x, p.y))));
            if (grupos.size > 1) abertas.push(`${(placa.nomesRede || {})[rede] || rede} (${grupos.size} partes)`);
        });
        return { curtos, abertas };
    }

    function ocupacao(pecas, N, exceto, M = N) {
        const occ = Array.from({ length: N }, () => new Array(M).fill(null));
        pecas.forEach((pc) => {
            if (pc === exceto || pc.x === null) return;
            const e = extensao(pc.peg, pc.rot);
            for (let x = pc.x + e.x0 - 1; x <= pc.x + e.x1 + 1; x++) for (let y = pc.y + e.y0 - 1; y <= pc.y + e.y1 + 1; y++) if (x >= 0 && y >= 0 && x < N && y < M) occ[x][y] = pc;
        });
        return occ;
    }
    /**
     * Ocupação justa (para arrastar à mão): cada furo guarda o pino que está nele e os corpos que o cobrem
     * (corpo real + 0,35 furo). Dois resistores de 1/4 W cabem em fileiras vizinhas (2,54 mm), como na prática.
     */
    const FOLGA_CORPO = 0.35;
    function furosDoCorpo(peg, rot) {
        const c = peg.corpo, out = [];
        if (c.t === 'rect') {
            const a = girarPad(c.x0, c.y0, rot), b = girarPad(c.x1, c.y1, rot);
            const x0 = Math.min(a[0], b[0]) - FOLGA_CORPO, x1 = Math.max(a[0], b[0]) + FOLGA_CORPO, y0 = Math.min(a[1], b[1]) - FOLGA_CORPO, y1 = Math.max(a[1], b[1]) + FOLGA_CORPO;
            for (let x = Math.ceil(x0); x <= Math.floor(x1); x++) for (let y = Math.ceil(y0); y <= Math.floor(y1); y++) out.push([x, y]);
        } else {
            const [cx, cy] = girarPad(c.cx, c.cy, rot), R = c.r + FOLGA_CORPO;
            for (let x = Math.ceil(cx - R); x <= Math.floor(cx + R); x++) for (let y = Math.ceil(cy - R); y <= Math.floor(cy + R); y++) if (Math.hypot(x - cx, y - cy) <= R) out.push([x, y]);
        }
        return out;
    }
    function ocupacaoJusta(pecas, N, exceto, M = N) {
        const pad = new Map(), corpo = new Map(), corpoCima = new Set(), corpoBaixo = new Set(), k = (x, y) => x + ',' + y;
        pecas.forEach((pc) => {
            if (pc === exceto || pc.x === null || pc.fora) return;
            pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot); pad.set(k(pc.x + dx, pc.y + dy), pc); });
            if (!pc.peg.corpo.modulo) furosDoCorpo(pc.peg, pc.rot).forEach(([dx, dy]) => { const q = k(pc.x + dx, pc.y + dy); corpo.set(q, pc); if (pc.face === 'baixo') corpoBaixo.add(q); else corpoCima.add(q); });
            else { // módulo: só a área entre as barras de pinos é corpo (o módulo fica em cima de barras fêmea)
                const e = extensao(pc.peg, pc.rot);
                for (let x = pc.x + e.x0; x <= pc.x + e.x1; x++) for (let y = pc.y + e.y0; y <= pc.y + e.y1; y++) { corpo.set(k(x, y), pc); corpoCima.add(k(x, y)); }
            }
        });
        return { justa: true, pad, corpo, corpoCima, corpoBaixo, N, M, k };
    }
    function cabeJusto(pc, x, y, rot, occ) {
        const { pad, corpo, N, M, k } = occ;
        for (const p of pc.peg.pads) {
            const [dx, dy] = girarPad(p.dx, p.dy, rot), px = x + dx, py = y + dy;
            if (px < 0 || py < 0 || px >= N || py >= M) return false;
            if (pad.has(k(px, py)) || corpo.has(k(px, py))) return false;
        }
        const meus = pc.peg.corpo.modulo ? (() => { const e = extensao(pc.peg, rot), o = []; for (let i = e.x0; i <= e.x1; i++) for (let j = e.y0; j <= e.y1; j++) o.push([i, j]); return o; })() : furosDoCorpo(pc.peg, rot);
        // corpo só bate em pino (de qualquer face: o terminal atravessa) ou em corpo da mesma face
        const mesmaFace = pc.face === 'baixo' ? occ.corpoBaixo : occ.corpoCima;
        for (const [dx, dy] of meus) {
            const q = k(x + dx, y + dy);
            if (pad.has(q) || (mesmaFace ? mesmaFace.has(q) : corpo.has(q))) return false;
        }
        return true;
    }
    /**
     * Peça na face de baixo: um componente de furo montado do outro lado da placa tem a pegada espelhada
     * (a ordem dos pinos fica ao contrário, vista de cima). Espelha os pinos e o corpo no eixo x local.
     */
    function virarPeg(pc) {
        const peg = pc.peg, c = peg.corpo;
        peg.pads.forEach((p) => { p.dx = -p.dx; if (p.mm) p.mm = [-p.mm[0], p.mm[1]]; });
        (peg.furosExtra || []).forEach((f) => { f.dx = -f.dx; });
        if (c && c.t === 'rect') { const a = -c.x1, b = -c.x0; c.x0 = a; c.x1 = b; } else if (c) c.cx = -c.cx;
        pc.face = pc.face === 'baixo' ? undefined : 'baixo';
        return pc;
    }
    /**
     * Pivô do giro na placa: o meio da caixa dos pinos, ajustado para que as duas coordenadas tenham a mesma fração
     * (as duas inteiras ou as duas ".5"). Girar 90° em volta de um ponto assim leva furo em furo, sem arredondar: uma peça de
     * 2 pinos vizinhos (capacitor, LED) passa pelas 4 posições de um quadrado de 2 × 2 furos, como a chave S1.
     */
    function pivoGiro(peg, x, y, rot) {
        const ps = peg.pads.map((p) => girarPad(p.dx, p.dy, rot)), xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
        let px = x + (Math.min(...xs) + Math.max(...xs)) / 2, py = y + (Math.min(...ys) + Math.max(...ys)) / 2;
        const fx = Math.abs(px % 1), fy = Math.abs(py % 1);
        if (fx > 0.25 && fy < 0.25) py += 0.5; else if (fy > 0.25 && fx < 0.25) px += 0.5;
        return [px, py];
    }
    /** Nova posição do pino de referência depois de girar 90° (mesmo sentido do girarPad) em volta do pivô. */
    function girarEmVolta(x, y, [px, py]) { const [a, b] = girarPad(x - px, y - py, 1); return [Math.round(px + a), Math.round(py + b)]; }
    /** Centro da peça (em furos, relativo ao pino de referência) já girada: meio da caixa de pinos + corpo. */
    function centroPeca(peg, rot) {
        const pts = peg.pads.map((p) => girarPad(p.dx, p.dy, rot)), c = peg.corpo;
        if (c && c.t === 'rect') [[c.x0, c.y0], [c.x1, c.y1]].forEach(([a, b]) => pts.push(girarPad(a, b, rot)));
        else if (c) { const [x, y] = girarPad(c.cx, c.cy, rot); pts.push([x - c.r, y - c.r], [x + c.r, y + c.r]); }
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }
    /** Lado do barramento em que cai um furo fora da matriz (−2 ou N+1/M+1 na linha da faixa), ou null. */
    function ladoFaixa(x, y, N, M) {
        if (y === -2 && x >= -2 && x <= N + 1) return 'cima';
        if (y === M + 1 && x >= -2 && x <= N + 1) return 'baixo';
        if (x === -2 && y >= 0 && y <= M - 1) return 'esq';
        if (x === N + 1 && y >= 0 && y <= M - 1) return 'dir';
        return null;
    }
    function cabe(pc, x, y, rot, N, occ, M = N, barr = false) {
        const e = extensao(pc.peg, rot);
        if (barr && pc.peg.borne && (x + e.x0 < 0 || y + e.y0 < 0 || x + e.x1 >= N || y + e.y1 >= M)) {
            // borne sobre o barramento lateral: cada pino fica num furo livre da matriz ou na linha de uma faixa (furo feito na faixa)
            let naFaixa = 0;
            for (const p of pc.peg.pads) {
                const [dx, dy] = girarPad(p.dx, p.dy, rot), px = x + dx, py = y + dy;
                if (px >= 0 && py >= 0 && px < N && py < M) { if (occ.justa ? occ.pad.has(occ.k(px, py)) || occ.corpo.has(occ.k(px, py)) : occ[px][py]) return false; continue; }
                if (!ladoFaixa(px, py, N, M)) return false;
                naFaixa++;
            }
            return naFaixa > 0 && x + e.x0 >= -3 && y + e.y0 >= -3 && x + e.x1 <= N + 2 && y + e.y1 <= M + 2;
        }
        if (occ && occ.justa) return cabeJusto(pc, x, y, rot, occ);
        if (x + e.x0 < 0 || y + e.y0 < 0 || x + e.x1 >= N || y + e.y1 >= M) return false;
        for (let i = x + e.x0; i <= x + e.x1; i++) for (let j = y + e.y0; j <= y + e.y1; j++) if (occ[i][j]) return false;
        return true;
    }
    /** Posições automáticas: peças grandes primeiro; cada uma vai para o lugar livre mais perto dos pinos já postos da mesma rede. */
    function posicionar(pecas, N, M, avisos, tiras) {
        const area = (pc) => { const e = extensao(pc.peg, 0); return (e.x1 - e.x0 + 1) * (e.y1 - e.y0 + 1); };
        const pend = pecas.filter((pc) => pc.x === null && !pc.unido && !pc.guardada).sort((a, b) => area(b) - area(a));
        const fixas = pecas.filter((pc) => pc.x !== null);
        const postos = fixas.slice();
        pend.forEach((pc, idx) => {
            const occ = ocupacao(postos, N, null, M);
            const alvos = [];
            postos.forEach((q) => q.peg.pads.forEach((p) => { if (p.rede && pc.peg.pads.some((m) => m.rede === p.rede)) { const [dx, dy] = girarPad(p.dx, p.dy, q.rot); alvos.push([q.x + dx, q.y + dy, p.rede]); } }));
            let melhor = null;
            for (const rot of [0, 1, 2, 3]) {
                for (let x = 0; x < N; x++) for (let y = 0; y < M; y++) {
                    if (!cabe(pc, x, y, rot, N, occ, M)) continue;
                    let custo = 0;
                    pc.peg.pads.forEach((p) => {
                        const [dx, dy] = girarPad(p.dx, p.dy, rot), px = x + dx, py = y + dy;
                        const mesmos = alvos.filter((a) => a[2] === p.rede);
                        if (tiras) {
                            // stripboard: o que conta é cair na mesma tira (linha) que os pinos da mesma rede, sem dividir a tira com outra rede
                            custo += mesmos.length ? Math.min(...mesmos.map((a) => (a[1] === py ? 0 : 3) + Math.abs(a[0] - px) * 0.15)) : 0.1 * Math.abs(py - M / 2);
                            custo += 4 * alvos.filter((a) => a[1] === py && a[2] !== p.rede).length;
                        } else custo += mesmos.length ? Math.min(...mesmos.map((a) => Math.abs(a[0] - px) + Math.abs(a[1] - py))) : 0.15 * (Math.abs(px - N / 2) + Math.abs(py - M / 2));
                    });
                    if (tiras) { const ys = pc.peg.pads.map((p) => [y + girarPad(p.dx, p.dy, rot)[1], p.rede]); ys.forEach(([a, r], i) => ys.slice(i + 1).forEach(([b, r2]) => { if (a === b && r !== r2) custo += 8; })); }
                    const e = extensao(pc.peg, rot);
                    if (idx === 0 && !postos.length) custo = Math.abs(x + e.x0 - 1) + Math.abs(y + e.y0 - 2) + rot; // 1ª peça (a maior) num canto
                    if (y + e.y0 < 2) custo += 40; // a referência (R1, U1…) vai escrita acima da peça: não encostar na borda de cima
                    if (!melhor || custo < melhor.custo) melhor = { x, y, rot, custo };
                }
            }
            if (melhor) { pc.x = melhor.x; pc.y = melhor.y; pc.rot = melhor.rot; postos.push(pc); }
            else if (!pc.unido) { avisos.push(`${pc.ref} (${pc.peg.enc}) não coube na placa de ${N} × ${M} furos`); pc.fora = true; }
        });
    }

    // ------------------------------------------------------------ textos dentro das peças
    /** Corpo da peça em mm (caixa alinhada; no círculo, o quadrado inscrito) e os furos dela (mm). */
    function corpoMm(pc, X, Y) {
        const c = pc.peg.corpo, pt = (dx, dy) => { const [a, b] = girarPad(dx, dy, pc.rot); return [X(pc.x + a), Y(pc.y + b)]; };
        let r;
        if (c.t === 'rect') {
            const p0 = pt(c.x0, c.y0), p1 = pt(c.x1, c.y1);
            r = { x0: Math.min(p0[0], p1[0]), x1: Math.max(p0[0], p1[0]), y0: Math.min(p0[1], p1[1]), y1: Math.max(p0[1], p1[1]) };
        } else {
            const [cx, cy] = pt(c.cx, c.cy), h = (c.r * PASSO) / Math.SQRT2;
            r = { x0: cx - h, x1: cx + h, y0: cy - h, y1: cy + h, circ: { cx, cy, R: c.r * PASSO } };
        }
        r.furos = pc.peg.pads.map((p) => pt(p.dx, p.dy));
        r.modulo = !!c.modulo;
        return r;
    }
    const sobre = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const dentroDe = (r, B) => r.x0 >= B.x0 - 0.05 && r.x1 <= B.x1 + 0.05 && r.y0 >= B.y0 - 0.05 && r.y1 <= B.y1 + 0.05;
    const caixaTexto = (x, y, txt, fs, rot) => { const w = String(txt).length * fs * 0.7, h = fs * 0.95; return rot ? { x0: x - h / 2, x1: x + h / 2, y0: y - w / 2, y1: y + w / 2 } : { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 }; };
    const batePad = (r, B) => B.furos.some(([x, y]) => sobre(r, { x0: x - 0.75, x1: x + 0.75, y0: y - 0.75, y1: y + 0.75 }));
    /** Texto curto junto de um furo, dentro do corpo: tenta os 4 lados do furo, do mais para dentro ao mais para fora. */
    function textoJuntoDoFuro(B, x, y, txt, fs0) {
        // corpo um pouco folgado para peças cujo furo fica na borda (diodo axial: furo fora do corpo → entra no corpo)
        const ccx = (B.x0 + B.x1) / 2, ccy = (B.y0 + B.y1) / 2, BB = B.circ ? { x0: B.circ.cx - B.circ.R, x1: B.circ.cx + B.circ.R, y0: B.circ.cy - B.circ.R, y1: B.circ.cy + B.circ.R } : B;
        const fora = x < BB.x0 || x > BB.x1 || y < BB.y0 || y > BB.y1;
        for (let fs = fs0; fs >= 0.6; fs -= 0.1) {
            const d = 0.85 + fs * 0.4;
            let cand;
            if (fora) { // furo fora do corpo: o texto entra no corpo, na direção do centro
                const ux = Math.abs(ccx - x) > Math.abs(ccy - y) ? Math.sign(ccx - x) : 0, uy = ux ? 0 : Math.sign(ccy - y);
                const px = ux > 0 ? BB.x0 : ux < 0 ? BB.x1 : x, py = uy > 0 ? BB.y0 : uy < 0 ? BB.y1 : y;
                cand = [[ux ? px + ux * (fs * 0.6) : x, uy ? py + uy * (fs * 0.6) : y]];
            } else {
                // lados: primeiro os que se afastam do centro do corpo ao longo da fileira de furos, depois os perpendiculares
                const lin = B.furos.length > 1 && Math.abs(B.furos[0][1] - B.furos[B.furos.length - 1][1]) < 0.1; // fileira horizontal
                const per = lin ? [[x, y + d], [x, y - d]] : [[x + d, y], [x - d, y]];
                const ao = lin ? [[x + Math.sign(x - ccx || 1) * d, y]] : [[x, y + Math.sign(y - ccy || 1) * d]];
                cand = per.sort((a, b) => distBorda(B, b) - distBorda(B, a)).concat(ao);
            }
            for (const [tx, ty] of cand) {
                const r = caixaTexto(tx, ty, txt, fs, false);
                const area = B.circ ? { x0: B.circ.cx - B.circ.R * 0.92, x1: B.circ.cx + B.circ.R * 0.92, y0: B.circ.cy - B.circ.R * 0.92, y1: B.circ.cy + B.circ.R * 0.92 } : B;
                if (dentroDe(r, area) && !batePad(r, B)) return { x: tx, y: ty, fs, r, rot: false };
            }
        }
        return null;
    }
    function distBorda(B, [x, y]) { return Math.min(x - B.x0, B.x1 - x, y - B.y0, B.y1 - y); }
    /** Referência dentro do corpo: maior letra que cabe sem cobrir furo nem os textos dos pinos; deitada se o corpo for alto. */
    function refDentro(B, pc, internos) {
        const txt = pc.ref, max = B.modulo ? 3 : 1.7;
        // faixas livres do corpo: entre fileiras de furos (e o corpo inteiro)
        const xs = [B.x0, B.x1].concat(B.furos.map((f) => f[0]).filter((x) => x > B.x0 && x < B.x1)).sort((a, b) => a - b);
        const ys = [B.y0, B.y1].concat(B.furos.map((f) => f[1]).filter((y) => y > B.y0 && y < B.y1)).sort((a, b) => a - b);
        const faixas = [{ x0: B.x0, x1: B.x1, y0: B.y0, y1: B.y1 }];
        for (let i = 0; i + 1 < ys.length; i++) { const y0 = i ? ys[i] + 0.8 : ys[i], y1 = i + 2 < ys.length ? ys[i + 1] - 0.8 : ys[i + 1]; if (y1 - y0 > 0.5) faixas.push({ x0: B.x0, x1: B.x1, y0, y1 }); }
        for (let i = 0; i + 1 < xs.length; i++) { const x0 = i ? xs[i] + 0.8 : xs[i], x1 = i + 2 < xs.length ? xs[i + 1] - 0.8 : xs[i + 1]; if (x1 - x0 > 0.5) faixas.push({ x0, x1, y0: B.y0, y1: B.y1 }); }
        let melhor = null;
        faixas.forEach((F) => {
            const w = F.x1 - F.x0, h = F.y1 - F.y0;
            [false, true].forEach((rot) => {
                const lw = rot ? h : w, lh = rot ? w : h;
                let fs = Math.min(max, lh * 0.8, (lw - 0.3) / (txt.length * 0.7));
                for (; fs >= 0.85; fs -= 0.1) {
                    const x = (F.x0 + F.x1) / 2, y = (F.y0 + F.y1) / 2, r = caixaTexto(x, y, txt, fs, rot);
                    if (!dentroDe(r, B) || batePad(r, B) || internos.some((q) => sobre(r, q))) continue;
                    // em pé só se ficar bem maior que deitado
                    const nota = fs - (rot ? 0.15 : 0);
                    if (!melhor || nota > melhor.nota) melhor = { x, y, fs, rot, nota, r };
                    break;
                }
            });
        });
        return melhor;
    }
    /** Sinal de cada borne: +12V, −5V, GND, o nome do nó (rótulo) ou o nome do terminal. */
    function sinalBorne(placa, pc, p) {
        if (p.rede === 'GND' || p.rotulo === 'G') return 'GND';
        const nomes = placa.nomesRede || {};
        if (p.rede && nomes[p.rede]) return nomes[p.rede];
        const el = pc.el, t = el.tipo;
        if ((t === 'fonteV' || t === 'trilho') && el.props.forma === 'dc') {
            const V = S.valor(el.props.V) || 0, outro = pc.peg.pads.find((q) => q !== p && (typeof q.pino === 'number' || q.pino === 'GND'));
            if (p.rotulo === '+' || p.rotulo === '−') {
                const v = p.rotulo === '+' ? V : -V;
                if (outro && outro.rede === 'GND') return (v < 0 ? '−' : '+') + S.formatar(Math.abs(v), 'V').replace(' ', '');
                return p.rotulo;
            }
        }
        if (t === 'externo') return p.rotulo || '';
        if ((t === 'fonteV' || t === 'trilho') && p.rotulo === '+') return 'SINAL';
        if (p.livre === 'livre') return '';
        return p.rotulo || '';
    }

    // ------------------------------------------------------------ legenda / lista de materiais dimensionada
    const fmtN = (x, u) => S.formatar(x, u).replace(' ', ' ');
    /** Série E24 (valores de R, C e L): o valor comercial mais perto (em escala logarítmica). */
    const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
    function e24(x) {
        if (!(x > 0) || !isFinite(x)) return x;
        const d = Math.pow(10, Math.floor(Math.log10(x) + 1e-9)), m = x / d;
        let best = E24[0], err = Infinity;
        E24.concat([10]).forEach((v) => { const e = Math.abs(Math.log(m / v)); if (e < err) { err = e; best = v; } });
        return +(best * d).toPrecision(3);
    }
    // tabelas comerciais (o valor especificado é o primeiro da tabela ≥ calculado × fator de segurança)
    const TAB = {
        Wres: [0.125, 0.25, 0.5, 1, 2, 3, 5, 7, 10, 15, 20, 25, 50, 100],
        Wzener: [0.5, 1, 1.3, 3, 5, 10, 50],
        Vcap: [6.3, 10, 16, 25, 35, 50, 63, 100, 160, 200, 250, 350, 400, 450, 630, 1000, 2000],
        Vdiodo: [20, 30, 40, 50, 100, 200, 400, 600, 800, 1000, 1500, 2000],
        Vtr: [20, 30, 40, 45, 60, 80, 100, 150, 200, 250, 300, 400, 500, 600, 800, 1000],
        Ptr: [0.25, 0.35, 0.5, 0.625, 1, 1.5, 2, 5, 10, 25, 40, 50, 75, 100, 150],
        A: [0.01, 0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 0.8, 1, 1.5, 2, 3, 5, 8, 10, 15, 20, 30, 50]
    };
    const acima = (tab, x) => tab.find((v) => v >= x * (1 - 1e-9));
    const NOME_W = { 0.125: '1/8 W', 0.25: '1/4 W', 0.5: '1/2 W' };
    const txtW = (w) => NOME_W[w] || fmtN(w, 'W');
    const NOME_TIPO = { resistor: 'Resistor', potenciometro: 'Potenciômetro', capacitor: 'Capacitor', eletrolitico: 'Capacitor eletrolítico', indutor: 'Indutor', diodo: 'Diodo', zener: 'Zener', led: 'LED', npn: 'Transistor NPN', pnp: 'Transistor PNP', nmos: 'MOSFET N', pmos: 'MOSFET P', njfet: 'JFET N', pjfet: 'JFET P', fonteV: 'Fonte (borne)', trilho: 'Alimentação (borne)', fonteI: 'Fonte de corrente (borne)', lampada: 'Lâmpada', chave: 'Chave', chave2: 'Chave 1P2T', rele: 'Relé', ampop: 'Amp-op', caixa: 'CI / subcircuito', externo: 'Borne de saída', mcu: 'Microcontrolador', arduino: 'Arduino', borne: 'Borne', transformador: 'Transformador (borne)', sensor: 'Sensor (borne)', motorcc: 'Motor CC (borne)', solenoide: 'Solenoide (borne)', dcdc: 'Conversor CC-CC (módulo)', servo: 'Servo (conector)', passo: 'Motor de passo (conector)' };
    const VALOR_E = { resistor: ['R', 'Ω'], potenciometro: ['R', 'Ω'], capacitor: ['C', 'F'], eletrolitico: ['C', 'F'], indutor: ['L', 'H'] };
    /**
     * Medidas da simulação de uma peça: e = { vmax, vrev, imax, i2, iabs, ppico, energia, t, ciclos } (app.esforcos).
     * Devolve números (para agrupar e comparar) e textos.
     */
    function medidas(e) {
        if (!e || !(e.t > 0)) return null;
        return { v: e.vmax, vrev: e.vrev || 0, ipico: e.imax, irms: Math.sqrt((e.i2 || 0) / e.t), imed: Math.abs(e.iabs || 0) / e.t, pmed: e.energia / e.t, ppico: e.ppico, f: e.picos >= 3 && e.tn > e.t1 ? (e.picos - 1) / (e.tn - e.t1) : e.ciclos ? e.ciclos / e.t : 0 };
    }
    /**
     * Linha da lista de materiais de uma peça, já dimensionada: cada grandeza vem da simulação e a especificação é o primeiro
     * valor comercial ≥ medido × fs (fs ≥ 1,25 = pelo menos 25 % acima). R, C e L vêm com o valor E24 mais perto.
     */
    function dimensionar(pc, e, fs, esfTodos) {
        const el = pc.el, t = el.tipo, p = el.props || {};
        let mExt = null;
        if (pc.externo && esfTodos) { // borne de saída: pior caso das peças de fora
            const ms = pc.externo.dentro.map((id) => medidas(esfTodos[id])).filter(Boolean);
            if (ms.length) mExt = { v: Math.max(...ms.map((q) => q.v)), vrev: 0, ipico: Math.max(...ms.map((q) => q.ipico)), irms: Math.max(...ms.map((q) => q.irms)), imed: 0, pmed: 0, ppico: 0, f: Math.max(...ms.map((q) => q.f)) };
        }
        const m = mExt || medidas(e) || (pc.extra && !pc.externo ? { v: pc.extra.v, vrev: 0, ipico: 0, irms: 0, imed: 0, pmed: 0, ppico: 0, f: 0 } : null);
        const L = { refs: [pc.ref], tipo: (NOME_TIPO[t] || (C.DEFS[t] && C.DEFS[t].nome) || t) + (pc.extra && !pc.externo ? ' (desacoplamento)' : '') + (pc.face === 'baixo' ? ' — face de baixo' : ''), valor: String(pc.peg.valor || ''), enc: pc.peg.enc || '',
            ten: '—', cor: '—', pot: '—', freq: '—', esp: [], m };
        const pct = Math.round((fs - 1) * 100) + ' %';
        if (VALOR_E[t]) { // valor comercial E24
            const [k, u] = VALOR_E[t], x = S.valor(p[k]), c = e24(x);
            if (x > 0 && Math.abs(c / x - 1) > 0.005) L.esp.push(`valor E24: ${fmtN(c, u)} (${c > x ? '+' : ''}${((c / x - 1) * 100).toFixed(1).replace('.', ',')} %)`);
        }
        if (m) {
            L.ten = fmtN(m.v, 'V');
            if (m.ipico > 0) L.cor = `${fmtN(m.irms, 'A')} RMS · pico ${fmtN(m.ipico, 'A')}`;
            if (m.ppico > 0) L.pot = `${fmtN(m.pmed, 'W')} méd. · pico ${fmtN(m.ppico, 'W')}`;
            L.freq = m.f >= 0.5 ? fmtN(m.f, 'Hz') : 'CC';
        }
        const W = (x, tab = TAB.Wres) => { const w = acima(tab, Math.max(x * fs, 1e-6)); return w ? txtW(w) : `≥ ${fmtN(x * fs, 'W')}`; };
        const Vt = (x, tab) => { const v = acima(tab, Math.max(x * fs, 1)); return v ? String(v).replace('.', ',') + ' V' : `≥ ${fmtN(x * fs, 'V')}`; };
        const At = (x) => { const a = acima(TAB.A, x * fs); return a ? fmtN(a, 'A') : `≥ ${fmtN(x * fs, 'A')}`; };
        if (m) switch (t) {
            case 'resistor': case 'potenciometro':
                L.esp.push(`potência ${W(m.pmed)}`); if (m.ppico > 4 * m.pmed && m.ppico * 0.25 > acima(TAB.Wres, m.pmed * fs)) L.esp.push('pulsos fortes: confira a curva de pulso'); break;
            case 'capacitor': case 'eletrolitico':
                L.esp.push(`tensão ${Vt(m.v, TAB.Vcap)}`);
                if (t === 'eletrolitico') { if (m.irms > 0) L.esp.push(`ripple ≥ ${fmtN(m.irms * fs, 'A')} RMS`); if (m.vrev > 0.5) L.esp.push(`⚠ ${fmtN(m.vrev, 'V')} reversos: use não polarizado`); }
                if (m.f > 10e3) L.esp.push('baixa ESR (cerâmico/filme)'); break;
            case 'indutor':
                L.esp.push(`saturação ≥ ${fmtN(m.ipico * fs, 'A')}`, `corrente RMS ≥ ${fmtN(m.irms * fs, 'A')}`); break;
            case 'diodo':
                L.ten = `${fmtN(m.vrev, 'V')} reversa`;
                L.esp.push(`VRRM ${Vt(m.vrev, TAB.Vdiodo)}`, `IF(AV) ${At(m.imed)}`, `IFSM ≥ ${fmtN(m.ipico * fs, 'A')}`);
                if (m.f > 50e3) L.esp.push('Schottky ou ultrarrápido'); else if (m.f > 1e3) L.esp.push('recuperação rápida (trr baixo)'); break;
            case 'zener':
                L.esp.push(`potência ${W(m.pmed, TAB.Wzener)}`); break;
            case 'led':
                L.esp.push(m.ipico * fs <= 0.02 ? `IF ≥ ${fmtN(m.ipico * fs, 'A')} (LED comum: 20 mA, ok)` : `⚠ ${fmtN(m.ipico, 'A')} + ${pct} passa de 20 mA (LED comum): aumente o resistor ou use LED de alta corrente`); break;
            case 'npn': case 'pnp': case 'nmos': case 'pmos': case 'njfet': case 'pjfet': {
                const vn = /npn|pnp/.test(t) ? 'VCEO' : 'VDS', in_ = /npn|pnp/.test(t) ? 'IC' : 'ID';
                L.esp.push(`${vn} ${Vt(m.v, TAB.Vtr)}`, `${in_} ${At(m.ipico)}`, `Pd ${W(m.pmed, TAB.Ptr)}`);
                if (m.f > 1e3) L.esp.push(`fT ≥ ${fmtN(10 * m.f * fs, 'Hz')}`); break;
            }
            case 'fonteV': case 'trilho': case 'fonteI':
                L.pot = m.ppico > 0 ? `fornece ${fmtN(m.pmed, 'W')} méd. · pico ${fmtN(m.ppico, 'W')}` : '—';
                L.esp.push(`fonte de ${At(m.ipico)}`, `borne ${At(m.irms)}`); break;
            case 'lampada': L.esp.push(`${p.Vn} V / ${p.Pn} W nominal`); break;
            case 'externo':
                L.pot = '—';
                if (m.ipico > 0) L.esp.push(`borne ${At(m.ipico)}`, `tensão ≥ ${fmtN(m.v * fs, 'V')}`);
                L.esp.push(`liga: ${pc.externo.dentro.join(', ')} (fora da placa)`); break;
            default: break;
        }
        if (t === 'externo' && !m) L.esp.push(`liga: ${pc.externo.dentro.join(', ')} (fora da placa)`);
        if (t === 'mcu' || t === 'arduino') {
            const a = MCU().alimDe ? MCU().alimDe(el) : null;
            if (a) L.ten = a.chip ? `${a.vcc}: ${P.fmtV(a.faixa[0])}–${P.fmtV(a.faixa[1])} V (máx. ${P.fmtV(a.max)} V)` : `${a.entrada}: ${P.fmtV(a.faixa[0])}–${P.fmtV(a.faixa[1])} V (máx. ${P.fmtV(a.lim[1])} V)`;
        }
        L.esp = L.esp.join(' · ');
        L.chave = [t, L.valor, L.esp].join('|');
        return L;
    }
    /**
     * Legenda / lista de materiais dimensionada, agrupando as peças iguais (mesmo tipo, valor e especificação; mostra o pior caso).
     * fs = fator de segurança (padrão e mínimo 1,25 = 25 % acima do calculado).
     */
    function legenda(placa, esf = {}, fs = 1.25) {
        fs = Math.max(1.25, +fs || 1.25);
        const grupos = new Map();
        placa.pecas.forEach((pc) => {
            const l = dimensionar(pc, esf[pc.el.id], fs, esf), g = grupos.get(l.chave);
            if (!g) { grupos.set(l.chave, l); return; }
            g.refs.push(...l.refs);
            if (l.m && (!g.m || l.m.v > g.m.v)) g.ten = l.ten;
            if (l.m && (!g.m || l.m.ipico > g.m.ipico)) g.cor = l.cor;
            if (l.m && (!g.m || l.m.pmed > g.m.pmed)) g.pot = l.pot;
            if (l.m && (!g.m || l.m.f > g.m.f)) g.freq = l.freq;
            if (l.m && !g.m) g.m = l.m;
        });
        const ordem = (r) => { const m = /^([A-Za-z]+)(\d*)/.exec(r) || []; return [m[1] || r, parseInt(m[2], 10) || 0]; };
        const cmp = (a, b) => { const x = ordem(a), y = ordem(b); return x[0] === y[0] ? x[1] - y[1] : x[0] < y[0] ? -1 : 1; };
        return [...grupos.values()].map((g) => Object.assign(g, { refs: g.refs.sort(cmp) })).sort((a, b) => cmp(a.refs[0], b.refs[0]));
    }
    /** Legenda em HTML (tabela) para a janela e a impressão. */
    function legendaHtml(placa, esf, tSim, fs = 1.25) {
        fs = Math.max(1.25, +fs || 1.25);
        const L = legenda(placa, esf, fs), e = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const algum = Object.values(esf || {}).some((x) => x.t > 0);
        return `<table class="pf-legenda"><caption>Lista de materiais dimensionada — ${algum ? `medido na simulação${tSim ? ` até t = ${e(S.formatar(tSim, 's'))}` : ''}; especificação ≥ ${Math.round((fs - 1) * 100)} % acima, em valores comerciais (R, C e L na série E24)` : 'rode a simulação para medir tensão, corrente, potência e frequência'}</caption>
<thead><tr><th>Ref.</th><th>Peça</th><th>Valor</th><th>Tensão máx.</th><th>Corrente</th><th>Potência</th><th>Frequência</th><th>Comprar (especificação)</th></tr></thead><tbody>
${L.map((g) => `<tr><td>${e(g.refs.join(', '))}</td><td>${e(g.tipo)}</td><td>${e(g.valor)}</td><td>${e(g.ten)}</td><td>${e(g.cor)}</td><td>${e(g.pot)}</td><td>${e(g.freq)}</td><td>${e(g.esp || g.enc)}</td></tr>`).join('\n')}
</tbody></table>`;
    }

    /**
     * Peças que têm trilha (de baixo ou fio por cima) passando sob o corpo, por furos que não são pinos delas:
     * a peça serve de ponte (jumper) sobre a trilha.
     */
    function pecasSobreTrilhas(placa) {
        const cel = new Map();
        (placa.trilhas || []).forEach((t) => celulas(t.pontos).forEach(([x, y]) => cel.set(x + ',' + y, t.rede)));
        const out = new Set();
        if (!cel.size) return out;
        (placa.pecas || []).forEach((pc) => {
            if (pc.x === null || pc.fora || !pc.peg || !pc.peg.corpo) return;
            const c = pc.peg.corpo, proprios = new Set(pc.peg.pads.map((p) => { const [a, b] = girarPad(p.dx, p.dy, pc.rot); return (pc.x + a) + ',' + (pc.y + b); }));
            let x0, x1, y0, y1;
            if (c.t === 'rect') {
                const cs = [[c.x0, c.y0], [c.x1, c.y1]].map(([a, b]) => girarPad(a, b, pc.rot));
                x0 = pc.x + Math.min(cs[0][0], cs[1][0]); x1 = pc.x + Math.max(cs[0][0], cs[1][0]);
                y0 = pc.y + Math.min(cs[0][1], cs[1][1]); y1 = pc.y + Math.max(cs[0][1], cs[1][1]);
            } else {
                const [a, b] = girarPad(c.cx, c.cy, pc.rot);
                x0 = pc.x + a - c.r; x1 = pc.x + a + c.r; y0 = pc.y + b - c.r; y1 = pc.y + b + c.r;
            }
            for (let x = Math.ceil(x0); x <= Math.floor(x1) && !out.has(pc); x++) {
                for (let y = Math.ceil(y0); y <= Math.floor(y1); y++) {
                    const k = x + ',' + y;
                    if (cel.has(k) && !proprios.has(k)) { out.add(pc); break; }
                }
            }
        });
        return out;
    }
    /**
     * Fio por cima (jumper desenhado): passa por cima de trilhas e peças; só os furos das pontas e curvas (onde o fio
     * atravessa a placa) precisam estar livres ou ser da mesma ligação, e não podem encostar em trilha de baixo de outra ligação.
     */
    function fioCimaValido(placa, rede, pontos) {
        const N = placa.N, M = placa.M || N, ocup = new Map();
        placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot); ocup.set((pc.x + dx) + ',' + (pc.y + dy), p.rede || '#'); }); });
        placa.trilhas.forEach((t) => { if (t.camada !== 'top') celulas(t.pontos).forEach((c) => { const k = c.join(','); if (!ocup.has(k)) ocup.set(k, t.rede); }); else t.pontos.forEach((c) => { const k = c.join(','); if (!ocup.has(k)) ocup.set(k, t.rede); }); });
        return pontos.every(([x, y]) => x >= 0 && y >= 0 && x < N && y < M && (!ocup.has(x + ',' + y) || ocup.get(x + ',' + y) === rede));
    }
    /** Células (furos) de uma polilinha de trilha. */
    function celulas(pontos) {
        // trechos em qualquer direção (reta de furo a furo, Bresenham); retos e a 45° dão os mesmos furos de antes
        const out = [];
        for (let i = 0; i < pontos.length; i++) {
            if (!i) { out.push(pontos[0]); continue; }
            let [x, y] = pontos[i - 1];
            const [x1, y1] = pontos[i], dx = Math.abs(x1 - x), dy = -Math.abs(y1 - y), sx = Math.sign(x1 - x), sy = Math.sign(y1 - y);
            let e = dx + dy;
            while (x !== x1 || y !== y1) {
                const e2 = 2 * e;
                if (e2 >= dy) { e += dy; x += sx; }
                if (e2 <= dx) { e += dx; y += sy; }
                out.push([x, y]);
            }
        }
        return out;
    }
    function rotear(pecas, N, M, prioridade = [], faixas = {}, manuais = {}, avisos = null, livre = false) {
        const barras = [];
        const dono = Array.from({ length: N }, () => new Array(M).fill(null));
        const padsPorRede = {}, ehPad = new Set();
        pecas.forEach((pc) => {
            if (pc.x === null || pc.fora) return;
            pc.peg.pads.forEach((p) => {
                const [dx, dy] = girarPad(p.dx, p.dy, pc.rot), x = pc.x + dx, y = pc.y + dy;
                if (x < 0 || y < 0 || x >= N || y >= M) return;
                ehPad.add(x + ',' + y);
                dono[x][y] = p.rede || '#' + pc.ref + p.num; // pad sem rede ainda ocupa o furo
                if (p.rede) (padsPorRede[p.rede] = padsPorRede[p.rede] || []).push([x, y]);
            });
        });
        const trilhas = [], jumpers = [];
        const trilhaEm = Array.from({ length: N }, () => new Array(M).fill(null)); // furos com trilha embaixo (rede)
        const cima = Array.from({ length: N }, () => new Array(M).fill(null)); // furos sob fio por cima (rede)
        const V4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const dentro = (x, y) => x >= 0 && y >= 0 && x < N && y < M;
        /** Furo vizinho a trilha de outra rede (encostaria nela)? */
        const encosta = (x, y, nome) => V4.some(([dx, dy]) => { const a = x + dx, b = y + dy; return dentro(a, b) && trilhaEm[a][b] !== null && trilhaEm[a][b] !== nome; });
        /** Quantos pinos de outra rede estão em volta (custo: a trilha prefere passar longe deles). */
        const pinosPerto = (x, y, nome) => V4.reduce((n, [dx, dy]) => { const a = x + dx, b = y + dy; if (!dentro(a, b)) return n; const d = dono[a][b]; return n + (d !== null && d !== nome && trilhaEm[a][b] === null ? 1 : 0); }, 0);
        /** Busca de menor custo (Dial: custos inteiros pequenos) da árvore até o pad mais barato que falta. */
        function caminhoBaixo(nome, arvore, resta) {
            const alvo = new Set(resta.map((p) => p.join(','))), dist = new Map(), ant = new Map(), baldes = [[]];
            arvore.forEach((p) => { const k = p.join(','); dist.set(k, 0); ant.set(k, null); baldes[0].push(p); });
            for (let c = 0; c < baldes.length; c++) {
                const b = baldes[c];
                if (!b) continue;
                for (let i = 0; i < b.length; i++) {
                    const [x, y] = b[i], k = x + ',' + y;
                    if (dist.get(k) !== c) continue;
                    if (alvo.has(k) && c > 0) { const cam = []; for (let q = k; q; q = ant.get(q)) cam.push(q.split(',').map(Number)); return cam.reverse(); }
                    for (const [dx, dy] of V4) {
                        const nx = x + dx, ny = y + dy, nk = nx + ',' + ny;
                        if (!dentro(nx, ny)) continue;
                        const d = dono[nx][ny];
                        if (d !== null && d !== nome) continue;
                        if (encosta(nx, ny, nome) && !alvo.has(nk)) continue; // folga entre trilhas de redes diferentes
                        const nc = c + 1 + 3 * pinosPerto(nx, ny, nome);
                        if (dist.has(nk) && dist.get(nk) <= nc) continue;
                        dist.set(nk, nc); ant.set(nk, k);
                        (baldes[nc] = baldes[nc] || []).push([nx, ny]);
                    }
                }
            }
            return null;
        }
        /** Fio por cima: passa sobre as trilhas de baixo, mas não sobre pino de outra rede nem sobre outro fio por cima. */
        function caminhoCima(nome, arvore, resta) {
            const alvo = new Set(resta.map((p) => p.join(','))), ant = new Map(), fila = [];
            arvore.forEach((p) => { ant.set(p.join(','), null); fila.push(p); });
            for (let i = 0; i < fila.length; i++) {
                const [x, y] = fila[i];
                for (const [dx, dy] of V4) {
                    const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
                    if (!dentro(nx, ny) || ant.has(k)) continue;
                    const d = dono[nx][ny], ehPino = d !== null && (trilhaEm[nx][ny] === null || ehPad.has(k)); // pino (com ou sem trilha embaixo) não deixa o fio de cima passar
                    if ((ehPino && d !== nome) || (cima[nx][ny] !== null && cima[nx][ny] !== nome)) continue;
                    ant.set(k, x + ',' + y);
                    if (alvo.has(k)) { const cam = []; for (let q = k; q; q = ant.get(q)) cam.push(q.split(',').map(Number)); return cam.reverse(); }
                    if (!ehPino) fila.push([nx, ny]);
                }
            }
            return null;
        }
        // trilhas arrastadas pelo usuário (manuais): entram primeiro, as outras redes desviam delas
        const celManual = {};
        Object.entries(manuais || {}).forEach(([rede, todas]) => {
            if (!padsPorRede[rede] || !Array.isArray(todas)) return;
            // fio por cima (jumper desenhado, lado dos componentes): só os furos das pontas e curvas contam
            const cima = todas.filter((l) => l && !Array.isArray(l) && l.camada === 'top'), linhas = todas.filter((l) => Array.isArray(l));
            cima.forEach((l) => {
                // caminho = fio por cima que veio do roteamento automático: as curvas são só o trajeto, ligam só as pontas
                const pts = l.caminho ? [l.pontos[0], l.pontos[l.pontos.length - 1]] : l.pontos;
                const ok = pts.every(([x, y]) => x >= 0 && y >= 0 && x < N && y < M && (dono[x][y] === null || dono[x][y] === rede || dono[x][y] === '~' + rede));
                if (!ok) { // no roteamento livre o fio fica, em vermelho, até a pessoa resolver (mover a peça ou apagar o fio)
                    if (livre) { trilhas.push(Object.assign({ rede, pontos: l.pontos, manual: true, camada: 'top', conflito: true }, l.caminho ? { caminho: true } : {})); if (avisos) avisos.push(`O fio por cima da rede ${rede} ficou com a ponta num furo de outra ligação (em vermelho): mova a peça ou apague o fio.`); return; }
                    if (avisos) avisos.push(`O fio por cima desenhado da rede ${rede} ficou com a ponta num furo ocupado e saiu: desenhe de novo.`); return;
                }
                pts.forEach(([x, y]) => { if (dono[x][y] === null) { dono[x][y] = rede; trilhaEm[x][y] = rede; } });
                trilhas.push(Object.assign({ rede, pontos: l.pontos, manual: true, camada: 'top' }, l.caminho ? { caminho: true } : {}));
            });
            const livreOk = (c) => c.every(([x, y]) => x >= 0 && y >= 0 && x < N && y < M && (dono[x][y] === null || dono[x][y] === rede || dono[x][y] === '~' + rede));
            if (livre) { // cada trilha desenhada vale sozinha; a que passa num pino (ou trilha) de outra ligação fica em vermelho, não some
                const csOk = [];
                linhas.forEach((l) => {
                    const c = celulas(l);
                    if (livreOk(c)) { csOk.push(...c); trilhas.push({ rede, pontos: l, manual: true, camada: 'bottom' }); return; }
                    trilhas.push({ rede, pontos: l, manual: true, camada: 'bottom', conflito: true });
                    if (avisos) avisos.push(`A trilha desenhada da rede ${rede} passa por um furo de outra ligação (em vermelho = curto): mova a peça ou corte/apague a trilha.`);
                });
                csOk.forEach(([x, y]) => { if (dono[x][y] === null) { dono[x][y] = rede; trilhaEm[x][y] = rede; } });
                celManual[rede] = csOk;
                return;
            }
            const cs = linhas.flatMap((l) => celulas(l));
            const ok = livreOk(cs);
            if (!ok) { if (avisos) avisos.push(livre ? `A trilha desenhada da rede ${rede} ficou em cima de outra peça e saiu: desenhe de novo.` : `A trilha arrastada da rede ${rede} esbarrou em outra peça e foi refeita automaticamente.`); return; }
            cs.forEach(([x, y]) => { if (dono[x][y] === null) { dono[x][y] = rede; trilhaEm[x][y] = rede; } });
            linhas.forEach((l) => trilhas.push({ rede, pontos: l, manual: true, camada: 'bottom' }));
            celManual[rede] = cs;
        });
        const ladosDe = (rede) => Object.keys(faixas).filter((l) => faixas[l] === rede);
        // trilha manual (desenhada ou arrastada) que termina na borda junto da faixa da mesma rede: leva o fio até a faixa,
        // como nas automáticas (sem isso a ponta ficava solta na borda e a rede abria)
        trilhas.forEach((t) => {
            if (!t.manual || t.camada === 'top' || t.conflito) return;
            [t.pontos[0], t.pontos[t.pontos.length - 1]].forEach(([x, y]) => {
                // só a ponta que não liga em mais nada (ia até a faixa): ponta num pino ou em outra trilha já está ligada,
                // e um fio dali até a faixa seria um toco a mais
                if (ehPad.has(x + ',' + y)) return;
                if (trilhas.some((u) => u !== t && u.rede === t.rede && u.camada !== 'top' && celulas(u.pontos).some((c) => c[0] === x && c[1] === y))) return;
                const lado = ladosDe(t.rede).find((l) => (l === 'cima' && y === 0) || (l === 'baixo' && y === M - 1) || (l === 'esq' && x === 0) || (l === 'dir' && x === N - 1));
                if (lado && !barras.some((b) => b.furo[0] === x && b.furo[1] === y)) barras.push({ rede: t.rede, lado, furo: [x, y] });
            });
        });
        if (livre) return Object.assign({ trilhas, jumpers, barras, redes: Object.keys(padsPorRede) }, ratsnest(padsPorRede, manuais, ladosDe, N, M, barras));
        const ordem = Object.entries(padsPorRede).filter(([nome, ps]) => ps.length > 1 || (ps.length && ladosDe(nome).length))
            .sort((a, b) => { const pa = prioridade.indexOf(a[0]), pb = prioridade.indexOf(b[0]); if (pa !== pb) return (pa < 0 ? 1e9 : pa) - (pb < 0 ? 1e9 : pb); return (a[0] === 'GND') - (b[0] === 'GND') || caixaDe(a[1]) - caixaDe(b[1]); });
        ordem.forEach(([nome, ps]) => {
            // rede num barramento: a árvore começa nos furos livres da borda da matriz junto da faixa (um fio curto liga o furo à faixa)
            const lados = ladosDe(nome), virtuais = new Map();
            lados.forEach((l) => { const n = l === 'cima' || l === 'baixo' ? N : M; for (let i = 0; i < n; i++) { const c = l === 'cima' ? [i, 0] : l === 'baixo' ? [i, M - 1] : l === 'esq' ? [0, i] : [N - 1, i]; if (dono[c[0]][c[1]] === null || dono[c[0]][c[1]] === nome) virtuais.set(c.join(','), l); } });
            const comBarra = virtuais.size > 0;
            const arvore = comBarra ? [...virtuais.keys()].map((k) => k.split(',').map(Number)) : [ps[0]];
            let resta = comBarra ? ps.slice() : ps.slice(1);
            const naArvore = new Set(arvore.map((p) => p.join(',')));
            if (celManual[nome]) { // a trilha manual já é parte da árvore; pads em cima dela já estão ligados
                celManual[nome].forEach((c) => { const k = c.join(','); if (!naArvore.has(k)) { naArvore.add(k); arvore.push(c); } });
                resta = resta.filter((p) => !naArvore.has(p.join(',')));
            }
            const marcaBarra = (c) => { const k = c.join(','); if (virtuais.has(k)) { barras.push({ rede: nome, lado: virtuais.get(k), furo: c }); virtuais.delete(k); } };
            // pad que já está na borda junto da faixa: liga direto
            for (let i = resta.length - 1; i >= 0; i--) if (virtuais.has(resta[i].join(','))) { marcaBarra(resta[i]); resta.splice(i, 1); }
            while (resta.length) {
                // 1º embaixo (solda), com folga: a trilha não passa em furo vizinho de trilha de outra ligação e evita encostar em
                // pino de outra ligação; 2º, se não der, um fio por cima (lado dos componentes), que pode cruzar as de baixo
                let cam = caminhoBaixo(nome, arvore, resta), camada = 'bottom';
                if (!cam) { cam = caminhoCima(nome, arvore, resta); camada = 'top'; }
                if (!cam) {
                    // nem por cima: jumper reto do pad que falta até o ponto mais perto da árvore
                    const p = resta.shift();
                    const q = arvore.reduce((m, a) => (Math.abs(a[0] - p[0]) + Math.abs(a[1] - p[1]) < Math.abs(m[0] - p[0]) + Math.abs(m[1] - p[1]) ? a : m), arvore[0]);
                    marcaBarra(q);
                    jumpers.push({ rede: nome, de: q, para: p });
                    arvore.push(p);
                    continue;
                }
                marcaBarra(cam[0]);
                if (camada === 'bottom') cam.forEach(([x, y]) => { if (dono[x][y] === null) { dono[x][y] = nome; trilhaEm[x][y] = nome; } });
                else {
                    cam.slice(1, -1).forEach(([x, y]) => { cima[x][y] = nome; });
                    // as pontas do fio por cima são soldadas: o furo fica da rede (ex.: furo da borda junto da faixa, que não era de ninguém)
                    [cam[0], cam[cam.length - 1]].forEach(([x, y]) => { if (dono[x][y] === null) dono[x][y] = nome; });
                }
                cam.forEach(([x, y]) => { const k = x + ',' + y; if (!naArvore.has(k) && (camada === 'bottom' || k === cam[cam.length - 1].join(','))) { naArvore.add(k); arvore.push([x, y]); } });
                trilhas.push({ rede: nome, pontos: simplificar(cam), camada });
                const fim = cam[cam.length - 1].join(','), i = resta.findIndex((p) => p.join(',') === fim);
                resta.splice(i, 1);
            }
        });
        return { trilhas, jumpers, barras, redes: Object.keys(padsPorRede) };
    }
    /**
     * Linhas de ligação (ratsnest) do roteamento livre. Em cada rede, ilhas = grupos já ligados (pinos + trilhas desenhadas que
     * se tocam + faixa de barramento, se a rede tiver uma); as linhas são a árvore de menor distância entre as ilhas.
     * Trilha (ou pino) na borda da matriz junto da faixa da rede liga na faixa (fio curto, como no automático).
     */
    function ratsnest(padsPorRede, manuais, ladosDe, N, M, barras) {
        const linhas = [];
        Object.entries(padsPorRede).forEach(([rede, pads]) => {
            const lados = ladosDe(rede), polis = (manuais && Array.isArray(manuais[rede]) ? manuais[rede] : []).map((l) => (Array.isArray(l) ? celulas(l) : l && l.pontos ? (l.caminho ? [l.pontos[0], l.pontos[l.pontos.length - 1]] : l.pontos.slice()) : []));
            if (pads.length + polis.length + lados.length < 2) return;
            // itens: pads, trilhas, faixas
            const itens = pads.map((p) => ({ pts: [p] })).concat(polis.map((cs) => ({ pts: cs })), lados.map((l) => ({ faixa: l, pts: [] })));
            const pai = itens.map((_, i) => i), raiz = (i) => (pai[i] === i ? i : (pai[i] = raiz(pai[i]))), une = (a, b) => { pai[raiz(a)] = raiz(b); };
            const chave = (p) => p[0] + ',' + p[1];
            const naBorda = (p, l) => (l === 'esq' ? p[0] === 0 : l === 'dir' ? p[0] === N - 1 : l === 'cima' ? p[1] === 0 : p[1] === M - 1);
            const ondeEsta = new Map();
            itens.forEach((it, i) => it.pts.forEach((p) => { const k = chave(p); if (ondeEsta.has(k)) une(i, ondeEsta.get(k)); else ondeEsta.set(k, i); }));
            itens.forEach((it, i) => {
                if (it.faixa) return;
                lados.forEach((l, j) => {
                    const fx = pads.length + polis.length + j, p = it.pts.find((q) => naBorda(q, l));
                    if (p && raiz(i) !== raiz(fx)) { une(i, fx); barras.push({ rede, lado: l, furo: p }); }
                });
            });
            // ilhas
            const ilhas = new Map();
            itens.forEach((it, i) => { const r = raiz(i); if (!ilhas.has(r)) ilhas.set(r, { pts: [], faixas: [] }); const g = ilhas.get(r); g.pts.push(...it.pts); if (it.faixa) g.faixas.push(it.faixa); });
            const gs = [...ilhas.values()];
            if (gs.length < 2) return;
            // distância entre duas ilhas (pontos mais perto; faixa = a linha fora da borda da matriz)
            const naFaixa = (p, l) => (l === 'esq' ? [-1, p[1]] : l === 'dir' ? [N, p[1]] : l === 'cima' ? [p[0], -1] : [p[0], M]);
            const perto = (a, b) => {
                let m = { d: Infinity };
                a.pts.forEach((p) => {
                    b.pts.forEach((q) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < m.d) m = { d, a: p, b: q }; });
                    b.faixas.forEach((l) => { const q = naFaixa(p, l), d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < m.d) m = { d, a: p, b: q }; });
                });
                a.faixas.forEach((l) => b.pts.forEach((q) => { const p = naFaixa(q, l), d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < m.d) m = { d, a: p, b: q }; }));
                return m;
            };
            const arestas = [];
            for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) { const m = perto(gs[i], gs[j]); if (m.a) arestas.push(Object.assign(m, { i, j })); }
            arestas.sort((x, y) => x.d - y.d);
            const pg = gs.map((_, i) => i), rg = (i) => (pg[i] === i ? i : (pg[i] = rg(pg[i])));
            arestas.forEach((e) => { if (rg(e.i) !== rg(e.j)) { pg[rg(e.i)] = rg(e.j); linhas.push({ rede, a: e.a, b: e.b }); } });
        });
        return { ratsnest: linhas };
    }
    function caixaDe(ps) { const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]); return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys); }
    /**
     * Cantos a 45°: em cada curva de 90° de uma trilha automática (por baixo), a trilha corta o canto na diagonal se o furo do
     * canto for só dela (sem pad nem outra trilha, nem derivação da mesma rede) e o furo do outro lado do quadradinho estiver
     * livre ou for da mesma rede (assim a diagonal não encosta em nada de outra rede).
     */
    function chanfrar(pecas, trilhas, N, M) {
        const dono = new Map(), uso = new Map(), pads = new Set();
        const k = (c) => c[0] + ',' + c[1];
        pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot), c = [pc.x + dx, pc.y + dy]; pads.add(k(c)); dono.set(k(c), p.rede || '#'); }); });
        const cel = trilhas.map((t) => (t.camada === 'top' ? [] : celulas(t.pontos)));
        cel.forEach((cs, i) => cs.forEach((c) => { const q = k(c); uso.set(q, (uso.get(q) || 0) + 1); if (!dono.has(q)) dono.set(q, trilhas[i].rede); }));
        // furos onde chegam fios por cima (camada top): são soldados, o canto não pode sair dali
        trilhas.forEach((t) => { if (t.camada !== 'top' || !t.pontos.length) return; [t.pontos[0], t.pontos[t.pontos.length - 1]].forEach((c) => { const q = k(c); pads.add(q); if (!dono.has(q)) dono.set(q, t.rede); }); });
        trilhas.forEach((t, i) => {
            if (t.camada === 'top' || t.manual || t.faixa) return;
            let cs = cel[i], mudou = false;
            for (let j = 1; j < cs.length - 1; j++) {
                const [a, b, c] = [cs[j - 1], cs[j], cs[j + 1]];
                const d1 = [b[0] - a[0], b[1] - a[1]], d2 = [c[0] - b[0], c[1] - b[1]];
                if (Math.abs(d1[0]) + Math.abs(d1[1]) !== 1 || Math.abs(d2[0]) + Math.abs(d2[1]) !== 1 || d1[0] * d2[0] + d1[1] * d2[1] !== 0) continue; // só curva de 90° entre vizinhos
                const kb = k(b), op = [a[0] + c[0] - b[0], a[1] + c[1] - b[1]], ko = k(op);
                if (pads.has(kb) || uso.get(kb) !== 1) continue;
                if (op[0] < 0 || op[1] < 0 || op[0] >= N || op[1] >= M) continue;
                if (dono.has(ko) && dono.get(ko) !== t.rede) continue;
                cs = cs.slice(0, j).concat(cs.slice(j + 1)); uso.delete(kb); dono.delete(kb); mudou = true;
            }
            if (mudou) t.pontos = simplificar(cs);
        });
    }
    /** Tira os pontos do meio dos trechos retos. */
    /**
     * Limpa o trajeto de uma trilha: tira os "apêndices" (ir e voltar pelos mesmos furos, que sobram ao arrastar um trecho
     * para fora e de volta) e os laços, e deixa só os cantos. Trabalha furo a furo: se o caminho passa de novo num furo
     * por onde já passou, tudo entre as duas passagens sai.
     */
    function limparTrajeto(pontos, manter) {
        if (!pontos || pontos.length < 2) return pontos;
        const k = (c) => c[0] + ',' + c[1];
        let out = [];
        const pos = new Map();
        celulas(pontos).forEach((c) => {
            const q = k(c);
            if (pos.has(q)) {
                const j = pos.get(q), tira = out.slice(j + 1);
                if (manter && tira.some((t) => manter.has(k(t)))) { pos.set(q, out.length); out.push([c[0], c[1]]); return; } // o laço passa num pino: fica
                out.splice(j + 1); tira.forEach((t) => pos.delete(k(t))); return;
            }
            pos.set(q, out.length); out.push([c[0], c[1]]);
        });
        if (out.length < 2) return out;
        // "toco" de 1 furo de largura (a trilha sai para o lado e volta pelos furos vizinhos): caminho mais curto pelos
        // próprios furos, só com passos retos entre vizinhos (os passos a 45° que já existiam continuam valendo). Com
        // empate fica o trajeto original. Se o atalho deixar de fora um furo que precisa ficar (pino, emenda), não muda nada.
        const idx = new Map(); out.forEach((c, i) => { if (!idx.has(k(c))) idx.set(k(c), i); });
        const nV = out.length, viz = Array.from({ length: nV }, () => []);
        for (let i = 1; i < nV; i++) { viz[i - 1].push([i, 1]); viz[i].push([i - 1, 1]); }
        out.forEach((c, i) => [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const j = idx.get(k([c[0] + dx, c[1] + dy])); if (j !== undefined && Math.abs(j - i) > 1) viz[i].push([j, 1.001]); }));
        const dist = new Array(nV).fill(Infinity), ant = new Array(nV).fill(-1), feito = new Array(nV).fill(false); dist[0] = 0;
        for (;;) {
            let u = -1; for (let i = 0; i < nV; i++) if (!feito[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
            if (u < 0 || u === nV - 1) break;
            feito[u] = true;
            viz[u].forEach(([v, w]) => { if (dist[u] + w < dist[v] - 1e-9) { dist[v] = dist[u] + w; ant[v] = u; } });
        }
        if (dist[nV - 1] < nV - 1 - 0.5) {
            const cam = []; for (let v = nV - 1; v >= 0; v = ant[v]) { cam.push(out[v]); if (!v) break; }
            cam.reverse();
            const fica = new Set(cam.map(k));
            if (!manter || !out.some((c) => !fica.has(k(c)) && manter.has(k(c)))) out = cam;
        }
        return out.length < 2 ? out : simplificar(out);
    }
    function simplificar(c) {
        if (c.length < 3) return c;
        const out = [c[0]];
        for (let i = 1; i < c.length - 1; i++) {
            const [a, b, d] = [out[out.length - 1], c[i], c[i + 1]];
            if ((b[0] - a[0]) * (d[1] - b[1]) === (b[1] - a[1]) * (d[0] - b[0]) && (b[0] - a[0]) * (d[0] - b[0]) + (b[1] - a[1]) * (d[1] - b[1]) >= 0) continue; // colinear, mesmo sentido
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
        const N = placa.N, M = placa.M || N, W = placa.W || PLACA_MM, H = placa.H || PLACA_MM;
        const { mx, my } = margens(placa);
        const solda = opcoes.lado === 'solda';
        const X = (i) => mx + (solda ? N - 1 - i : i) * PASSO, Y = (j) => my + j * PASSO;
        const m = my;
        const L = [];
        L.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">`);
        L.push(`<rect x="0.1" y="0.1" width="${W - 0.2}" height="${H - 0.2}" rx="1.5" fill="#fff" stroke="#000" stroke-width="0.2"/>`);
        // marcas de canto e numeração da grade (a cada 5 furos)
        for (let i = 0; i < N; i += 5) L.push(`<text x="${X(i)}" y="${my - 0.45}" font-size="1.1" text-anchor="middle" fill="#888">${i + 1}</text>`);
        for (let j = 0; j < M; j += 5) L.push(`<text x="0.25" y="${Y(j) + 0.4}" font-size="0.9" fill="#888">${j + 1}</text>`);
        // stripboard: tiras de cobre em cada linha (cortes marcados com X)
        if (placa.tipo === 'tiras') {
            for (let j = 0; j < M; j++) L.push(`<rect x="${(Math.min(X(0), X(N - 1)) - 1.1).toFixed(2)}" y="${(Y(j) - 0.95).toFixed(2)}" width="${((N - 1) * PASSO + 2.2).toFixed(2)}" height="1.9" fill="${solda ? '#e8c39e' : 'none'}" stroke="#d9b38c" stroke-width="0.12"/>`);
            (placa.cortes || []).forEach((c) => { const x = c.entre ? (X(c.x) + X(c.x + 1)) / 2 : X(c.x), y = Y(c.y); L.push(`<path d="M${x - 0.8},${y - 0.8} L${x + 0.8},${y + 0.8} M${x - 0.8},${y + 0.8} L${x + 0.8},${y - 0.8}" stroke="#c62828" stroke-width="0.35"><title>cortar a tira aqui</title></path>`); });
        }
        let furos = '';
        for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) furos += `<circle cx="${X(i).toFixed(2)}" cy="${Y(j).toFixed(2)}" r="0.5"/>`;
        L.push(`<g fill="none" stroke="#b9c2c0" stroke-width="0.12">${furos}</g>`);
        // barramentos: 4 faixas de cobre (as de cima e de baixo de ponta a ponta), furo em cada ponta; furos de fixação nos cantos
        if (placa.barramentos !== false) {
            const B = barramentos(N, M), f = placa.faixas || {};
            const faixa = (l) => {
                const r = f[l], cor = r ? (r === 'GND' ? '#2f5d55' : '#b3541e') : '#c9cfcd';
                const [a, b] = B[l].furos, [xa, ya] = [X(a[0]), Y(a[1])], [xb, yb] = [X(b[0]), Y(b[1])];
                const hz = l === 'cima' || l === 'baixo';
                const x0 = hz ? 0.7 : Math.min(xa, xb) - 1.9, x1 = hz ? W - 0.7 : Math.max(xa, xb) + 1.9;
                const y0 = hz ? ya - 1.9 : Math.min(ya, yb) - 2.1, y1 = hz ? ya + 1.9 : Math.max(ya, yb) + 2.1;
                const t = r ? esc((placa.rotFaixa && placa.rotFaixa[l]) || r) : '';
                return `<rect x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${(x1 - x0).toFixed(2)}" height="${(y1 - y0).toFixed(2)}" rx="1.9" fill="${solda ? cor : 'none'}" fill-opacity="${solda ? 0.35 : 0}" stroke="${cor}" stroke-width="0.25"><title>barramento ${l}${r ? ': ' + esc(r) : ' (livre)'}</title></rect>`
                    + B[l].furos.map((q) => `<circle cx="${X(q[0]).toFixed(2)}" cy="${Y(q[1]).toFixed(2)}" r="0.5" fill="#fff" stroke="${cor}" stroke-width="0.25"/>`).join('')
                    + (t ? `<text x="${((x0 + x1) / 2).toFixed(2)}" y="${((y0 + y1) / 2 + 0.45).toFixed(2)}" font-size="1.2" text-anchor="middle" fill="${cor}" ${hz ? '' : `transform="rotate(-90 ${((x0 + x1) / 2).toFixed(2)} ${((y0 + y1) / 2).toFixed(2)})"`}>${t}</text>` : '');
            };
            L.push(['cima', 'baixo', 'esq', 'dir'].map(faixa).join(''));
            [[9.6, 5.9], [W - 9.6, 5.9], [9.6, H - 5.9], [W - 9.6, H - 5.9]].forEach(([x, y]) => L.push(`<circle cx="${x}" cy="${y}" r="1" fill="none" stroke="#999" stroke-width="0.15"><title>furo de fixação</title></circle>`));
        }
        if (opcoes.ligacoes !== false) {
            const larg = solda ? 0.9 : 0.45, cor = solda ? '#222' : '#5b8f86';
            // embaixo (solda): trilhas de solda; por cima (componentes): fios isolados, em laranja, que podem cruzar as de baixo
            placa.trilhas.filter((t) => t.camada !== 'top').forEach((t) => L.push(`<polyline points="${t.pontos.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join(' ')}" fill="none" stroke="${t.conflito ? '#d50000' : t.rede === 'GND' ? (solda ? '#000' : '#2f5d55') : cor}" stroke-width="${t.conflito ? Math.max(larg, 0.7) : larg}" stroke-linecap="round" stroke-linejoin="round" ${solda || t.manual ? '' : 'stroke-dasharray="1.2 0.6"'}${t.conflito ? ' data-conflito="1"' : ''}><title>${esc(t.rede)} · embaixo (solda)${t.conflito ? ' · PROBLEMA: passa por um furo de outra ligação (curto)' : t.manual ? ' · posição escolhida por você' : ''}</title></polyline>`));
            placa.trilhas.filter((t) => t.camada === 'top').forEach((t) => {
                const pts = t.pontos.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join(' '), [a, b] = [t.pontos[0], t.pontos[t.pontos.length - 1]];
                L.push(`<polyline points="${pts}" fill="none" stroke="${t.conflito ? '#d50000' : '#e65100'}" stroke-width="${solda ? 0.35 : 0.6}" stroke-linecap="round" stroke-linejoin="round" ${solda ? 'stroke-dasharray="0.8 0.6" opacity="0.6"' : ''}><title>${esc(t.rede)} · fio por cima (lado dos componentes)</title></polyline>`
                    + `<circle cx="${X(a[0]).toFixed(2)}" cy="${Y(a[1]).toFixed(2)}" r="0.45" fill="#e65100"/><circle cx="${X(b[0]).toFixed(2)}" cy="${Y(b[1]).toFixed(2)}" r="0.45" fill="#e65100"/>`);
            });
            (placa.barras || []).forEach((b) => { // fio do furo da borda até a faixa
                const x = X(b.furo[0]), y = Y(b.furo[1]), lado = b.lado;
                const [x2, y2] = lado === 'cima' ? [x, Y(-2)] : lado === 'baixo' ? [x, Y(M + 1)] : lado === 'esq' ? [X(-2), y] : [X(N + 1), y];
                L.push(`<line x1="${x.toFixed(2)}" y1="${y.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${b.rede === 'GND' ? '#2f5d55' : '#b3541e'}" stroke-width="${solda ? 0.9 : 0.5}" stroke-linecap="round"><title>fio até o barramento (${esc(b.rede)})</title></line>`);
            });
            (placa.pontes || []).forEach((j) => L.push(`<line x1="${X(j.de[0])}" y1="${Y(j.de[1])}" x2="${X(j.para[0])}" y2="${Y(j.para[1])}" stroke="#1565c0" stroke-width="0.4" stroke-dasharray="0.8 0.5"><title>fio entre faixas (${esc(j.rede)})</title></line>`));
        // (antes das peças: onde há peça por cima, arrastar move a peça)
        // áreas para arrastar as trilhas (só na tela, não na impressão)
        if (opcoes.interativo && opcoes.ligacoes !== false) {
            placa.trilhas.forEach((t, ti) => t.pontos.forEach((q, i) => {
                if (!i) return;
                if (t.camada === 'top') { // fio por cima: só dá para apagar (botão direito, no roteamento livre)
                    if (t.manual) { const a = t.pontos[i - 1]; L.push(`<line x1="${X(a[0]).toFixed(2)}" y1="${Y(a[1]).toFixed(2)}" x2="${X(q[0]).toFixed(2)}" y2="${Y(q[1]).toFixed(2)}" stroke="rgba(0,0,0,0)" stroke-width="1.3" data-tr="${ti}" data-seg="${i}"><title>Fio por cima (${esc(t.rede)}) — botão direito apaga</title></line>`); }
                    return;
                }
                const a = t.pontos[i - 1], hz = a[1] === q[1];
                L.push(`<line x1="${X(a[0]).toFixed(2)}" y1="${Y(a[1]).toFixed(2)}" x2="${X(q[0]).toFixed(2)}" y2="${Y(q[1]).toFixed(2)}" stroke="rgba(0,0,0,0)" stroke-width="1.3" data-tr="${ti}" data-seg="${i}" style="cursor:${hz ? 'ns-resize' : 'ew-resize'}"><title>Arraste para mover a trilha (${esc(t.rede)})</title></line>`);
            }));
            if (opcoes.previa) L.push(`<polyline points="${opcoes.previa.pontos.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join(' ')}" fill="none" stroke="${opcoes.previa.ok ? '#2e7d32' : '#c62828'}" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`);
        }

            placa.jumpers.filter((j) => j.fio).forEach((j) => L.push(`<line x1="${X(j.de[0])}" y1="${Y(j.de[1])}" x2="${X(j.para[0])}" y2="${Y(j.para[1])}" stroke="#1565c0" stroke-width="0.45" stroke-linecap="round"><title>fio entre tiras (${esc(j.rede)})</title></line><circle cx="${X(j.de[0])}" cy="${Y(j.de[1])}" r="0.4" fill="#1565c0"/><circle cx="${X(j.para[0])}" cy="${Y(j.para[1])}" r="0.4" fill="#1565c0"/>`));
            placa.jumpers.filter((j) => !j.fio).forEach((j) => L.push(`<line x1="${X(j.de[0])}" y1="${Y(j.de[1])}" x2="${X(j.para[0])}" y2="${Y(j.para[1])}" stroke="#c62828" stroke-width="0.35" stroke-dasharray="0.8 0.5"><title>jumper ${esc(j.rede)}</title></line>`));
        }
        // caixas (mm) das peças, para os nomes não caírem fora da placa nem em cima de outra peça
        const caixaMm = (pc) => { const e = extensao(pc.peg, pc.rot), xa = X(pc.x + e.x0), xb = X(pc.x + e.x1); return { x0: Math.min(xa, xb) - 1, x1: Math.max(xa, xb) + 1, y0: Y(pc.y + e.y0) - 1, y1: Y(pc.y + e.y1) + 1 }; };
        const caixas = new Map();
        placa.pecas.forEach((pc) => { if (pc.x !== null && !pc.fora) caixas.set(pc, caixaMm(pc)); });
        const ocupados = []; // rótulos já postos
        // furos com pino e trilhas também são obstáculos para os nomes
        const furosOcup = [], trOcup = [];
        placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot), x = X(pc.x + dx), y = Y(pc.y + dy); furosOcup.push({ x0: x - 0.9, x1: x + 0.9, y0: y - 0.9, y1: y + 0.9 }); }); });
        if (opcoes.ligacoes !== false) placa.trilhas.forEach((t) => t.pontos.forEach((q, i) => { if (!i) return; const a = t.pontos[i - 1], xa = X(a[0]), xb = X(q[0]), ya = Y(a[1]), yb = Y(q[1]); trOcup.push({ x0: Math.min(xa, xb) - 0.3, x1: Math.max(xa, xb) + 0.3, y0: Math.min(ya, yb) - 0.3, y1: Math.max(ya, yb) + 0.3 }); }));
        const cruza = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        /**
         * Lugar para um texto de largura w e altura h junto da peça: tenta na ordem pedida (acima, abaixo, direita, esquerda,
         * dentro), fica com o 1º que cabe na placa sem cobrir outra peça nem outro nome; sem nenhum, o menos ruim, preso à placa.
         */
        const lugar = (pc, cx, w, h, ordem, manual) => {
            if (manual) { // posição escolhida arrastando o nome (relativa ao 1º furo da peça)
                const ax = X(pc.x), ay = Y(pc.y), x = solda ? ax - manual[0] - w : ax + manual[0], y = ay + manual[1];
                const r = { x0: x, x1: x + w, y0: y - h, y1: y + 0.2 };
                ocupados.push(r); return { x: Math.max(0.3, Math.min(W - 0.3 - w, x)), y: Math.max(h + 0.3, Math.min(H - 0.3, y)), r };
            }
            let melhor = null;
            // além dos 4 lados e de dentro, os 4 cantos em volta da peça
            const cand = ordem.concat(['acima-dir', 'abaixo-dir', 'acima-esq', 'abaixo-esq']);
            for (const o of cand) {
                let x = o === 'direita' ? cx.x1 + 0.4 : o === 'esquerda' ? cx.x0 - 0.4 - w : /-dir$/.test(o) ? cx.x1 - 0.2 : /-esq$/.test(o) ? cx.x0 - w + 0.2 : (solda ? cx.x1 - w : cx.x0);
                let y = /^acima/.test(o) ? cx.y0 - 0.3 : /^abaixo/.test(o) ? cx.y1 + h : (cx.y0 + cx.y1) / 2 + h / 2;
                x = Math.max(0.6, Math.min(W - 0.6 - w, x));
                const r = { x0: x, x1: x + w, y0: y - h, y1: y + 0.2 };
                let custo = 0;
                if (r.y0 < 0.4 || r.y1 > H - 0.4) custo += 100;
                caixas.forEach((b, q) => { if (q !== pc && cruza(r, b)) custo += 10; });
                ocupados.forEach((b) => { if (cruza(r, b)) custo += 6; });
                furosOcup.forEach((b) => { if (cruza(r, b)) custo += 3; });
                trOcup.forEach((b) => { if (cruza(r, b)) custo += 1; });
                if (o === 'dentro') custo += 3;
                if (/-/.test(o)) custo += 0.5;
                if (!melhor || custo < melhor.custo) melhor = { x, y: Math.max(h + 0.4, Math.min(H - 0.6, y)), r, custo };
                if (custo === 0) break;
            }
            ocupados.push(melhor.r);
            return melhor;
        };
        const sobTrilha = pecasSobreTrilhas(placa);
        placa.pecas.forEach((pc) => {
            if (pc.x === null || pc.fora) return;
            const sel = opcoes.selecionada === pc.ref || !!(opcoes.selecionadas && opcoes.selecionadas.has(pc.ref)), ponte = sobTrilha.has(pc);
            const pt = (dx, dy) => { const [a, b] = girarPad(dx, dy, pc.rot); return [X(pc.x + a), Y(pc.y + b)]; };
            const c = pc.peg.corpo;
            const g = [`<g data-ref="${esc(pc.ref)}" style="cursor:move"${ponte ? ' data-ponte="1"' : ''}>`];
            // peça com trilha passando por baixo: desenho normal (numa perfurada a trilha sempre vai embaixo), só o corpo meio transparente para a trilha aparecer
            const baixo = pc.face === 'baixo'; // peça na face de baixo: azul
            const cor = sel ? '#409580' : baixo ? '#1565c0' : '#000', w = sel ? 0.35 : 0.22;
            const fundo = ponte ? 'rgba(255,255,255,.4)' : baixo ? 'rgba(21,101,192,.10)' : 'rgba(255,255,255,.75)';
            const dica = ponte ? `<title>${esc(pc.ref)}: há trilha passando por baixo, no lado da solda</title>` : baixo ? `<title>${esc(pc.ref)}: na face de baixo (lado da solda), pegada espelhada</title>` : '';
            if (c.t === 'rect') {
                const cs = [pt(c.x0, c.y0), pt(c.x1, c.y0), pt(c.x1, c.y1), pt(c.x0, c.y1)];
                g.push(`<polygon points="${cs.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="${c.modulo ? 'rgba(18,60,62,.06)' : fundo}" stroke="${cor}" stroke-width="${w}">${dica}</polygon>`);
                if (c.entalhe) { const [ex, ey] = pt(c.x0, (c.y0 + c.y1) / 2); g.push(`<circle cx="${ex}" cy="${ey}" r="0.6" fill="none" stroke="${cor}" stroke-width="${w}"/>`); }
            } else {
                const [cx, cy] = pt(c.cx, c.cy);
                g.push(`<circle cx="${cx}" cy="${cy}" r="${c.r * PASSO}" fill="${fundo}" stroke="${cor}" stroke-width="${w}">${dica}</circle>`);
            }
            if (pc.peg.faixa) { const [a, b] = [pt(pc.peg.pads[1].dx - 1.1, -0.45), pt(pc.peg.pads[1].dx - 1.1, 0.45)]; g.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${cor}" stroke-width="0.5"/>`); }
            const internos = []; // textos já postos dentro do corpo (mm)
            const caixaCorpo = corpoMm(pc, X, Y);
            const poucos = pc.peg.pads.length <= 3 || pc.peg.borne;
            pc.peg.pads.forEach((p, i) => {
                const [x, y] = pt(p.dx, p.dy);
                const quad = (p.num === 1 && pc.peg.pads.length > 3) || (i === 0 && pc.peg.pads.length > 3 && !p.num);
                g.push(quad ? `<rect x="${(x - 0.8).toFixed(2)}" y="${(y - 0.8).toFixed(2)}" width="1.6" height="1.6" fill="none" stroke="${cor}" stroke-width="0.3"/>`
                    : `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="0.8" fill="none" stroke="${cor}" stroke-width="0.3"/>`);
                g.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="0.35" fill="${p.rede ? '#000' : p.livre === 'livre' ? '#9aa' : '#c62828'}"><title>${esc(pc.ref)} ${esc(p.rotulo || p.num || '')}: ${esc(p.rede || p.livre || 'sem ligação')}</title></circle>`);
                if (poucos) { // peças pequenas e bornes: +/−, A/K, E/B/C e o sinal do borne vão para dentro do corpo, junto do furo
                    const txt = pc.peg.borne ? sinalBorne(placa, pc, p) : p.rotulo;
                    if (!txt || (!pc.peg.borne && !/^[+−\-AKECBGDS]$/.test(txt))) return;
                    const q = textoJuntoDoFuro(caixaCorpo, x, y, txt, pc.peg.borne ? 1.0 : 0.95);
                    if (!q) return;
                    internos.push(q.r);
                    const forte = txt === '+' || txt === '−' || /^[+−]/.test(txt) || txt === 'GND';
                    g.push(`<text x="${q.x.toFixed(2)}" y="${q.y.toFixed(2)}" font-size="${q.fs.toFixed(2)}" text-anchor="middle" dominant-baseline="central" fill="${forte ? '#000' : '#444'}"${forte ? ' font-weight="bold"' : ''}${q.rot ? ` transform="rotate(-90 ${q.x.toFixed(2)} ${q.y.toFixed(2)})"` : ''} style="pointer-events:none">${esc(txt)}</text>`);
                } else if (p.rotulo && pc.peg.pads.length <= 40) { // CI e módulo: nome do pino ao lado do furo (dentro do módulo)
                    const wl = String(p.rotulo).length * 0.5, esq = x + 0.95 + wl > W - 0.4, cima = y - 0.75 - 0.85 < 0.4;
                    g.push(`<text x="${(esq ? x - 0.95 : x + 0.95).toFixed(2)}" y="${(cima ? y + 1.55 : y - 0.75).toFixed(2)}" font-size="0.85" fill="#555"${esq ? ' text-anchor="end"' : ''}>${esc(p.rotulo)}</text>`);
                }
            });
            // referência (R1, U1…): dentro do corpo quando couber; senão ao lado, mudando de lado sozinha perto da borda.
            // O valor vai para a legenda (não ocupa a placa e não atrapalha pôr peças lado a lado).
            const mr = (pc.el.perfRot || {});
            const dentro = !mr.ref && refDentro(caixaCorpo, pc, internos, (xx, yy) => [xx, yy]);
            if (dentro) {
                g.push(`<text x="${dentro.x.toFixed(2)}" y="${dentro.y.toFixed(2)}" font-size="${dentro.fs.toFixed(2)}" font-weight="bold" text-anchor="middle" dominant-baseline="central" fill="${cor}"${dentro.rot ? ` transform="rotate(-90 ${dentro.x.toFixed(2)} ${dentro.y.toFixed(2)})"` : ''} data-dentro="1" style="pointer-events:none">${esc(pc.ref)}</text>`);
            } else {
                const cx = caixas.get(pc);
                const lr = lugar(pc, cx, pc.ref.length * 0.95 + 0.3, 1.3, ['acima', 'abaixo', 'direita', 'esquerda', 'dentro'], mr.ref);
                g.push(`<text x="${lr.x.toFixed(2)}" y="${lr.y.toFixed(2)}" font-size="1.5" font-weight="bold" fill="${cor}" data-rotulo="ref" style="cursor:grab">${esc(pc.ref)}</text>`);
            }
            if (opcoes.valores) { // opcional: valor também na placa
                const valor = String(pc.peg.valor || '');
                if (valor) {
                    const lv = lugar(pc, caixas.get(pc), valor.length * 0.66 + 0.3, 1.0, ['abaixo', 'acima', 'direita', 'esquerda', 'dentro'], mr.valor);
                    g.push(`<text x="${lv.x.toFixed(2)}" y="${lv.y.toFixed(2)}" font-size="1.15" fill="#333" data-rotulo="valor" style="cursor:grab">${esc(valor)}</text>`);
                }
            }
            g.push('</g>');
            L.push(g.join(''));
        });
        // roteamento livre: linhas finas amarelas (ratsnest) por cima de tudo, e a trilha que está sendo desenhada
        // (na tela vão numa camada separada: opcoes.semSobreposicao)
        // furos extras a fazer com broca (pino entre dois furos da grade): alvo vermelho
        placa.pecas.forEach((pc) => {
            if (pc.x === null || pc.fora || !pc.peg.furosExtra) return;
            pc.peg.furosExtra.forEach((f) => {
                const [a, b] = girarPad(f.dx, f.dy, pc.rot), x = X(pc.x + a), y = Y(pc.y + b), r = f.d / 2;
                L.push(`<g pointer-events="none"><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="#d50000" stroke-width="0.25"/><line x1="${(x - r - 0.5).toFixed(2)}" y1="${y.toFixed(2)}" x2="${(x + r + 0.5).toFixed(2)}" y2="${y.toFixed(2)}" stroke="#d50000" stroke-width="0.15"/><line x1="${x.toFixed(2)}" y1="${(y - r - 0.5).toFixed(2)}" x2="${x.toFixed(2)}" y2="${(y + r + 0.5).toFixed(2)}" stroke="#d50000" stroke-width="0.15"/><title>${esc(pc.ref)} ${esc(f.rot || '')}: furar Ø${String(f.d).replace('.', ',')} mm aqui (o pino solda nas duas ilhas vizinhas)</title></g>`);
            });
        });
        if (!opcoes.semSobreposicao) L.push(sobreposicaoCorpo(placa, opcoes, X, Y));
        L.push(`<text x="${W - 1.5}" y="${H - 1.2}" font-size="${W < 60 ? 1 : 1.4}" text-anchor="end" fill="#666">${esc(opcoes.titulo || '')} · ${solda ? 'solda (espelhado)' : 'componentes'} · ${N} × ${M} furos · ${W} × ${H} mm · imprima em 100 %</text>`);
        L.push('</svg>');
        return L.join('\n');
    }
    function sobreposicaoCorpo(placa, opcoes, X, Y) {
        const L = [];
        if (opcoes.ligacoes !== false) (placa.ratsnest || []).forEach((r) => L.push(`<line x1="${X(r.a[0]).toFixed(2)}" y1="${Y(r.a[1]).toFixed(2)}" x2="${X(r.b[0]).toFixed(2)}" y2="${Y(r.b[1]).toFixed(2)}" stroke="#f5c400" stroke-width="0.22" stroke-linecap="round" opacity="0.95" pointer-events="none"><title>falta ligar (${esc(r.rede)})</title></line>`));
        (opcoes.trilhasSel || []).forEach((ti) => { // trilhas do grupo selecionado (Shift)
            const t = placa.trilhas[ti]; if (!t) return;
            L.push(`<polyline points="${t.pontos.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join(' ')}" fill="none" stroke="#00b8d4" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.55" pointer-events="none"/>`);
        });
        if (opcoes.banda) { // retângulo de seleção (Shift + arrastar no fundo)
            const { a, b } = opcoes.banda, xa = X(Math.min(a[0], b[0]) - 0.5), xb = X(Math.max(a[0], b[0]) + 0.5), ya = Y(Math.min(a[1], b[1]) - 0.5), yb = Y(Math.max(a[1], b[1]) + 0.5);
            L.push(`<rect x="${Math.min(xa, xb).toFixed(2)}" y="${Math.min(ya, yb).toFixed(2)}" width="${Math.abs(xb - xa).toFixed(2)}" height="${Math.abs(yb - ya).toFixed(2)}" fill="rgba(0,184,212,.08)" stroke="#00b8d4" stroke-width="0.25" stroke-dasharray="0.8 0.5" pointer-events="none"/>`);
        }
        if (opcoes.redeDestaque) { // ligação escolhida (desenhando trilha): todos os pinos que vão juntos ficam roxos
            const rd = opcoes.redeDestaque;
            placa.pecas.forEach((pc) => {
                if (pc.x === null || pc.fora) return;
                pc.peg.pads.forEach((p) => {
                    if (p.rede !== rd) return;
                    const [dx, dy] = girarPad(p.dx, p.dy, pc.rot), x = X(pc.x + dx), y = Y(pc.y + dy);
                    L.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="1.05" fill="rgba(142,36,170,.25)" stroke="#8e24aa" stroke-width="0.35" pointer-events="none" data-destaque="1"><title>${esc(pc.ref)} ${esc(p.rotulo || '')}: ${esc(rd)}</title></circle>`);
                });
            });
        }
        if (opcoes.trechoSel) { // trecho de trilha selecionado (Delete apaga)
            const t = placa.trilhas[opcoes.trechoSel.tr], i = opcoes.trechoSel.seg;
            if (t && t.pontos[i]) { const a = t.pontos[i - 1], b = t.pontos[i]; L.push(`<line x1="${X(a[0]).toFixed(2)}" y1="${Y(a[1]).toFixed(2)}" x2="${X(b[0]).toFixed(2)}" y2="${Y(b[1]).toFixed(2)}" stroke="#00b8d4" stroke-width="1.3" stroke-linecap="round" opacity="0.8" pointer-events="none"/>`); }
            const f = opcoes.trechoSel.f; // onde foi tocado: o corte sai no vão mais perto daqui
            if (t && f && t.camada !== 'top') L.push(`<circle cx="${X(f[0]).toFixed(2)}" cy="${Y(f[1]).toFixed(2)}" r="0.7" fill="none" stroke="#c62828" stroke-width="0.3" pointer-events="none"/>`);
        }
        if (opcoes.desenho) { // trecho embaixo = verde; por cima (J) = laranja; vermelho = não pode
            const d = opcoes.desenho, linha = (pts, cor, larg, tr) => {
                L.push(`<polyline points="${pts.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join(' ')}" fill="none" stroke="${cor}" stroke-width="${larg}" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"${tr ? ' stroke-dasharray="1.2 0.6"' : ''} pointer-events="none"/>`);
                pts.forEach(([x, y]) => L.push(`<circle cx="${X(x).toFixed(2)}" cy="${Y(y).toFixed(2)}" r="0.4" fill="${cor}" pointer-events="none"/>`));
            };
            (d.feitos || []).forEach((f) => linha(f.pontos, f.camada === 'top' ? '#e65100' : '#2e7d32', f.camada === 'top' ? 0.6 : 0.9));
            linha(d.pontos, !d.ok ? '#c62828' : d.cima ? '#e65100' : '#2e7d32', d.cima ? 0.6 : 0.9, d.cima);
        }
        return L.join('');
    }
    /** Camada transparente só com as linhas amarelas e a trilha em desenho (fica por cima da placa na tela). */
    function sobreposicao(placa, opcoes = {}) {
        const N = placa.N, W = placa.W || PLACA_MM, H = placa.H || PLACA_MM, { mx, my } = margens(placa), solda = opcoes.lado === 'solda';
        const X = (i) => mx + (solda ? N - 1 - i : i) * PASSO, Y = (j) => my + j * PASSO;
        return `<svg xmlns="http://www.w3.org/2000/svg" class="pf-sobre" viewBox="0 0 ${W} ${H}">${sobreposicaoCorpo(placa, opcoes, X, Y)}</svg>`;
    }

    /** Lista de materiais. */
    function listaMateriais(placa) {
        return placa.pecas.map((pc) => ({ ref: pc.ref, valor: pc.peg.valor || '', enc: pc.peg.enc || '', pos: pc.unido ? `junto com ${pc.unido}` : pc.canto ? CANTOS[pc.canto].nome : pc.x === null || pc.fora ? 'fora' : `${pc.x + 1},${pc.y + 1}` }));
    }

    /** Margens (mm) da matriz: centrada na placa. */
    function margens(placa) {
        const W = placa.W || PLACA_MM, H = placa.H || PLACA_MM, M = placa.M || placa.N;
        return { mx: (W - (placa.N - 1) * PASSO) / 2, my: (H - (M - 1) * PASSO) / 2 };
    }

    /**
     * Stripboard (placa com tiras de cobre na horizontal): cada linha é uma tira. Pinos de redes diferentes na mesma tira
     * pedem um corte entre eles (no furo livre do meio ou, sem furo livre, entre os furos); redes em tiras diferentes são
     * ligadas por fios (jumpers) do lado dos componentes, na mesma coluna quando der.
     */
    function rotearTiras(pecas, N, M) {
        const pads = [], dono = Array.from({ length: N }, () => new Array(M).fill(null));
        pecas.forEach((pc) => {
            if (pc.x === null || pc.fora) return;
            pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot), x = pc.x + dx, y = pc.y + dy; if (x >= 0 && y >= 0 && x < N && y < M) { pads.push({ x, y, rede: p.rede || '#' + pc.ref + p.num }); dono[x][y] = 'pad'; } });
        });
        const cortes = [], segs = []; // seg: { y, x0, x1, rede }
        for (let y = 0; y < M; y++) {
            const linha = pads.filter((p) => p.y === y).sort((a, b) => a.x - b.x);
            let ini = 0, atual = null;
            linha.forEach((p, i) => {
                if (atual === null) { atual = p.rede; return; }
                if (p.rede === atual) return;
                const xa = linha[i - 1].x, xb = p.x;
                const cx = xb - xa >= 2 ? xa + 1 : null;
                if (cx !== null) { cortes.push({ x: cx, y }); dono[cx][y] = 'corte'; segs.push({ y, x0: ini, x1: cx - 1, rede: atual }); ini = cx + 1; }
                else { cortes.push({ x: xa, y, entre: true }); segs.push({ y, x0: ini, x1: xa, rede: atual }); ini = xb; }
                atual = p.rede;
            });
            if (atual !== null) segs.push({ y, x0: ini, x1: N - 1, rede: atual });
        }
        const jumpers = [], trilhas = [];
        // furos livres da tira; se não sobrar nenhum, o fio é soldado junto do pino (mesma ilha da tira)
        const livres = (sg) => { const r = []; for (let x = sg.x0; x <= sg.x1; x++) if (!dono[x][sg.y]) r.push(x); if (!r.length) for (let x = sg.x0; x <= sg.x1; x++) if (dono[x][sg.y] === 'pad' || dono[x][sg.y] === 'fio') r.push(x); return r; };
        const porRede = {};
        segs.forEach((sg) => { if (!String(sg.rede).startsWith('#')) (porRede[sg.rede] = porRede[sg.rede] || []).push(sg); });
        Object.entries(porRede).forEach(([rede, ss]) => {
            // árvore mínima entre as tiras da rede (Prim), fio de um furo livre de uma tira a um furo livre da outra
            const dentro = [ss[0]], fora = ss.slice(1);
            while (fora.length) {
                let melhor = null;
                dentro.forEach((a) => fora.forEach((b) => {
                    const la = livres(a), lb = livres(b);
                    la.forEach((xa) => lb.forEach((xb) => { const c = Math.abs(xa - xb) * 3 + Math.abs(a.y - b.y); if (!melhor || c < melhor.c) melhor = { c, a, b, xa, xb }; }));
                }));
                if (!melhor) { const b = fora.shift(); jumpers.push({ rede, de: [dentro[0].x0, dentro[0].y], para: [b.x0, b.y], sem: true }); dentro.push(b); continue; }
                if (!dono[melhor.xa][melhor.a.y]) dono[melhor.xa][melhor.a.y] = 'fio';
                if (!dono[melhor.xb][melhor.b.y]) dono[melhor.xb][melhor.b.y] = 'fio';
                jumpers.push({ rede, de: [melhor.xa, melhor.a.y], para: [melhor.xb, melhor.b.y], fio: true });
                dentro.push(melhor.b); fora.splice(fora.indexOf(melhor.b), 1);
            }
        });
        return { trilhas, jumpers, cortes, barras: [], redes: Object.keys(porRede), segs };
    }

    // ------------------------------------------------------------ Gerber (RS-274X) e furação (Excellon), face única
    /**
     * Arquivos para fabricar ou fresar a placa como circuito impresso de uma face (cobre embaixo): cobre (pads dos pinos e
     * trilhas), serigrafia de cima (contornos e referências), contorno da placa e furação. Unidades em mm, vista de cima.
     */
    function gerber(placa) {
        const W = placa.W || PLACA_MM, H = placa.H || PLACA_MM, { mx, my } = margens(placa);
        const X = (i) => mx + i * PASSO, Y = (j) => H - (my + j * PASSO); // Gerber: y para cima
        const c = (v) => Math.round(v * 1e6); // formato 4.6
        const cab = (nome) => [`G04 ${nome} - Simulador de Circuitos (Falstad + SPICE)*`, '%FSLAX46Y46*%', '%MOMM*%', '%LPD*%'];
        const furosPeca = [];
        placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot); furosPeca.push([pc.x + dx, pc.y + dy]); }); });
        (placa.faixas ? Object.values(barramentos(placa.N, placa.M)).flatMap((b) => b.furos) : []).forEach((f) => { if (!furosPeca.some((q) => q[0] === f[0] && q[1] === f[1])) furosPeca.push(f); });
        // cobre de baixo
        const cu = cab('cobre de baixo (B.Cu)').concat(['%ADD10C,1.800*%', '%ADD11C,0.800*%', '%ADD12C,1.000*%']);
        cu.push('D10*'); furosPeca.forEach(([i, j]) => cu.push(`X${c(X(i))}Y${c(Y(j))}D03*`));
        cu.push('D11*');
        placa.trilhas.filter((t) => t.camada !== 'top').forEach((t) => t.pontos.forEach(([i, j], k) => cu.push(`X${c(X(i))}Y${c(Y(j))}D0${k ? 1 : 2}*`)));
        (placa.barras || []).forEach((b) => { const [i, j] = b.furo; const [i2, j2] = b.lado === 'cima' ? [i, -2] : b.lado === 'baixo' ? [i, placa.M + 1] : b.lado === 'esq' ? [-2, j] : [placa.N + 1, j]; cu.push(`X${c(X(i))}Y${c(Y(j))}D02*`, `X${c(X(i2))}Y${c(Y(j2))}D01*`); });
        if (placa.faixas) {
            cu.push('D12*');
            Object.entries(barramentos(placa.N, placa.M)).forEach(([l, b]) => { const [a, d] = b.furos; cu.push(`X${c(X(a[0]))}Y${c(Y(a[1]))}D02*`, `X${c(X(d[0]))}Y${c(Y(d[1]))}D01*`); });
        }
        cu.push('M02*');
        // serigrafia de cima
        const sk = cab('serigrafia de cima (F.SilkS)').concat(['%ADD13C,0.150*%', 'D13*']), skCima = sk;
        const skb = cab('serigrafia de baixo (B.SilkS)').concat(['%ADD13C,0.150*%', 'D13*']);
        placa.pecas.forEach((pc) => {
            if (pc.x === null || pc.fora) return;
            const sk = pc.face === 'baixo' ? skb : skCima;
            const lim = (v, max) => Math.max(0.3, Math.min(max - 0.3, v));
            const e = extensao(pc.peg, pc.rot), x0 = lim(X(pc.x + e.x0) - 0.6, W), x1 = lim(X(pc.x + e.x1) + 0.6, W), y0 = lim(Y(pc.y + e.y0) + 0.6, H), y1 = lim(Y(pc.y + e.y1) - 0.6, H);
            sk.push(`X${c(x0)}Y${c(y0)}D02*`, `X${c(x1)}Y${c(y0)}D01*`, `X${c(x1)}Y${c(y1)}D01*`, `X${c(x0)}Y${c(y1)}D01*`, `X${c(x0)}Y${c(y0)}D01*`);
        });
        (placa.jumpers || []).forEach((j) => sk.push(`X${c(X(j.de[0]))}Y${c(Y(j.de[1]))}D02*`, `X${c(X(j.para[0]))}Y${c(Y(j.para[1]))}D01*`));
        sk.push('M02*'); skb.push('M02*');
        // contorno
        const ct = cab('contorno (Edge.Cuts)').concat(['%ADD14C,0.100*%', 'D14*', `X0Y0D02*`, `X${c(W)}Y0D01*`, `X${c(W)}Y${c(H)}D01*`, `X0Y${c(H)}D01*`, `X0Y0D01*`, 'M02*']);
        // furação
        const fx = (v) => v.toFixed(3);
        const drl = ['M48', '; Simulador de Circuitos (Falstad + SPICE) - furos', 'METRIC,TZ', 'T1C1.000', 'T2C3.000', '%', 'T1'];
        furosPeca.forEach(([i, j]) => drl.push(`X${fx(X(i))}Y${fx(Y(j))}`));
        if (placa.faixas) { drl.push('T2'); [[9.6, 5.9], [W - 9.6, 5.9], [9.6, H - 5.9], [W - 9.6, H - 5.9]].forEach(([x, y]) => drl.push(`X${fx(x)}Y${fx(H - y)}`)); }
        drl.push('M30');
        // cobre de cima: os "fios por cima" (numa placa de duas faces viram trilhas do lado dos componentes)
        const fcu = cab('cobre de cima (F.Cu)').concat(['%ADD10C,1.800*%', '%ADD11C,0.800*%', 'D10*']);
        furosPeca.forEach(([i, j]) => fcu.push(`X${c(X(i))}Y${c(Y(j))}D03*`));
        fcu.push('D11*');
        placa.trilhas.filter((t) => t.camada === 'top').forEach((t) => t.pontos.forEach(([i, j], k) => fcu.push(`X${c(X(i))}Y${c(Y(j))}D0${k ? 1 : 2}*`)));
        fcu.push('M02*');
        return { 'placa-F_Cu.gtl': fcu.join('\n') + '\n', 'placa-B_Cu.gbl': cu.join('\n') + '\n', 'placa-F_SilkS.gto': sk.join('\n') + '\n', ...(placa.pecas.some((pc) => pc.face === 'baixo') ? { 'placa-B_SilkS.gbo': skb.join('\n') + '\n' } : {}), 'placa-Edge_Cuts.gm1': ct.join('\n') + '\n', 'placa.drl': drl.join('\n') + '\n' };
    }

    /** .zip sem compressão (método "store") com os arquivos de texto: { nome: texto } → Uint8Array. */
    function zip(arquivos) {
        const enc = (t) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(t) : Uint8Array.from(Buffer.from(t, 'utf8')));
        const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
        const crc = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
        const partes = [], central = [];
        let off = 0;
        const u16 = (v) => [v & 255, (v >>> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
        Object.entries(arquivos).forEach(([nome, txt]) => {
            const dados = enc(txt), n = enc(nome), k = crc(dados);
            const loc = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(k), u32(dados.length), u32(dados.length), u16(n.length), u16(0));
            partes.push(Uint8Array.from(loc), n, dados);
            central.push(Uint8Array.from([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(k), u32(dados.length), u32(dados.length), u16(n.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), n);
            off += loc.length + n.length + dados.length;
        });
        const tamC = central.reduce((a, b) => a + b.length, 0);
        const fim = Uint8Array.from([].concat(u32(0x06054b50), u16(0), u16(0), u16(Object.keys(arquivos).length), u16(Object.keys(arquivos).length), u32(tamC), u32(off), u16(0)));
        const tudo = partes.concat(central, [fim]), out = new Uint8Array(tudo.reduce((a, b) => a + b.length, 0));
        let p = 0; tudo.forEach((b) => { out.set(b, p); p += b.length; });
        return out;
    }

    /**
     * Gabarito para imprimir em 1:1: as barras dos módulos cuja distância entre fileiras muda (ESP32, NodeMCU, Blue Pill)
     * em cada largura possível, e o Uno. Encaixe a placa (ou os pinos dela) no papel e veja qual largura bate.
     */
    function gabarito() {
        const ids = Object.keys(P.PLACAS).filter((k) => { const p = P.PLACAS[k]; return p.modulo && (p.larguras || p.conferir); });
        const blocos = [];
        ids.forEach((k) => { const p = P.PLACAS[k]; (p.larguras || [P.largura(p)]).forEach((l) => blocos.push({ p: P.comLargura(p, l), nome: p.nome, l })); });
        const svgs = blocos.map(({ p, nome, l }) => {
            const peg = moduloPeg(p), xs = peg.pads.map((q) => q.dx), ys = peg.pads.map((q) => q.dy);
            const x0 = Math.min(...xs), y0 = Math.min(...ys), w = (Math.max(...xs) - x0) * PASSO + 8, h = (Math.max(...ys) - y0) * PASSO + 14;
            const furos = peg.pads.map((q) => `<circle cx="${((q.dx - x0) * PASSO + 4).toFixed(2)}" cy="${((q.dy - y0) * PASSO + 10).toFixed(2)}" r="0.55" fill="#000"/><circle cx="${((q.dx - x0) * PASSO + 4).toFixed(2)}" cy="${((q.dy - y0) * PASSO + 10).toFixed(2)}" r="1.1" fill="none" stroke="#000" stroke-width="0.15"/>`).join('');
            const tit = `${nome}${l ? ` — fileiras a ${(l / 10).toFixed(1).replace('.', ',')}" (${(l * PASSO).toFixed(2).replace('.', ',')} mm)` : ''}`;
            return `<figure><svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(1)}mm" height="${h.toFixed(1)}mm" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" font-family="Arial">
                <rect x="0.1" y="0.1" width="${(w - 0.2).toFixed(1)}" height="${(h - 0.2).toFixed(1)}" fill="none" stroke="#999" stroke-width="0.15" stroke-dasharray="1 1"/>
                <text x="2" y="4" font-size="2.2" font-weight="bold">${esc(nome.split(' (')[0])}</text><text x="2" y="7" font-size="2">${l ? esc(`${(l / 10).toFixed(1).replace('.', ',')}" = ${(l * PASSO).toFixed(2).replace('.', ',')} mm`) : 'conferir'}</text>${furos}</svg><figcaption>${esc(tit)}</figcaption></figure>`;
        });
        return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Gabarito dos módulos</title>
            <style>@page{size:A4;margin:10mm}body{font-family:Arial,sans-serif;font-size:9pt;margin:0}h1{font-size:12pt}figure{display:inline-block;margin:0 3mm 4mm 0;vertical-align:top;page-break-inside:avoid}figcaption{font-size:8pt;max-width:60mm}</style></head>
            <body><h1>Gabarito 1:1 — imprima em 100 % (sem "ajustar à página") e confira: a régua abaixo deve medir 100 mm</h1>
            <svg xmlns="http://www.w3.org/2000/svg" width="104mm" height="8mm" viewBox="0 0 104 8"><line x1="2" y1="4" x2="102" y2="4" stroke="#000" stroke-width="0.3"/>${Array.from({ length: 11 }, (_, i) => `<line x1="${2 + i * 10}" y1="1.5" x2="${2 + i * 10}" y2="6.5" stroke="#000" stroke-width="0.3"/>`).join('')}<text x="52" y="7.8" font-size="2" text-anchor="middle">100 mm</text></svg>
            <p>Encaixe os pinos da sua placa nos furos (ou ponha a placa por cima): a largura em que as duas fileiras batem é a da sua placa. Depois escolha essa largura na janela da placa perfurada ou nas propriedades do microcontrolador.</p>
            ${svgs.join('')}<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`;
    }

    /** Lista de materiais agrupada (mesmo valor e encapsulamento = uma linha), em CSV com ";" (Excel em português). */
    function materiaisCSV(placa, esf, fs = 1.25) {
        const q = (t) => '"' + String(t).replace(/"/g, '""') + '"';
        const linhas = [['Quantidade', 'Peça', 'Valor', 'Encapsulamento', 'Tensão máx.', 'Corrente', 'Potência', 'Frequência', `Comprar (≥ ${Math.round((Math.max(1.25, fs) - 1) * 100)} % acima)`, 'Referências'].map(q).join(';')];
        legenda(placa, esf || {}, fs).forEach((g) => linhas.push([g.refs.length, q(g.tipo), q(g.valor), q(g.enc), q(g.ten), q(g.cor), q(g.pot), q(g.freq), q(g.esp), q(g.refs.join(', '))].join(';')));
        const furos = placa.N * (placa.M || placa.N);
        linhas.push([1, q('Placa perfurada'), q(placa.nome || '10 × 10 cm'), q(`${placa.N} × ${placa.M || placa.N} furos (${furos})`), q(''), q(''), q(''), q(''), q(''), q('')].join(';'));
        if (placa.jumpers.length || (placa.pontes || []).length) linhas.push([placa.jumpers.length + (placa.pontes || []).length, q('Fio jumper'), q(''), q('fio rígido 0,5 mm'), q(''), q(''), q(''), q(''), q(''), q('')].join(';'));
        return linhas.join('\r\n') + '\r\n';
    }

    /** A polilinha cabe para a rede? (só furos da matriz, sem pad nem trilha de outra rede) */
    function trilhaValida(placa, rede, pontos, ignorar) {
        const N = placa.N, M = placa.M || N, ocup = new Map();
        placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = girarPad(p.dx, p.dy, pc.rot); ocup.set((pc.x + dx) + ',' + (pc.y + dy), p.rede || '#'); }); });
        placa.trilhas.forEach((t) => { if (t === ignorar || t.camada === 'top') return; celulas(t.pontos).forEach((c) => { const k = c.join(','); if (!ocup.has(k)) ocup.set(k, t.rede); }); });
        // trilha à mão: pode correr em paralelo a outra (fileira vizinha, 2,54 mm); só não pode usar furo de outra ligação.
        // (o roteamento automático continua preferindo deixar um furo de folga)
        return celulas(pontos).every(([x, y]) => {
            if (x < 0 || y < 0 || x >= N || y >= M) return false;
            const d = ocup.get(x + ',' + y);
            return d === undefined || d === rede;
        });
    }
    /** Canto mais perto de um furo (para encaixar o borne arrastado), até 4 furos de distância. */
    function cantoPerto(placa, x, y) {
        const N = placa.N, M = placa.M || N;
        let melhor = null;
        Object.entries(CANTOS).forEach(([k, c]) => { const [cx, cy] = c.pos(N, M), d = Math.abs(cx - x) + Math.abs(cy + 1 - y); if (d <= 4 && (!melhor || d < melhor.d)) melhor = { k, d }; });
        return melhor && melhor.k;
    }
    const API = { chanfrar, encDimensionado, opcoesEnc, encAuto, personalizada, furosNaMedida, barramentos, virarPeg, pivoGiro, girarEmVolta, verificar, centroPeca, fioCimaValido, sobreposicao, e24, dimensionar, ocupacaoJusta, legenda, legendaHtml, corpoMm, refDentro, pecasSobreTrilhas, simplificar, limparTrajeto, trilhaValida, cantoPerto, CANTOS, celulas, ladoFaixa, gabarito, materiaisCSV, pegada, redes, montar, svg, listaMateriais, extensao, girarPad, cabe, ocupacao, margens, gerber, zip, TAMANHOS, N_FUROS, PASSO, PLACA_MM };
    if (nodeJS) module.exports = API;
    else raiz.Perfurada = API;
})(typeof window !== 'undefined' ? window : globalThis);
