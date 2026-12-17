/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Conversores CC-CC em módulo (os das lojas de eletrônica): abaixadores LM2596, XL4015 e MP1584 e elevadores XL6009 e
 * MT3608. Modelo médio (sem a ondulação do chaveamento), em SPICE padrão, igual no tempo real e no ngspice:
 *  - saída: alvo = tensão ajustada no trimpot, limitada pelo que a topologia permite (abaixador: Vin − queda mínima;
 *    elevador: nunca abaixo de Vin − 0,4 V, porque o indutor e o diodo deixam a entrada passar); abaixo da tensão mínima de
 *    entrada (UVLO) o abaixador desliga; partida suave pela constante de tempo do laço;
 *  - limite de corrente de saída (elevador: pela corrente da chave, Isw·η·Vin/Vout);
 *  - entrada: conservação de energia, Iin = Vout·Iout/(η·Vin) + Iq (resistência incremental negativa, como no real);
 *  - capacitores de entrada e de saída do módulo; IN− e OUT− ligados na placa do módulo (terra comum).
 * Valores das folhas de dados dos CIs (Texas Instruments LM2596; XLSEMI XL4015 e XL6009; MPS MP1584; Aerosemi MT3608):
 * faixa de entrada, faixa de saída, corrente, frequência e rendimento típico. Entrada acima do máximo absoluto queima.
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const S = nodeJS ? require('./spice.js') : raiz.Spice;
    const Bib = () => (nodeJS ? require('./biblioteca.js').Biblioteca : raiz.Biblioteca);
    const { DEFS } = C;
    const num = (v, p) => { const x = S.valor(String(v ?? '').replace(/\s/g, '')); return isFinite(x) ? x : p; };
    const n6 = (v) => Number(v).toPrecision(8);

    // tipo, entrada (mín., máx. de operação, máx. absoluto, UVLO), saída (mín., máx., padrão), corrente (limite), rendimento,
    // queda mínima (abaixador), corrente da chave (elevador), frequência, Iq, capacitores do módulo, placa (mm) e furos (passos)
    const MODELOS = {
        LM2596: { nome: 'LM2596 abaixador (buck) 3 A — módulo azul 43 × 21 mm', tipo: 'buck', vin: [4.5, 40, 45], uvlo: 4, vout: [1.23, 37, 5], ilim: 3, eta: 0.85, queda: 1.5, fsw: '150 kHz', iq: 0.005, cin: 100e-6, cout: 220e-6, mm: [43, 21], furos: [15, 7] },
        XL4015: { nome: 'XL4015 abaixador (buck) 5 A — módulo 54 × 23 mm', tipo: 'buck', vin: [8, 36, 40], uvlo: 6.5, vout: [1.25, 32, 5], ilim: 5, eta: 0.9, queda: 0.6, fsw: '180 kHz', iq: 0.005, cin: 220e-6, cout: 220e-6, mm: [54, 23], furos: [19, 8] },
        MP1584: { nome: 'MP1584EN abaixador (buck) 3 A — mini 22 × 17 mm', tipo: 'buck', vin: [4.5, 28, 30], uvlo: 3.3, vout: [0.8, 25, 5], ilim: 3, eta: 0.9, queda: 0.5, fsw: '1,5 MHz', iq: 0.0001, cin: 10e-6, cout: 22e-6, mm: [22, 17], furos: [7, 5] },
        XL6009: { nome: 'XL6009 elevador (boost) 4 A na chave — módulo 43 × 21 mm', tipo: 'boost', vin: [5, 32, 35], uvlo: 4.5, vout: [5, 35, 12], isw: 4, eta: 0.88, fsw: '400 kHz', iq: 0.005, cin: 470e-6, cout: 470e-6, mm: [43, 21], furos: [15, 7] },
        MT3608: { nome: 'MT3608 elevador (boost) 2 A — mini 36 × 17 mm', tipo: 'boost', vin: [2, 24, 24], uvlo: 1.8, vout: [5, 28, 12], isw: 4, eta: 0.9, fsw: '1,2 MHz', iq: 0.0001, cin: 22e-6, cout: 22e-6, mm: [36, 17], furos: [13, 5] }
    };
    const RO = 0.02; // resistência de saída (regulação de carga) em Ω
    const TAU = 1e-3; // partida suave / constante do laço

    function par(p) {
        const m = MODELOS[p.modelo] || MODELOS.LM2596, vs = String(p.Vout ?? '').trim();
        const Vset = Math.min(m.vout[1], Math.max(m.vout[0], vs === '' ? m.vout[2] : num(vs, m.vout[2])));
        const eta = Math.min(0.99, Math.max(0.3, num(p.eta, m.eta * 100) / 100));
        const ilim = Math.max(0.01, num(p.Ilim, m.tipo === 'buck' ? m.ilim : m.isw));
        return { m, Vset, eta, ilim };
    }
    function texto(p) {
        const { m, Vset, eta, ilim } = par(p);
        const vin = 'V(INP,INN)', on = `0.5*(1+tanh((${vin}-${n6(m.uvlo)})/0.05))`;
        const alvo = m.tipo === 'buck'
            ? `${on}*max(min(${n6(Vset)},${vin}-${n6(m.queda)}),0)`
            : `max(${on}*${n6(Vset)},${vin}-0.4)`;
        const imax = m.tipo === 'buck' ? n6(ilim) : `min(${n6(ilim)}*${n6(eta)}*max(${vin},0.1)/max(V(OUTP,OUTN),1),${n6(ilim)})`;
        return [`.subckt DCDC INP INN OUTP OUTN`,
            'RGND INN OUTN 1m',
            `CIN INP CI ${n6(m.cin)}`, 'RCI CI INN 0.05',
            `BT T OUTN V=${alvo}`, 'RT T T2 1k', `CT T2 OUTN ${n6(TAU / 1e3)}`,
            `BX X OUTN V=min(V(T2,OUTN),V(OUTP,OUTN)+${imax}*${RO})`,
            `RO X OUTP ${RO}`,
            `COUT OUTP CO ${n6(m.cout)}`, 'RCO CO OUTN 0.05',
            `BIN INP INN I=max(V(OUTP,OUTN),0)*max((V(X,OUTN)-V(OUTP,OUTN))/${RO},0)/(${n6(eta)}*max(${vin},1))+${n6(m.iq)}*${on}`,
            '.ends DCDC'].join('\n') + '\n';
    }
    const cache = new Map();
    const subParsed = (t) => { if (cache.has(t)) return cache.get(t); const B = Bib(), b = new B(); b.adicionar('dcdc.lib', t, 'dcdc'); const s = b.subckt('DCDC'); if (cache.size > 50) cache.clear(); cache.set(t, s); return s; };
    const linha = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const fmt = (v, u) => (S.formatar ? S.formatar(v, u) : v.toFixed(2) + ' ' + u);

    DEFS.dcdc = {
        icone: '⎓', nome: 'Conversor CC-CC em módulo (LM2596, XL4015, MP1584 abaixadores; XL6009, MT3608 elevadores)', curto: 'Conversor CC-CC', grupo: 'fontes', bipolo: false,
        props: { modelo: 'LM2596', Vout: '5', eta: '', Ilim: '' },
        MODELOS, par, texto,
        campos: [
            { k: 'modelo', r: 'Módulo', tipo: 'sel', op: Object.entries(MODELOS).map(([k, m]) => [k, m.nome]) },
            { k: 'Vout', r: 'Tensão de saída (trimpot)', u: 'V' },
            { k: 'eta', r: 'Rendimento (vazio = típico do módulo)', u: '%' },
            { k: 'Ilim', r: 'Limite de corrente (vazio = do CI; elevador: corrente da chave)', u: 'A' }
        ],
        dica: 'IN+ e IN− na fonte (bateria), OUT+ e OUT− na carga. Ajuste a saída no trimpot (propriedade "Tensão de saída") antes de ligar a carga. IN− e OUT− são o mesmo terra no módulo.',
        nomesPinos: ['IN+', 'IN−', 'OUT+', 'OUT−'],
        pinos: (el) => C.pinosPorOffsets(el, [[-64, -16], [-64, 16], [64, -16], [64, 16]]),
        caixa: (el) => C.caixaGirada(el, -64, -36, 128, 76),
        texto: (el) => `${el.props.modelo} ${el.props.Vout || ''} V`,
        desenhar(g, el, info) {
            const { m, Vset } = par(el.props), v = info.v || [0, 0, 0, 0];
            const vin = (v[0] || 0) - (v[1] || 0), vo = (v[2] || 0) - (v[3] || 0), ro = info.sub ? info.sub('RO') : null, io = ro && isFinite(ro.i) ? Math.abs(ro.i) : null;
            C.comGiro(g, el, () => {
                [[-16, 0, -64, -44], [16, 1, -64, -44], [-16, 2, 44, 64], [16, 3, 44, 64]].forEach(([y, i, x0, x1]) => { g.strokeStyle = info.cor(v[i]); g.lineWidth = 3; linha(g, x0, y, x1, y); });
                g.fillStyle = m.tipo === 'buck' ? '#1d4f9c' : '#1c6b4a'; g.strokeStyle = '#0d2a55'; g.lineWidth = 2;
                g.beginPath(); g.roundRect ? g.roundRect(-44, -28, 88, 56, 4) : g.rect(-44, -28, 88, 56); g.fill(); g.stroke();
                // indutor (quadrado com "470"), capacitores e trimpot, como no módulo
                g.fillStyle = '#222'; g.fillRect(-6, -14, 22, 22); g.fillStyle = '#ddd'; g.font = 'bold 7px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m.tipo === 'buck' ? '470' : '220', 5, -3);
                g.fillStyle = '#c9ced1'; [[-30, -12], [30, 10]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.strokeStyle = '#59646b'; g.lineWidth = 1; g.stroke(); });
                g.fillStyle = '#3a7bd5'; g.fillRect(-32, 6, 10, 12); g.fillStyle = '#e8c547'; g.beginPath(); g.arc(-27, 12, 2.5, 0, 7); g.fill();
                g.fillStyle = '#fff'; g.font = '7px Arial'; g.textAlign = 'left'; g.fillText('IN+', -42, -16); g.fillText('IN−', -42, 22); g.textAlign = 'right'; g.fillText('OUT+', 42, -20); g.fillText('OUT−', 42, 22);
                g.save(); g.rotate(C.desGiro(el));
                g.font = 'bold 10px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#085357';
                g.fillText(`${el.props.modelo} · ${m.tipo === 'buck' ? 'abaixador' : 'elevador'} · ajuste ${String(+Vset.toFixed(2)).replace('.', ',')} V`, 0, -34);
                if (!info.impressao) {
                    g.font = '10px Segoe UI, Roboto, Arial';
                    const aviso = m.tipo === 'boost' && Vset < vin - 0.4 ? ' (abaixo da entrada: não regula)' : vin < m.uvlo && Math.abs(vin) > 0.05 ? ' (entrada abaixo do mínimo)' : m.tipo === 'buck' && vo < Vset - 0.1 && vin > m.uvlo && vin < Vset + m.queda ? ' (em queda: entrada baixa)' : '';
                    g.fillText(`entra ${fmt(vin, 'V')} · sai ${fmt(vo, 'V')}${io !== null ? ` · ${fmt(io, 'A')}` : ''}${aviso}`, 0, 46);
                }
                g.restore();
            });
        },
        prims(el, n, ctx) { ctx.expandir(subParsed(texto(el.props)), n); },
        spice(el, n, ctx) {
            const nome = `DCDC_${el.id.replace(/\W/g, '_')}`;
            if (ctx.subcktTexto) ctx.subcktTexto(texto(el.props).replace(/\bDCDC\b/g, nome));
            return `X${el.id} ${n[0]} ${n[1]} ${n[2]} ${n[3]} ${nome}`;
        },
        correnteSub: ['RO', 1]
    };

    const API = { MODELOS, par, texto };
    if (nodeJS) module.exports = API; else raiz.Conversores = API;
})(typeof window !== 'undefined' ? window : globalThis);
