/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Subcircuitos prontos (menu do botão direito no esquema): os blocos das aulas de Eletrônica Embarcada para
 * Agricultura (UFPel) — proteção de entradas e saídas, isolamento galvânico, acionamento de cargas indutivas e
 * relés, chaveamento de cargas CC (low-side e high-side), conversão de nível, condicionamento de sinais e
 * alimentação. Cada um é um esquemático comum com portas (entradas à esquerda, saídas à direita).
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;

    /** Monta um esquemático: as funções devolvem os pinos do que criaram, para ligar os fios neles. */
    function montar(fazer) {
        const els = [], cont = {};
        const id = (l) => { cont[l] = (cont[l] || 0) + 1; return l + cont[l]; };
        const bip = (tipo, l, a, b, props) => { els.push({ id: id(l), tipo, p: [a.slice(), b.slice()], props: Object.assign(JSON.parse(JSON.stringify(C.DEFS[tipo].props || {})), props || {}) }); return [a, b]; };
        const pos = (tipo, l, p, rot, props, extra) => {
            const el = Object.assign({ id: id(l), tipo, pos: p.slice(), rot: rot || 0, props: Object.assign(JSON.parse(JSON.stringify(C.DEFS[tipo].props || {})), props || {}) }, extra || {});
            els.push(el);
            return C.pinos(el, api.lib);
        };
        const api = {
            lib: null,
            R: (a, b, v) => bip('resistor', 'R', a, b, { R: v }),
            Cap: (a, b, v) => bip('capacitor', 'C', a, b, { C: v }),
            Ce: (a, b, v) => bip('eletrolitico', 'C', a, b, { C: v }),
            D: (a, b, m) => bip('diodo', 'D', a, b, { modelo: m || '' }),
            Z: (a, b, bv) => bip('zener', 'DZ', a, b, { ajustes: 'BV=' + bv }),
            /** fio em vários trechos: cada ponto é ponta de trecho (junções só nas pontas) */
            W: (...pts) => { for (let i = 1; i < pts.length; i++) els.push({ id: id('W'), tipo: 'fio', p: [pts[i - 1].slice(), pts[i].slice()], props: { R: '0' } }); },
            P: (nome, dir, p) => { els.push({ id: id('P'), tipo: 'porta', pos: p.slice(), rot: 0, props: { nome, direcao: dir } }); return p; },
            Q: (tipo, p, rot, modelo, esp, ajustes) => pos(tipo, tipo === 'nmos' || tipo === 'pmos' ? 'M' : 'Q', p, rot, { modelo: modelo || '', ajustes: ajustes || '' }, esp ? { esp: true } : null),
            U: (p, props) => pos('ampop', 'U', p, 0, props),
            X: (modelo, p, pinos) => pos('caixa', 'U', p, 0, { modelo, simbolo: 'caixa', pinos }),
            K: (p) => pos('rele', 'K', p, 0, { Rb: '70', Ion: '40m', Ioff: '15m' }),
            T: (p, txt) => { els.push({ id: id('TXT'), tipo: 'texto', pos: p.slice(), rot: 0, props: { texto: txt } }); }
        };
        fazer(api);
        return { els };
    }

    const PRONTOS = [];
    const def = (grupo, nome, desc, fazer) => PRONTOS.push({ grupo, nome, desc, pronto: true, interno: montar(fazer) });

    // ------------------------------------------------------------ condicionamento de sinais (entradas analógicas)
    def('Condicionamento de sinais', 'Divisor para ADC (0–10 V → 0–3,3 V)', 'Sensor 0–10 V na entrada analógica do ESP32: divisor 20 k/10 k (÷3) e filtro de 100 nF contra ruído (fc ≈ 240 Hz).', (s) => {
        s.P('IN', 'entrada', [64, 96]); s.P('GND', 'entrada', [64, 224]); s.P('ADC', 'saida', [352, 96]);
        s.R([64, 96], [192, 96], '20k'); s.R([192, 96], [192, 224], '10k'); s.Cap([272, 96], [272, 224], '100n');
        s.W([192, 96], [272, 96], [352, 96]); s.W([64, 224], [192, 224], [272, 224]);
    });
    def('Condicionamento de sinais', 'Entrada 4–20 mA (resistor shunt)', 'Sensor em laço de corrente: 150 Ω converte 4–20 mA em 0,6–3,0 V; filtro RC 1 k/100 nF e zener de 3,6 V protegem o ADC.', (s) => {
        s.P('I+', 'entrada', [64, 96]); s.P('GND', 'entrada', [64, 256]); s.P('ADC', 'saida', [400, 96]);
        s.R([128, 96], [128, 256], '150'); s.R([128, 96], [256, 96], '1k'); s.Cap([256, 96], [256, 256], '100n'); s.Z([336, 256], [336, 96], '3.6');
        s.W([64, 96], [128, 96]); s.W([256, 96], [336, 96], [400, 96]); s.W([64, 256], [128, 256], [256, 256], [336, 256]);
    });
    def('Condicionamento de sinais', 'Filtro RC + buffer (amp-op seguidor)', 'Passa-baixas RC (10 k/100 nF, fc ≈ 160 Hz) seguido de seguidor de tensão: o ADC vê baixa impedância e o filtro não é carregado.', (s) => {
        s.P('IN', 'entrada', [64, 112]); s.P('GND', 'entrada', [64, 240]); s.P('OUT', 'saida', [416, 96]);
        const [o, mais, menos] = s.U([256, 96], { vmax: '3.3', vmin: '0' });
        s.R([64, 112], [176, 112], '10k'); s.Cap([176, 112], [176, 240], '100n');
        s.W([176, 112], mais); s.W(menos, [menos[0], 48], [352, 48], [352, o[1]]); s.W(o, [352, o[1]], [416, 96]); s.W([64, 240], [176, 240]);
    });
    def('Condicionamento de sinais', 'Amplificador de instrumentação (3 amp-ops)', 'Diferencial de alta impedância para pontes e células de carga: G = 1 + 2·10 k/Rg (Rg = 2,2 k → G ≈ 10,1), saída sobre REF.', (s) => {
        s.P('IN−', 'entrada', [64, 96]); s.P('IN+', 'entrada', [64, 352]); s.P('REF', 'entrada', [64, 448]); s.P('OUT', 'saida', [640, 208]);
        const a1 = s.U([208, 80], { vmax: '12', vmin: '-12' });   // saída (256,80), + (176,96), − (176,64)
        const a2 = s.U([208, 336], { vmax: '12', vmin: '-12' });  // saída (256,336), + (176,352), − (176,320)
        s.W([64, 96], a1[1]); s.W([64, 352], a2[1]);
        // realimentação de A1 e A2 (10 k) e Rg entre as entradas −
        s.W(a1[2], [176, 32]); s.R([176, 32], [304, 32], '10k'); s.W([304, 32], [304, 80]); s.W(a1[0], [304, 80]);
        s.W(a2[2], [176, 288]); s.R([176, 288], [304, 288], '10k'); s.W([304, 288], [304, 336]); s.W(a2[0], [304, 336]);
        s.W([176, 32], [128, 32], [128, 160]); s.R([128, 160], [128, 256], '2.2k'); s.W([128, 256], [128, 288], [176, 288]);
        // estágio diferencial (A3): 10 k em todos
        const a3 = s.U([528, 208], { vmax: '12', vmin: '-12' });  // saída (576,208), + (496,224), − (496,192)
        s.R([304, 80], [416, 80], '10k'); s.W([416, 80], [416, 192], a3[2]);
        s.W(a3[2], [496, 144]); s.R([496, 144], [608, 144], '10k'); s.W([608, 144], [608, 208]); s.W(a3[0], [608, 208], [640, 208]);
        s.R([304, 336], [416, 336], '10k'); s.W([416, 336], [464, 336], [464, 224], a3[1]);
        s.R([464, 336], [464, 448], '10k'); s.W([64, 448], [464, 448]);
    });

    // ------------------------------------------------------------ proteção de entradas e saídas
    def('Proteção', 'Proteção de entrada digital (GPIO)', 'Resistor série 1 k, diodos Schottky de grampeamento para 3V3 e GND, TVS (zener 3,6 V) e capacitor de 10 nF contra surtos e ruído no cabo.', (s) => {
        s.P('3V3', 'entrada', [64, 64]); s.P('IN', 'entrada', [64, 160]); s.P('GND', 'entrada', [64, 288]); s.P('GPIO', 'saida', [448, 160]);
        s.R([64, 160], [192, 160], '1k');
        s.D([192, 160], [192, 64], '1N5819'); s.W([64, 64], [192, 64]);
        s.D([256, 288], [256, 160], '1N5819');
        s.Z([320, 288], [320, 160], '3.6'); s.Cap([384, 160], [384, 288], '10n');
        s.W([192, 160], [256, 160], [320, 160], [384, 160], [448, 160]); s.W([64, 288], [256, 288], [320, 288], [384, 288]);
    });
    def('Proteção', 'Proteção de alimentação (inversão + sobretensão)', 'Diodo Schottky em série contra inversão de polaridade, TVS (zener 15 V) contra surtos e desacoplamento 10 µF + 100 nF na saída.', (s) => {
        s.P('VIN', 'entrada', [64, 96]); s.P('GND', 'entrada', [64, 256]); s.P('VOUT', 'saida', [448, 96]);
        s.D([64, 96], [192, 96], '1N5819'); s.Z([256, 256], [256, 96], '15'); s.Ce([320, 96], [320, 256], '10u'); s.Cap([384, 96], [384, 256], '100n');
        s.W([192, 96], [256, 96], [320, 96], [384, 96], [448, 96]); s.W([64, 256], [256, 256], [320, 256], [384, 256]);
    });
    def('Proteção', 'Entrada isolada com optoacoplador (PC817)', 'Isolamento galvânico de um sinal de campo de 12–24 V: 2,2 k limita a corrente do LED; do lado do ESP32, pull-up de 10 k (GPIO vai a 0 quando a entrada está ligada).', (s) => {
        s.P('IN+', 'entrada', [64, 160]); s.P('IN−', 'entrada', [64, 288]); s.P('3V3', 'entrada', [64, 64]); s.P('GND', 'entrada', [400, 128]); s.P('GPIO', 'saida', [560, 208]);
        const [a, k, e, c] = s.X('PC817', [288, 192], 'A, K, E, C'); // A (216,176) K (216,208) | E (360,176) C (360,208)
        s.R([64, 160], [176, 160], '2.2k'); s.W([176, 160], [176, a[1]], a);
        s.W([64, 288], [176, 288], [176, k[1]], k);
        s.W(e, [400, e[1]], [400, 128]);
        s.W([64, 64], [480, 64]); s.R([480, 64], [480, c[1]], '10k'); s.W(c, [480, c[1]], [560, 208]);
    });

    // ------------------------------------------------------------ acionamento de cargas
    def('Acionamento de cargas', 'Driver low-side N-MOSFET + diodo de roda livre', 'Válvula solenoide, bomba ou motor CC: N-MOSFET com resistor de porta 100 Ω e pull-down 10 k; o diodo devolve a energia da indutância ao desligar. Carga entre CARGA+ e CARGA−.', (s) => {
        s.P('VCARGA', 'entrada', [64, 64]); s.P('GPIO', 'entrada', [64, 192]); s.P('GND', 'entrada', [64, 320]);
        s.P('CARGA+', 'saida', [448, 64]); s.P('CARGA−', 'saida', [448, 160]);
        const [d, g, so] = s.Q('nmos', [256, 192], 0, 'MOSFET_N_GENERICO', false, 'VTO=1.2 KP=5'); // nível lógico (porta de 3,3 V) // D (272,160) G (224,192) S (272,224)
        s.R([64, 192], [160, 192], '100'); s.W([160, 192], g); s.R([160, 192], [160, 320], '10k');
        s.W(so, [272, 320]); s.W([64, 320], [160, 320], [272, 320]);
        s.W(d, [368, 160], [448, 160]); s.D([368, 160], [368, 64], '1N4007'); s.W([64, 64], [368, 64], [448, 64]);
    });
    def('Acionamento de cargas', 'Chave high-side P-MOSFET + NPN', 'Liga o positivo da carga (12 V) com sinal de 3,3 V: o NPN puxa a porta do P-MOSFET para o GND; o pull-up de 10 k o desliga. Carga entre SAÍDA e GND.', (s) => {
        s.P('VIN', 'entrada', [64, 64]); s.P('GPIO', 'entrada', [64, 288]); s.P('GND', 'entrada', [64, 400]); s.P('SAÍDA', 'saida', [480, 160]);
        const [dr, gp, fo] = s.Q('pmos', [336, 128], 2, 'MOSFET_P_GENERICO', true, 'VTO=-2 KP=2'); // dreno embaixo, porta à esquerda, fonte em cima
        s.W([64, 64], [240, 64], [fo[0], 64], fo);
        s.R([240, 64], [240, gp[1]], '10k'); s.W([240, gp[1]], gp);
        const [cq, bq, eq] = s.Q('npn', [224, 288], 0, '2N3904');  // C (240,256) B (192,288) E (240,320)
        s.R([240, gp[1]], [240, cq[1]], '1k');
        s.R([64, 288], [160, 288], '10k'); s.W([160, 288], bq);
        s.W(eq, [240, 400]); s.W([64, 400], [240, 400]);
        s.W(dr, [480, dr[1]]);
    });
    def('Acionamento de cargas', 'Acionamento de relé (NPN + diodo de roda livre)', 'Relé de 5 V acionado pelo GPIO: base com 1 k e pull-down de 10 k, diodo 1N4007 em antiparalelo com a bobina. Contatos COM, NA e NF isolados.', (s) => {
        s.P('VCC', 'entrada', [64, 64]); s.P('GPIO', 'entrada', [64, 288]); s.P('GND', 'entrada', [64, 384]);
        s.P('COM', 'saida', [576, 176]); s.P('NA', 'saida', [576, 144]); s.P('NF', 'saida', [576, 208]);
        const [b1, b2, com, na, nf] = s.K([400, 176]);                // bobina (352,160)/(352,192); COM (448,176) NA (448,144) NF (448,208)
        s.W([64, 64], [256, 64], [352, 64], b1);
        s.D([256, 192], [256, 64], '1N4007'); s.W([256, 192], b2);
        const [cq, bq, eq] = s.Q('npn', [336, 288], 0, 'BC548');      // C (352,256) B (304,288) E (352,320)
        s.W(b2, cq);
        s.R([64, 288], [208, 288], '1k'); s.W([208, 288], bq); s.R([208, 288], [208, 384], '10k');
        s.W(eq, [352, 384]); s.W([64, 384], [208, 384], [352, 384]);
        s.W(com, [576, 176]); s.W(na, [512, 144], [576, 144]); s.W(nf, [512, 208], [576, 208]);
    });

    // ------------------------------------------------------------ interface e alimentação
    def('Interface e alimentação', 'Conversor de nível bidirecional 3,3 V ↔ 5 V', 'Para I²C/UART entre ESP32 e módulos de 5 V: N-MOSFET (tipo BSS138) com a porta em 3V3 e pull-ups de 10 k nos dois lados; o diodo de corpo é desenhado à parte.', (s) => {
        s.P('3V3', 'entrada', [64, 64]); s.P('LV', 'entrada', [64, 224]); s.P('5V', 'saida', [480, 64]); s.P('HV', 'saida', [480, 224]);
        const [dr, gt, fo] = s.Q('nmos', [272, 208], 1, 'MOSFET_N_GENERICO', false, 'VTO=1.3 KP=0.5'); // tipo BSS138 // D (304,224) G (272,176) S (240,224)
        s.W([64, 64], [160, 64], [272, 64], gt);
        s.R([160, 64], [160, 224], '10k'); s.W([64, 224], [160, 224], fo);
        s.R([368, 64], [368, 224], '10k'); s.W([368, 64], [480, 64]); s.W(dr, [368, 224], [480, 224]);
        s.D([240, 224], [240, 304], '1N4148'); s.W([240, 304], [304, 304], dr); // diodo de corpo: anodo na fonte, catodo no dreno
    });
    def('Interface e alimentação', 'Regulador 5 V com desacoplamento', 'Regulador linear de 5 V com 10 µF + 100 nF na entrada e na saída (bateria, painel solar ou fonte de 7–12 V).', (s) => {
        s.P('VIN', 'entrada', [64, 96]); s.P('GND', 'entrada', [64, 256]); s.P('5V', 'saida', [544, 96]);
        const [i, gnd, o] = s.X('REG_5V', [304, 112], 'IN, GND, OUT');               // IN (232,96) GND (232,128) OUT (376,96)
        s.Ce([128, 96], [128, 256], '10u'); s.Cap([176, 96], [176, 256], '100n');
        s.W([64, 96], [128, 96], [176, 96], i); s.W(gnd, [208, gnd[1]], [208, 256]);
        s.Ce([432, 96], [432, 256], '10u'); s.Cap([480, 96], [480, 256], '100n');
        s.W(o, [432, 96], [480, 96], [544, 96]); s.W([64, 256], [128, 256], [176, 256], [208, 256], [432, 256], [480, 256]);
    });

    if (nodeJS) module.exports = PRONTOS; else raiz.SubcircuitosProntos = PRONTOS;
})(typeof window !== 'undefined' ? window : globalThis);
