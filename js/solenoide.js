/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Solenoide de êmbolo de face plana (push/pull): projeto construtivo e modelo eletromecânico.
 *
 * Circuito magnético (Roters, "Electromagnetic Devices", 1941; Hendershot & Miller; notas de fabricantes):
 *   relutância  ℜ(x) = g(x)/(μ0·A) + l_fe/(μ0·μr·A) + ℜ_retorno   (ℜ_retorno ≈ 0 com carcaça; caminho no ar sem ela)
 *   fluxo       φ = λ/N,  B = φ/A  (o ferro satura: H_fe = B/(μ0·μr) + H_k·(B/B_sat)^13)
 *   corrente    i = [ℜ_gap(x)·φ + ℜ_ret·φ + l_fe·H_fe(B)] / N
 *   força       F = φ²/(2·μ0·A) = B²·A/(2·μ0)  — puxa o êmbolo fechando o gap; sem saturação, F = (N·i)²·μ0·A/(2·g²)
 * Elétrico: dλ/dt = v − R·i (a tensão induzida inclui a do movimento, dL/dx·v·i). Mecânico: m·dv/dt = F_mag ± F_mola
 * ± F_carga − atrito viscoso − atrito estático (zona morta mecânica) − batentes. Entrada: zona morta e saturação de tensão,
 * como num driver. Tudo em SPICE padrão (fontes B, G, F e capacitores integradores): roda igual no tempo real e no ngspice.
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
    const MU0 = 4 * Math.PI * 1e-7;
    const RHO20 = 1.7241e-8;     // Ω·m, cobre recozido 100 % IACS a 20 °C
    const ALFA = 0.00393;        // 1/°C, coeficiente de temperatura do cobre
    const RHO_ACO = 7850;        // kg/m³

    // materiais do circuito magnético (saturação de projeto e permeabilidade relativa efetiva, valores típicos)
    const MATERIAIS = {
        aco1010: { nome: 'Aço de baixo carbono (SAE 1010/1018, recozido)', Bsat: 1.6, mur: 1000 },
        aco12L14: { nome: 'Aço de corte fácil (12L14)', Bsat: 1.5, mur: 700 },
        ferroPuro: { nome: 'Ferro puro / aço elétrico', Bsat: 1.9, mur: 3000 },
        inox430F: { nome: 'Inox ferrítico 430F (resistente à corrosão)', Bsat: 1.3, mur: 500 }
    };
    // densidade de corrente admissível pelo ciclo de trabalho (bobina pequena em convecção natural: ~3 A/mm² contínuo,
    // escalando com 1/√ciclo); fator de enchimento de cobre de um enrolamento em camadas com fio redondo
    const CICLOS = { 100: { nome: 'Contínuo (100 %)', J: 3 }, 50: { nome: 'Intermitente 50 %', J: 4.2 }, 25: { nome: 'Intermitente 25 %', J: 6 }, 10: { nome: 'Pulso 10 %', J: 9.5 } };
    const K_COBRE = 0.6;
    // fios esmaltados (série métrica IEC 60317): diâmetro nu e diâmetro externo máximo grau 2 (mm)
    const FIOS = [[0.1, 0.125], [0.112, 0.138], [0.125, 0.154], [0.14, 0.171], [0.16, 0.194], [0.18, 0.217], [0.2, 0.239], [0.224, 0.266], [0.25, 0.297],
        [0.28, 0.329], [0.315, 0.367], [0.355, 0.411], [0.4, 0.459], [0.45, 0.513], [0.5, 0.566], [0.56, 0.63], [0.63, 0.704], [0.71, 0.789], [0.8, 0.885],
        [0.9, 0.99], [1.0, 1.1], [1.12, 1.226], [1.25, 1.36], [1.4, 1.52], [1.6, 1.73], [1.8, 1.94], [2.0, 2.14]];
    const awg = (d) => { const n = -39 * Math.log(d / 0.127) / Math.log(92) + 36; return Math.round(n); };

    /**
     * Projeto construtivo do solenoide para a tensão, o êmbolo, o curso e a força no início do curso pedidos.
     * Devolve a geometria (mm), o enrolamento e os parâmetros do modelo (SI).
     */
    function projetar(e) {
        const V = Math.max(num(e.Vn, 12), 0.5), d = Math.max(num(e.dEmb, 10), 2) / 1000, s = Math.max(num(e.curso, 8), 0.2) / 1000;
        const F0 = Math.max(num(e.Fini, 5), 0.01), gmin = Math.max(num(e.gmin, 0.1), 0.01) / 1000;
        const mat = MATERIAIS[e.material] || MATERIAIS.aco1010, ciclo = CICLOS[e.ciclo] || CICLOS[100], carcaca = e.carcaca !== false && e.carcaca !== 'nao';
        const Tq = 20 + (e.ciclo === '10' ? 40 : 60), rhoQ = RHO20 * (1 + ALFA * (Tq - 20)); // projeta com a bobina quente (a força vale quente)
        const A = Math.PI * d * d / 4, g0 = s + gmin;
        const avisos = [];
        // indução no gap no início do curso para a força pedida: F = B²A/(2μ0)
        let B0 = Math.sqrt(2 * MU0 * F0 / A);
        if (B0 > 0.85 * mat.Bsat) { avisos.push(`a força pedida exige ${B0.toFixed(2)} T no gap aberto, acima de 85 % da saturação do material (${mat.Bsat} T): aumente o diâmetro do êmbolo ou reduza o curso. Força limitada a ${(Math.pow(0.85 * mat.Bsat, 2) * A / (2 * MU0)).toFixed(1)} N.`); B0 = 0.85 * mat.Bsat; }
        // geometria (proporções usuais): folga radial 0,15 mm, tubo guia não magnético de 0,5 mm e parede do carretel de 0,5 mm
        const folga = 0.15e-3, tubo = 0.5e-3, paredeCar = 0.5e-3;
        const Di = d + 2 * (folga + tubo + paredeCar);
        // comprimento útil do enrolamento: pela janela de cobre necessária (altura ≈ metade do comprimento), no mínimo 2·d e 3·curso
        let NIest = B0 * g0 / MU0 * 1.2;
        let lw = Math.max(2 * d, 3 * s, 10e-3, Math.sqrt(2 * NIest / (ciclo.J * 1e6 * K_COBRE)));
        let Do = Di + 4e-3, fio = null, N = 0, NI = 0, lfe = 0, Rret = 0, tC = 0, tP = 0, camadas = 0, porCamada = 0;
        for (let it = 0; it < 12; it++) {
            if (it > 0) lw = Math.max(2 * d, 3 * s, 10e-3, Math.sqrt(2 * NIest / (ciclo.J * 1e6 * K_COBRE)));
            // ferro: carcaça e tampas dimensionadas para levar o fluxo da saturação a 1,2 T
            const Bc = Math.min(1.2, 0.8 * mat.Bsat);
            tC = carcaca ? Math.max(0.8e-3, (Math.sqrt(Do * Do + 4 * A * mat.Bsat / (Math.PI * Bc)) - Do) / 2) : 0;
            tP = Math.max(1e-3, d / 4 * mat.Bsat / Bc);
            const lPolo = lw / 2, lEmb = lw / 2 + s + Math.max(d, 3e-3);
            lfe = lPolo + lEmb + (carcaca ? (lw + 2 * tP) + 2 * ((Do + tC) / 2 - d / 2) : 0);
            // sem carcaça o fluxo volta pelo ar em volta da bobina: relutância de um caminho de comprimento ~lw + Do e área ~π·Do²/4
            Rret = carcaca ? 0 : (lw + Do) / (MU0 * Math.PI * Do * Do / 4 * 0.5);
            const Rg0 = g0 / (MU0 * A), Rfe = lfe / (MU0 * mat.mur * A);
            NI = B0 * A * (Rg0 + Rfe + Rret);
            // fio: NI = V·a/(ρ·MLT) independe de N; o número de espiras sai da densidade de corrente
            const MLT = Math.PI * (Di + Do) / 2, aReq = NI * rhoQ * MLT / V;
            fio = FIOS.find(([db]) => Math.PI * db * db / 4 * 1e-6 >= 0.97 * aReq) || FIOS[FIOS.length - 1];
            const a = Math.PI * fio[0] * fio[0] / 4 * 1e-6, NIr = V * a / (rhoQ * MLT);
            const I = ciclo.J * 1e6 * a;                         // corrente na densidade admissível
            N = Math.max(10, Math.round(NIr / I));
            porCamada = Math.max(1, Math.floor(lw * 1000 / (fio[1] * 1.03)));
            camadas = Math.ceil(N / porCamada);
            const DoNovo = Di + 2 * camadas * fio[1] * 1e-3 * 1.05 + 2 * 0.2e-3;  // + fita isolante externa
            NI = NIr; NIest = B0 * A * (Rg0 + Rfe + Rret);
            if (Math.abs(DoNovo - Do) < 0.05e-3 && it > 2) { Do = DoNovo; break; }
            Do = it < 3 ? DoNovo : 0.5 * (Do + DoNovo);   // amortecido: MLT e o fio dependem de Do
        }
        // fechamento consistente com o Do final: a corrente na densidade admissível define N (o fio define N·I)
        {
            const MLT = Math.PI * (Di + Do) / 2, a = Math.PI * fio[0] * fio[0] / 4 * 1e-6;
            NI = V * a / (rhoQ * MLT);
            N = Math.max(10, Math.round(NI / (ciclo.J * 1e6 * a)));
            porCamada = Math.max(1, Math.floor(lw * 1000 / (fio[1] * 1.03)));
            camadas = Math.ceil(N / porCamada);
            Do = Math.max(Do, Di + 2 * camadas * fio[1] * 1e-3 * 1.05 + 2 * 0.2e-3);
        }
        if (fio === FIOS[FIOS.length - 1]) avisos.push('o fio ficou no maior da tabela (2,0 mm): a tensão é baixa para esse êmbolo; considere tensão maior.');
        const a = Math.PI * fio[0] * fio[0] / 4 * 1e-6, MLT = Math.PI * (Di + Do) / 2, comp = N * MLT;
        const R20 = RHO20 * comp / a, Rq = rhoQ * comp / a, I20 = V / R20, P20 = V * I20, Iq = V / Rq;
        const DoTot = Do + 2 * tC, lTot = lw + 2 * tP, lEmb = lw / 2 + s + Math.max(d, 3e-3);
        // curva força × posição (bobina quente), com a saturação do ferro
        const Rfe = lfe / (MU0 * mat.mur * A);
        const forca = (x, NIx) => { const g = g0 - x; let B = NIx / ((g / (MU0 * A) + Rfe + Rret) * A); B = Math.min(B, mat.Bsat); return B * B * A / (2 * MU0); };
        const curva = Array.from({ length: 11 }, (_, k) => { const x = s * k / 10; return { x, Fq: forca(x, N * Iq), F20: forca(x, N * I20) }; });
        const Lab = N * N / (g0 / (MU0 * A) + Rfe + Rret), Lfe = N * N / (gmin / (MU0 * A) + Rfe + Rret);
        const Sext = Math.PI * DoTot * lTot + 2 * Math.PI * DoTot * DoTot / 4;
        const dT = P20 * (num(e.ciclo, 100) / 100) / (12 * Sext);  // elevação de temperatura em convecção natural (h ≈ 12 W/m²K)
        if (dT > 80) avisos.push(`elevação de temperatura estimada de ${dT.toFixed(0)} °C: acima do usual para esmalte classe 155 °C em ambiente de 40 °C; use ciclo menor ou bobina maior.`);
        return {
            V, d, s, F0, gmin, A, g0, mat, ciclo, carcaca, avisos, B0, Tq,
            Di, Do, lw, tC, tP, DoTot, lTot, lEmb, lPolo: lw / 2, fio, awg: awg(fio[0]), N, porCamada, camadas, comp, MLT,
            R20, Rq, I20, Iq, P20, NI20: N * I20, NIq: N * Iq, J20: I20 / (a * 1e6), lfe, Rret, Lab, Lfe, curva, dT,
            Fhold: Math.pow(mat.Bsat, 2) * A / (2 * MU0), massa: RHO_ACO * A * lEmb, tau: Lab / R20
        };
    }

    // ---------------------------------------------------------------- modelo de simulação
    /** Parâmetros do modelo: o que estiver preenchido; o que estiver vazio sai do projeto (Vn, êmbolo, curso, força...). */
    function parSolenoide(p) {
        const pr = projetar(p), P = (k, pad) => { const v = String(p[k] ?? '').trim(); return v !== '' ? num(v, pad) : pad; };
        const vs = String(p.Vsat ?? '').trim();
        return {
            N: Math.max(1, Math.round(P('N', pr.N))), R: Math.max(P('Rbob', pr.R20), 1e-3), A: pr.A, s: pr.s, gmin: pr.gmin, lfe: pr.lfe, mur: Math.max(P('mur', pr.mat.mur), 1),
            Bsat: Math.max(P('Bsat', pr.mat.Bsat), 0.1), Rret: pr.Rret, m: Math.max(P('massa', pr.massa * 1000) / 1000, 1e-5),
            k: Math.max(num(p.kMola, 0.2), 0) * 1000, F0m: Math.max(num(p.preMola, 1), 0), molaAFavor: p.mola === 'favor',
            Fc: Math.max(num(p.carga, 0), 0), cargaAFavor: p.sentidoCarga === 'favor', b: Math.max(num(p.bVisc, 2), 0), Fat: Math.max(num(p.Fat, 0.2), 0),
            Vsat: vs === '' || vs === '∞' ? Infinity : Math.abs(num(vs, Infinity)), Vdz: Math.abs(num(p.Vdz, 0)), proj: pr
        };
    }
    function textoSolenoide(p) {
        const q = parSolenoide(p), Hk = 3000;
        let va = 'V(P,N)';
        if (q.Vdz > 0) va = `(max(${va}-${n6(q.Vdz)},0)+min(${va}+${n6(q.Vdz)},0))`;
        if (isFinite(q.Vsat)) va = `min(max(${va},-${n6(q.Vsat)}),${n6(q.Vsat)})`;
        const direto = va === 'V(P,N)', Kst = 1e7, Dst = 2 * Math.sqrt(Kst * q.m);
        const B = `(V(LAM)/${q.N}/${n6(q.A)})`, g = `max(${n6(q.s + q.gmin)}-V(X),${n6(q.gmin * 0.5)})`;
        return [`.subckt SOLENOIDE P N`,
            direto ? `R1 P A ${n6(q.R)}` : `BV A0 N V=${va}`,
            direto ? '' : `R1 A0 A ${n6(q.R)}`, direto ? '' : 'FIN P N VSI 1', direto ? '' : 'RIN P N 100MEG',
            'VSI A A2 0',
            // fluxo concatenado λ = ∫v dt (a tensão sobre a bobina ideal); a corrente sai do circuito magnético
            'GL 0 LAM A2 N 1', 'CL LAM 0 1', 'RLB LAM 0 1G',
            `BI A2 N I=(${g}/${n6(MU0)}/${n6(q.A)}+${n6(q.Rret)})*V(LAM)/${q.N}/${q.N}+${n6(q.lfe)}/${q.N}*(${B}/${n6(MU0 * q.mur)}+${Hk}*${B}*pwr(abs(${B}/${n6(q.Bsat)}),12))`,
            // mecânica: nó VEL = velocidade (m/s, massa = capacitância), X = posição (m, 0 = recolhido no início do curso? não: 0 = gap máximo)
            `CM VEL 0 ${n6(q.m)}`, `RBV VEL 0 ${n6(1 / Math.max(q.b, 1e-6))}`,
            `BFM 0 VEL I=(V(LAM)/${q.N})*(V(LAM)/${q.N})/(2*${n6(MU0)}*${n6(q.A)})`,
            q.molaAFavor ? `BMO 0 VEL I=${n6(q.F0m)}+${n6(q.k)}*(${n6(q.s)}-V(X))` : `BMO VEL 0 I=${n6(q.F0m)}+${n6(q.k)}*V(X)`,
            q.Fc ? (q.cargaAFavor ? `BCA 0 VEL I=${n6(q.Fc)}` : `BCA VEL 0 I=${n6(q.Fc)}`) : '',
            q.Fat ? `BAT VEL 0 I=${n6(q.Fat)}*tanh(V(VEL)/0.002)` : '',
            `BST VEL 0 I=${Kst}*(max(V(X)-${n6(q.s)},0)-max(-V(X),0))+((V(X)>${n6(q.s)})||(V(X)<0)?${n6(Dst)}*V(VEL):0)`,
            'GX 0 X VEL 0 1', 'CX X 0 1', 'RXB X 0 1G',
            '.ends SOLENOIDE'].filter(Boolean).join('\n') + '\n';
    }
    const cache = new Map();
    const subParsed = (t) => { if (cache.has(t)) return cache.get(t); const B = Bib(), b = new B(); b.adicionar('solenoide.lib', t, 'solenoide'); const s = b.subckt('SOLENOIDE'); if (cache.size > 100) cache.clear(); cache.set(t, s); return s; };

    const linha = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };

    DEFS.solenoide = {
        icone: '⇥', nome: 'Solenoide de êmbolo (push/pull): força pela corrente, velocidade pela tensão, mola e carga, NA/NF; gera o projeto em PDF', curto: 'Solenoide', grupo: 'atuadores', bipolo: true,
        props: { Vn: '12', dEmb: '10', curso: '4', Fini: '5', gmin: '0.1', ciclo: '25', material: 'aco1010', carcaca: 'sim', tipo: 'NF',
            mola: 'contraria', kMola: '0.2', preMola: '1', sentidoCarga: 'contraria', carga: '0', bVisc: '2', Fat: '0.2', Vsat: '∞', Vdz: '0',
            N: '', Rbob: '', mur: '', Bsat: '', massa: '' },
        MATERIAIS, CICLOS, projetar, parSolenoide, textoSolenoide, correnteSub: ['VSI', -1],
        campos: [
            { k: 'projeto', r: 'Projeto construtivo', tipo: 'botao', acao: 'projeto-solenoide', texto: 'Projeto e PDF (fio, espiras, carretel, ferro, gap)' },
            { k: 'Vn', r: 'Tensão nominal', u: 'V' }, { k: 'dEmb', r: 'Diâmetro do êmbolo', u: 'mm' }, { k: 'curso', r: 'Curso', u: 'mm' },
            { k: 'Fini', r: 'Força no início do curso (gap aberto)', u: 'N' }, { k: 'gmin', r: 'Gap residual (calço não magnético)', u: 'mm' },
            { k: 'ciclo', r: 'Ciclo de trabalho', tipo: 'sel', op: Object.entries(CICLOS).map(([k, c]) => [k, c.nome]) },
            { k: 'material', r: 'Material do êmbolo e do ferro', tipo: 'sel', op: Object.entries(MATERIAIS).map(([k, m]) => [k, m.nome]) },
            { k: 'carcaca', r: 'Confinamento de fluxo externo (carcaça)', tipo: 'sel', op: [['sim', 'Com carcaça de aço (fluxo confinado)'], ['nao', 'Sem carcaça (estrutura aberta)']] },
            { k: 'tipo', r: 'Tipo', tipo: 'sel', op: [['NF', 'NF: desenergizado fechado (energizado abre)'], ['NA', 'NA: desenergizado aberto (energizado fecha)']] },
            { k: 'mola', r: 'Mola', tipo: 'sel', op: [['contraria', 'Contrária (retorno: empurra para abrir o gap)'], ['favor', 'A favor (ajuda a recolher)']] },
            { k: 'kMola', r: 'Rigidez da mola', u: 'N/mm' }, { k: 'preMola', r: 'Pré-carga da mola', u: 'N' },
            { k: 'sentidoCarga', r: 'Carga', tipo: 'sel', op: [['contraria', 'Contrária ao recolhimento'], ['favor', 'A favor do recolhimento']] },
            { k: 'carga', r: 'Força da carga', u: 'N' }, { k: 'bVisc', r: 'Atrito viscoso', u: 'N·s/m' }, { k: 'Fat', r: 'Atrito estático (zona morta mecânica)', u: 'N' },
            { k: 'Vsat', r: 'Saturação da tensão de entrada (±)', u: 'V', dica: '∞ = sem' }, { k: 'Vdz', r: 'Zona morta da tensão de entrada (±)', u: 'V' },
            { k: 'N', r: 'Espiras (vazio = do projeto)' }, { k: 'Rbob', r: 'Resistência da bobina (vazio = do projeto)', u: 'Ω' },
            { k: 'mur', r: 'Permeabilidade relativa do ferro (vazio = do material)' }, { k: 'Bsat', r: 'Saturação do ferro (vazio = do material)', u: 'T' },
            { k: 'massa', r: 'Massa móvel (vazio = êmbolo de aço)', u: 'g' }
        ],
        dica: 'Ligue numa fonte ou num driver com PWM: a corrente sobe com L/R, a força cresce com a corrente e o êmbolo recolhe vencendo a mola e a carga.',
        texto: (el) => `${el.props.Vn || 12} V · Ø${el.props.dEmb || 10} · ${el.props.curso || 8} mm`,
        estado(info, el) {
            const q = parSolenoide(el.props), x = info.sub ? (info.sub('CX') || {}).vant || 0 : 0, lam = info.sub ? (info.sub('CL') || {}).vant || 0 : 0;
            const phi = lam / q.N, F = phi * phi / (2 * MU0 * q.A);
            return { x: Math.max(0, Math.min(q.s, x)), s: q.s, F, B: phi / q.A, q };
        },
        desenhar(g, el, info) {
            const [a, b] = el.p, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
            const st = DEFS.solenoide.estado(info, el), fr = st.s > 0 ? st.x / st.s : 0;
            g.save(); g.translate(a[0], a[1]); g.rotate(ang);
            g.strokeStyle = info.cor(info.v[0]); g.lineWidth = 3; linha(g, 0, 0, L / 2 - 30, 0);
            g.strokeStyle = info.cor(info.v[1]); linha(g, L / 2 + 30, 0, L, 0);
            g.translate(L / 2, 0); g.rotate(-ang);
            // carcaça e bobina
            g.fillStyle = st.q.proj.carcaca ? '#8b969c' : 'transparent'; g.strokeStyle = '#4b555b'; g.lineWidth = 2;
            g.beginPath(); g.rect(-30, -22, 60, 44); g.fill(); g.stroke();
            g.fillStyle = '#c8742c'; g.fillRect(-26, -18, 52, 10); g.fillRect(-26, 8, 52, 10);
            g.strokeStyle = '#8a4b14'; g.lineWidth = 1; for (let k = -24; k <= 24; k += 4) { linha(g, k, -18, k + 3, -8); linha(g, k, 8, k + 3, 18); }
            // polo fixo à direita, êmbolo móvel à esquerda (recolhe para a direita)
            g.fillStyle = '#59646b'; g.fillRect(4, -7, 22, 14);
            const xe = -6 - 22 * (1 - fr) + 8;
            g.fillStyle = '#9aa5ab'; g.strokeStyle = '#3c454a'; g.lineWidth = 1.5; g.fillRect(xe - 40, -6, 40, 12); g.strokeRect(xe - 40, -6, 40, 12);
            // colar na ponta do êmbolo, mola helicoidal em volta da parte de fora (entre o colar e a tampa) e seta da carga
            const xc = xe - 40;
            g.strokeStyle = '#3c454a'; g.lineWidth = 2.5; linha(g, xc, -11, xc, 11);
            g.strokeStyle = st.q.molaAFavor ? '#2b8a3e' : '#c0392b'; g.lineWidth = 1.4; g.beginPath();
            for (let k = 0; k <= 10; k++) { const xx = xc + 2 + (-32 - xc) * k / 10; g.lineTo(xx, k % 2 ? -9 : 9); } g.stroke();
            if (st.q.Fc) { g.strokeStyle = st.q.cargaAFavor ? '#2b8a3e' : '#c0392b'; g.fillStyle = g.strokeStyle; g.lineWidth = 2.5; const sgn = st.q.cargaAFavor ? 1 : -1, xa = xc - 4 - (sgn > 0 ? 16 : 0); linha(g, xa, -17, xa + 14 * sgn, -17); g.beginPath(); g.moveTo(xa + 16 * sgn, -17); g.lineTo(xa + 9 * sgn, -21); g.lineTo(xa + 9 * sgn, -13); g.fill(); g.font = '9px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.fillText(`${st.q.Fc} N`, xa + 7 * sgn, -24); }
            const recolhido = fr > 0.5, aberto = el.props.tipo === 'NA' ? !recolhido : recolhido;
            g.font = '10px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.fillStyle = '#1d2b2b';
            g.fillText(`${(st.x * 1000).toFixed(1).replace('.', ',')} mm · ${st.F.toFixed(1).replace('.', ',')} N`, 0, 34);
            g.fillStyle = aberto ? '#2b8a3e' : '#c0392b'; g.font = 'bold 10px Segoe UI, Roboto, Arial';
            g.fillText(`${el.props.tipo || 'NF'}: ${aberto ? 'aberta' : 'fechada'}`, 0, 46);
            g.restore();
        },
        prims(el, n, ctx) { ctx.expandir(subParsed(textoSolenoide(el.props)), n); },
        spice(el, n, ctx) {
            const nome = `SOLENOIDE_${el.id.replace(/\W/g, '_')}`;
            if (ctx.subcktTexto) ctx.subcktTexto(textoSolenoide(el.props).replace(/SOLENOIDE\b/g, nome));
            return `X${el.id} ${n[0]} ${n[1]} ${nome}`;
        }
    };

    // ---------------------------------------------------------------- PDF (gerador mínimo, sem bibliotecas)
    /** Texto em WinAnsi (Latin-1): troca o que a fonte padrão do PDF não tem. */
    const ansi = (t) => String(t).replace(/Ω/g, 'ohm').replace(/μ|µ/g, '\u00b5').replace(/π/g, 'pi').replace(/≈/g, '~').replace(/≤/g, '<=').replace(/≥/g, '>=')
        .replace(/ℜ/g, 'R').replace(/φ/g, 'phi').replace(/λ/g, 'lambda').replace(/Ø/g, '\u00d8').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/×/g, 'x').replace(/→/g, '->').replace(/[^\x00-\xff]/g, '?');
    const esc = (t) => ansi(t).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    function pdf(paginas) {
        const objs = [], add = (s) => { objs.push(s); return objs.length; };
        const cat = add(''), pags = add(''), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
        const kids = paginas.map((ops) => { const c = add(`<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`); return add(`<< /Type /Page /Parent ${pags} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`); });
        objs[cat - 1] = `<< /Type /Catalog /Pages ${pags} 0 R >>`;
        objs[pags - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
        let s = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n'; const ofs = [];
        objs.forEach((o, i) => { ofs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
        const xref = s.length;
        s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${ofs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
        const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
        return out;
    }
    /** Página: comandos de texto e desenho em pontos (origem embaixo à esquerda). */
    function pagina() {
        const ops = [];
        const P = {
            ops, y: 800,
            t(x, y, txt, tam = 10, neg = false, cor = '0 0 0') { ops.push(`BT ${cor} rg /${neg ? 'F2' : 'F1'} ${tam} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(txt)}) Tj ET`); },
            l(x0, y0, x1, y1, w = 0.8, cor = '0 0 0', tracejado = false) { ops.push(`${cor} RG ${w} w ${tracejado ? '[3 2] 0 d' : '[] 0 d'} ${x0.toFixed(1)} ${y0.toFixed(1)} m ${x1.toFixed(1)} ${y1.toFixed(1)} l S`); },
            r(x, y, w, h, preenche = null, borda = '0 0 0', lw = 0.8) { ops.push(`${borda} RG ${lw} w [] 0 d ${preenche ? `${preenche} rg ` : ''}${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re ${preenche ? 'B' : 'S'}`); },
            /** Parágrafo com quebra simples (largura em caracteres aproximada). */
            par(x, txt, tam = 9.5, larg = 100) {
                const palavras = ansi(txt).split(' '); let lin = '';
                palavras.forEach((w) => { if ((lin + ' ' + w).length > larg) { P.t(x, P.y, lin.trim(), tam); P.y -= tam * 1.35; lin = ''; } lin += ' ' + w; });
                if (lin.trim()) { P.t(x, P.y, lin.trim(), tam); P.y -= tam * 1.35; }
            },
            linhaTab(x, cols, larg, tam = 9.5, neg = false) { let xx = x; cols.forEach((c, i) => { P.t(xx, P.y, c, tam, neg); xx += larg[i]; }); P.y -= tam * 1.45; }
        };
        return P;
    }
    const f = (v, c = 2) => Number(v).toFixed(c).replace('.', ',');
    const mm = (m, c = 1) => f(m * 1000, c);

    /** PDF do projeto: dados, enrolamento, carretel, ferro, gap, carcaça, desenho em corte e curva de força. */
    function pdfProjeto(e) {
        const p = projetar(e), P1 = pagina(), P2 = pagina();
        let P = P1;
        P.t(40, P.y, 'Projeto de solenoide de êmbolo (face plana, push/pull)', 16, true); P.y -= 20;
        P.t(40, P.y, `Tensão ${f(p.V, 1)} V · êmbolo Ø${mm(p.d)} mm · curso ${mm(p.s)} mm · força no início do curso ${f(p.F0, 1)} N`, 10); P.y -= 14;
        P.t(40, P.y, `Ciclo: ${p.ciclo.nome} · Material: ${p.mat.nome}`, 9); P.y -= 12;
        P.t(40, P.y, p.carcaca ? 'COM confinamento de fluxo externo (carcaça de aço)' : 'SEM confinamento de fluxo externo (estrutura aberta)', 9, true); P.y -= 18;
        const sec = (t) => { P.y -= 4; P.t(40, P.y, t, 11.5, true, '0.03 0.33 0.34'); P.y -= 15; };
        const tab = (linhas) => linhas.forEach(([a, b, c]) => P.linhaTab(52, [a, b, c || ''], [200, 120, 200]));
        sec('1. Enrolamento');
        tab([['Fio esmaltado (nu / com esmalte grau 2)', `${f(p.fio[0], 3)} / ${f(p.fio[1], 3)} mm`, `~AWG ${p.awg} · seção ${f(Math.PI * p.fio[0] * p.fio[0] / 4, 4)} mm²`],
            ['Número de espiras N', String(p.N), `${p.camadas} camadas × ${p.porCamada} espiras/camada`],
            ['Comprimento de fio', `${f(p.comp, 1)} m`, `espira média ${mm(p.MLT)} mm`],
            ['Resistência a 20 °C / quente', `${f(p.R20, 2)} / ${f(p.Rq, 2)} ohm`, `quente = ${p.Tq} °C`],
            ['Corrente a 20 °C / quente', `${f(p.I20, 3)} / ${f(p.Iq, 3)} A`, `potência a 20 °C ${f(p.P20, 1)} W`],
            ['Ampère-espiras a 20 °C / quente', `${f(p.NI20, 0)} / ${f(p.NIq, 0)} A·esp`, `densidade ${f(p.J20, 1)} A/mm² (adm. ${f(p.ciclo.J, 1)})`],
            ['Indutância (gap aberto / fechado)', `${f(p.Lab * 1000, 1)} / ${f(p.Lfe * 1000, 1)} mH`, `L/R (aberto) = ${f(p.tau * 1000, 2)} ms`],
            ['Elevação de temperatura estimada', `${f(p.dT, 0)} °C`, 'convecção natural, h ~ 12 W/m²K']]);
        sec('2. Carretel e êmbolo');
        tab([['Diâmetro do êmbolo (seção transversal)', `${mm(p.d)} mm`, `área ${f(p.A * 1e6, 1)} mm²`],
            ['Tubo guia não magnético (latão/inox 304)', '0,5 mm de parede', 'folga radial do êmbolo 0,15 mm'],
            ['Diâmetro interno do enrolamento', `${mm(p.Di)} mm`, 'inclui tubo e parede do carretel de 0,5 mm'],
            ['Diâmetro externo do enrolamento', `${mm(p.Do)} mm`, 'inclui fita isolante de 0,2 mm'],
            ['Comprimento útil do enrolamento', `${mm(p.lw)} mm`, 'entre as abas do carretel'],
            ['Comprimento do êmbolo', `${mm(p.lEmb)} mm`, `massa ~${f(p.massa * 1000, 1)} g (aço)`],
            ['Polo fixo (batente) dentro da bobina', `${mm(p.lPolo)} mm`, 'mesmo diâmetro do êmbolo, face plana']]);
        sec('3. Circuito magnético e gap');
        tab([['Gap no início do curso', `${mm(p.g0, 2)} mm`, 'curso + gap residual'],
            ['Gap residual (calço não magnético)', `${mm(p.gmin, 2)} mm`, 'evita colagem por magnetismo residual'],
            ['Indução no gap no início do curso', `${f(p.B0, 2)} T`, `saturação do material ${f(p.mat.Bsat, 1)} T`],
            ['Força de retenção (fechado, saturado)', `${f(p.Fhold, 1)} N`, 'B_sat²·A/(2·µ0)'],
            ['Caminho no ferro (estimado)', `${mm(p.lfe)} mm`, `µr efetivo ${p.mat.mur}`],
            ...(p.carcaca ? [['Espessura da carcaça (tubo de aço)', `${mm(p.tC, 2)} mm`, 'leva o fluxo de saturação a <= 1,2 T'],
                ['Espessura das tampas (polos)', `${mm(p.tP, 2)} mm`, 'área radial na borda do êmbolo >= A'],
                ['Dimensões externas', `Ø${mm(p.DoTot)} × ${mm(p.lTot)} mm`, '']]
                : [['Sem carcaça', 'fluxo volta pelo ar', `relutância do retorno ~${f(p.Rret / 1e6, 1)} MA/Wb`], ['Dimensões externas', `Ø${mm(p.Do)} × ${mm(p.lw + 2e-3)} mm`, 'mais as abas do carretel']])]);
        if (p.avisos.length) { sec('Atenção'); p.avisos.forEach((a) => P.par(52, '- ' + a, 9.5, 105)); }
        // segunda página: corte, curva e equações
        P = P2;
        P.t(40, P.y, 'Corte longitudinal (escala proporcional) e curva de força', 13, true); P.y -= 16;
        const L = p.carcaca ? p.lTot : p.lw, Rm = (p.carcaca ? p.DoTot : p.Do) / 2;
        const sobra = Math.max(0, p.lEmb - (p.lw - p.lPolo - p.g0) - (p.carcaca ? p.tP : 0)); // êmbolo para fora da bobina
        const esc0 = Math.min(440 / Math.max(L + sobra, 1e-3), 200 / (2 * Rm)), E = (v) => v * esc0;
        const ox = 297 - E(L + sobra) / 2, oy = 530 + (210 - E(2 * Rm)) / 2;
        const X0 = ox + E(sobra);
        if (p.carcaca) { P.r(X0, oy, E(L), E(p.tC), '0.55 0.59 0.61'); P.r(X0, oy + E(Rm * 2 - p.tC), E(L), E(p.tC), '0.55 0.59 0.61'); P.r(X0, oy + E(p.tC), E(p.tP), E(Rm * 2 - 2 * p.tC), '0.55 0.59 0.61'); P.r(X0 + E(L - p.tP), oy + E(p.tC), E(p.tP), E(Rm * 2 - 2 * p.tC), '0.55 0.59 0.61'); }
        const cx0 = X0 + E(p.carcaca ? p.tP : 0), cy = oy + E(Rm);
        P.r(cx0, cy + E(p.Di / 2), E(p.lw), E((p.Do - p.Di) / 2), '0.78 0.45 0.17'); P.r(cx0, cy - E(p.Do / 2), E(p.lw), E((p.Do - p.Di) / 2), '0.78 0.45 0.17');
        P.r(cx0 + E(p.lw - p.lPolo), cy - E(p.d / 2), E(p.lPolo + (p.carcaca ? p.tP : 0)), E(p.d), '0.35 0.39 0.42');
        const xEmbF = cx0 + E(p.lw - p.lPolo - p.g0);
        P.r(xEmbF - E(p.lEmb), cy - E(p.d / 2), E(p.lEmb), E(p.d), '0.6 0.65 0.67');
        P.l(xEmbF, cy - E(p.d / 2) - 14, xEmbF + E(p.g0), cy - E(p.d / 2) - 14, 0.6); P.t(xEmbF, cy - E(p.d / 2) - 24, `gap ${mm(p.g0, 2)} mm`, 8);
        P.t(Math.min(cx0, 330), oy + E(2 * Rm) + 6, `bobina: ${p.N} espiras de Ø${f(p.fio[0], 3)} mm, Ø${mm(p.Di)}-${mm(p.Do)} × ${mm(p.lw)} mm`, 8);
        P.t(xEmbF - E(p.lEmb), cy - 4, `êmbolo Ø${mm(p.d)}`, 7.5, false, '1 1 1');
        P.t(cx0 + E(p.lw - p.lPolo) + 3, cy - 4, 'polo fixo', 7.5, false, '1 1 1');
        if (p.carcaca) P.t(X0, oy - 12, `carcaça ${mm(p.tC, 2)} mm, tampas ${mm(p.tP, 2)} mm, Ø${mm(p.DoTot)} × ${mm(p.lTot)} mm`, 8);
        else P.t(X0, oy - 12, 'sem carcaça: o fluxo volta pelo ar (força menor e campo disperso)', 8);
        // curva F(x)
        P.y = 470; P.t(40, P.y, 'Força magnética × posição do êmbolo (bobina quente e a 20 °C, com saturação)', 10.5, true); P.y -= 12;
        const gx = 80, gy = 260, gw = 430, gh = 180, Fm = Math.max(...p.curva.map((c) => c.F20)) * 1.1;
        P.r(gx, gy, gw, gh); [0, 0.25, 0.5, 0.75, 1].forEach((k) => { P.l(gx, gy + gh * k, gx + gw, gy + gh * k, 0.3, '0.8 0.8 0.8'); P.t(gx - 34, gy + gh * k - 3, f(Fm * k, 1) + ' N', 7.5); P.t(gx + gw * k - 8, gy - 12, mm(p.s * k, 1), 7.5); });
        P.t(gx + gw / 2 - 60, gy - 24, 'deslocamento do êmbolo (mm) - 0 = início do curso', 8);
        [['Fq', '0.8 0.25 0.15', 'quente'], ['F20', '0.03 0.33 0.34', '20 °C']].forEach(([k, cor, nome], j) => {
            for (let i = 1; i < p.curva.length; i++) P.l(gx + gw * p.curva[i - 1].x / p.s, gy + gh * p.curva[i - 1][k] / Fm, gx + gw * p.curva[i].x / p.s, gy + gh * p.curva[i][k] / Fm, 1.6, cor);
            P.l(gx + 10, gy + gh - 14 - 12 * j, gx + 30, gy + gh - 14 - 12 * j, 1.6, cor); P.t(gx + 34, gy + gh - 17 - 12 * j, nome, 8);
        });
        P.y = 200; sec('Equações e constantes usadas');
        ['F = B²·A/(2·µ0) = (N·I)²·µ0·A/(2·g²) (gap dominante); com ferro: B = N·I/[A·(g/(µ0·A) + l_fe/(µ0·µr·A) + R_ret)], limitado a B_sat.',
            'Fio: N·I = V·a/(rho·MLT) (independe de N); N sai da densidade de corrente J do ciclo: I = J·a. rho_Cu = 1,724e-8 ohm·m a 20 °C, alfa = 0,00393/°C.',
            `Constantes: µ0 = 4·pi·1e-7 H/m; fator de cobre do enrolamento ${K_COBRE}; J = ${CICLOS[100].J} A/mm² contínuo (1/raiz do ciclo); fio IEC 60317 grau 2.`,
            'Referências: H. C. Roters, Electromagnetic Devices (Wiley, 1941); circuito magnético com gap (Firgelli, calculadora de força); aços 1018/12L14 e saturação 1,6-2,0 T (Eng-Tips; patentes US); fator de enchimento ~65 % (Eng-Tips); fio esmaltado grau 2 (folhas de dados de fio ECW).',
            'Estimativas: confirme em protótipo (força, temperatura). O simulador usa estes mesmos valores no componente Solenoide.']
            .forEach((t) => P.par(52, t, 8.5, 118));
        return pdf([P1.ops.join('\n'), P2.ops.join('\n')]);
    }
    DEFS.solenoide.pdfProjeto = pdfProjeto;

    /** Janela do projeto (navegador): resumo, PDF e "aplicar ao componente" (N e R da bobina, massa do êmbolo). */
    function abrirProjeto(el, app) {
        if (nodeJS) return;
        let dlg = document.getElementById('dlg-solenoide');
        if (!dlg) {
            dlg = document.createElement('dialog'); dlg.id = 'dlg-solenoide'; dlg.className = 'dlg-firmware';
            dlg.innerHTML = '<div class="fw-topo"><h2>Projeto do solenoide</h2><button type="button" class="link-botao" data-sol="fechar" aria-label="Fechar">✕</button></div><div class="dlg-prop-corpo" id="sol-corpo"></div>'
                + '<div class="fw-botoes"><button type="button" class="btn btn-secondary btn-sm" data-sol="aplicar">Aplicar ao componente (N, R, massa)</button><button type="button" class="btn btn-primary btn-sm" data-sol="pdf">Gerar PDF</button><button type="button" class="btn btn-secondary btn-sm" data-sol="fechar">Fechar</button></div>';
            document.body.appendChild(dlg);
            dlg.addEventListener('click', (ev) => {
                const b = ev.target.closest('[data-sol]'); if (!b) return; const e = dlg._el;
                if (b.dataset.sol === 'fechar') dlg.close();
                if (b.dataset.sol === 'pdf') {
                    const blob = new Blob([pdfProjeto(e.props)], { type: 'application/pdf' }), a = document.createElement('a');
                    a.href = URL.createObjectURL(blob); a.download = `solenoide-${e.props.Vn || 12}V-d${e.props.dEmb || 10}mm-${e.props.curso || 8}mm.pdf`;
                    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
                }
                if (b.dataset.sol === 'aplicar') {
                    const pr = projetar(e.props); dlg._app.antes();
                    e.props.N = String(pr.N); e.props.Rbob = pr.R20.toPrecision(4); e.props.massa = (pr.massa * 1000).toPrecision(3);
                    dlg._app.mudouValor(e); dlg._app.aviso(`Solenoide ${e.id}: N = ${pr.N}, R = ${pr.R20.toPrecision(4)} Ω, massa ${(pr.massa * 1000).toPrecision(3)} g.`);
                }
            });
        }
        dlg._el = el; dlg._app = app;
        const p = projetar(el.props), h = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
        const lin = [['Fio', `Ø${f(p.fio[0], 3)} mm nu (${f(p.fio[1], 3)} mm esmaltado), ~AWG ${p.awg}`], ['Espiras', `${p.N} (${p.camadas} camadas × ${p.porCamada})`],
            ['Carretel', `Ø${mm(p.Di)} a Ø${mm(p.Do)} mm × ${mm(p.lw)} mm`], ['Resistência', `${f(p.R20, 2)} Ω a 20 °C (${f(p.Rq, 2)} Ω a ${p.Tq} °C)`],
            ['Corrente / potência', `${f(p.I20, 3)} A · ${f(p.P20, 1)} W a 20 °C`], ['Gap', `${mm(p.g0, 2)} mm no início (curso + calço de ${mm(p.gmin, 2)} mm)`],
            ['Força', `${f(p.curva[0].Fq, 2)} N no início (quente) → ${f(p.curva[10].Fq, 1)} N no fim`],
            ['Ferro', p.carcaca ? `carcaça ${mm(p.tC, 2)} mm, tampas ${mm(p.tP, 2)} mm, Ø${mm(p.DoTot)} × ${mm(p.lTot)} mm` : 'sem carcaça (fluxo pelo ar)'],
            ['Êmbolo / polo fixo', `${mm(p.lEmb)} mm / ${mm(p.lPolo)} mm, Ø${mm(p.d)} mm`], ['Indutância, L/R', `${f(p.Lab * 1000, 1)} mH aberto, ${f(p.Lfe * 1000, 1)} mH fechado; ${f(p.tau * 1000, 2)} ms`],
            ['Aquecimento estimado', `+${f(p.dT, 0)} °C`]];
        document.getElementById('sol-corpo').innerHTML = `<p class="muted">Para ${f(p.V, 1)} V, êmbolo Ø${mm(p.d)} mm, curso ${mm(p.s)} mm e ${f(p.F0, 1)} N no início do curso (${h(p.ciclo.nome)}; ${h(p.mat.nome)}). Altere esses dados nas propriedades.</p>`
            + `<table class="tabela-sol">${lin.map(([a, b]) => `<tr><th>${h(a)}</th><td>${h(b)}</td></tr>`).join('')}</table>`
            + (p.avisos.length ? `<p class="fw-msg">${p.avisos.map(h).join('<br>')}</p>` : '');
        if (!dlg.open) dlg.showModal();
    }

    const API = { projetar, parSolenoide, textoSolenoide, pdfProjeto, abrirProjeto, MATERIAIS, CICLOS, FIOS };
    if (nodeJS) module.exports = API; else raiz.Solenoide = API;
})(typeof window !== 'undefined' ? window : globalThis);
