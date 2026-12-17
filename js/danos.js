/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Componentes que queimam: limites de operação (folha de dados ou valor nominal), verificação a cada passo do motor e a
 * animação da explosão no esquema.
 *  - Acima do limite: aviso (uma vez). Bem acima (2× a potência ou a corrente, 1,5× a tensão, polaridade invertida no
 *    eletrolítico, porta do MOSFET rompida, alimentação do CI acima do máximo): o componente queima, explode no desenho e
 *    sai do circuito (fica aberto) até reiniciar a simulação ou mudar um valor dele.
 *  - As grandezas passam por um filtro de primeira ordem (constante de tempo de alguns ms de tempo simulado), como o
 *    aquecimento: um pico curto não queima, um excesso que dura queima.
 *  - Dentro de um subcircuito, quem queima é a peça de dentro, e a caixa explode junto (vista de fora).
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const S = nodeJS ? require('./spice.js') : raiz.Spice;
    const val = (x, padrao) => { const v = S.valor(String(x ?? '')); return isFinite(v) && v > 0 ? v : padrao; };
    const fmt = (v, u) => S.formatar(v, u);

    // ---------------------------------------------------------------- limites da folha de dados (sem dissipador)
    // diodos: corrente média máxima (A), potência (W)
    const DIODOS = {
        '1N4148': [0.3, 0.5], '1N914': [0.3, 0.5], '1N4001': [1, 3], '1N4002': [1, 3], '1N4003': [1, 3], '1N4004': [1, 3], '1N4005': [1, 3], '1N4006': [1, 3], '1N4007': [1, 3],
        'UF4007': [1, 3], '1N5817': [1, 1.25], '1N5818': [1, 1.25], '1N5819': [1, 1.25], '1N5822': [3, 2.5], '1N5408': [3, 6.25], 'FR107': [1, 3]
    };
    // BJT: Ic máx (A), potência (W, ar livre), VCEO (V)
    const BJTS = {
        '2N3904': [0.2, 0.625, 40], '2N3906': [0.2, 0.625, 40], 'BC547': [0.1, 0.5, 45], 'BC548': [0.1, 0.5, 30], 'BC549': [0.1, 0.5, 30], 'BC557': [0.1, 0.5, 45], 'BC558': [0.1, 0.5, 30],
        'BC337': [0.8, 0.625, 45], 'BC327': [0.8, 0.625, 45], '2N2222': [0.8, 0.5, 30], '2N2222A': [0.8, 0.5, 40], 'PN2222A': [1, 0.625, 40], '2N2907': [0.6, 0.4, 40],
        'BD139': [1.5, 1.25, 80], 'BD140': [1.5, 1.25, 80], 'TIP31C': [3, 2, 100], 'TIP32C': [3, 2, 100], 'TIP41C': [6, 2, 100], 'TIP42C': [6, 2, 100],
        'TIP120': [5, 2, 60], 'TIP122': [5, 2, 100], 'TIP125': [5, 2, 60], 'TIP127': [5, 2, 100], '2N3055': [15, 3, 60]
    };
    // MOSFET: Id máx (A, ar livre limitado pela potência), potência (W, ar livre), VDS (V), VGS máx (V)
    const MOSFETS = {
        '2N7000': [0.2, 0.4, 60, 20], 'BS170': [0.5, 0.83, 60, 20], 'BSS138': [0.22, 0.36, 50, 20], 'IRF540': [28, 2, 100, 20], 'IRF540N': [33, 2, 100, 20],
        'IRF520': [9.2, 2, 100, 20], 'IRF530': [14, 2, 100, 20], 'IRFZ44N': [49, 2, 55, 20], 'IRLZ44N': [47, 2, 55, 16], 'IRF3205': [110, 2, 55, 20], 'IRF9540': [19, 2, 100, 20], 'IRF9540N': [23, 2, 100, 20]
    };
    const PADRAO = { diodo: [1, 1], bjt: [0.5, 0.5, 40], mos: [2, 1, 60, 20] };

    /** Pares de pinos com tensão máxima nos CIs (comentário "* limites: VCC-GND 32; ..." no .subckt) e valores conhecidos. */
    const CIS = { LM358: [['VCC', 'GND', 32]], LM324: [['VCC', 'GND', 32]], LM555: [['VCC', 'GND', 16]], NE555: [['VCC', 'GND', 16]], CD4066: [['VDD', 'VSS', 18]], ULN2003: [['COM', 'GND', 50]], ULN2803: [['COM', 'GND', 50]] };
    /**
     * Sobrecarga dos CIs, pelas folhas de dados:
     *  - saidas: [regex do primitivo interno, máximo absoluto (A), nome]; avisa acima do máximo e queima acima de 1,2× (o
     *    que passa do máximo absoluto estraga com o tempo).
     *  - estagios: saídas em que a potência é (VCC − Vsaída)·I ao fornecer e (Vsaída − GND)·I ao drenar (o modelo
     *    comportamental não tem o transistor de saída).
     *  - pmax: potência do encapsulamento DIP a 25 °C (TJ máx. 150 °C); avisa acima dela e queima acima de 1,4× (TJ ≈ 200 °C).
     * LM358 (TI LM358-N): PDIP 830 mW, curto na saída ~40 mA (limitado; contínuo até V+ ≤ 15 V). NE555/LM555 (TI): saída ±200 mA
     * recomendado, ±225 mA máximo absoluto, LM555CN 1180 mW. CD4066B (TI/National): ±10 mA em qualquer entrada, DIP 700 mW.
     * ULN2003A (TI): 500 mA por Darlington (e no diodo), N 1150 mW. LM324 e ULN2803 seguem os irmãos (1,13 W e 1,15 W: confira).
     */
    const CIS_SAIDAS = {
        LM358: { estagios: [/\.BOUT$/], pmax: 0.83 },
        LM324: { estagios: [/\.BOUT$/], pmax: 1.13 },
        LM555: { saidas: [[/\.RO$/, 0.225, 'saída (pino 3, máx. absoluto ±225 mA)'], [/\.S1$/, 0.225, 'descarga (pino 7)']], estagios: [/\.RO$/], pmax: 1.18 },
        CD4066: { saidas: [[/\.S\d$/, 0.01, 'chave (máx. absoluto ±10 mA)']], pmax: 0.7 },
        ULN2003: { saidas: [[/\.Q2$/, 0.5, 'canal (máx. 500 mA)']], pmax: 1.15 },
        ULN2803: { saidas: [[/\.Q2$/, 0.5, 'canal (máx. 500 mA)']], pmax: 1.15 }
    };

    /**
     * Limites do componente (ou null se não queima): pmax (W), imax (A), vmax (V, módulo), vrev (V, reversa máxima),
     * vgs (V), vce (V), pares [[i, j, Vmax, rótulo]] e nome do limite para o aviso.
     */
    function limites(el, lib) {
        const p = el.props || {}, m = String(p.modelo || '').toUpperCase();
        switch (el.tipo) {
            case 'resistor': return { pmax: val(p.Pn, 0.25), fonte: 'potência nominal' };
            case 'potenciometro': return { pmax: val(p.Pn, 0.5), fonte: 'potência nominal' };
            case 'capacitor': return { vmax: val(p.Vn, 50), fonte: 'tensão nominal' };
            case 'eletrolitico': return { vmax: val(p.Vn, 25), vrev: 1.5, fonte: 'tensão nominal' };
            case 'led': return { imax: 0.05, vrev: 5, fonte: 'máximo absoluto do LED' };
            case 'diodo': { const [i, w] = DIODOS[m] || PADRAO.diodo; return { imax: i, pmax: w, fonte: DIODOS[m] ? m : 'diodo genérico' }; }
            case 'zener': return { pmax: val(p.Pz, 0.5), fonte: 'potência do zener' };
            case 'npn': case 'pnp': { const [i, w, v] = BJTS[m] || PADRAO.bjt; return { imax: i, pmax: w, vce: v, fonte: BJTS[m] ? m + ' (sem dissipador)' : 'transistor genérico' }; }
            case 'nmos': case 'pmos': { const [i, w, v, g] = MOSFETS[m] || PADRAO.mos; return { imax: i, pmax: w, vce: v, vgs: g, fonte: MOSFETS[m] ? m + ' (sem dissipador)' : 'MOSFET genérico' }; }
            case 'lampada': return { pmax: val(p.Pn, 5), vmax: 1.5 * val(p.Vn, 12), fonte: 'valores nominais da lâmpada' };
            case 'rele': {
                const r = C.DEFS.rele.RELES && C.DEFS.rele.RELES[p.modelo];
                return r ? { bobina: r.Vn, fonte: p.modelo } : null;
            }
            case 'caixa': {
                const sub = lib && m && lib.subckt(m);
                if (!sub) return null;
                const lista = (sub.limites || CIS[m] || []).map(([a, b, v]) => [sub.pinos.indexOf(a), sub.pinos.indexOf(b), v, `${a}–${b}`]).filter(([i, j]) => i >= 0 && j >= 0);
                const so = CIS_SAIDAS[m];
                const alim = lista[0] ? [lista[0][0], lista[0][1]] : null; // VCC e GND (para a potência das saídas)
                return lista.length || so ? { pares: lista, saidas: so && so.saidas, estagios: so && so.estagios, alim, pkg: so && so.pmax, fonte: m } : null;
            }
            // ATmega328P (Microchip): 40 mA por pino e 200 mA nos pinos VCC/GND (máximos absolutos); ESP32 e outros: 40 mA
            case 'sensor': { // alimentação acima do máximo (folha de dados) queima o sensor
                const sd = C.DEFS.sensor, sm = sd.modelo(el), nn = sd.nomesPinosDe(el).length;
                if (sm.saida === 'V' || sm.saida === 'chaveAlim' || sm.saida === 'dig' || sm.saida === 'i2c') return { pares: [[0, sm.saida === 'i2c' ? 1 : nn - 1, sm.vabs || 1.2 * sm.vmax, 'alimentação']], fonte: `${el.props.modelo}: ${sm.vabs ? 'máximo absoluto' : 'máximo de operação + 20 %'}` };
                if (sm.saida === 'I') return { pares: [[0, 1, sm.vabs, 'tensão no transmissor']], fonte: 'transmissor 4–20 mA' };
                if (sm.vmax) return { pares: [[0, 1, sm.vmax, 'tensão']], fonte: el.props.modelo };
                return null;
            }
            case 'dcdc': { // entrada acima do máximo absoluto do CI (folha de dados) queima o módulo
                const md = C.DEFS.dcdc && C.DEFS.dcdc.MODELOS[p.modelo];
                return md ? { pares: [[0, 1, md.vin[2], 'entrada IN+/IN−'], [2, 3, md.vout[1] * 1.15, 'saída OUT+/OUT−']], fonte: `${p.modelo}: máximo absoluto` } : null;
            }
            case 'mcu': case 'arduino': return { saidas: [[null, 0.04, 'pino de E/S (máx. absoluto 40 mA)', 'PINO']], totalPinos: 0.2, fonte: 'microcontrolador' };
            default: return null;
        }
    }

    /**
     * Um passo: atualiza os filtros de x.dano e devolve { queima: motivo } ou { aviso: texto } (ou nada).
     * v = tensão principal (entre os 2 primeiros pinos; C–E/D–S nos transistores), i = corrente, p = potência.
     */
    function passo(x, m, dt, v, i, p) {
        const L = x.lim;
        if (!L || !(dt > 0)) return null;
        const d = x.dano || (x.dano = { p: 0, i: 0, v: 0, vr: 0, g: 0, avisou: false });
        const f = (ant, novo, tau) => ant + (novo - ant) * Math.min(1, dt / tau);
        d.p = f(d.p, Math.abs(p || 0), 0.01);       // aquecimento: ~10 ms
        d.i = f(d.i, Math.abs(i || 0), 0.005);
        d.v = f(d.v, Math.abs(v || 0), 0.002);
        d.vr = f(d.vr, Math.max(0, -(v || 0)), 0.02);
        const nos = x.nos;
        if (L.vgs !== undefined) d.g = f(d.g, Math.abs(m.v(nos[1]) - m.v(nos[2])), 0.001);
        // no texto vai o valor do momento (o filtro só decide quando queima)
        const W = (q) => fmt(q, 'W'), A = (q) => fmt(q, 'A'), V = (q) => fmt(q, 'V');
        const pa = Math.max(d.p, Math.abs(p || 0)), ia = Math.max(d.i, Math.abs(i || 0)), va = Math.max(d.v, Math.abs(v || 0)), vra = Math.max(d.vr, -(v || 0));
        if (L.pmax !== undefined && d.p > 2 * L.pmax) return { queima: `dissipava ${W(pa)}, mais que o dobro do máximo de ${W(L.pmax)} (${L.fonte})` };
        if (L.imax !== undefined && d.i > 2 * L.imax) return { queima: `corrente de ${A(ia)}, mais que o dobro do máximo de ${A(L.imax)} (${L.fonte})` };
        if (L.vmax !== undefined && d.v > 1.5 * L.vmax) return { queima: `tensão de ${V(va)}, acima de 1,5× a nominal de ${V(L.vmax)} (${L.fonte})` };
        if (L.vrev !== undefined && d.vr > L.vrev) return { queima: x.el.tipo === 'eletrolitico' ? `polaridade invertida: ${V(vra)} ao contrário (o eletrolítico estoura)` : `tensão reversa de ${V(vra)}, acima de ${V(L.vrev)} (${L.fonte})` };
        if (L.vce !== undefined && d.v > 1.2 * L.vce) return { queima: `${/mos/.test(x.el.tipo) ? 'VDS' : 'VCE'} de ${V(va)}, acima do máximo de ${V(L.vce)} (${L.fonte})` };
        if (L.vgs !== undefined && d.g > L.vgs) return { queima: `VGS de ${V(d.g)}: a porta rompeu (máximo ±${V(L.vgs)})` };
        if (L.bobina !== undefined) { const vb = Math.abs(m.v(nos[0]) - m.v(nos[1])); d.b = f(d.b || 0, vb, 0.02); if (d.b > 1.8 * L.bobina) return { queima: `bobina com ${V(Math.max(vb, d.b))}, para ${V(L.bobina)} nominais (${L.fonte})` }; if (d.b > 1.3 * L.bobina && !d.avisou) { d.avisou = true; return { aviso: `bobina com ${V(d.b)}, acima de 130 % dos ${V(L.bobina)} nominais` }; } }
        // sobrecarga dos CIs e dos pinos do microcontrolador (x.internos = primitivos do componente, ligados em app.js)
        if ((L.saidas || L.pkg || L.totalPinos) && x.internos) {
            d.s = d.s || {};
            let pk = 0, tot = 0;
            const vcc = L.alim ? m.v(nos[L.alim[0]]) : 0, gnd = L.alim ? m.v(nos[L.alim[1]]) : 0;
            for (const q of x.internos) {
                const vq = q.nos && q.nos.length >= 2 ? m.v(q.nos[0]) - m.v(q.nos[1]) : 0;
                if (L.pkg) {
                    if (L.estagios && L.estagios.some((re) => re.test(q.nome))) { const io = q.i || 0, vo = m.v(q.nos[1]); pk += io > 0 ? (vcc - vo) * io : (vo - gnd) * -io; }
                    else if (q.tipo === 'R' || q.tipo === 'D' || q.tipo === 'SWH') pk += Math.abs(vq * (q.i || 0));
                    else if (q.tipo === 'Q') pk += Math.abs((m.v(q.nos[0]) - m.v(q.nos[2])) * (q.ic || 0)) + Math.abs((m.v(q.nos[1]) - m.v(q.nos[2])) * (q.ib || 0));
                }
                if (q.tipo === 'PINO') tot += Math.abs(q.i || 0);
                if (!L.saidas) continue;
                for (const [re, im, nm, tipo] of L.saidas) {
                    if (tipo ? q.tipo !== tipo : !re.test(q.nome)) continue;
                    const ii = Math.abs(q.tipo === 'Q' ? q.ic || 0 : q.i || 0), k = q.nome;
                    d.s[k] = f(d.s[k] || 0, ii, 0.005);
                    const resto = q.nome.replace(/^X[^.]*\./, ''), mc = resto.match(/^X?(\w+)\.(ROUT|BOUT|Q2)$/) || resto.match(/^S(\d)$/);
                    const qual = mc ? (mc[2] ? `do canal ${mc[1]}` : `${mc[1]}`) : resto;
                    if (d.s[k] > 1.2 * im) return { queima: `sobrecarga: ${nm} ${qual} com ${A(Math.max(ii, d.s[k]))}, máximo ${A(im)} (${L.fonte})` };
                    if (d.s[k] > im && !d.avisou) { d.avisou = true; return { aviso: `${nm} ${qual} com ${A(ii)}: acima do máximo absoluto` }; }
                }
            }
            if (L.totalPinos) {
                d.tot = f(d.tot || 0, tot, 0.005);
                if (d.tot > 1.2 * L.totalPinos) return { queima: `sobrecarga: os pinos somavam ${A(Math.max(tot, d.tot))}, acima dos ${A(L.totalPinos)} dos pinos VCC/GND (${L.fonte})` };
            }
            if (L.pkg) {
                d.pk = f(d.pk || 0, pk, 0.05);
                if (d.pk > 1.4 * L.pkg) return { queima: `sobrecarga: o CI dissipava ${W(Math.max(pk, d.pk))}, acima dos ${W(L.pkg)} do encapsulamento (junção passa de ~200 °C) (${L.fonte})` };
                if (d.pk > L.pkg && !d.avisou) { d.avisou = true; return { aviso: `o CI dissipa ${W(pk)}, acima dos ${W(L.pkg)} do encapsulamento: esquenta` }; }
            }
        }
        if (L.pares) for (const [a, b, vm, nm] of L.pares) { const vv = Math.abs(m.v(nos[a]) - m.v(nos[b])); if (vv > vm) return { queima: `${nm} = ${V(vv)}, acima do máximo de ${V(vm)} (${L.fonte})` }; }
        if (!d.avisou) {
            let t = '';
            if (L.pmax !== undefined && d.p > L.pmax) t = `dissipa ${W(pa)}, acima de ${W(L.pmax)} (${L.fonte}): esquenta e queima com o tempo`;
            else if (L.imax !== undefined && d.i > L.imax) t = `corrente de ${A(ia)}, acima de ${A(L.imax)} (${L.fonte})`;
            else if (L.vmax !== undefined && d.v > L.vmax) t = `tensão de ${V(va)}, acima da nominal de ${V(L.vmax)}`;
            if (t) { d.avisou = true; return { aviso: t }; }
        }
        return null;
    }

    // ---------------------------------------------------------------- animação
    const DUR = 1.6; // s da explosão; depois fica a marca de queimado e um fio de fumaça
    function semente(id) { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
    function centro(el, lib) {
        const d = C.DEFS[el.tipo];
        if (d.bipolo && el.p) { const [[a, b], [c, e]] = el.p; return { x: (a + c) / 2, y: (b + e) / 2, r: 14 }; }
        try { const [x, y, w, h] = d.caixa(el, lib); return { x: x + w / 2, y: y + h / 2, r: Math.max(14, Math.min(70, Math.max(w, h) / 2)), box: [x, y, w, h] }; } catch (e) { return el.pos ? { x: el.pos[0], y: el.pos[1], r: 16 } : null; }
    }
    /** Desenha (coordenadas do esquema) a explosão de idade "a" segundos, ou a marca de queimado. */
    function desenhar(g, el, lib, q, agora) {
        const c = centro(el, lib);
        if (!c) return;
        const a = (agora - q.t) / 1000, R = c.r, rnd = semente(el.id + q.t);
        g.save();
        // marca de queimado (fuligem) — aparece já no começo e fica
        const fu = Math.min(1, a / 0.4);
        let gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, R * 1.3);
        gr.addColorStop(0, `rgba(30,20,12,${0.55 * fu})`); gr.addColorStop(0.6, `rgba(40,28,18,${0.3 * fu})`); gr.addColorStop(1, 'rgba(40,28,18,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, R * 1.3, 0, 7); g.fill();
        if (a < DUR) {
            // clarão
            if (a < 0.18) { const k = a / 0.18; g.fillStyle = `rgba(255,255,220,${0.9 * (1 - k)})`; g.beginPath(); g.arc(c.x, c.y, R * (0.6 + 2.2 * k), 0, 7); g.fill(); }
            // bola de fogo
            if (a < 0.9) {
                const k = a / 0.9, rr = R * (0.8 + 1.8 * Math.sqrt(k));
                gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, rr);
                gr.addColorStop(0, `rgba(255,240,150,${0.95 * (1 - k)})`); gr.addColorStop(0.35, `rgba(255,150,30,${0.85 * (1 - k)})`); gr.addColorStop(0.75, `rgba(200,40,10,${0.6 * (1 - k)})`); gr.addColorStop(1, 'rgba(120,20,0,0)');
                g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, rr, 0, 7); g.fill();
            }
            // fagulhas e estilhaços (com "gravidade")
            for (let k = 0; k < 18; k++) {
                const ang = rnd() * Math.PI * 2, vel = R * (2 + 3 * rnd()), vida = 0.5 + 0.6 * rnd();
                if (a > vida) continue;
                const s = a, x = c.x + Math.cos(ang) * vel * s, y = c.y + Math.sin(ang) * vel * s + 60 * s * s;
                const al = 1 - a / vida;
                if (k % 3) { g.strokeStyle = `rgba(255,${180 + 60 * rnd() | 0},60,${al})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(ang) * 6, y - Math.sin(ang) * 6); g.stroke(); }
                else { g.fillStyle = `rgba(40,30,25,${al})`; g.save(); g.translate(x, y); g.rotate(a * 12 + k); g.fillRect(-2.5, -1.5, 5, 3); g.restore(); }
            }
            // anel de choque
            if (a < 0.5) { const k = a / 0.5; g.strokeStyle = `rgba(255,200,120,${0.7 * (1 - k)})`; g.lineWidth = 2.5 * (1 - k) + 0.5; g.beginPath(); g.arc(c.x, c.y, R * (1 + 3 * k), 0, 7); g.stroke(); }
        }
        // fumaça: nuvens subindo (forte no começo, depois um fio contínuo)
        const nf = a < DUR ? 6 : 2;
        for (let k = 0; k < nf; k++) {
            const ciclo = a < DUR ? 2.4 : 3.2, fase = ((a + k * ciclo / nf) % ciclo) / ciclo;
            if (a < DUR && a + k * 0.1 < 0.15) continue;
            const x = c.x + (rnd() - 0.5) * R * 0.8 + Math.sin(fase * 6 + k) * 4, y = c.y - R * 0.3 - fase * R * 2.6, rr = R * (0.25 + 0.6 * fase) * (a < DUR ? 1 : 0.55);
            const al = (a < DUR ? 0.45 : 0.18) * Math.sin(Math.PI * fase);
            g.fillStyle = `rgba(90,90,90,${al})`; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
        }
        // contorno e etiqueta
        g.setLineDash([4, 3]); g.strokeStyle = '#b3261e'; g.lineWidth = 1.5;
        if (c.box) g.strokeRect(c.box[0] - 3, c.box[1] - 3, c.box[2] + 6, c.box[3] + 6); else { g.beginPath(); g.arc(c.x, c.y, R + 4, 0, 7); g.stroke(); }
        g.setLineDash([]);
        g.font = 'bold 10px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.textBaseline = 'bottom';
        const ty = (c.box ? c.box[1] : c.y - R) - 6, txt = q.caixa ? 'QUEIMOU POR DENTRO' : 'QUEIMADO';
        const w = g.measureText(txt).width + 8;
        g.fillStyle = '#b3261e'; g.fillRect(c.x - w / 2, ty - 12, w, 13); g.fillStyle = '#fff'; g.fillText(txt, c.x, ty);
        g.restore();
    }

    const API = { limites, passo, desenhar, DUR, DIODOS, BJTS, MOSFETS, CIS };
    if (nodeJS) module.exports = API; else raiz.Danos = API;
})(typeof window !== 'undefined' ? window : globalThis);
