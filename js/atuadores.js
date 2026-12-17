/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Atuadores que se movem na tela:
 *  - Motor CC: modelo eletromecânico em SPICE padrão (resistência e indutância da armadura, força contraeletromotriz
 *    E = Ke·ω, torque T = Kt·i, inércia J, atrito viscoso b e carga). A velocidade é a tensão de um nó interno (1 V = 1 rad/s)
 *    e o ângulo é a integral dela; roda igual no motor em tempo real e no ngspice.
 *  - Servo (SG90/MG996R): mede a largura do pulso no fio de sinal (0,5 a 2,4 ms a cada 20 ms) e gira o braço até o ângulo,
 *    com a velocidade da folha de dados; só se move alimentado (4,8 a 6 V).
 *  - Motor de passo 28BYJ-48 (5 V, unipolar): quatro bobinas de 50 Ω do comum (vermelho) aos fios A–D; a sequência de
 *    bobinas energizadas (passo completo ou meio passo) gira o rotor; com a redução de 1:64, são 4096 meios passos por volta.
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const S = nodeJS ? require('./spice.js') : raiz.Spice;
    const Bib = () => (nodeJS ? require('./biblioteca.js').Biblioteca : raiz.Biblioteca);
    const { DEFS } = C;
    const num = (v, p) => { const x = S.valor(String(v ?? '')); return isFinite(x) ? x : p; };
    const n6 = (v) => Number(v).toPrecision(8);
    if (!C.GRUPOS.some((g) => g.id === 'atuadores')) C.GRUPOS.splice(C.GRUPOS.findIndex((g) => g.id === 'sensores') + 1 || C.GRUPOS.length, 0, { id: 'atuadores', nome: 'Atuadores (motores)' });

    const linha = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const fio = (g, info, i, x0, y0, x1, y1) => { g.strokeStyle = info.cor(info.v[i]); g.lineWidth = 3; linha(g, x0, y0, x1, y1); };
    const texto = (g, el, f) => { g.save(); g.rotate(C.desGiro(el)); f(); g.restore(); };
    const rpm = (w) => w * 60 / (2 * Math.PI);
    const VIS = new WeakMap(); // ângulo desenhado de cada motor (por elemento)

    // ---------------------------------------------------------------- motor CC
    // valores típicos (calcule os seus: Ke = V/ω em vazio, Ra = V/I com o eixo travado, Jm e Bm pelo ensaio de desaceleração)
    const MOTORES = {
        'DC-130': { nome: 'Motor CC tipo 130 (3–6 V)', Ra: 2.2, La: 0.1e-3, Ke: 0.0045, Kt: 0.0045, Jm: 1e-6, Bm: 2e-7 },
        'RS-385': { nome: 'Motor CC RS-385 (12 V)', Ra: 2, La: 0.5e-3, Ke: 0.019, Kt: 0.019, Jm: 1e-5, Bm: 3e-6 },
        'GM25-370': { nome: 'Motorredutor JGA25-370 (12 V, 1:34)', Ra: 7, La: 1e-3, Ke: 0.019, Kt: 0.019, Jm: 2e-6, Bm: 1e-6, reducao: 34 }
    };
    const PARAMS = ['Ra', 'La', 'Ke', 'Kt', 'Jm', 'Bm', 'reducao'];
    /** Parâmetros do motor: o que estiver preenchido nas propriedades; o que estiver vazio vem do modelo escolhido. */
    const parMotor = (p) => {
        const m = MOTORES[p.modelo] || MOTORES['DC-130'];
        const P = (k, pad) => { const v = String(p[k] ?? '').trim(); return v !== '' ? num(v, pad) : (m[k] ?? pad); };
        const vs = String(p.Vsat ?? '').trim();
        return { Ra: Math.max(P('Ra', 1), 1e-3), La: Math.max(P('La', 0), 0), Ke: Math.max(P('Ke', 0.01), 1e-6), Kt: Math.max(P('Kt', P('Ke', 0.01)), 1e-6),
            Jm: Math.max(P('Jm', 1e-6), 1e-12), Bm: Math.max(P('Bm', 1e-7), 1e-12), reducao: Math.max(P('reducao', 1), 1),
            carga: num(p.carga, 0), Vsat: vs === '' || vs === '∞' ? Infinity : Math.abs(num(vs, Infinity)), Vdz: Math.abs(num(p.Vdz, 0)) };
    };
    /**
     * Subcircuito SPICE do motor (pinos + e −). Entrada: a tensão nos terminais passa pela zona morta e pela saturação
     * (como um driver) e vira a tensão da armadura; os terminais consomem a corrente da armadura. W = velocidade (rad/s),
     * TH = ângulo (rad) do eixo do motor (a integral da velocidade).
     */
    function textoMotor(p) {
        const q = parMotor(p);
        const vin = 'V(P,N)';
        let va = vin;
        if (q.Vdz > 0) va = `(max(${va}-${n6(q.Vdz)},0)+min(${va}+${n6(q.Vdz)},0))`;          // zona morta ±Vdz
        if (isFinite(q.Vsat)) va = `min(max(${va},-${n6(q.Vsat)}),${n6(q.Vsat)})`;              // saturação ±Vsat
        const direto = va === vin;
        return [`.subckt MOTORCC P N`,
            direto ? `R1 P A ${n6(q.Ra)}` : `BV A0 N V=${va}`,
            direto ? '' : `R1 A0 A ${n6(q.Ra)}`,
            direto ? '' : 'FIN P N VS 1',                    // os terminais consomem a corrente da armadura
            direto ? '' : 'RIN P N 100MEG',
            q.La > 0 ? `L1 A B ${n6(q.La)}` : 'R2 A B 1u',
            'VS B C 0',
            `BE C N V=${n6(q.Ke)}*V(W)`,                      // força contraeletromotriz E = Ke·ω
            `F1 0 W VS ${n6(q.Kt)}`,                          // torque T = Kt·i no nó da velocidade
            `CJ W 0 ${n6(q.Jm)}`,                             // inércia Jm
            `RB W 0 ${n6(1 / q.Bm)}`,                         // atrito viscoso Bm
            q.carga ? `BL W 0 I=${n6(q.carga / q.reducao)}*tanh(V(W)*20)` : '',   // torque de carga no eixo de saída (opõe-se ao giro)
            'G1 0 TH W 0 1', 'CTH TH 0 1', 'RTH TH 0 1T',     // ângulo = integral da velocidade
            '.ends MOTORCC'].filter(Boolean).join('\n') + '\n';
    }
    const cache = new Map();
    const subParsed = (t) => { if (cache.has(t)) return cache.get(t); const B = Bib(), b = new B(); b.adicionar('atuador.lib', t, 'atuador'); const s = b.subckt(t.match(/\.subckt (\w+)/)[1]); if (cache.size > 100) cache.clear(); cache.set(t, s); return s; };

    DEFS.motorcc = {
        icone: '⚙', nome: 'Motor CC (gira na tela: velocidade, corrente de partida, força contraeletromotriz)', curto: 'Motor CC', grupo: 'atuadores', bipolo: true,
        props: { modelo: 'DC-130', Ra: '', La: '', Ke: '', Kt: '', Jm: '', Bm: '', Vsat: '∞', Vdz: '0', carga: '0', reducao: '' }, // vazio = do modelo
        MOTORES, PARAMS, parMotor, textoMotor, correnteSub: ['VS', -1],
        campos: [
            { k: 'modelo', r: 'Motor (preenche os parâmetros abaixo; depois é só editar)', tipo: 'sel', op: Object.entries(MOTORES).map(([k, m]) => [k, m.nome]) },
            { k: 'Ra', r: 'Resistência da armadura Ra', u: 'Ω' }, { k: 'La', r: 'Indutância da armadura La', u: 'H' },
            { k: 'Ke', r: 'Constante de força contraeletromotriz Ke', u: 'V·s/rad' }, { k: 'Kt', r: 'Constante de torque Kt', u: 'N·m/A' },
            { k: 'Jm', r: 'Momento de inércia Jm', u: 'kg·m²' }, { k: 'Bm', r: 'Atrito viscoso Bm', u: 'N·m·s/rad' },
            { k: 'Vsat', r: 'Saturação da tensão de entrada (±)', u: 'V', dica: '∞ = sem saturação' }, { k: 'Vdz', r: 'Zona morta da tensão de entrada (±)', u: 'V', dica: '0 = sem zona morta' },
            { k: 'carga', r: 'Torque de carga no eixo de saída', u: 'N·m', dica: '0 = em vazio' }, { k: 'reducao', r: 'Redução (1 = sem redução)' }
        ],
        dica: 'Ligue numa fonte: veja o pico de corrente na partida, a rotação subir e a corrente cair com a força contraeletromotriz.',
        texto: (el) => el.props.modelo || 'DC-130',
        estado(info, el) {
            const w = info.sub ? info.sub('CJ') : null, th = info.sub ? info.sub('CTH') : null, red = parMotor(el.props).reducao;
            return { w: w ? w.vant || 0 : 0, th: th ? th.vant || 0 : 0, red };
        },
        desenhar(g, el, info) {
            const [a, b] = el.p, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
            const st = DEFS.motorcc.estado(info, el), R = 22;
            g.save(); g.translate(a[0], a[1]); g.rotate(ang);
            fio(g, info, 0, 0, 0, L / 2 - R, 0); fio(g, info, 1, L / 2 + R, 0, L, 0);
            g.translate(L / 2, 0); g.rotate(-ang);
            g.fillStyle = '#eef6f3'; g.strokeStyle = '#085357'; g.lineWidth = 2.5;
            g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.stroke();
            // eixo girando no ângulo de saída (integral da velocidade / redução). Por quadro, um salto acima de ~30° viraria
            // efeito estroboscópico (parece parado ou girando ao contrário): o desenho acumula o salto comprimido, que continua
            // crescendo com a velocidade; o valor em rpm embaixo é o real
            const vis = VIS.get(el) || { ang: 0, ult: st.th / st.red };
            let d = st.th / st.red - vis.ult;
            const salto = Math.abs(d);
            if (salto > 0.5) d = Math.sign(d) * Math.min(1.1, 0.5 + 0.25 * Math.log(salto / 0.5));
            vis.ang += d; vis.ult = st.th / st.red; VIS.set(el, vis);
            const th = vis.ang;
            g.strokeStyle = '#409580'; g.lineWidth = 3;
            for (let k = 0; k < 3; k++) { const t = th + k * 2 * Math.PI / 3; linha(g, 0, 0, 15 * Math.cos(t), 15 * Math.sin(t)); }
            g.fillStyle = '#085357'; g.beginPath(); g.arc(0, 0, 4, 0, 7); g.fill();
            g.font = 'bold 11px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#085357';
            g.fillText('M', R + 10, -R + 2);
            g.font = '10px Segoe UI, Roboto, Arial'; g.fillStyle = '#1d2b2b';
            g.fillText(`${Math.round(rpm(st.w / st.red))} rpm`, 0, R + 12);
            g.restore();
        },
        prims(el, n, ctx) { ctx.expandir(subParsed(textoMotor(el.props)), n); },
        spice(el, n, ctx) {
            const nome = `MOTORCC_${el.id.replace(/\W/g, '_')}`;
            if (ctx.subcktTexto) ctx.subcktTexto(textoMotor(el.props).replace(/MOTORCC\b/g, nome));
            return `X${el.id} ${n[0]} ${n[1]} ${nome}`;
        }
    };

    // ---------------------------------------------------------------- servo
    const SERVOS = {
        SG90: { nome: 'Micro servo SG90 (4,8–6 V, 0,1 s/60°)', vel: 600, vmin: 4.0, vmax: 6.5, i: 0.15, us0: 500, us180: 2400 },
        MG996R: { nome: 'Servo MG996R (4,8–7,2 V, 0,17 s/60°)', vel: 350, vmin: 4.0, vmax: 7.5, i: 0.5, us0: 500, us180: 2500 }
    };
    DEFS.servo = {
        icone: '⟲', nome: 'Servo motor (SG90, MG996R): o braço vai ao ângulo do pulso no fio de sinal', curto: 'Servo', grupo: 'atuadores', bipolo: false,
        props: { modelo: 'SG90' }, SERVOS,
        campos: [{ k: 'modelo', r: 'Servo', tipo: 'sel', op: Object.entries(SERVOS).map(([k, s]) => [k, s.nome]) }],
        dica: 'Fio laranja = sinal (PWM de 50 Hz, pulso de 0,5 a 2,4 ms), vermelho = +5 V, marrom = GND. Use a biblioteca Servo no firmware.',
        nomesPinos: ['GND (marrom)', '+V (vermelho)', 'sinal (laranja)'],
        pinos: (el) => C.pinosPorOffsets(el, [[-64, 16], [-64, 0], [-64, -16]]),
        caixa: (el) => C.caixaGirada(el, -64, -40, 128, 80),
        desenhar(g, el, info) {
            const s = info.prims && info.prims.servo, mec = s ? s.mec : { ang: 90, ligado: false };
            C.comGiro(g, el, () => {
                [[16, 0], [0, 1], [-16, 2]].forEach(([y, i]) => fio(g, info, i, -64, y, -44, y));
                g.fillStyle = '#2f6db5'; g.strokeStyle = '#1b3f6b'; g.lineWidth = 2;
                g.beginPath(); g.roundRect ? g.roundRect(-44, -26, 88, 52, 5) : g.rect(-44, -26, 88, 52); g.fill(); g.stroke();
                // braço: 0° à direita, 180° à esquerda (vista de cima)
                const a = Math.PI - (mec.ang * Math.PI / 180);
                g.strokeStyle = '#f5f5f0'; g.lineWidth = 7; g.lineCap = 'round';
                linha(g, 18, 0, 18 + 30 * Math.cos(a), -30 * Math.sin(a)); linha(g, 18, 0, 18 - 10 * Math.cos(a), 10 * Math.sin(a));
                g.lineCap = 'butt'; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(18, 0, 6, 0, 7); g.fill();
                texto(g, el, () => {
                    g.font = 'bold 10px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.fillStyle = '#085357';
                    g.fillText(`${el.props.modelo || 'SG90'} · ${Math.round(mec.ang)}°${mec.ligado ? '' : ' (sem alimentação)'}`, 0, 40);
                });
            });
        },
        prims(el, n, ctx) {
            const sv = SERVOS[el.props.modelo] || SERVOS.SG90;
            ctx.add({ tipo: 'R', nos: [n[1], n[0]], valor: 5 / sv.i * 4 }); // consumo parado (¼ da corrente em movimento)
            ctx.add({ tipo: 'R', nos: [n[2], n[0]], valor: 100e3 });      // entrada do sinal
            ctx.add({
                tipo: 'MEC', nome: el.id + '.mec', nos: [], mec: { ang: 90, alvo: 90, alto: false, sobe: 0, ligado: false },
                passo(m, dt) {
                    const e = this.mec, vcc = m.v(n[1]) - m.v(n[0]), vs = m.v(n[2]) - m.v(n[0]);
                    e.ligado = vcc >= sv.vmin;
                    const alto = vs > 1.5;
                    if (alto && !e.alto) e.sobe = m.t;
                    if (!alto && e.alto) { const us = (m.t - e.sobe) * 1e6; if (us >= 400 && us <= 2700) e.alvo = Math.max(0, Math.min(180, (us - sv.us0) * 180 / (sv.us180 - sv.us0))); }
                    e.alto = alto;
                    if (e.ligado) { const d = e.alvo - e.ang, mx = sv.vel * dt; e.ang += Math.max(-mx, Math.min(mx, d)); }
                }
            }, { papel: 'servo' });
        },
        spice(el, n) { const sv = SERVOS[el.props.modelo] || SERVOS.SG90; return `R${el.id}A ${n[1]} ${n[0]} ${n6(5 / sv.i * 4)}\nR${el.id}B ${n[2]} ${n[0]} 100k`; }
    };

    // ---------------------------------------------------------------- motor de passo 28BYJ-48
    // posição elétrica (meio passo) de cada combinação de bobinas: A, AB, B, BC, C, CD, D, DA
    const POS = { 1: 0, 3: 1, 2: 2, 6: 3, 4: 4, 12: 5, 8: 6, 9: 7 };
    DEFS.passo = {
        icone: '✲', nome: 'Motor de passo 28BYJ-48 (5 V, unipolar; use o ULN2003)', curto: 'Motor de passo', grupo: 'atuadores', bipolo: false,
        props: { Rb: '50', vmax: '1000' },
        campos: [{ k: 'Rb', r: 'Resistência de cada bobina', u: 'Ω' }, { k: 'vmax', r: 'Máximo de meios passos por segundo (acima, o rotor não acompanha)', u: 'passos/s' }],
        dica: 'Vermelho = comum (+5 V); azul, rosa, amarelo e laranja = bobinas A, B, C e D (ligue no ULN2003). Sequência A, AB, B, BC… gira num sentido.',
        nomesPinos: ['comum (vermelho)', 'A (azul)', 'B (rosa)', 'C (amarelo)', 'D (laranja)'],
        pinos: (el) => C.pinosPorOffsets(el, [[-64, -32], [-64, -16], [-64, 0], [-64, 16], [-64, 32]]),
        caixa: (el) => C.caixaGirada(el, -64, -44, 120, 96),
        desenhar(g, el, info) {
            const s = info.prims && info.prims.passo, mec = s ? s.mec : { pos: 0, bob: 0 };
            const cores = ['#d62828', '#1f5fd1', '#f28cb1', '#e9c227', '#f08a24'];
            C.comGiro(g, el, () => {
                [-32, -16, 0, 16, 32].forEach((y, i) => { fio(g, info, i, -64, y, -40, y); g.fillStyle = cores[i]; g.fillRect(-46, y - 2, 6, 4); });
                g.fillStyle = '#c9ced1'; g.strokeStyle = '#59646b'; g.lineWidth = 2;
                g.beginPath(); g.arc(14, 0, 34, 0, 7); g.fill(); g.stroke();
                // bobinas energizadas acesas em volta
                for (let k = 0; k < 4; k++) { const t = -Math.PI / 2 + k * Math.PI / 2; g.fillStyle = (mec.bob >> k) & 1 ? '#ff7b00' : '#8b969c'; g.beginPath(); g.arc(14 + 27 * Math.cos(t), 27 * Math.sin(t), 4, 0, 7); g.fill(); }
                const a = -Math.PI / 2 + mec.pos * 2 * Math.PI / 4096;
                g.strokeStyle = '#085357'; g.lineWidth = 4; g.lineCap = 'round'; linha(g, 14, 0, 14 + 20 * Math.cos(a), 20 * Math.sin(a)); g.lineCap = 'butt';
                g.fillStyle = '#085357'; g.beginPath(); g.arc(14, 0, 5, 0, 7); g.fill();
                texto(g, el, () => {
                    g.font = 'bold 10px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.fillStyle = '#085357';
                    g.fillText(`28BYJ-48 · ${((mec.pos * 360 / 4096) % 360 + 360).toFixed(1).replace('.', ',')}° (${mec.pos} meios passos)`, 0, 52);
                });
            });
        },
        prims(el, n, ctx) {
            const Rb = Math.max(num(el.props.Rb, 50), 1), vmax = Math.max(num(el.props.vmax, 1000), 1);
            const bob = [1, 2, 3, 4].map((i) => { const r = { tipo: 'R', nos: [n[0], n[i]], valor: Rb }; ctx.add(r); return r; });
            ctx.add({
                tipo: 'MEC', nome: el.id + '.mec', nos: [], mec: { pos: 0, bob: 0, ult: -1 },
                passo(m, dt) {
                    const e = this.mec, lim = 0.4 * 5 / Rb; // bobina energizada: mais de 40 % da corrente nominal
                    let mask = 0;
                    bob.forEach((r, k) => { if (Math.abs((m.v(r.nos[0]) - m.v(r.nos[1])) / r.valor) > lim) mask |= 1 << k; });
                    e.bob = mask;
                    if (POS[mask] === undefined) return;
                    if (m.t - e.ult < 1 / vmax) return;   // rápido demais: o rotor não acompanha (perde passos)
                    const atual = ((e.pos % 8) + 8) % 8, d = (POS[mask] - atual + 8) % 8;
                    if (d === 0 || d === 4) return;
                    e.pos += d < 4 ? 1 : -1; e.ult = m.t;
                }
            }, { papel: 'passo' });
        },
        spice(el, n) { const Rb = n6(Math.max(num(el.props.Rb, 50), 1)); return [1, 2, 3, 4].map((i) => `R${el.id}_${i} ${n[0]} ${n[i]} ${Rb}`).join('\n'); }
    };

    /** Preenche os parâmetros do motor com os do modelo (todos, ou só os vazios), em notação SPICE, para aparecerem editáveis. */
    function preencherMotor(props, todos) {
        const m = MOTORES[props.modelo] || MOTORES['DC-130'];
        PARAMS.forEach((k) => { if (todos || String(props[k] ?? '').trim() === '') props[k] = S.formatar ? S.formatar(m[k] ?? 1, '').replace(/\s+/g, '') : String(m[k] ?? 1); });
    }
    DEFS.motorcc.preencher = preencherMotor;
    const API = { MOTORES, SERVOS, textoMotor, parMotor, preencherMotor };
    if (nodeJS) module.exports = API; else raiz.Atuadores = API;
})(typeof window !== 'undefined' ? window : globalThis);
