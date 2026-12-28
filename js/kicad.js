/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Exporta para o KiCad (formato do KiCad 7, que o 8 e o 9 também abrem): esquemático (.kicad_sch, com uma folha hierárquica por subcircuito), placa (.kicad_pcb,
 * com as pegadas, trilhas e fios da placa perfurada) e o projeto (.kicad_pro). Os símbolos e as pegadas vão dentro
 * dos próprios arquivos (biblioteca "SimFS"), então o projeto abre sem instalar nada. As referências (R1, C2…) e
 * os números dos pinos são os mesmos no esquema e na placa, para o "Atualizar PCB a partir do esquemático".
 * Grade: 16 px do simulador = 2,54 mm (100 mil), a grade padrão do KiCad.
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const SC = nodeJS ? require('./subcircuitos.js') : raiz.Subcircuitos;
    const PF = nodeJS ? require('./perfurada.js') : raiz.Perfurada;

    const G = 16, MM = 2.54 / G;
    const r4 = (v) => Math.round(v * 10000) / 10000;
    const q = (t) => '"' + String(t ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
    const novoUuid = () => {
        const h = []; for (let i = 0; i < 16; i++) h.push(Math.floor(Math.random() * 256));
        h[6] = (h[6] & 0x0f) | 0x40; h[8] = (h[8] & 0x3f) | 0x80;
        const s = h.map((b) => b.toString(16).padStart(2, '0')).join('');
        return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
    };
    const F = (sz = 1.27) => `(effects (font (size ${sz} ${sz})))`;
    const FH = (sz = 1.27) => `(effects (font (size ${sz} ${sz})) hide)`;
    const LETRA = { resistor: 'R', capacitor: 'C', eletrolitico: 'C', indutor: 'L', chave: 'SW', chave2: 'SW', fonteV: 'V', trilho: 'J', fonteI: 'I', diodo: 'D', zener: 'D', led: 'D', npn: 'Q', pnp: 'Q', nmos: 'Q', pmos: 'Q', njfet: 'Q', pjfet: 'Q', ampop: 'U', caixa: 'U', borne: 'J', potenciometro: 'RV', transformador: 'T', lampada: 'LA', rele: 'K', mcu: 'U', arduino: 'A', entradaLogica: 'J', saidaLogica: 'J', motorcc: 'M', servo: 'M', passo: 'M', solenoide: 'L', sensor: 'U', dcdc: 'U' };
    /** Número do furo: o da pegada; as pegadas de 2 terminais não numeram (1, 2 na ordem). */
    const numPad = (p, i) => String(p.num !== undefined && p.num !== null ? p.num : i + 1);
    const SEM_SIMBOLO = new Set(['fio', 'amperimetro', 'voltimetro', 'terra', 'rotuloNo', 'texto', 'externo', 'porta', 'subcircuito']);

    /**
     * Referências do KiCad para os ids do circuito achatado ("SC1.R1" vira R3 se R1 e R2 já existem em cima).
     * Os do nível de cima ficam como estão quando já têm a forma letra+número.
     */
    function referencias(plano, extras) {
        const usados = new Set(), ref = {};
        const ok = (id) => /^[A-Za-z]+[0-9]+$/.test(id);
        plano.forEach((e) => { if (!e.id.includes('.') && ok(e.id) && !SEM_SIMBOLO.has(e.tipo)) { ref[e.id] = e.id; usados.add(e.id); } });
        (extras || []).forEach((id) => { if (ok(id) && !usados.has(id)) { ref[id] = id; usados.add(id); } });
        plano.forEach((e) => {
            if (ref[e.id] || SEM_SIMBOLO.has(e.tipo)) return;
            const base = (e.id.split('.').pop().match(/^[A-Za-z]+/) || [LETRA[e.tipo] || 'U'])[0];
            let n = 1; while (usados.has(base + n)) n++;
            ref[e.id] = base + n; usados.add(base + n);
        });
        return ref;
    }

    function nomesPinos(el, lib) {
        const d = C.DEFS[el.tipo];
        if (d.nomesPinos) return d.nomesPinos;
        if (d.nomesPinosDe) { try { return d.nomesPinosDe(el, lib); } catch (e) { /* sem nomes */ } }
        return [];
    }
    function valorDe(el, peg) {
        const d = C.DEFS[el.tipo];
        if (peg && peg.valor) return String(peg.valor);
        if (d.bipolo && d.texto) { try { const t = d.texto(el); if (t) return String(t); } catch (e) { /* segue */ } }
        return el.props.modelo || el.props.nome || d.curto || d.nome;
    }
    /** Pinos do componente no KiCad: um por pino do esquema (número = o do furo na placa) e os furos que só a pegada tem. */
    function pinosKicad(el, lib, pegPlaca) {
        const ps = C.pinos(el, lib), nomes = nomesPinos(el, lib);
        let peg = pegPlaca || null; // a pegada que está na placa (o tamanho pode ter vindo do dimensionamento)
        if (!peg) try { peg = PF.pegada(el, lib); } catch (e) { peg = null; }
        const num = {};
        const extras = [];
        const duplos = []; // furos a mais do mesmo pino (os dois comuns do relé SLA): pinos empilhados no símbolo
        if (peg) peg.pads.forEach((p, i) => { if (typeof p.pino === 'number') { if (num[p.pino] === undefined) num[p.pino] = numPad(p, i); else duplos.push({ pino: p.pino, num: numPad(p, i) }); } else extras.push({ nome: String(p.rotulo || p.pino || 'NC'), num: numPad(p, i), gnd: p.pino === 'GND' }); });
        const usados = new Set(Object.values(num));
        let k = 1;
        const lista = ps.map((p, i) => {
            let n = num[i];
            if (n === undefined) { while (usados.has(String(k))) k++; n = String(k); usados.add(n); }
            return { pt: p, nome: nomes[i] || '', num: n };
        });
        return { lista, extras, peg, duplos };
    }

    // ------------------------------------------------------------------ símbolos
    /** Desenho dos bipolos num eixo local (a ao longo de p0→p1, b na perpendicular), de −5,08 a +5,08 mm. */
    function desenhoBipolo(tipo, el) {
        const L = [], txt = [];
        const lin = (...pts) => L.push(pts);
        const circ = (ca, cb, r, n = 24) => { const pts = []; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 * Math.PI; pts.push([ca + r * Math.cos(t), cb + r * Math.sin(t)]); } L.push(pts); };
        switch (tipo) {
            case 'resistor': case 'potenciometro': lin([-2.54, -1.016], [2.54, -1.016], [2.54, 1.016], [-2.54, 1.016], [-2.54, -1.016]); break;
            case 'capacitor': lin([-2.54, 0], [-0.508, 0]); lin([0.508, 0], [2.54, 0]); lin([-0.508, -2.032], [-0.508, 2.032]); lin([0.508, -2.032], [0.508, 2.032]); break;
            case 'eletrolitico': lin([-2.54, 0], [-0.508, 0]); lin([0.508, 0], [2.54, 0]); lin([-0.508, -2.032], [-0.508, 2.032]); lin([0.508, -2.032], [0.762, -1.27], [0.762, 1.27], [0.508, 2.032]); lin([-2.286, -1.524], [-1.27, -1.524]); lin([-1.778, -2.032], [-1.778, -1.016]); break;
            case 'indutor': { const pts = []; for (let k = 0; k < 4; k++) for (let i = 0; i <= 8; i++) { const t = Math.PI * i / 8; pts.push([-2.54 + k * 1.27 + 0.635 - 0.635 * Math.cos(t), -0.635 * Math.sin(t)]); } L.push(pts); break; }
            case 'diodo': case 'zener': case 'led':
                lin([-2.54, 0], [2.54, 0]); lin([-1.27, -1.27], [-1.27, 1.27], [1.27, 0], [-1.27, -1.27]);
                if (tipo === 'zener') lin([0.762, -1.778], [1.27, -1.27], [1.27, 1.27], [1.778, 1.778]); else lin([1.27, -1.27], [1.27, 1.27]);
                if (tipo === 'led') { lin([-0.508, -1.778], [0.508, -2.794]); lin([0.508, -2.794], [0, -2.794]); lin([0.508, -2.794], [0.508, -2.286]); lin([0.508, -1.778], [1.524, -2.794]); lin([1.524, -2.794], [1.016, -2.794]); lin([1.524, -2.794], [1.524, -2.286]); }
                break;
            case 'chave': lin([-2.54, 0], [-1.524, 0]); lin([-1.524, 0], [1.524, -1.524]); lin([1.524, 0], [2.54, 0]); circ(-1.524, 0, 0.254, 8); circ(1.524, 0, 0.254, 8); break;
            case 'fonteV': circ(0, 0, 2.54); lin([1.016, -0.508], [2.032, -0.508]); lin([1.524, -1.016], [1.524, 0]); lin([-2.032, -0.508], [-1.016, -0.508]);
                if (el && el.props.forma && el.props.forma !== 'dc') { const pts = []; for (let i = 0; i <= 16; i++) pts.push([-1.27 + 2.54 * i / 16, 0.9 * Math.sin(2 * Math.PI * i / 16)]); L.push(pts); }
                break;
            case 'fonteI': circ(0, 0, 2.54); lin([-1.524, 0], [1.524, 0]); lin([1.524, 0], [0.762, -0.635]); lin([1.524, 0], [0.762, 0.635]); break;
            case 'lampada': circ(0, 0, 2.54); lin([-1.8, -1.8], [1.8, 1.8]); lin([-1.8, 1.8], [1.8, -1.8]); break;
            default: lin([-2.54, -1.27], [2.54, -1.27], [2.54, 1.27], [-2.54, 1.27], [-2.54, -1.27]);
        }
        return { linhas: L, txt };
    }

    /**
     * Um símbolo por componente, já na orientação do desenho (o componente entra com rotação 0 no esquema).
     * Coordenadas do símbolo: mm, y para cima (as do esquema têm y para baixo).
     */
    function simbolo(nome, el, lib, info) {
        const d = C.DEFS[el.tipo];
        const graf = [], pinos = [];
        let ancora;
        const linha = (pts, larg = 0.254, preench = 'none') => graf.push(`(polyline (pts ${pts.map(([x, y]) => `(xy ${r4(x)} ${r4(-y)})`).join(' ')}) (stroke (width ${larg}) (type default)) (fill (type ${preench})))`);
        const pinoS = (x, y, ang, comp, nm, num, oculto) => pinos.push(`(pin passive line (at ${r4(x)} ${r4(-y)} ${ang}) (length ${r4(comp)})${oculto ? ' hide' : ''} (name ${q(nm || '~')} ${F(1.016)}) (number ${q(num)} ${F(1.016)}))`);
        // ângulo do pino (o pino sai do ponto de ligação na direção do corpo), em coordenadas do símbolo (y para cima)
        const angDe = (dx, dy) => (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 180) : (dy > 0 ? 90 : 270)); // 90 = para +y (para cima)
        const fios = [];
        if (d.bipolo) {
            const [[x0, y0], [x1, y1]] = el.p.map(([x, y]) => [x * MM, y * MM]);
            const dx = x1 - x0, dy = y1 - y0;
            const ux = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) || 1 : 0, uy = ux ? 0 : Math.sign(dy) || 1;
            const nx = -uy, ny = ux;
            ancora = [(x0 + x1) / 2, (y0 + y1) / 2];
            const P = ([a, b]) => [a * ux + b * nx, a * uy + b * ny];
            desenhoBipolo(el.tipo, el).linhas.forEach((pts) => linha(pts.map(P)));
            const ini = P([-5.08, 0]), fim = P([5.08, 0]);
            pinoS(ini[0], ini[1], angDe(ux, -uy), 2.54, '', info.lista[0].num, false);
            pinoS(fim[0], fim[1], angDe(-ux, uy), 2.54, '', info.lista[1].num, false);
            // ponta do componente longe do pino do símbolo: um fio liga
            const pa = [ancora[0] + ini[0], ancora[1] + ini[1]], pb = [ancora[0] + fim[0], ancora[1] + fim[1]];
            if (Math.hypot(pa[0] - x0, pa[1] - y0) > 1e-6) fios.push([[x0, y0], pa]);
            if (Math.hypot(pb[0] - x1, pb[1] - y1) > 1e-6) fios.push([[x1, y1], pb]);
            return { def: corpoSimbolo(nome, graf, pinos, true), ancora, fios, pinosAbs: [pa, pb], textos: ux ? null : 'direita' };
        }
        // transistores e amp-op: desenho no sistema do componente (px, sem giro), girado/espelhado como ele
        const LOCAL = {
            bjt: (pnp) => { const L = [[[-16, 0], [-8, 0]], [[-8, -14], [-8, 14]], [[16, -16], [-8, -6]], [[16, 16], [-8, 6]]], c = []; for (let i = 0; i <= 24; i++) { const t = i / 24 * 2 * Math.PI; c.push([4 + 22 * Math.cos(t), 22 * Math.sin(t)]); } L.push(c);
                L.push(pnp ? [[-8, 6], [-3, 12], [0, 6], [-8, 6]] : [[16, 16], [6, 15], [10, 9], [16, 16]]); return L; },
            mos: (p) => { const L = [[[-16, 0], [-12, 0]], [[-12, -12], [-12, 12]], [[-6, -14], [-6, -8]], [[-6, -3], [-6, 3]], [[-6, 8], [-6, 14]], [[16, -16], [16, -11], [-6, -11]], [[16, 16], [16, 11], [-6, 11]], [[-6, 0], [16, 0], [16, 11]]];
                L.push(p ? [[16, 0], [8, -4], [8, 4], [16, 0]] : [[-6, 0], [2, -4], [2, 4], [-6, 0]]); return L; },
            ampop: () => [[[-16, -32], [-16, 32], [32, 0], [-16, -32]], [[-12, -16], [-6, -16]], [[-12, 16], [-6, 16]], [[-9, 13], [-9, 19]]]
        };
        const desenhoLocal = { npn: () => LOCAL.bjt(false), pnp: () => LOCAL.bjt(true), nmos: () => LOCAL.mos(false), pmos: () => LOCAL.mos(true), njfet: () => LOCAL.mos(false), pjfet: () => LOCAL.mos(true), ampop: () => LOCAL.ampop() }[el.tipo];
        if (desenhoLocal && el.pos) {
            ancora = el.pos.map((v) => v * MM);
            const T = (o) => C.girarEl(o, el).map((v) => v * MM);
            desenhoLocal().forEach((pts) => linha(pts.map(T)));
            const lista = info.lista;
            const pinosAbs = [];
            lista.forEach((p) => {
                const rx = p.pt[0] * MM - ancora[0], ry = p.pt[1] * MM - ancora[1];
                // o pino vai do ponto de ligação 2,54 mm para dentro (na direção do centro do componente)
                const dx = -rx, dy = -ry, h = Math.abs(dx) >= Math.abs(dy);
                const ux = h ? Math.sign(dx) : 0, uy = h ? 0 : Math.sign(dy);
                pinoS(rx, ry, ux > 0 ? 0 : ux < 0 ? 180 : uy > 0 ? 270 : 90, 2.54, '', p.num, false);
                pinosAbs.push([p.pt[0] * MM, p.pt[1] * MM]);
            });
            const extrasAbs = [];
            info.extras.forEach((x, i) => { const px = -5.08 + 2.54 * i, py = 10.16; pinoS(px, py, 90, 2.54, x.nome, x.num, false); extrasAbs.push(Object.assign({ pt: [ancora[0] + px, ancora[1] + py] }, x)); });
            return { def: corpoSimbolo(nome, graf, pinos, true, info.extras.length > 0), ancora, fios, extrasAbs, pinosAbs };
        }
        // demais: caixa com os pinos nas posições do desenho, o pino aponta para o centro do componente
        ancora = (el.pos || C.pinos(el, lib)[0]).map((v) => v * MM);
        let cx, cy;
        try { const [bx, by, bw, bh] = d.caixa ? d.caixa(el, lib) : [0, 0, 0, 0]; cx = (bx + bw / 2) * MM; cy = (by + bh / 2) * MM; } catch (e) { cx = ancora[0]; cy = ancora[1]; }
        if (!isFinite(cx)) { cx = ancora[0]; cy = ancora[1]; }
        const pts = info.lista.map((p) => [p.pt[0] * MM - ancora[0], p.pt[1] * MM - ancora[1]]);
        const c0 = [cx - ancora[0], cy - ancora[1]];
        const pontas = pts.map(([x, y]) => {
            const dx = c0[0] - x, dy = c0[1] - y;
            const h = Math.abs(dx) >= Math.abs(dy);
            const s = h ? Math.sign(dx) || 1 : Math.sign(dy) || 1;
            return { x, y, dx: h ? s : 0, dy: h ? 0 : s };
        });
        let comp = 2.54;
        if (pontas.length === 1) { pontas[0].dx = 0; pontas[0].dy = 1; }
        const fimPino = (p) => [p.x + p.dx * comp, p.y + p.dy * comp];
        const fins = pontas.map(fimPino);
        let xs = fins.map((f) => f[0]), ys = fins.map((f) => f[1]);
        let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        // o retângulo acompanha o corpo desenhado no simulador (sem passar das pontas dos pinos)
        try {
            const [bx, by, bw, bh] = d.caixa(el, lib).map((v) => v * MM);
            const cx0 = bx - ancora[0] + 2.54, cy0 = by - ancora[1] + 2.54, cx1 = bx + bw - ancora[0] - 2.54, cy1 = by + bh - ancora[1] - 2.54;
            const temE = pontas.some((p) => p.dx > 0), temD = pontas.some((p) => p.dx < 0), temC = pontas.some((p) => p.dy > 0), temB = pontas.some((p) => p.dy < 0);
            if (!temE) x0 = Math.min(x0, cx0); if (!temD) x1 = Math.max(x1, cx1); if (!temC) y0 = Math.min(y0, cy0); if (!temB) y1 = Math.max(y1, cy1);
        } catch (e) { /* sem caixa */ }
        if (x1 - x0 < 5.08) { const m = (x0 + x1) / 2; x0 = m - 2.54; x1 = m + 2.54; }
        if (y1 - y0 < 5.08) { const m = (y0 + y1) / 2; y0 = m - 2.54; y1 = m + 2.54; }
        // furos que só a pegada tem (V+, V−, GND de módulos…): pinos embaixo da caixa
        const extrasAbs = [];
        info.extras.forEach((x, i) => {
            const px = x0 + 2.54 * (i + 1), py = y1 + comp;
            pinoS(px, py, 90, comp, x.nome, x.num, false);
            extrasAbs.push(Object.assign({ pt: [ancora[0] + px, ancora[1] + py] }, x));
        });
        if (info.extras.length) x1 = Math.max(x1, x0 + 2.54 * (info.extras.length + 1));
        graf.push(`(rectangle (start ${r4(x0)} ${r4(-y0)}) (end ${r4(x1)} ${r4(-y1)}) (stroke (width 0.254) (type default)) (fill (type background)))`);
        pontas.forEach((p, i) => {
            const ang = p.dx > 0 ? 0 : p.dx < 0 ? 180 : p.dy > 0 ? 270 : 90;
            pinoS(p.x, p.y, ang, comp, info.lista[i].nome, info.lista[i].num, false);
            (info.duplos || []).filter((x) => x.pino === i).forEach((x) => pinoS(p.x, p.y, ang, comp, info.lista[i].nome, x.num, true));
        });
        return { def: corpoSimbolo(nome, graf, pinos, false), ancora, fios, extrasAbs, pinosAbs: info.lista.map((p) => [p.pt[0] * MM, p.pt[1] * MM]), ret: [x0, y0, x1, y1 + (info.extras.length ? comp + 1.27 : 0)] };
    }
    function corpoSimbolo(nome, graf, pinos, semNomes, comNomes) {
        const curto = nome.split(':').pop();
        return `(symbol ${q(nome)}${semNomes && !comNomes ? ' (pin_numbers hide) (pin_names (offset 0) hide)' : semNomes ? ' (pin_numbers hide) (pin_names (offset 0.508))' : ' (pin_names (offset 0.508))'} (in_bom yes) (on_board yes)
      (property "Reference" "U" (at 0 0 0) ${F()})
      (property "Value" "" (at 0 0 0) ${F()})
      (property "Footprint" "" (at 0 0 0) ${FH()})
      (property "Datasheet" "~" (at 0 0 0) ${FH()})
      (symbol ${q(curto + '_0_1')} ${graf.join(' ')})
      (symbol ${q(curto + '_1_1')} ${pinos.join(' ')}))`;
    }
    const SIMBOLO_GND = `(symbol "power:GND" (power) (pin_names (offset 0)) (in_bom no) (on_board no)
      (property "Reference" "#PWR" (at 0 -6.35 0) ${FH()})
      (property "Value" "GND" (at 0 -3.81 0) ${F()})
      (property "Footprint" "" (at 0 0 0) ${FH()})
      (property "Datasheet" "" (at 0 0 0) ${FH()})
      (symbol "GND_0_1" (polyline (pts (xy 0 0) (xy 0 -1.27) (xy 1.27 -1.27) (xy 0 -2.54) (xy -1.27 -1.27) (xy 0 -1.27)) (stroke (width 0) (type default)) (fill (type none))))
      (symbol "GND_1_1" (pin power_in line (at 0 0 270) (length 0) hide (name "GND" ${F()}) (number "1" ${F()}))))`;

    // ------------------------------------------------------------------ esquemático
    /**
     * Arquivos do esquemático. raiz = circuito de cima (com subcircuitos); placa = PF.montar (opcional: pecas só da
     * placa, como os capacitores de desacoplamento, entram numa área "Só na placa" ligados por rótulos globais).
     */
    function esquematico(raizEls, lib, opcoes = {}) {
        const nome = opcoes.nome || 'circuito';
        const plano = SC.achatar(raizEls, lib);
        const placa = opcoes.placa || null;
        const soPlaca = placa ? placa.pecas.filter((pc) => pc.x !== null && !pc.fora && !plano.some((e) => e.id === pc.ref)) : [];
        const refs = opcoes.refs || referencias(plano, soPlaca.map((pc) => pc.ref));
        const naPlaca = placa ? new Set(placa.pecas.filter((pc) => pc.x !== null && !pc.fora).map((pc) => pc.ref)) : null;
        const uuidRaiz = novoUuid();
        const arquivos = {}, simbolosUuid = {}, folhas = [], todosSimbolos = new Map();
        let pagina = 1, pwr = 0;
        // redes (para os rótulos das peças que só existem na placa)
        const { r, rede } = PF.redes(plano, lib);
        const pontoDaRede = {};
        plano.forEach((e) => { if (SEM_SIMBOLO.has(e.tipo)) return; (r.pinos[e.id] || []).forEach((no, i) => { const nm = rede(no); if (!pontoDaRede[nm]) pontoDaRede[nm] = { id: e.id, i }; }); });
        const redesSoPlaca = new Set();
        soPlaca.forEach((pc) => pc.peg.pads.forEach((p) => { if (p.rede && p.rede !== 'GND') redesSoPlaca.add(p.rede); }));
        // nome da rede na placa para cada pino (a placa junta fontes iguais num borne só e liga o GND dos módulos)
        const pcbPino = {}, pcbDe = {}, porPcb = {};
        if (placa) placa.pecas.forEach((pc) => { if (pc.extra || !pc.el) return; pc.peg.pads.forEach((p) => { if (typeof p.pino === 'number' && p.rede) (pcbPino[pc.ref] = pcbPino[pc.ref] || {})[p.pino] = p.rede; }); });
        plano.forEach((e) => (r.pinos[e.id] || []).forEach((no, i) => { const P = pcbPino[e.id] && pcbPino[e.id][i]; if (!P) return; const S = rede(no); pcbDe[S] = P; (porPcb[P] = porPcb[P] || new Set()).add(S); }));

        const folha = (els, prefixo, caminhoUuid, arquivo, titulo) => {
            const lib_ = new Map(), itens = [];
            const contagem = {};
            const marca = (pt) => { const k = `${r4(pt[0])},${r4(pt[1])}`; contagem[k] = (contagem[k] || 0) + 1; };
            // deslocamento para a folha começar perto do canto (múltiplo da grade)
            let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
            els.forEach((e) => { if (!C.DEFS[e.tipo]) return; let bx; try { bx = C.DEFS[e.tipo].caixa ? C.DEFS[e.tipo].caixa(e, lib) : null; } catch (x) { bx = null; } const pts = C.pinos(e, lib).concat(bx ? [[bx[0], bx[1]], [bx[0] + bx[2], bx[1] + bx[3]]] : []); pts.forEach(([x, y]) => { mnx = Math.min(mnx, x); mny = Math.min(mny, y); mxx = Math.max(mxx, x); mxy = Math.max(mxy, y); }); });
            if (!isFinite(mnx)) { mnx = 0; mny = 0; mxx = 0; mxy = 0; }
            const ox = (Math.round((25.4 - mnx * MM) / 2.54) * 2.54), oy = (Math.round((30.48 - mny * MM) / 2.54) * 2.54);
            const X = (v) => r4(v + ox), Y = (v) => r4(v + oy);
            const largMm = (mxx - mnx) * MM + 50, altMm = (mxy - mny) * MM + 60;
            const papel = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]].find(([, w, h]) => largMm <= w && altMm <= h) || ['A0'];
            const fio = (a, b) => { itens.push(`(wire (pts (xy ${X(a[0])} ${Y(a[1])}) (xy ${X(b[0])} ${Y(b[1])})) (stroke (width 0) (type default)) (uuid ${q(novoUuid())}))`); marca(a); marca(b); };
            const gnd = (pt) => {
                pwr++;
                const u = novoUuid();
                itens.push(`(symbol (lib_id "power:GND") (at ${X(pt[0])} ${Y(pt[1])} 0) (unit 1) (in_bom no) (on_board no) (dnp no) (uuid ${q(u)})
    (property "Reference" ${q('#PWR0' + pwr)} (at ${X(pt[0])} ${Y(pt[1] + 6.35)} 0) ${FH()})
    (property "Value" "GND" (at ${X(pt[0])} ${Y(pt[1] + 3.81)} 0) ${F()})
    (property "Footprint" "" (at ${X(pt[0])} ${Y(pt[1])} 0) ${FH()})
    (property "Datasheet" "" (at ${X(pt[0])} ${Y(pt[1])} 0) ${FH()})
    (pin "1" (uuid ${q(novoUuid())}))
    (instances (project ${q(nome)} (path ${q(caminhoUuid)} (reference ${q('#PWR0' + pwr)}) (unit 1)))))`);
                lib_.set('power:GND', SIMBOLO_GND); marca(pt);
            };
            const rotuloGlobal = (pt, nm, ang = 0) => { itens.push(`(global_label ${q(nm)} (shape passive) (at ${X(pt[0])} ${Y(pt[1])} ${ang}) (fields_autoplaced) (effects (font (size 1.27 1.27)) (justify ${ang === 180 ? 'right' : 'left'})) (uuid ${q(novoUuid())}) (property "Intersheetrefs" "\${INTERSHEET_REFS}" (at ${X(pt[0])} ${Y(pt[1])} 0) ${FH()}))`); marca(pt); };
            const componente = (el, idPlano, posExtra) => {
                const ref = refs[idPlano] || idPlano;
                const pcPl = placa && placa.pecas.find((q) => q.ref === idPlano && !q.extra);
                const info = pinosKicad(el, lib, pcPl && pcPl.peg);
                const nomeLib = 'SimFS:' + ref;
                const s = simbolo(nomeLib, el, lib, info);
                lib_.set(nomeLib, s.def);
                const u = novoUuid();
                simbolosUuid[idPlano] = { uuid: u, caminho: caminhoUuid, arquivo, titulo };
                const [ax, ay] = s.ancora;
                const valor = valorDe(el, info.peg);
                const bordo = naPlaca ? naPlaca.has(idPlano) : true;
                const pinosTxt = info.lista.map((p) => `(pin ${q(p.num)} (uuid ${q(novoUuid())}))`).concat((info.duplos || []).map((p) => `(pin ${q(p.num)} (uuid ${q(novoUuid())}))`), info.extras.map((p) => `(pin ${q(p.num)} (uuid ${q(novoUuid())}))`)).join(' ');
                // posição dos textos: acima/abaixo; bipolo vertical, à direita; caixa, fora do retângulo
                let pr = [ax, ay - 3.2, ''], pv = [ax, ay + 3.2, ''];
                if (s.textos === 'direita') { pr = [ax + 2.54, ay - 1.27, ' (justify left)']; pv = [ax + 2.54, ay + 1.27, ' (justify left)']; }
                else if (s.ret) { pr = [ax + (s.ret[0] + s.ret[2]) / 2, ay + s.ret[1] - 1.27, '']; pv = [ax + (s.ret[0] + s.ret[2]) / 2, ay + s.ret[3] + 1.9, '']; }
                else if (!C.DEFS[el.tipo].bipolo) { pr = [ax, ay - 7.62, '']; pv = [ax, ay + 7.62, '']; }
                const FJ = (j) => `(effects (font (size 1.27 1.27))${j})`;
                itens.push(`(symbol (lib_id ${q(nomeLib)}) (at ${X(ax)} ${Y(ay)} 0) (unit 1) (in_bom ${bordo ? 'yes' : 'no'}) (on_board ${bordo ? 'yes' : 'no'}) (dnp no) (uuid ${q(u)})
    (property "Reference" ${q(ref)} (at ${X(pr[0])} ${Y(pr[1])} 0) ${FJ(pr[2])})
    (property "Value" ${q(valor)} (at ${X(pv[0])} ${Y(pv[1])} 0) ${FJ(pv[2])})
    (property "Footprint" ${q(bordo ? 'SimFS:' + ref : '')} (at ${X(ax)} ${Y(ay)} 0) ${FH()})
    (property "Datasheet" "~" (at ${X(ax)} ${Y(ay)} 0) ${FH()})
    (property "Description" ${q(C.DEFS[el.tipo].nome || '')} (at ${X(ax)} ${Y(ay)} 0) ${FH()})
    ${pinosTxt}
    (instances (project ${q(nome)} (path ${q(caminhoUuid)} (reference ${q(ref)}) (unit 1)))))`);
                s.fios.forEach(([a, b]) => fio(a, b));
                (s.pinosAbs || []).forEach(marca);
                (s.extrasAbs || []).forEach((x) => { marca(x.pt); if (x.gnd) gnd(x.pt); });
                // a rede tem outro nome na placa (fontes iguais juntas, GND do módulo) ou peça só da placa: rótulo global
                // (ou símbolo de GND) no 1º pino dela, para o esquema e a placa terem as mesmas ligações
                (r.pinos[idPlano] || []).forEach((no, i) => {
                    const S = rede(no), P = pcbDe[S], pt = info.lista[i].pt.map((v) => v * MM);
                    const modulo = el.tipo === 'mcu' || el.tipo === 'arduino';
                    if (modulo && pcbPino[idPlano] && pcbPino[idPlano][i] === 'GND' && r.pinos[idPlano][i] !== 0) { gnd(pt); return; }
                    const pp = pontoDaRede[S];
                    if (!pp || pp.id !== idPlano || pp.i !== i || S === 'GND') return;
                    if (P === 'GND') { gnd(pt); return; }
                    const nome = P || S;
                    if (nome !== S || (porPcb[nome] && porPcb[nome].size > 1) || redesSoPlaca.has(nome)) rotuloGlobal(pt, nome, 180);
                });
                return s;
            };
            els.forEach((el) => {
                const d = C.DEFS[el.tipo];
                if (!d) return;
                const idPlano = prefixo + el.id;
                const ps = C.pinos(el, lib).map(([x, y]) => [x * MM, y * MM]);
                if (el.tipo === 'fio' || el.tipo === 'amperimetro') { fio(ps[0], ps[1]); return; }
                if (el.tipo === 'voltimetro' || el.tipo === 'externo') return;
                if (el.tipo === 'terra') { gnd(ps[0]); return; }
                if (el.tipo === 'rotuloNo') { const nm = (d.rotuloNo && d.rotuloNo(el)) || el.props.nome; if (nm === 'GND' || nm === '0') gnd(ps[0]); else rotuloGlobal(ps[0], nm, [0, 90, 180, 270][((el.rot || 0) % 4 + 4) % 4]); return; }
                if (el.tipo === 'texto') { itens.push(`(text ${q(el.props.texto || el.props.txt || '')} (at ${X(el.pos[0] * MM)} ${Y(el.pos[1] * MM)} 0) (effects (font (size 1.27 1.27)) (justify left)) (uuid ${q(novoUuid())}))`); return; }
                if (el.tipo === 'porta') {
                    const sai = el.props.direcao === 'saida';
                    itens.push(`(hierarchical_label ${q(el.props.nome)} (shape ${sai ? 'output' : 'input'}) (at ${X(ps[0][0])} ${Y(ps[0][1])} ${sai ? 0 : 180}) (effects (font (size 1.27 1.27)) (justify ${sai ? 'left' : 'right'})) (uuid ${q(novoUuid())}))`);
                    marca(ps[0]);
                    return;
                }
                if (el.tipo === 'subcircuito') {
                    const uFolha = novoUuid(), arq = `${nome}-${idPlano.replace(/\./g, '-')}.kicad_sch`;
                    const gm = SC.geometria(el);
                    const cantos = [[-gm.w / 2, -gm.h / 2], [gm.w / 2, gm.h / 2], [-gm.w / 2, gm.h / 2], [gm.w / 2, -gm.h / 2]].map((o) => C.girarEl(o, el)).map(([a, b]) => [(el.pos[0] + a) * MM, (el.pos[1] + b) * MM]);
                    const todos = cantos.concat(ps);
                    const x0 = Math.min(...todos.map((p) => p[0])), x1 = Math.max(...todos.map((p) => p[0])), y0 = Math.min(...todos.map((p) => p[1])), y1 = Math.max(...todos.map((p) => p[1]));
                    const portas = SC.portas(el);
                    const pinosF = ps.map((p, i) => {
                        const pt = portas[i], sai = pt && pt.props.direcao === 'saida';
                        const ang = Math.abs(p[0] - x0) < 1e-6 ? 180 : Math.abs(p[0] - x1) < 1e-6 ? 0 : Math.abs(p[1] - y0) < 1e-6 ? 90 : 270;
                        marca(p);
                        return `(pin ${q(pt ? pt.props.nome : 'P' + (i + 1))} ${sai ? 'output' : 'input'} (at ${X(p[0])} ${Y(p[1])} ${ang}) (effects (font (size 1.27 1.27)) (justify ${ang === 180 ? 'left' : ang === 0 ? 'right' : 'left'})) (uuid ${q(novoUuid())}))`;
                    });
                    pagina++;
                    itens.push(`(sheet (at ${X(x0)} ${Y(y0)}) (size ${r4(x1 - x0)} ${r4(y1 - y0)}) (fields_autoplaced)
    (stroke (width 0.1524) (type solid)) (fill (color 0 0 0 0.0000)) (uuid ${q(uFolha)})
    (property "Sheetname" ${q(idPlano + ' ' + (el.props.nome || ''))} (at ${X(x0)} ${Y(y0 - 0.7)} 0) (effects (font (size 1.27 1.27)) (justify left bottom)))
    (property "Sheetfile" ${q(arq)} (at ${X(x0)} ${Y(y1 + 0.6)} 0) (effects (font (size 1.27 1.27)) (justify left top)))
    ${pinosF.join('\n    ')}
    (instances (project ${q(nome)} (path ${q(caminhoUuid)} (page ${q(String(pagina))})))))`);
                    folhas.push({ uuid: uFolha, nome: idPlano, arquivo: arq });
                    folha((el.interno && el.interno.els) || [], idPlano + '.', caminhoUuid.replace(/\/$/, '') + '/' + uFolha, arq, el.props.nome || idPlano);
                    return;
                }
                componente(el, idPlano);
            });
            // peças que só existem na placa (desacoplamento, bornes de "fora da placa"): no canto, ligadas por rótulos
            if (!prefixo && soPlaca.length) {
                let x = (mnx * MM), y = (mxy * MM) + 25.4;
                itens.push(`(text "Só na placa (desacoplamento e bornes gerados pela placa perfurada)" (at ${X(x)} ${Y(y - 7.62)} 0) (effects (font (size 1.27 1.27)) (justify left)) (uuid ${q(novoUuid())}))`);
                soPlaca.forEach((pc) => {
                    const ref = pc.ref;
                    const pads = pc.peg.pads;
                    const nomeLib = 'SimFS:' + ref;
                    const graf = [`(rectangle (start -2.54 2.54) (end 2.54 ${r4(-2.54 - 2.54 * Math.max(0, pads.length - 2))}) (stroke (width 0.254) (type default)) (fill (type background)))`];
                    const pinosL = pads.map((p, i) => `(pin passive line (at -5.08 ${r4(-2.54 * i)} 0) (length 2.54) (name ${q(p.rotulo || '~')} ${F(1.016)}) (number ${q(numPad(p, i))} ${F(1.016)}))`);
                    lib_.set(nomeLib, corpoSimbolo(nomeLib, graf, pinosL, false));
                    const u = novoUuid();
                    simbolosUuid[ref] = { uuid: u, caminho: caminhoUuid, arquivo, titulo };
                    itens.push(`(symbol (lib_id ${q(nomeLib)}) (at ${X(x + 15.24)} ${Y(y)} 0) (unit 1) (in_bom yes) (on_board yes) (dnp no) (uuid ${q(u)})
    (property "Reference" ${q(ref)} (at ${X(x + 15.24)} ${Y(y - 3.81)} 0) ${F()})
    (property "Value" ${q(pc.peg.valor || '')} (at ${X(x + 20.32)} ${Y(y)} 0) (effects (font (size 1.27 1.27)) (justify left)))
    (property "Footprint" ${q('SimFS:' + ref)} (at ${X(x)} ${Y(y)} 0) ${FH()})
    (property "Datasheet" "~" (at ${X(x)} ${Y(y)} 0) ${FH()})
    ${pads.map((p, i) => `(pin ${q(numPad(p, i))} (uuid ${q(novoUuid())}))`).join(' ')}
    (instances (project ${q(nome)} (path ${q(caminhoUuid)} (reference ${q(ref)}) (unit 1)))))`);
                    pads.forEach((p, i) => { const pt = [x + 15.24 - 5.08, y + 2.54 * i]; if (p.rede === 'GND') { fio(pt, [pt[0] - 2.54, pt[1]]); gnd([pt[0] - 2.54, pt[1]]); } else if (p.rede) rotuloGlobal(pt, p.rede, 180); });
                    y += 2.54 * Math.max(2, pads.length) + 7.62;
                });
            }
            // junções onde 3 ou mais pontas se encontram
            Object.entries(contagem).forEach(([k, n]) => { if (n >= 3) { const [x, y] = k.split(',').map(Number); itens.push(`(junction (at ${X(x)} ${Y(y)}) (diameter 0) (color 0 0 0 0) (uuid ${q(novoUuid())}))`); } });
            lib_.forEach((v, k) => { if (k.startsWith('SimFS:')) todosSimbolos.set(k, v); });
            const meuUuid = prefixo ? novoUuid() : uuidRaiz;
            arquivos[arquivo] = `(kicad_sch (version 20230121) (generator simulador_falstad_spice)
  (uuid ${q(meuUuid)})
  (paper ${q(papel[0])})
  (title_block (title ${q(titulo)}) (date ${q(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10))}) (company "Simulador de Circuitos (Falstad + SPICE)") (comment 1 "Exportado do simulador; símbolos e pegadas embutidos (biblioteca SimFS)"))
  (lib_symbols
    ${[...lib_.values()].join('\n    ')}
  )
  ${itens.join('\n  ')}
${prefixo ? '' : `  (sheet_instances (path "/" (page "1")))\n`})
`;
        };
        folha(raizEls, '', '/' + uuidRaiz, `${nome}.kicad_sch`, opcoes.titulo || nome);
        const bibSimbolos = `(kicad_symbol_lib (version 20220914) (generator simulador_falstad_spice)
  ${[...todosSimbolos.values()].map((t) => t.replace(/^\(symbol "SimFS:/, '(symbol "')).join('\n  ')}
)
`;
        return { arquivos, refs, simbolos: simbolosUuid, uuidRaiz, folhas, bibSimbolos };
    }

    // ------------------------------------------------------------------ placa
    const CAMADAS = `(layers (0 "F.Cu" signal) (31 "B.Cu" signal) (32 "B.Adhes" user "B.Adhesive") (33 "F.Adhes" user "F.Adhesive") (34 "B.Paste" user) (35 "F.Paste" user) (36 "B.SilkS" user "B.Silkscreen") (37 "F.SilkS" user "F.Silkscreen") (38 "B.Mask" user) (39 "F.Mask" user) (40 "Dwgs.User" user "User.Drawings") (41 "Cmts.User" user "User.Comments") (42 "Eco1.User" user "User.Eco1") (43 "Eco2.User" user "User.Eco2") (44 "Edge.Cuts" user) (45 "Margin" user) (46 "B.CrtYd" user "B.Courtyard") (47 "F.CrtYd" user "F.Courtyard") (48 "B.Fab" user) (49 "F.Fab" user))`;
    /**
     * Placa do KiCad a partir da placa perfurada: pegadas nas posições dos furos, trilhas de baixo (B.Cu), fios por
     * cima (F.Cu), contorno e as redes. esq = resultado de esquematico() (liga cada pegada ao símbolo).
     */
    function placaKicad(placa, esq, opcoes = {}, modulos = null) {
        const nome = opcoes.nome || 'circuito';
        const W = placa.W || PF.PLACA_MM, H = placa.H || PF.PLACA_MM, { mx, my } = PF.margens(placa);
        const OX = 50, OY = 50; // a placa fica no meio da folha
        const X = (i) => r4(OX + mx + i * PF.PASSO), Y = (j) => r4(OY + my + j * PF.PASSO);
        const redes = ['']; const idRede = {};
        const rede = (nm) => { if (!nm) return 0; if (idRede[nm] === undefined) { idRede[nm] = redes.length; redes.push(nm); } return idRede[nm]; };
        placa.pecas.forEach((pc) => pc.peg.pads.forEach((p) => rede(p.rede)));
        placa.trilhas.forEach((t) => rede(t.rede));
        (placa.barras || []).forEach((b) => rede(b.rede)); Object.values(placa.faixas || {}).forEach(rede);
        const refs = (esq && esq.refs) || {};
        const out = [], desvios = [];
        placa.pecas.forEach((pc) => {
            if (pc.x === null || pc.fora) return;
            const ref = refs[pc.ref] || pc.ref;
            const baixo = pc.face === 'baixo', L = baixo ? 'B' : 'F';
            // pegada com a posição exata dos pinos em mm (relés): a placa do KiCad usa a medida real, em volta do furo do pino de referência
            const padsK = pc.peg.pads.filter((p) => !p.soPerfurada); // a 2ª ilha do pino entre furos só existe na placa perfurada
            const exato = padsK.every((p) => p.mm), ref0 = exato && padsK.find((p) => p.mm[0] === 0 && p.mm[1] === 0);
            const furos = padsK.map((p, i) => {
                if (exato && ref0) {
                    const [gx, gy] = PF.girarPad(ref0.dx, ref0.dy, pc.rot), [mx2, my2] = PF.girarPad(p.mm[0], p.mm[1], pc.rot), [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot);
                    const f = { p, n: numPad(p, i), x: r4(X(pc.x + gx) + mx2), y: r4(Y(pc.y + gy) + my2) };
                    // a trilha da placa perfurada chega no furo da grade: um trecho curto leva até o pino real
                    const g = [X(pc.x + dx), Y(pc.y + dy)];
                    if (p.rede && Math.hypot(g[0] - f.x, g[1] - f.y) > 0.01) desvios.push({ de: g, para: [f.x, f.y], rede: p.rede, grade: `${pc.x + dx},${pc.y + dy}` });
                    return f;
                }
                const [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot); return { p, n: numPad(p, i), x: X(pc.x + dx), y: Y(pc.y + dy) };
            });
            const [ax, ay] = [furos[0].x, furos[0].y];
            const e = PF.extensao(pc.peg, pc.rot);
            const bx0 = X(pc.x + e.x0) - 1.2, bx1 = X(pc.x + e.x1) + 1.2, by0 = Y(pc.y + e.y0) - 1.2, by1 = Y(pc.y + e.y1) + 1.2;
            const rel = (x, y) => `${r4(x - ax)} ${r4(y - ay)}`;
            const s = esq && esq.simbolos[pc.ref];
            const caminho = s ? (s.caminho.split('/').slice(2).map((u) => '/' + u).join('') + '/' + s.uuid) : null;
            const valor = pc.peg.valor || '';
            // corpo da pegada; para a biblioteca (lib = true) fica sempre do lado de cima, sem redes
            const corpo = (lib) => {
                const Lc = lib ? 'F' : L, esp = lib && baixo ? -1 : 1, esp0 = !lib && baixo;
                const R = (x, y) => { const [a, b] = rel(x, y).split(' ').map(Number); return `${r4(a * esp)} ${r4(b)}`; };
                const ln2 = (x0, y0, x1, y1, camada, w = 0.12) => `(fp_line (start ${R(x0, y0)}) (end ${R(x1, y1)}) (stroke (width ${w}) (type solid)) (layer ${q(camada)}) (tstamp ${q(novoUuid())}))`;
                const txt = (tipo, t, x, y, camada) => `(fp_text ${tipo} ${q(t)} (at ${R(x, y)}) (layer ${q(camada)}) (effects (font (size 1 1) (thickness 0.15))${esp0 ? ' (justify mirror)' : ''}) (tstamp ${q(novoUuid())}))`;
                const sk2 = Lc + '.SilkS', cy2 = Lc + '.CrtYd', m = 0.25;
                return [
                    txt('reference', lib ? 'REF**' : ref, (bx0 + bx1) / 2, by0 - 1.2, sk2),
                    txt('value', valor, (bx0 + bx1) / 2, by1 + 1.2, Lc + '.Fab'),
                    ln2(bx0, by0, bx1, by0, sk2), ln2(bx1, by0, bx1, by1, sk2), ln2(bx1, by1, bx0, by1, sk2), ln2(bx0, by1, bx0, by0, sk2),
                    ln2(bx0 - m, by0 - m, bx1 + m, by0 - m, cy2, 0.05), ln2(bx1 + m, by0 - m, bx1 + m, by1 + m, cy2, 0.05), ln2(bx1 + m, by1 + m, bx0 - m, by1 + m, cy2, 0.05), ln2(bx0 - m, by1 + m, bx0 - m, by0 - m, cy2, 0.05)
                ].concat(furos.map(({ p, n, x, y }) => `(pad ${q(n)} thru_hole ${n === '1' ? 'rect' : 'circle'} (at ${R(x, y)}) (size ${r4(Math.max(1.8, (p.furo || 1) + 0.9))} ${r4(Math.max(1.8, (p.furo || 1) + 0.9))}) (drill ${p.furo || 1}) (layers "*.Cu" "*.Mask")${!lib && p.rede ? ` (net ${rede(p.rede)} ${q(p.rede)})` : ''} (pinfunction ${q(p.rotulo || '')}) (pintype "passive") (tstamp ${q(novoUuid())}))`)).join('\n    ');
            };
            if (modulos) modulos[ref + '.kicad_mod'] = `(footprint ${q(ref)} (version 20221018) (generator simulador_falstad_spice) (layer "F.Cu")
  (descr ${q(pc.peg.enc || '')})
  (attr through_hole)
    ${corpo(true)}
)
`;
            out.push(`(footprint ${q('SimFS:' + ref)} (layer ${q(L + '.Cu')}) (tstamp ${q(novoUuid())}) (at ${ax} ${ay})
    (descr ${q(pc.peg.enc || '')})
    ${caminho ? `(property "Sheetfile" ${q(s.arquivo)}) (property "Sheetname" ${q(s.titulo)}) (path ${q(caminho)})` : ''}
    (attr through_hole)
    ${corpo(false)}
  )`);
        });
        placa.trilhas.forEach((t) => {
            const camada = t.camada === 'top' ? 'F.Cu' : 'B.Cu', larg = t.camada === 'top' ? 0.8 : 1.0;
            for (let k = 1; k < t.pontos.length; k++) {
                const [a, b] = [t.pontos[k - 1], t.pontos[k]];
                if (a[0] === b[0] && a[1] === b[1]) continue;
                out.push(`(segment (start ${X(a[0])} ${Y(a[1])}) (end ${X(b[0])} ${Y(b[1])}) (width ${larg}) (layer ${q(camada)}) (net ${rede(t.rede)}) (tstamp ${q(novoUuid())}))`);
            }
        });
        // pinos fora da grade (relés): trecho da ponta da trilha (furo da grade) até o pino, na camada em que a trilha chega
        desvios.forEach((dv) => {
            const toca = (camadaTop) => placa.trilhas.some((t) => (t.camada === 'top') === camadaTop && t.rede === dv.rede && t.pontos.some((pt) => `${pt[0]},${pt[1]}` === dv.grade));
            [['B.Cu', toca(false) || !toca(true)], ['F.Cu', toca(true)]].forEach(([camada, usa]) => { if (usa) out.push(`(segment (start ${dv.de[0]} ${dv.de[1]}) (end ${dv.para[0]} ${dv.para[1]}) (width 0.8) (layer ${q(camada)}) (net ${rede(dv.rede)}) (tstamp ${q(novoUuid())}))`); });
        });
        // barramentos de alimentação nas bordas (placa com faixas) e as ligações até eles, como no Gerber
        (placa.barras || []).forEach((br) => { const [i, j] = br.furo; const [i2, j2] = br.lado === 'cima' ? [i, -2] : br.lado === 'baixo' ? [i, placa.M + 1] : br.lado === 'esq' ? [-2, j] : [placa.N + 1, j]; out.push(`(segment (start ${X(i)} ${Y(j)}) (end ${X(i2)} ${Y(j2)}) (width 1) (layer "B.Cu") (net ${rede(br.rede)}) (tstamp ${q(novoUuid())}))`); });
        if (placa.faixas) Object.entries(PF.barramentos(placa.N, placa.M)).forEach(([l, b]) => { const nm = placa.faixas[l]; if (!nm) return; const [a, d] = b.furos; out.push(`(segment (start ${X(a[0])} ${Y(a[1])}) (end ${X(d[0])} ${Y(d[1])}) (width 1.5) (layer "B.Cu") (net ${rede(nm)}) (tstamp ${q(novoUuid())}))`); });
        // faixas da mesma rede (ex.: terra à esquerda e embaixo): o fio no canto vai como trilha do lado dos componentes
        // furo metalizado nas pontas do fio do canto (onde não há furo de peça): liga o fio de cima com a faixa de baixo
        const furosPecas = new Set();
        placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot); furosPecas.add(`${pc.x + dx},${pc.y + dy}`); }); });
        (placa.pontes || []).forEach((pt) => [pt.de, pt.para].forEach(([i, j]) => { if (!furosPecas.has(`${i},${j}`)) { furosPecas.add(`${i},${j}`); out.push(`(via (at ${X(i)} ${Y(j)}) (size 1.8) (drill 1) (layers "F.Cu" "B.Cu") (net ${rede(pt.rede)}) (tstamp ${q(novoUuid())}))`); } }));
        (placa.pontes || []).forEach((pt) => out.push(`(segment (start ${X(pt.de[0])} ${Y(pt.de[1])}) (end ${X(pt.para[0])} ${Y(pt.para[1])}) (width 0.8) (layer "F.Cu") (net ${rede(pt.rede)}) (tstamp ${q(novoUuid())}))`));
        // fio por cima que termina num furo sem pino (só trilha embaixo, ou furo da borda junto da faixa): via liga as duas faces
        const via = ([i, j], nm) => { const kf = `${i},${j}`; if (furosPecas.has(kf) || i < 0 || j < 0) return; furosPecas.add(kf); out.push(`(via (at ${X(i)} ${Y(j)}) (size 1.8) (drill 1) (layers "F.Cu" "B.Cu") (net ${rede(nm)}) (tstamp ${q(novoUuid())}))`); };
        placa.trilhas.forEach((t) => { if (t.camada === 'top' && t.pontos.length) { via(t.pontos[0], t.rede); via(t.pontos[t.pontos.length - 1], t.rede); } });
        // jumper reto (o roteador não achou caminho): é um fio soldado por cima, não cobre — vai desenhado na camada Dwgs.User e a
        // ligação fica "a fazer" no KiCad (como trilha de cobre ele cruzaria pinos de outras redes)
        (placa.jumpers || []).forEach((j) => out.push(`(gr_line (start ${X(j.de[0])} ${Y(j.de[1])}) (end ${X(j.para[0])} ${Y(j.para[1])}) (stroke (width 0.6) (type dash)) (layer "Dwgs.User") (tstamp ${q(novoUuid())}))`));
        out.push(`(gr_rect (start ${OX} ${OY}) (end ${r4(OX + W)} ${r4(OY + H)}) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts") (tstamp ${q(novoUuid())}))`);
        out.push(`(gr_text ${q(`${nome} — placa ${placa.tipo === 'tiras' ? 'de tiras' : 'perfurada'} ${placa.N}×${placa.M || placa.N} furos (passo 2,54 mm)`)} (at ${r4(OX)} ${r4(OY + H + 4)}) (layer "Cmts.User") (tstamp ${q(novoUuid())}) (effects (font (size 1.5 1.5) (thickness 0.2)) (justify left)))`);
        return `(kicad_pcb (version 20221018) (generator simulador_falstad_spice)
  (general (thickness 1.6))
  (paper "A4")
  (title_block (title ${q(opcoes.titulo || nome)}) (company "Simulador de Circuitos (Falstad + SPICE)"))
  ${CAMADAS}
  (setup (pad_to_mask_clearance 0) (allow_soldermask_bridges_in_footprints no))
  ${redes.map((n, i) => `(net ${i} ${q(n)})`).join('\n  ')}
  ${out.join('\n  ')}
)
`;
    }

    function projeto(nome, esq) {
        return JSON.stringify({
            board: { design_settings: { defaults: {}, rules: { min_clearance: 0.3, min_track_width: 0.5 } } },
            meta: { filename: nome + '.kicad_pro', version: 1 },
            sheets: [[esq ? esq.uuidRaiz : '', 'Raiz']].concat(esq ? esq.folhas.map((f) => [f.uuid, f.nome]) : []),
            text_variables: {}
        }, null, 2) + '\n';
    }

    /** Projeto completo { arquivo: texto }: esquemático (e folhas), placa (se houver) e .kicad_pro. */
    function exportar(raizEls, lib, opcoes = {}) {
        const nome = (opcoes.nome || 'circuito').replace(/[^\w.-]+/g, '_');
        const placa = opcoes.placa || null;
        const esq = esquematico(raizEls, lib, Object.assign({}, opcoes, { nome, placa }));
        const arq = Object.assign({}, esq.arquivos);
        const modulos = {};
        if (placa) arq[nome + '.kicad_pcb'] = placaKicad(placa, esq, Object.assign({}, opcoes, { nome }), modulos);
        arq[nome + '.kicad_pro'] = projeto(nome, esq);
        // bibliotecas do projeto (SimFS): o KiCad acha os símbolos e as pegadas pelo nome, sem instalar nada
        arq['SimFS.kicad_sym'] = esq.bibSimbolos;
        Object.entries(modulos).forEach(([k, t]) => { arq['SimFS.pretty/' + k] = t; });
        arq['sym-lib-table'] = '(sym_lib_table\n  (lib (name "SimFS")(type "KiCad")(uri "${KIPRJMOD}/SimFS.kicad_sym")(options "")(descr "Símbolos exportados do Simulador de Circuitos"))\n)\n';
        if (placa) arq['fp-lib-table'] = '(fp_lib_table\n  (lib (name "SimFS")(type "KiCad")(uri "${KIPRJMOD}/SimFS.pretty")(options "")(descr "Pegadas da placa perfurada do Simulador de Circuitos"))\n)\n';
        return arq;
    }

    const API = { exportar, esquematico, placa: placaKicad, projeto, referencias, numPad };
    if (nodeJS) module.exports = API; else raiz.KiCad = API;
})(typeof window !== 'undefined' ? window : globalThis);
