/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Folhas de projeto em PDF (A4 paisagem, margens da NBR 10068: 25 mm à esquerda e 7 mm nas demais; quadro com
 * colunas 1 a 17 e linhas A a H para referência cruzada; legenda com autor, data, folha n/N, revisão, escala e
 * assinaturas). Folhas: capa, informações do projeto (placa de identificação, revisões, notas, ART e campos de
 * assinatura digital), índice com links, lista de materiais com a posição de cada peça (folha e quadrícula), legenda
 * dos símbolos usados, esquemático (uma folha por circuito e por subcircuito), firmware, placa perfurada em todas as
 * camadas (componentes, solda espelhada, ligações) em escala 1:1, listas da placa (materiais dimensionados, posições,
 * fios/jumpers/cortes, redes) e a verificação de montagem com o resultado da checagem automática.
 * Tudo em vetor: os símbolos são desenhados pelas mesmas funções do editor num contexto que escreve PDF (js/pdf.js).
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const P = nodeJS ? require('./pdf.js') : raiz.PDF;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const SC = nodeJS ? require('./subcircuitos.js') : raiz.Subcircuitos;
    const PF = () => (nodeJS ? require('./perfurada.js') : raiz.Perfurada);
    const S = nodeJS ? require('./spice.js') : raiz.Spice;
    const MM = P.MM;
    const SEM_REF = new Set(['fio', 'terra', 'rotuloNo', 'texto', 'porta', 'amperimetro', 'voltimetro', 'externo', 'entradaLogica', 'saidaLogica']);
    const CORES = { escuro: '#0e3a5a', verde: '#0b5d1e', verdeClaro: '#7ed321', painel: '#ecf2b9', linha: '#1d2b2b', claro: '#eaf3fb', cinza: '#5b6b69' };
    const COLS = 17, LINHAS = 'ABCDEFGH';
    // quadro (mm): margens da NBR 10068 para A4 (25 mm à esquerda, 7 mm nas demais), faixa de 5 mm com a grade, legenda de 28 mm
    const Q = { x0: 25, y0: 7, x1: 290, y1: 203, faixa: 5, legenda: 28 };
    const AREA = { x: Q.x0 + Q.faixa, y: Q.y0 + Q.faixa, w: Q.x1 - Q.x0 - Q.faixa, h: Q.y1 - Q.legenda - Q.y0 - Q.faixa };

    const hoje = () => { const d = new Date(), z = (v) => String(v).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}`; };
    const num = (v) => { const x = S.valor(String(v ?? '').replace(/\s/g, '')); return isFinite(x) ? x : NaN; };

    // ---------------------------------------------------------------- dados do projeto (pré-preenchidos e editáveis)
    const CHAVE = 'simfs-folhas-projeto';
    const FOLHAS_OPC = [['capa', 'Capa'], ['info', 'Informações do projeto e assinaturas'], ['indice', 'Índice'], ['materiais', 'Lista de materiais'], ['legenda', 'Legenda de componentes'],
        ['esquematico', 'Esquemático'], ['subcircuitos', 'Folhas dos subcircuitos'], ['firmware', 'Firmware'], ['placaComp', 'Placa: lado dos componentes'], ['placaSolda', 'Placa: lado da solda (espelhado)'],
        ['placaRedes', 'Placa: ligações (redes)'], ['placaListas', 'Placa: listas (materiais dimensionados, posições, fios, cortes, redes)'], ['verificacao', 'Verificação de montagem e testes']];

    /** Mede o circuito para pré-preencher a placa de identificação: tensão, corrente, potência, frequência. */
    function medir(els, app) {
        let vmax = 0, freq = 0, ac = false, imax = 0, pot = 0;
        (els || []).forEach((e) => {
            if (e.tipo !== 'fonteV' && e.tipo !== 'trilho') return;
            const p = e.props || {}, forma = p.forma || 'dc';
            const v = forma === 'dc' ? Math.abs(num(p.V)) : Math.abs(num(p.amplitude)) + Math.abs(num(p.offset) || 0);
            if (isFinite(v)) vmax = Math.max(vmax, v);
            if (forma !== 'dc') { ac = true; const f = num(p.freq); if (isFinite(f)) freq = Math.max(freq, f); }
            if (app && app.info) { const inf = app.info(e), i = Math.abs(inf.i || 0); imax = Math.max(imax, i); if (isFinite(v)) pot += v * i; }
        });
        const fmt = (x, u) => (x > 0 ? S.formatar(x, u) : '');
        return { tensao: vmax ? fmt(vmax, 'V') + (ac ? '' : ' CC') : '', corrente: fmt(imax, 'A'), potencia: fmt(pot, 'W'), frequencia: ac ? fmt(freq, 'Hz') : (vmax ? 'CC' : '') };
    }
    /** Dados iniciais: os salvos no circuito, os últimos usados (organização e pessoas) e os medidos. */
    function padrao(ctx = {}) {
        let ult = {};
        try { ult = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(CHAVE)) || '{}'); } catch (e) { ult = {}; }
        const nome = ctx.nome || 'Circuito', m = medir(ctx.els, ctx.app), d = hoje();
        const base = {
            titulo: nome, subtitulo: 'Projeto eletrônico: esquemático, placa perfurada e listas', codigo: `${nome.replace(/[^\w]+/g, '-').toUpperCase().slice(0, 16)}-${d.split('/').reverse().join('')}`,
            revisao: '0', data: d, autores: '', arquivo: `${nome}.json`,
            cliente: { nome: '', cnpj: '', endereco: '', responsavel: '', cargo: '', logo: '' },
            projetista: { nome: '', cnpj: '', endereco: '', email: '', logo: '' },
            responsaveis: [{ nome: '', titulo: '', registro: '' }, { nome: '', titulo: '', registro: '' }],
            art: '', assin: { projetou: '', verificou: '', aprovou: '' },
            placa: { marca: '', modelo: nome, tipo: 'Placa eletrônica', serie: '', ano: String(new Date().getFullYear()), tensao: m.tensao, frequencia: m.frequencia, corrente: m.corrente, potencia: m.potencia, protecao: '', ip: '', temperatura: '', peso: '' },
            aviso: 'Desligue a alimentação antes de manusear a placa. Componentes sensíveis a descarga eletrostática: use pulseira aterrada.',
            notas: '', revisoes: [{ nr: '0', data: d, desc: 'Emissão inicial' }],
            folhas: Object.fromEntries(FOLHAS_OPC.map(([k]) => [k, true]))
        };
        // pessoas e organização: as da última exportação (valem para os próximos projetos)
        ['autores', 'cliente', 'projetista', 'responsaveis', 'assin', 'art'].forEach((k) => { if (ult[k] !== undefined) base[k] = JSON.parse(JSON.stringify(ult[k])); });
        if (ult.placa) ['marca'].forEach((k) => { if (ult.placa[k]) base.placa[k] = ult.placa[k]; });
        // dados do próprio circuito por cima (o que o usuário já editou para este projeto)
        const salvo = ctx.salvo ? JSON.parse(JSON.stringify(ctx.salvo)) : null;
        if (salvo) {
            Object.keys(salvo).forEach((k) => {
                if (salvo[k] && typeof salvo[k] === 'object' && !Array.isArray(salvo[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = Object.assign(base[k], salvo[k]);
                else if (salvo[k] !== undefined && salvo[k] !== null) base[k] = salvo[k];
            });
            // medidos vazios no salvo: repõe os da simulação atual
            ['tensao', 'corrente', 'potencia', 'frequencia'].forEach((k) => { if (!base.placa[k] && m[k]) base.placa[k] = m[k]; });
        }
        return base;
    }
    function lembrar(meta) {
        try { const o = {}; ['autores', 'cliente', 'projetista', 'responsaveis', 'assin', 'art'].forEach((k) => { o[k] = meta[k]; }); o.placa = { marca: meta.placa.marca }; localStorage.setItem(CHAVE, JSON.stringify(o)); } catch (e) { /* sem espaço */ }
    }

    // ---------------------------------------------------------------- desenho do quadro e da legenda
    const ctxMm = (pg) => { const g = pg.ctx(); g.scale(MM, MM); return g; };
    function caixaTexto(g, t, x, y, w, tam, op = {}) {
        g.font = `${op.neg ? 'bold ' : ''}${tam}px Helvetica`; g.textAlign = op.al || 'left'; g.textBaseline = op.base || 'alphabetic'; g.fillStyle = op.cor || CORES.linha;
        let s = String(t ?? '');
        const larg = g.measureText(s).width;
        if (w && larg > w) { // encolhe até 75 % e depois corta com reticências
            const f = Math.max(0.75, w / larg); g.font = `${op.neg ? 'bold ' : ''}${tam * f}px Helvetica`;
            while (s.length > 1 && g.measureText(s).width > w) s = s.slice(0, -2) + '…';
        }
        g.fillText(s, op.al === 'center' ? x + (w || 0) / 2 : op.al === 'right' ? x + (w || 0) : x, y);
    }
    /** Quebra o texto em linhas que cabem na largura w (mm) com o tamanho tam (mm). */
    function quebrar(g, t, w, tam, neg) {
        g.font = `${neg ? 'bold ' : ''}${tam}px Helvetica`;
        const out = [];
        String(t ?? '').split('\n').forEach((par) => {
            let lin = '';
            par.split(/\s+/).forEach((p) => { const tt = lin ? lin + ' ' + p : p; if (g.measureText(tt).width > w && lin) { out.push(lin); lin = p; } else lin = tt; });
            out.push(lin);
        });
        return out;
    }
    function quadro(pg, meta, f) {
        const g = ctxMm(pg);
        g.lineWidth = 0.35; g.strokeStyle = '#000';
        g.strokeRect(Q.x0, Q.y0, Q.x1 - Q.x0, Q.y1 - Q.y0);
        // grade: colunas no alto, linhas à esquerda
        g.lineWidth = 0.18;
        g.strokeRect(Q.x0, Q.y0, Q.x1 - Q.x0, Q.faixa); g.strokeRect(Q.x0, Q.y0, Q.faixa, Q.y1 - Q.legenda - Q.y0);
        const cw = AREA.w / COLS, rh = AREA.h / LINHAS.length;
        for (let i = 0; i < COLS; i++) { const x = AREA.x + i * cw; if (i) { g.beginPath(); g.moveTo(x, Q.y0); g.lineTo(x, Q.y0 + Q.faixa); g.stroke(); } caixaTexto(g, String(i + 1), x, Q.y0 + 3.6, cw, 2.6, { al: 'center' }); }
        for (let j = 0; j < LINHAS.length; j++) { const y = AREA.y + j * rh; if (j) { g.beginPath(); g.moveTo(Q.x0, y); g.lineTo(Q.x0 + Q.faixa, y); g.stroke(); } caixaTexto(g, LINHAS[j], Q.x0, y + rh / 2 + 1, Q.faixa, 2.6, { al: 'center' }); }
        // legenda (carimbo)
        const y0 = Q.y1 - Q.legenda, xa = Q.x0, xb = Q.x0 + 70, xc = Q.x0 + 182, xd = Q.x1, ha = 8, hb = 8;
        g.lineWidth = 0.35; g.strokeRect(xa, y0, xd - xa, Q.legenda);
        g.lineWidth = 0.18;
        const L = (x0, y, x1, y1) => { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y1); g.stroke(); };
        L(xb, y0, xb, Q.y1); L(xc, y0, xc, Q.y1); L(xa, y0 + ha, xb, y0 + ha); L(xc, y0 + ha, xd, y0 + ha); L(xa, y0 + ha + hb, xd, y0 + ha + hb);
        const xm = (xb + xc) / 2; L(xm, y0 + ha + hb, xm, Q.y1);
        const rot = (t, x, y) => caixaTexto(g, t, x + 1.2, y + 2.6, 0, 1.9, { cor: CORES.cinza });
        rot('Autor', xa, y0); caixaTexto(g, meta.autores || '—', xa + 1.2, y0 + 6.6, 67, 2.8);
        rot('Data', xa, y0 + ha); caixaTexto(g, meta.data || '', xa + 1.2, y0 + ha + 6.6, 30, 2.8);
        caixaTexto(g, `Código: ${meta.codigo || ''}`, xa + 30, y0 + ha + 6.6, 38, 2.4);
        caixaTexto(g, f.titulo, xb + 2, y0 + 7.2, xc - xb - 4, 4.2, { al: 'center', neg: true });
        caixaTexto(g, meta.titulo || '', xb + 2, y0 + 12.6, xc - xb - 4, 2.8, { al: 'center', cor: CORES.cinza });
        rot('Arquivo', xc, y0); caixaTexto(g, meta.arquivo || '', xc + 1.2, y0 + 6.6, xd - xc - 2.4, 2.6);
        rot('Folha', xc, y0 + ha); caixaTexto(g, `${f.n}/${f.total}`, xc + 1.2, y0 + ha + 6.6, 20, 3.2, { neg: true });
        caixaTexto(g, `Rev. ${meta.revisao || '0'}`, xc + 26, y0 + ha + 6.6, 20, 2.8); caixaTexto(g, `Escala: ${f.escala || 'sem escala'}`, xc + 48, y0 + ha + 6.6, xd - xc - 49, 2.6);
        // assinaturas (manuscritas no impresso; as digitais ficam na folha de informações)
        const ass = [['Projetou', meta.assin.projetou], ['Verificou', meta.assin.verificou], ['Aprovou', meta.assin.aprovou]], yc = y0 + ha + hb;
        [[xa, xb], [xb, xm], [xm, xc]].forEach(([x0, x1], i) => {
            rot(ass[i][0], x0, yc); caixaTexto(g, ass[i][1] || '', x0 + 14, yc + 2.8, x1 - x0 - 15, 2.4);
            g.setLineDash([0.6, 0.6]); L(x0 + 2, Q.y1 - 2.4, x1 - 2, Q.y1 - 2.4); g.setLineDash([]);
            caixaTexto(g, 'assinatura', x0 + 2, Q.y1 - 0.8, 0, 1.6, { cor: '#9aa5a3' });
        });
        caixaTexto(g, meta.projetista.nome || meta.cliente.nome || '', xc + 1.2, yc + 4.4, xd - xc - 2.4, 2.4, { neg: true });
        caixaTexto(g, 'A4 · NBR 10068 · gerado pelo Simulador de Circuitos', xc + 1.2, yc + 9, xd - xc - 2.4, 1.8, { cor: CORES.cinza });
        g.lineWidth = 0.18;
        return g;
    }
    /** Quadrícula (coluna e linha) de um ponto da área de desenho (mm). */
    const quadricula = (x, y) => `${LINHAS[Math.max(0, Math.min(7, Math.floor((y - AREA.y) / (AREA.h / 8))))]}${Math.max(1, Math.min(COLS, Math.floor((x - AREA.x) / (AREA.w / COLS)) + 1))}`;
    function cabecalho(g, titulo, sub) {
        g.fillStyle = CORES.escuro; g.beginPath(); g.roundRect(AREA.x + 2, AREA.y + 2, AREA.w - 4, 11, 1.5); g.fill();
        g.fillStyle = CORES.verdeClaro; g.fillRect(AREA.x + 6, AREA.y + 4, 1, 7);
        caixaTexto(g, titulo, AREA.x + 10, AREA.y + 9.6, AREA.w - 70, 5.2, { neg: true, cor: '#fff' });
        if (sub) caixaTexto(g, sub, AREA.x + AREA.w - 62, AREA.y + 9, 56, 2.4, { al: 'right', cor: '#d6e6f2' });
        return AREA.y + 17;
    }
    /** Tabela simples: colunas [{ t, w, al }], linhas = arrays de texto; devolve o y final. */
    function tabela(g, x, y, cols, linhas, op = {}) {
        const h = op.h || 6.2, tam = op.tam || 2.6, W = cols.reduce((s, c) => s + c.w, 0);
        g.fillStyle = CORES.escuro; g.fillRect(x, y, W, h);
        let cx = x; cols.forEach((c) => { caixaTexto(g, c.t, cx + 1.2, y + h / 2 + 0.9, c.w - 2.4, tam, { neg: true, cor: '#fff', al: c.al }); cx += c.w; });
        y += h;
        linhas.forEach((l, k) => {
            if (k % 2 === 0) { g.fillStyle = CORES.claro; g.fillRect(x, y, W, h); }
            cx = x; cols.forEach((c, i) => { const v = l[i]; if (v && typeof v === 'object' && v.caixa) { g.lineWidth = 0.2; g.strokeStyle = CORES.linha; g.strokeRect(cx + c.w / 2 - 1.6, y + h / 2 - 1.6, 3.2, 3.2); } else caixaTexto(g, v, cx + 1.2, y + h / 2 + 0.9, c.w - 2.4, tam, { al: c.al, neg: op.negCol === i }); cx += c.w; });
            if (op.link && op.link[k] !== undefined && op.pg) op.pg.link(op.link[k], x * MM, y * MM, W * MM, h * MM);
            y += h;
        });
        g.strokeStyle = '#7c8b99'; g.lineWidth = 0.15; g.strokeRect(x, y - h * (linhas.length + 1), W, h * (linhas.length + 1));
        cx = x; cols.slice(0, -1).forEach((c) => { cx += c.w; g.beginPath(); g.moveTo(cx, y - h * (linhas.length + 1)); g.lineTo(cx, y); g.stroke(); });
        return y;
    }
    const LINHAS_TAB = 22;
    const paginar = (lista, n = LINHAS_TAB) => { const out = []; for (let i = 0; i < Math.max(1, lista.length); i += n) out.push(lista.slice(i, i + n)); return out; };

    // ---------------------------------------------------------------- esquemático
    const INFO_IMPRESSAO = { v: [0, 0, 0, 0, 0, 0, 0, 0], i: 0, cor: () => CORES.linha, prim: null, prims: {}, sub: () => null, mcu: null, impressao: true };
    function caixaEl(el, lib) {
        const d = C.DEFS[el.tipo]; if (!d) return null;
        try {
            if (d.bipolo) { const [[x1, y1], [x2, y2]] = el.p, m = SEM_REF.has(el.tipo) ? 4 : 26; return [Math.min(x1, x2) - m, Math.min(y1, y2) - m, Math.abs(x2 - x1) + 2 * m, Math.abs(y2 - y1) + 2 * m]; }
            if (el.tipo === 'texto') { const t = parseFloat(el.props.tamanho) || 14; return [el.pos[0], el.pos[1] - t, P.largura(el.props.texto, t), t * 1.3]; }
            const c = d.caixa.call(d, el, lib); return c && c.every(isFinite) ? c : null;
        } catch (e) { return null; }
    }
    /** Enquadra os elementos na área de desenho: escala (mm por px do editor) e deslocamento. */
    function enquadrar(els, lib) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        els.forEach((el) => { const c = caixaEl(el, lib); if (!c) return; x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0] + c[2]); y1 = Math.max(y1, c[1] + c[3]); });
        if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = 100; y1 = 100; }
        const mw = AREA.w - 8, mh = AREA.h - 14, e = Math.min(mw / (x1 - x0), mh / (y1 - y0), 0.45);
        return { e, ox: AREA.x + 4 + (mw - (x1 - x0) * e) / 2 - x0 * e, oy: AREA.y + 10 + (mh - (y1 - y0) * e) / 2 - y0 * e };
    }
    function desenharEsquema(g, els, lib, enq, refs, prefixo) {
        g.save(); g.translate(enq.ox, enq.oy); g.scale(enq.e, enq.e);
        g.lineCap = 'round'; g.lineJoin = 'round'; g.textAlign = 'start'; g.textBaseline = 'alphabetic'; g.font = '10px sans-serif'; g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineWidth = 1; g.setLineDash([]); g.globalAlpha = 1;
        const contagem = {};
        const ordem = els.slice().sort((a, b) => (b.tipo === 'fio') - (a.tipo === 'fio'));
        ordem.forEach((el) => {
            const d = C.DEFS[el.tipo]; if (!d) return;
            g.save(); try { d.desenhar.call(d, g, el, INFO_IMPRESSAO, lib); } catch (e) { /* símbolo que depende da simulação */ } g.restore();
            try { if (d.bipolo && d.texto) C.rotulo(g, el, d.texto(el)); } catch (e) { /* sem rótulo */ }
            try { C.pinos(el, lib).forEach((p) => { const k = p[0] + ',' + p[1]; contagem[k] = (contagem[k] || 0) + 1; }); } catch (e) { /* sem pinos */ }
            // referência (designador) da peça
            if (!SEM_REF.has(el.tipo) && el.tipo !== 'subcircuito') {
                g.save(); g.font = 'bold 11px Helvetica'; g.fillStyle = '#0e3a5a';
                if (d.bipolo) {
                    const [[x1, y1], [x2, y2]] = el.p, L = Math.hypot(x2 - x1, y2 - y1) || 1; let nx = -(y2 - y1) / L, ny = (x2 - x1) / L;
                    if (ny > 0 || (ny === 0 && nx > 0)) { nx = -nx; ny = -ny; }
                    g.textAlign = Math.abs(nx) > 0.5 ? (nx > 0 ? 'right' : 'left') : 'center'; g.textBaseline = Math.abs(ny) > 0.5 ? (ny > 0 ? 'bottom' : 'top') : 'middle';
                    g.fillText(el.id, (x1 + x2) / 2 - nx * 18, (y1 + y2) / 2 - ny * 18);
                } else { const c = caixaEl(el, lib); if (c) { const grande = c[3] > 120; g.textAlign = 'left'; g.textBaseline = grande ? 'top' : 'bottom'; g.fillText(el.id, c[0], grande ? c[1] + c[3] + 3 : c[1] - 2); } }
                g.restore();
            }
            if (el.tipo === 'subcircuito' && refs.subFolha && refs.subFolha[prefixo + el.id]) {
                const c = caixaEl(el, lib); if (c) { g.save(); g.font = 'bold 10px Helvetica'; g.fillStyle = '#0e3a5a'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(`${el.id} → folha ${refs.subFolha[prefixo + el.id]}`, c[0], c[1] + c[3] + 3); g.restore(); }
            }
        });
        g.fillStyle = CORES.linha;
        Object.entries(contagem).forEach(([k, n]) => { if (n >= 3) { const [x, y] = k.split(',').map(Number); g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); } });
        g.restore();
    }

    // ---------------------------------------------------------------- lista de materiais (do esquemático)
    function valorDe(el) {
        const d = C.DEFS[el.tipo], p = el.props || {};
        let v = '';
        try { v = d.texto ? d.texto(el) : ''; } catch (e) { v = ''; }
        if (!v) v = p.modelo || p.valor || p.R || p.C || p.L || p.V || p.nome || '';
        return String(v);
    }
    function descricaoDe(el) {
        const d = C.DEFS[el.tipo] || {}, p = el.props || {};
        if (el.tipo === 'subcircuito') return `Subcircuito ${p.nome || ''}`.trim();
        if (el.tipo === 'mcu') return `Microcontrolador ${(p.placa || '').toUpperCase()}`.trim();
        return d.curto || d.nome || el.tipo;
    }

    // ---------------------------------------------------------------- montagem do documento
    /**
     * Gera o PDF. ctx: { els (circuito de cima, com subcircuitos), lib, placa (PF.montar, opcional), esforcos, fs, tSim }.
     * Devolve { bytes, folhas: [{ n, titulo }] }.
     */
    function gerar(meta, ctx) {
        const lib = ctx.lib, F = meta.folhas || {};
        const doc = new P.Documento({ titulo: `${meta.titulo} — folhas de projeto`, autor: meta.autores || '', assunto: meta.subtitulo || '', palavras: `${meta.codigo} rev. ${meta.revisao}` });
        // logos
        const logo = (src) => { if (!src) return null; try { const b = typeof src === 'string' ? b64(src.replace(/^data:[^,]+,/, '')) : src; return doc.imagemJpeg(b); } catch (e) { return null; } };
        const logos = { cliente: logo(meta.cliente.logo), projetista: logo(meta.projetista.logo) };
        // folhas de esquemático: a de cima e uma por subcircuito (recursivo)
        const esquemas = [];
        const visitar = (els, titulo, prefixo) => {
            esquemas.push({ els, titulo, prefixo });
            if (F.subcircuitos === false) return;
            els.forEach((el) => { if (el.tipo === 'subcircuito' && el.interno && el.interno.els) visitar(el.interno.els, `Subcircuito ${prefixo}${el.id}${el.props && el.props.nome ? ' — ' + el.props.nome : ''}`, `${prefixo}${el.id}.`); });
        };
        if (F.esquematico !== false) visitar(ctx.els, 'Esquemático', '');
        // peças (com referência) de todas as folhas
        const pecas = [];
        esquemas.forEach((e, k) => e.els.forEach((el) => { if (!SEM_REF.has(el.tipo) && el.tipo !== 'subcircuito' && C.DEFS[el.tipo]) pecas.push({ el, ref: e.prefixo + el.id, folhaEsq: k }); }));
        if (!esquemas.length) { const sub = (els, pre) => els.forEach((el) => { if (!SEM_REF.has(el.tipo) && el.tipo !== 'subcircuito' && C.DEFS[el.tipo]) pecas.push({ el, ref: pre + el.id, folhaEsq: -1 }); if (el.tipo === 'subcircuito' && el.interno) sub(el.interno.els, pre + el.id + '.'); }); sub(ctx.els, ''); }
        const firmwares = F.firmware === false ? [] : ctx.els.filter((e) => (e.tipo === 'mcu' && e.props.firmware) || (e.tipo === 'arduino' && e.props.ino)).map((e) => ({ el: e, codigo: e.tipo === 'mcu' ? e.props.firmware : e.props.ino }));
        const placa = ctx.placa;
        // grupos da lista de materiais
        const grupos = new Map();
        pecas.forEach((p) => {
            const desc = descricaoDe(p.el), val = valorDe(p.el), mod = (p.el.props && p.el.props.modelo) || '', k = `${desc}|${val}|${mod}`;
            if (!grupos.has(k)) grupos.set(k, { desc, val, mod, refs: [] });
            grupos.get(k).refs.push(p);
        });
        const listaMat = [...grupos.values()];
        // tipos usados (legenda)
        const tipos = []; const vistos = new Set();
        const colher = (els) => els.forEach((el) => { if (!vistos.has(el.tipo) && C.DEFS[el.tipo] && !['texto', 'fio'].includes(el.tipo)) { vistos.add(el.tipo); tipos.push(el); } if (el.tipo === 'subcircuito' && el.interno) colher(el.interno.els); });
        colher(ctx.els);
        // linhas de código do firmware (duas colunas por folha)
        const fwFolhas = [];
        firmwares.forEach((fw) => {
            const lin = []; String(fw.codigo || '').replace(/\t/g, '    ').split('\n').forEach((l, i) => { const partes = l.match(/.{1,92}/g) || ['']; partes.forEach((p, j) => lin.push({ n: j ? '' : String(i + 1), t: p })); });
            for (let i = 0; i < lin.length; i += 104) fwFolhas.push({ fw, lin: lin.slice(i, i + 104) });
        });
        // listas da placa
        const PFm = placa ? PF() : null;
        const placaListas = [];
        if (placa && F.placaListas !== false) {
            const leg = PFm.legenda(placa, ctx.esforcos || {}, ctx.fs || 1.25);
            paginar(leg).forEach((l, i, a) => placaListas.push({ titulo: `Placa: lista de materiais dimensionada${a.length > 1 ? ` (${i + 1}/${a.length})` : ''}`, cols: [{ t: 'Qtd.', w: 12, al: 'center' }, { t: 'Referências', w: 40 }, { t: 'Peça', w: 50 }, { t: 'Valor', w: 26 }, { t: 'Tensão máx.', w: 22 }, { t: 'Corrente', w: 22 }, { t: 'Potência', w: 20 }, { t: 'Comprar (especificação)', w: 60 }],
                linhas: l.map((g) => [String(g.refs.length), g.refs.join(', '), g.tipo, g.valor, g.ten, g.cor, g.pot, g.esp || g.enc]) }));
            const pos = PFm.listaMateriais(placa);
            paginar(pos).forEach((l, i, a) => placaListas.push({ titulo: `Placa: posições de montagem${a.length > 1 ? ` (${i + 1}/${a.length})` : ''}`, cols: [{ t: 'Ref.', w: 30 }, { t: 'Valor', w: 60 }, { t: 'Encapsulamento', w: 90 }, { t: 'Posição (coluna, linha)', w: 50 }, { t: 'Montado', w: 22, al: 'center' }],
                linhas: l.map((b) => [b.ref, b.valor, b.enc, b.pos, { caixa: true }]) }));
            const fios = [];
            (placa.trilhas || []).filter((t) => t.camada === 'top').forEach((t, i) => fios.push([`F${i + 1}`, 'Fio por cima (componentes)', t.rede, t.pontos.map(([x, y]) => `(${x + 1},${y + 1})`).join(' → '), { caixa: true }]));
            (placa.jumpers || []).forEach((j, i) => fios.push([`J${i + 1}`, 'Jumper', j.rede, `(${j.de[0] + 1},${j.de[1] + 1}) → (${j.para[0] + 1},${j.para[1] + 1})`, { caixa: true }]));
            (placa.pontes || []).forEach((j, i) => fios.push([`P${i + 1}`, j.faixas ? 'Fio entre faixas do barramento' : 'Ponte', j.rede || '', j.de && j.para ? `(${j.de[0] + 1},${j.de[1] + 1}) → (${j.para[0] + 1},${j.para[1] + 1})` : '', { caixa: true }]));
            (placa.cortes || []).forEach((c, i) => fios.push([`X${i + 1}`, 'Corte de tira', '', c.entre ? `entre (${c.x + 1},${c.y + 1}) e (${c.x + 2},${c.y + 1})` : `furo (${c.x + 1},${c.y + 1})`, { caixa: true }]));
            let nfx = 0;
            placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; (pc.peg.furosExtra || []).forEach((fx) => { const [a, b] = PFm.girarPad(fx.dx, fx.dy, pc.rot); fios.push([`FX${++nfx}`, `Furo extra Ø${String(fx.d).replace('.', ',')} mm (${pc.ref} ${fx.rot || ''})`, '', `entre os furos, em (${(pc.x + a + 1).toFixed(1).replace('.', ',')}; ${(pc.y + b + 1).toFixed(1).replace('.', ',')}): o pino solda nas duas ilhas`, { caixa: true }]); }); });
            if (fios.length) paginar(fios).forEach((l, i, a) => placaListas.push({ titulo: `Placa: fios, jumpers, cortes e furos extras${a.length > 1 ? ` (${i + 1}/${a.length})` : ''}`, cols: [{ t: 'Item', w: 18 }, { t: 'Tipo', w: 50 }, { t: 'Rede', w: 30 }, { t: 'Furos (coluna, linha)', w: 132 }, { t: 'Feito', w: 22, al: 'center' }], linhas: l }));
            // redes: pinos de cada ligação
            const redes = new Map();
            placa.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { if (!p.rede) return; if (!redes.has(p.rede)) redes.set(p.rede, []); redes.get(p.rede).push(`${pc.ref}.${p.rotulo || p.num || (p.pino !== undefined ? p.pino + 1 : '')}`); }); });
            const lr = [...redes.entries()].filter(([, v]) => v.length > 1).map(([k, v]) => [(placa.nomesRede && placa.nomesRede[k]) || k, String(v.length), v.join(', ')]);
            paginar(lr).forEach((l, i, a) => placaListas.push({ titulo: `Placa: redes (ligações entre pinos)${a.length > 1 ? ` (${i + 1}/${a.length})` : ''}`, cols: [{ t: 'Rede', w: 30 }, { t: 'Pinos', w: 14, al: 'center' }, { t: 'Ligações (peça.pino)', w: 208 }], linhas: l }));
        }
        const camadas = [];
        if (placa) {
            if (F.placaComp !== false) camadas.push({ titulo: 'Placa perfurada: lado dos componentes (montagem)', op: { lado: 'componentes', valores: true } });
            if (F.placaSolda !== false) camadas.push({ titulo: 'Placa perfurada: lado da solda (espelhado)', op: { lado: 'solda' } });
            if (F.placaRedes !== false) camadas.push({ titulo: 'Placa perfurada: ligações (redes)', op: { lado: 'componentes', ligacoes: true, valores: false } });
        }
        // plano das folhas (o índice depende do total)
        const plano = [];
        if (F.capa !== false) plano.push({ tipo: 'capa', titulo: meta.titulo });
        if (F.info !== false) plano.push({ tipo: 'info', titulo: 'Informações do projeto' });
        const posIndice = plano.length;
        const matPag = F.materiais === false ? [] : paginar(listaMat, 20);
        const legPag = F.legenda === false ? [] : paginar(tipos, 20);
        const resto = [];
        matPag.forEach((l, i) => resto.push({ tipo: 'materiais', titulo: `Lista de materiais${matPag.length > 1 ? ` (${i + 1}/${matPag.length})` : ''}`, linhas: l }));
        legPag.forEach((l, i) => resto.push({ tipo: 'legenda', titulo: `Legenda de componentes${legPag.length > 1 ? ` (${i + 1}/${legPag.length})` : ''}`, itens: l }));
        esquemas.forEach((e) => resto.push({ tipo: 'esquema', titulo: e.titulo, esq: e }));
        fwFolhas.forEach((f, i) => resto.push({ tipo: 'firmware', titulo: `Firmware ${f.fw.el.id}${fwFolhas.filter((x) => x.fw === f.fw).length > 1 ? ` (${fwFolhas.filter((x, j) => x.fw === f.fw && j <= i).length}/${fwFolhas.filter((x) => x.fw === f.fw).length})` : ''}`, fw: f }));
        camadas.forEach((c) => resto.push({ tipo: 'camada', titulo: c.titulo, camada: c }));
        placaListas.forEach((l) => resto.push({ tipo: 'tabela', titulo: l.titulo, tab: l }));
        if (F.verificacao !== false) resto.push({ tipo: 'verificacao', titulo: 'Verificação de montagem e testes' });
        let nIdx = 1;
        if (F.indice !== false) for (let k = 0; k < 4; k++) { const tot = plano.length + nIdx + resto.length; const ni = Math.ceil(tot / LINHAS_TAB); if (ni === nIdx) break; nIdx = ni; }
        else nIdx = 0;
        const indices = Array.from({ length: nIdx }, (_, i) => ({ tipo: 'indice', titulo: `Índice${nIdx > 1 ? ` (${i + 1}/${nIdx})` : ''}`, parte: i }));
        plano.splice(posIndice, 0, ...indices);
        plano.push(...resto);
        const total = plano.length;
        plano.forEach((f, i) => { f.n = i + 1; f.total = total; });
        // referências cruzadas: folha e quadrícula de cada peça; folha de cada subcircuito
        const refs = { pos: {}, subFolha: {} };
        plano.forEach((f) => {
            if (f.tipo !== 'esquema') return;
            f.enq = enquadrar(f.esq.els, lib);
            f.esq.els.forEach((el) => { const c = caixaEl(el, lib); if (!c) return; refs.pos[f.esq.prefixo + el.id] = `${f.n}-${quadricula(f.enq.ox + (c[0] + c[2] / 2) * f.enq.e, f.enq.oy + (c[1] + c[3] / 2) * f.enq.e)}`; });
            if (f.esq.prefixo) refs.subFolha[f.esq.prefixo.slice(0, -1)] = f.n;
        });
        /** Escala da placa na folha: 1:1 se couber; se só couber girada 90°, gira; senão reduz. */
        function escalaPlaca() {
            const W0 = placa.W || 100, H0 = placa.H || 100, mw = AREA.w - 70, mh = AREA.h - 18;
            const e0 = Math.min(1, mw / W0, mh / H0), e1 = Math.min(1, mw / H0, mh / W0), gira = e1 > e0 + 1e-9;
            return { W0, H0, gira, e: gira ? e1 : e0 };
        }
        plano.forEach((f) => { if (f.tipo === 'camada') { const { e } = escalaPlaca(); f.escala = e === 1 ? '1:1' : `1:${(1 / e).toFixed(2).replace('.', ',')}`; } else if (f.tipo === 'esquema') f.escala = 'sem escala'; });
        // desenho
        plano.forEach((f) => {
            const pg = doc.pagina(P.A4.w, P.A4.h);
            if (f.tipo !== 'capa') doc.marcador(`${f.n}. ${f.titulo}`, f.n - 1); else doc.marcador(`${f.n}. Capa`, 0);
            const g = quadro(pg, meta, f);
            ({ capa, info, indice, materiais, legenda, esquema, firmware, camada, tabela: folhaTabela, verificacao })[f.tipo === 'tabela' ? 'tabela' : f.tipo](g, f, pg);
        });
        lembrar(meta);
        const folhasOut = plano.map((f) => ({ n: f.n, titulo: f.titulo, tipo: f.tipo }));
        return { get bytes() { return this._b || (this._b = doc.gerar()); }, comprimido: () => doc.gerarComprimido(), folhas: folhasOut, doc };

        // -------- folhas
        function capa(g) {
            caixaTexto(g, meta.titulo, AREA.x + 6, AREA.y + 17, AREA.w - 12, 9, { neg: true, cor: CORES.verde });
            caixaTexto(g, meta.subtitulo, AREA.x + 6, AREA.y + 29, AREA.w - 12, 5.2, { neg: true, cor: CORES.verde, al: 'center' });
            g.fillStyle = CORES.verdeClaro; g.fillRect(AREA.x + 8, AREA.y + 33, AREA.w - 16, 2);
            const pw = (AREA.w - 24) / 3, py = AREA.y + 40, ph = AREA.h - 44;
            const painel = (i, titulo, logoImg, linhas, pessoasTit, pessoas) => {
                const x = AREA.x + 6 + i * (pw + 6);
                g.fillStyle = CORES.painel; g.beginPath(); g.roundRect(x, py, pw, ph, 9); g.fill();
                let y = py + 8;
                if (logoImg) { const lw = Math.min(pw - 30, 40 * logoImg.w / logoImg.h), lh = lw * logoImg.h / logoImg.w; g.fillStyle = '#fff'; g.fillRect(x + (pw - lw) / 2 - 2, y - 2, lw + 4, lh + 4); g.drawImage(logoImg, x + (pw - lw) / 2, y, lw, lh); y += lh + 8; }
                else y += 4;
                caixaTexto(g, titulo, x + 7, y, pw - 14, 3.2, { neg: true }); g.lineWidth = 0.2; g.strokeStyle = CORES.linha; g.beginPath(); g.moveTo(x + 7, y + 0.8); g.lineTo(x + 7 + Math.min(pw - 14, g.measureText(titulo).width), y + 0.8); g.stroke(); y += 6;
                linhas.filter((l) => l !== undefined).forEach((l) => { quebrar(g, l, pw - 14, 2.8).forEach((s) => { caixaTexto(g, s, x + 7, y, pw - 14, 2.8); y += 4; }); y += l === '' ? 0 : 1; });
                if (pessoasTit) {
                    y = Math.max(y + 4, py + ph - 8 - pessoas.length * 12);
                    caixaTexto(g, pessoasTit, x + 7, y, pw - 14, 3.0, { neg: true }); y += 6;
                    pessoas.forEach(([a, b, c]) => { caixaTexto(g, a, x + 14, y, pw - 20, 2.9, { neg: true }); y += 4; if (b) { caixaTexto(g, b, x + 14, y, pw - 20, 2.7, { neg: true }); y += 4; } if (c) { caixaTexto(g, c, x + 14, y, pw - 20, 2.5); y += 4; } y += 1.5; });
                }
            };
            painel(0, 'Projeto', null, [`Código: ${meta.codigo}`, `Revisão: ${meta.revisao}`, `Data: ${meta.data}`, `Arquivo: ${meta.arquivo}`, '', `Folhas: ${total}`, '', meta.notas ? meta.notas.split('\n')[0] : undefined],
                'Autores', (meta.autores || '').split(/[,;]\s*/).filter(Boolean).map((a) => [a]));
            painel(1, 'Cliente solicitante', logos.cliente, [meta.cliente.nome, meta.cliente.cnpj ? `CNPJ ${meta.cliente.cnpj}` : undefined, '', meta.cliente.endereco],
                meta.cliente.responsavel ? 'Responsável' : '', meta.cliente.responsavel ? [[meta.cliente.responsavel, meta.cliente.cargo]] : []);
            painel(2, 'Projeto e manufatura', logos.projetista, [meta.projetista.nome, meta.projetista.cnpj ? `CNPJ: ${meta.projetista.cnpj}` : undefined, meta.projetista.email, '', meta.projetista.endereco],
                'Responsáveis técnicos', meta.responsaveis.filter((r) => r.nome).map((r) => [r.nome, r.titulo, r.registro]));
        }
        function info(g, f, pg) {
            let y = cabecalho(g, 'Informações de projeto', `${meta.codigo} · rev. ${meta.revisao}`);
            const x0 = AREA.x + 2, w0 = 128, x1 = x0 + w0 + 4, w1 = AREA.w - w0 - 8;
            const bloco = (x, yy, w, h, t) => { g.lineWidth = 0.45; g.strokeStyle = CORES.escuro; g.beginPath(); g.roundRect(x, yy, w, h, 2.5); g.stroke(); caixaTexto(g, t, x + 2, yy - 1.6, w, 3.6, { neg: true, cor: CORES.escuro }); };
            // placa de identificação
            y += 5; const hP = 60; bloco(x0, y, w0, hP, 'Placa de identificação:');
            const pc = meta.placa, campos = [['Marca', pc.marca], ['Modelo', pc.modelo], ['Tipo', pc.tipo], ['Número de série', pc.serie], ['Ano de fabricação', pc.ano], ['Grau de proteção', pc.ip], ['Temperatura de operação', pc.temperatura]],
                valores = [['Tensão de alimentação', pc.tensao], ['Frequência', pc.frequencia], ['Corrente máx.', pc.corrente], ['Potência máx.', pc.potencia], ['Proteção (fusível)', pc.protecao], ['Peso', pc.peso]];
            g.fillStyle = CORES.escuro; g.fillRect(x0 + 0.4, y + 0.4, w0 - 0.8, 5); caixaTexto(g, 'Campo', x0, y + 3.9, w0 / 2, 2.8, { al: 'center', cor: '#fff', neg: true }); caixaTexto(g, 'Valor', x0 + w0 / 2, y + 3.9, w0 / 2, 2.8, { al: 'center', cor: '#fff', neg: true });
            const linhaCampo = (lst, xx) => lst.forEach(([k, v], i) => { const yy = y + 8.6 + i * 5; caixaTexto(g, k + ':', xx + 2, yy, 30, 2.5); g.fillStyle = '#fff'; g.strokeStyle = '#9fb3c4'; g.lineWidth = 0.15; g.beginPath(); g.roundRect(xx + 32, yy - 3.2, w0 / 2 - 35, 4.2, 1); g.fill(); g.stroke(); caixaTexto(g, v || '', xx + 33, yy, w0 / 2 - 37, 2.5, { al: 'center' }); });
            linhaCampo(campos, x0); linhaCampo(valores, x0 + w0 / 2);
            g.strokeStyle = CORES.escuro; g.lineWidth = 0.3; g.beginPath(); g.moveTo(x0 + w0 / 2, y + 6); g.lineTo(x0 + w0 / 2, y + 43); g.stroke();
            // aviso
            g.beginPath(); g.moveTo(x0 + 3, y + 44); g.lineTo(x0 + w0 - 3, y + 44); g.stroke();
            const tri = (cx, cy) => { g.fillStyle = '#f5c400'; g.strokeStyle = '#000'; g.lineWidth = 0.3; g.beginPath(); g.moveTo(cx, cy - 3.6); g.lineTo(cx + 4, cy + 3); g.lineTo(cx - 4, cy + 3); g.closePath(); g.fill(); g.stroke(); caixaTexto(g, '!', cx - 2, cy + 2.4, 4, 4, { al: 'center', neg: true }); };
            tri(x0 + 8, y + 51); caixaTexto(g, 'ATENÇÃO', x0 + 14, y + 49.4, 40, 3.6, { neg: true });
            quebrar(g, meta.aviso, w0 - 20, 2.3).slice(0, 3).forEach((s, i) => caixaTexto(g, s, x0 + 14, y + 53 + i * 2.9, w0 - 18, 2.3));
            // revisões
            bloco(x1, y, w1, hP, 'Revisões:');
            tabela(g, x1 + 2, y + 2, [{ t: 'Nr.', w: 12, al: 'center' }, { t: 'Data', w: 24, al: 'center' }, { t: 'Descrição', w: w1 - 40 }], (meta.revisoes || []).slice(0, 7).map((r) => [r.nr, r.data, r.desc]).concat(Array.from({ length: Math.max(0, 7 - (meta.revisoes || []).length) }, () => ['', '', ''])), { h: 6.6, tam: 2.4 });
            // notas
            y += hP + 7; const hN = 37;
            bloco(x0, y, w0, hN, 'Notas:');
            const nl = quebrar(g, meta.notas || '', w0 - 8, 2.5);
            for (let i = 0; i < 7; i++) { g.strokeStyle = '#b9cad8'; g.lineWidth = 0.15; g.beginPath(); g.moveTo(x0 + 3, y + 7 + i * 4.4); g.lineTo(x0 + w0 - 3, y + 7 + i * 4.4); g.stroke(); if (nl[i]) caixaTexto(g, nl[i], x0 + 4, y + 6.4 + i * 4.4, w0 - 8, 2.5); }
            // ART e assinatura do responsável técnico
            bloco(x1, y, w1, hN, 'ART e responsável técnico:');
            const r0 = meta.responsaveis[0] || {}, sxR = x1 + w1 - 58;
            [['ART nº', meta.art], ['Responsável técnico', r0.nome], ['Título profissional', r0.titulo], ['Registro (CREA/RNP)', r0.registro]].forEach(([k, v], i) => { caixaTexto(g, `${k}:`, x1 + 3, y + 7 + i * 5, 34, 2.6, { neg: true }); caixaTexto(g, v || '', x1 + 38, y + 7 + i * 5, sxR - x1 - 40, 2.6); });
            const sx = x1 + w1 - 58, sy = y + 4, sw = 54, sh = 27;
            g.setLineDash([1, 0.8]); g.strokeStyle = '#8aa0b2'; g.lineWidth = 0.25; g.strokeRect(sx, sy, sw, sh); g.setLineDash([]);
            caixaTexto(g, 'Assinatura digital do responsável técnico', sx, sy + sh + 3, sw, 2, { al: 'center', cor: CORES.cinza });
            pg.assinatura(`Responsavel tecnico - ${r0.nome || 'RT'}`, sx * MM, sy * MM, sw * MM, sh * MM);
            // assinaturas do projeto
            y += hN + 6;
            const aw = (AREA.w - 16) / 3;
            [['Projetou', meta.assin.projetou], ['Verificou', meta.assin.verificou], ['Aprovou', meta.assin.aprovou]].forEach(([k, v], i) => {
                const x = x0 + i * (aw + 4), h = AREA.y + AREA.h - y - 2;
                g.lineWidth = 0.3; g.strokeStyle = CORES.escuro; g.beginPath(); g.roundRect(x, y, aw, h, 2); g.stroke();
                caixaTexto(g, `${k}: ${v || ''}`, x + 2, y + 4, aw - 30, 2.6, { neg: true });
                caixaTexto(g, 'Data: ____/____/______', x + aw - 2, y + 4, 0, 2.2, { al: 'right', cor: CORES.cinza });
                pg.assinatura(`${k}${v ? ' - ' + v : ''}`, (x + 2) * MM, (y + 6) * MM, (aw - 4) * MM, (h - 7.5) * MM);
                caixaTexto(g, 'campo de assinatura digital (clique para assinar)', x, y + h - 1, aw, 1.8, { al: 'center', cor: '#9aa5a3' });
            });
        }
        function indice(g, f, pg) {
            const y = cabecalho(g, 'Índice', `${total} folhas`);
            const parte = plano.slice(f.parte * LINHAS_TAB, (f.parte + 1) * LINHAS_TAB);
            tabela(g, AREA.x + 2, y + 1, [{ t: 'Posição', w: 18, al: 'center' }, { t: 'Folha', w: 20, al: 'center' }, { t: 'Título', w: 120 }, { t: 'Autor', w: 60 }, { t: 'Rev.', w: 14, al: 'center' }, { t: 'Data', w: AREA.w - 4 - 232, al: 'center' }],
                parte.map((p) => [String(p.n), `${p.n}/${total}`, p.titulo, meta.autores, meta.revisao, meta.data]), { pg, link: parte.map((p) => p.n - 1), h: 5.9 });
        }
        function materiais(g, f) {
            const y = cabecalho(g, f.titulo, `${pecas.length} peças em ${listaMat.length} itens`);
            tabela(g, AREA.x + 2, y + 1, [{ t: 'Item', w: 12, al: 'center' }, { t: 'Qtd.', w: 12, al: 'center' }, { t: 'Descrição', w: 56 }, { t: 'Valor', w: 40 }, { t: 'Modelo / código', w: 40 }, { t: 'Referências (folha-quadrícula)', w: AREA.w - 4 - 160 }],
                f.linhas.map((m) => [String(listaMat.indexOf(m) + 1), String(m.refs.length), m.desc, m.val, m.mod, m.refs.map((r) => `${r.ref}${refs.pos[r.ref] ? ` (${refs.pos[r.ref]})` : ''}`).join(', ')]), { h: 6, tam: 2.5 });
        }
        function legenda(g, f) {
            const y0 = cabecalho(g, f.titulo, 'símbolos usados neste projeto');
            const nc = 5, nl = 4, cw = (AREA.w - 4) / nc, ch = (AREA.y + AREA.h - y0 - 2) / nl;
            f.itens.forEach((el, k) => {
                const x = AREA.x + 2 + (k % nc) * cw, y = y0 + Math.floor(k / nc) * ch;
                g.strokeStyle = '#c5d3df'; g.lineWidth = 0.15; g.strokeRect(x, y, cw, ch);
                const c = caixaEl(el, lib) || [0, 0, 64, 64];
                const e = Math.min((cw - 8) / c[2], (ch - 12) / c[3], 0.3);
                const tmp = { e, ox: x + cw / 2 - (c[0] + c[2] / 2) * e, oy: y + (ch - 8) / 2 + 1 - (c[1] + c[3] / 2) * e };
                desenharEsquema(g, [Object.assign({}, el, { id: '' })], lib, tmp, { subFolha: {} }, '');
                const d = C.DEFS[el.tipo];
                caixaTexto(g, d.curto || el.tipo, x + 1, y + ch - 4.6, cw - 2, 2.5, { al: 'center', neg: true });
                caixaTexto(g, d.nome || '', x + 1, y + ch - 1.6, cw - 2, 1.9, { al: 'center', cor: CORES.cinza });
            });
        }
        function esquema(g, f) {
            caixaTexto(g, f.titulo, AREA.x + AREA.w - 4, AREA.y + 6, 0, 4.6, { al: 'right', neg: true });
            desenharEsquema(g, f.esq.els, lib, f.enq, refs, f.esq.prefixo);
        }
        function firmware(g, f) {
            const el = f.fw.fw.el, y0 = cabecalho(g, f.titulo, `${el.props.placa ? String(el.props.placa).toUpperCase() + ' · ' : ''}${el.tipo === 'arduino' ? '.ino' : 'C/C++'}`);
            const colW = (AREA.w - 8) / 2, lh = 2.75;
            f.fw.lin.forEach((l, i) => {
                const col = Math.floor(i / 52), x = AREA.x + 3 + col * (colW + 2), y = y0 + 3 + (i % 52) * lh;
                g.font = '2.3px Courier'; g.textAlign = 'right'; g.fillStyle = '#9aa5a3'; g.fillText(l.n, x + 7, y);
                const t = l.t, com = t.indexOf('//');
                g.textAlign = 'left'; g.fillStyle = /^\s*#/.test(t) ? '#7b3fa0' : CORES.linha;
                if (com >= 0 && !/^\s*#/.test(t)) { g.fillText(t.slice(0, com), x + 9, y); g.fillStyle = '#2b7a3e'; g.fillText(t.slice(com), x + 9 + P.largura(t.slice(0, com), 2.3, 'F3'), y); }
                else g.fillText(t, x + 9, y);
            });
            g.strokeStyle = '#c5d3df'; g.lineWidth = 0.15; g.beginPath(); g.moveTo(AREA.x + 4 + colW, y0); g.lineTo(AREA.x + 4 + colW, AREA.y + AREA.h - 2); g.stroke();
        }
        function camada(g, f) {
            const { W0, H0, gira, e } = escalaPlaca(), W = gira ? H0 : W0, H = gira ? W0 : H0, x = AREA.x + 4, y = AREA.y + 12, mw = AREA.w - 70;
            caixaTexto(g, f.titulo + (gira ? ' (girada 90°)' : ''), AREA.x + 4, AREA.y + 7, mw, 4, { neg: true });
            const svgTxt = PFm.svg(placa, Object.assign({ titulo: meta.titulo }, f.camada.op));
            if (gira) { g.save(); g.translate(x, y + H * e); g.rotate(-Math.PI / 2); P.svg(g, svgTxt, 0, 0, e); g.restore(); }
            else P.svg(g, svgTxt, x, y, e);
            // régua de 50 mm para conferir a impressão
            const ry = y + H * e + 4; g.strokeStyle = '#000'; g.lineWidth = 0.25; g.beginPath(); g.moveTo(x, ry); g.lineTo(x + 50 * e, ry); g.stroke();
            for (let i = 0; i <= 5; i++) { g.beginPath(); g.moveTo(x + i * 10 * e, ry - 1.2); g.lineTo(x + i * 10 * e, ry + 1.2); g.stroke(); }
            caixaTexto(g, `50 mm (confira a régua: imprima em tamanho real, sem "ajustar à página")`, x + 52 * e, ry + 0.8, 120, 2.2, { cor: CORES.cinza });
            // quadro lateral com os dados da placa
            const lx = AREA.x + AREA.w - 62; let ly = AREA.y + 14;
            g.strokeStyle = CORES.escuro; g.lineWidth = 0.3; g.beginPath(); g.roundRect(lx, ly - 4, 60, 72, 2); g.stroke();
            [['Placa', placa.nome || ''], ['Tipo', placa.tipo === 'tiras' ? 'com tiras (stripboard)' : 'ilhas (perfurada)'], ['Furos', `${placa.N} × ${placa.M || placa.N} (passo 2,54 mm)`], ['Dimensões', `${W} × ${H} mm`], ['Peças', String(placa.pecas.length)],
                ['Fios por cima', String((placa.trilhas || []).filter((t) => t.camada === 'top').length)], ['Jumpers', String((placa.jumpers || []).length)], ['Cortes', String((placa.cortes || []).length)], ['Lado', f.camada.op.lado === 'solda' ? 'solda (visto por baixo, espelhado)' : 'componentes (visto por cima)']]
                .concat(gira ? [['Posição', 'girada 90° (linha 1 à esquerda)']] : [])
                .forEach(([k, v]) => { caixaTexto(g, k, lx + 2, ly, 20, 2.4, { neg: true }); caixaTexto(g, v, lx + 22, ly, 36, 2.4); ly += 6.6; });
            const vf = placa.verificacao || PFm.verificar(placa);
            ly += 2; const okv = !vf.curtos.length && !vf.abertas.length;
            caixaTexto(g, okv ? 'Verificação: sem curtos e sem ligações abertas' : `Verificação: ${vf.curtos.length} curto(s), ${vf.abertas.length} aberta(s)`, lx + 2, ly, 56, 2.4, { neg: true, cor: okv ? '#2b7a3e' : '#b3261e' });
        }
        function folhaTabela(g, f) {
            const y = cabecalho(g, f.titulo, placa ? placa.nome || '' : '');
            const W = f.tab.cols.reduce((s, c) => s + c.w, 0), esc = Math.min(1, (AREA.w - 4) / W);
            f.tab.cols.forEach((c) => { c.w *= esc; });
            tabela(g, AREA.x + 2, y + 1, f.tab.cols, f.tab.linhas, { h: 6, tam: 2.4 });
        }
        function verificacao(g) {
            const y = cabecalho(g, 'Verificação de montagem e testes', 'preencha antes de energizar');
            const vf = placa ? (placa.verificacao || PFm.verificar(placa)) : null;
            const itens = [
                ['Placa', vf ? `Checagem automática: ${vf.curtos.length ? vf.curtos.length + ' curto(s)' : 'sem curtos'}, ${vf.abertas.length ? vf.abertas.length + ' ligação(ões) aberta(s)' : 'sem ligações abertas'}` : 'Sem placa perfurada neste projeto'],
                ['Placa', 'Peças conferidas com a lista de materiais (valor, tensão, potência)'], ['Placa', 'Polaridade: eletrolíticos, diodos, LEDs e fontes'], ['Placa', 'Orientação dos CIs e módulos (pino 1)'],
                ['Placa', 'Soldas sem pontes nem soldas frias (lado da solda, com lupa)'], ['Placa', 'Fios por cima, jumpers e cortes conforme a lista'],
                ['Elétrica', 'Resistência entre alimentação e GND, sem energizar (sem curto)'], ['Elétrica', `Tensão de alimentação conferida${meta.placa.tensao ? ` (${meta.placa.tensao})` : ''}`],
                ['Elétrica', `Corrente em vazio dentro do previsto${meta.placa.corrente ? ` (até ${meta.placa.corrente})` : ''}`], ['Elétrica', 'Aquecimento das peças após 10 min de operação'],
                ['Funcional', firmwares.length ? 'Firmware gravado e versão conferida' : 'Ajustes (trimpots, chaves) na posição inicial'], ['Funcional', 'Teste funcional conforme a simulação (formas de onda e níveis)'],
                ['Segurança', 'Isolação e fixação da placa; identificação e avisos visíveis']];
            tabela(g, AREA.x + 2, y + 1, [{ t: 'Sistema', w: 24 }, { t: 'Item de verificação', w: 150 }, { t: 'OK', w: 14, al: 'center' }, { t: 'Não', w: 14, al: 'center' }, { t: 'N/A', w: 14, al: 'center' }, { t: 'Obs.', w: AREA.w - 4 - 216 }],
                itens.map(([a, b]) => [a, b, { caixa: true }, { caixa: true }, { caixa: true }, '']), { h: 6.4, tam: 2.5 });
            if (vf && (vf.curtos.length || vf.abertas.length)) {
                let yy = AREA.y + AREA.h - 26;
                caixaTexto(g, 'Pendências da checagem automática:', AREA.x + 4, yy, 200, 2.8, { neg: true, cor: '#b3261e' }); yy += 4;
                vf.curtos.concat(vf.abertas).slice(0, 4).forEach((t) => { caixaTexto(g, '• ' + t, AREA.x + 6, yy, AREA.w - 12, 2.4); yy += 3.4; });
            }
            const yb = AREA.y + AREA.h - 10;
            ['Montou', 'Testou', 'Data'].forEach((k, i) => { const x = AREA.x + 4 + i * 86; caixaTexto(g, `${k}:`, x, yb + 6, 14, 2.6, { neg: true }); g.strokeStyle = CORES.linha; g.lineWidth = 0.2; g.beginPath(); g.moveTo(x + 14, yb + 6.4); g.lineTo(x + 80, yb + 6.4); g.stroke(); });
        }
    }
    function b64(s) {
        if (typeof atob === 'function') { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }
        return new Uint8Array(Buffer.from(s, 'base64'));
    }

    // ---------------------------------------------------------------- janela (navegador)
    const CAMPOS = [
        ['Projeto', [['titulo', 'Título do projeto'], ['subtitulo', 'Subtítulo'], ['codigo', 'Código'], ['revisao', 'Revisão'], ['data', 'Data'], ['autores', 'Autores (separados por vírgula)'], ['arquivo', 'Arquivo']]],
        ['Cliente solicitante', [['cliente.nome', 'Nome / razão social'], ['cliente.cnpj', 'CNPJ'], ['cliente.endereco', 'Endereço', 'area'], ['cliente.responsavel', 'Responsável'], ['cliente.cargo', 'Cargo'], ['cliente.logo', 'Logotipo', 'logo']]],
        ['Projeto e manufatura', [['projetista.nome', 'Instituição / empresa'], ['projetista.cnpj', 'CNPJ'], ['projetista.email', 'E-mail'], ['projetista.endereco', 'Endereço', 'area'], ['projetista.logo', 'Logotipo', 'logo']]],
        ['Responsáveis técnicos', [['responsaveis.0.nome', 'Nome (1)'], ['responsaveis.0.titulo', 'Título profissional (1)'], ['responsaveis.0.registro', 'Registro CREA/RNP (1)'], ['responsaveis.1.nome', 'Nome (2)'], ['responsaveis.1.titulo', 'Título profissional (2)'], ['responsaveis.1.registro', 'Registro CREA/RNP (2)'], ['art', 'ART nº']]],
        ['Assinaturas', [['assin.projetou', 'Projetou'], ['assin.verificou', 'Verificou'], ['assin.aprovou', 'Aprovou']]],
        ['Placa de identificação (medidos na simulação; edite à vontade)', [['placa.marca', 'Marca'], ['placa.modelo', 'Modelo'], ['placa.tipo', 'Tipo'], ['placa.serie', 'Número de série'], ['placa.ano', 'Ano de fabricação'], ['placa.tensao', 'Tensão de alimentação'], ['placa.frequencia', 'Frequência'], ['placa.corrente', 'Corrente máx.'], ['placa.potencia', 'Potência máx.'], ['placa.protecao', 'Proteção (fusível)'], ['placa.ip', 'Grau de proteção (IP)'], ['placa.temperatura', 'Temperatura de operação'], ['placa.peso', 'Peso'], ['aviso', 'Aviso de segurança', 'area']]],
        ['Notas e revisões', [['notas', 'Notas', 'area'], ['revisoes', 'Revisões (uma por linha: nº; data; descrição)', 'revisoes']]]
    ];
    const ler = (o, k) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
    const gravar = (o, k, v) => { const ps = k.split('.'); let a = o; ps.slice(0, -1).forEach((p, i) => { if (a[p] == null) a[p] = /^\d+$/.test(ps[i + 1]) ? [] : {}; a = a[p]; }); a[ps[ps.length - 1]] = v; };
    const escH = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

    function abrir(app) {
        if (nodeJS) return;
        let dlg = document.getElementById('dlg-folhas');
        if (!dlg) {
            dlg = document.createElement('dialog'); dlg.id = 'dlg-folhas'; dlg.className = 'dlg-firmware';
            dlg.innerHTML = `<div class="fw-topo"><h2>Folhas de projeto (PDF A4)</h2><button type="button" class="link-botao" data-fo="fechar" aria-label="Fechar"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg></button></div>
                <div class="dlg-prop-corpo fo-corpo" id="fo-corpo"></div>
                <div class="fw-botoes"><span class="muted fo-msg" id="fo-msg"></span><button type="button" class="btn btn-secondary btn-sm" data-fo="medir">Atualizar medidas</button><button type="button" class="btn btn-secondary btn-sm" data-fo="fechar">Fechar</button><button type="button" class="btn btn-primary btn-sm" data-fo="gerar">Gerar PDF</button></div>`;
            document.body.appendChild(dlg);
            dlg.addEventListener('click', (ev) => {
                const b = ev.target.closest('[data-fo]'); if (!b) return;
                const a = dlg._app, meta = dlg._meta;
                if (b.dataset.fo === 'fechar') { coletar(dlg, meta); a.projetoFolhas = meta; if (a.guardar) a.guardar(); dlg.close(); }
                if (b.dataset.fo === 'medir') { coletar(dlg, meta); const m = medir(a.plano ? a.ed.raiz : [], a); Object.assign(meta.placa, Object.fromEntries(Object.entries(m).filter(([, v]) => v))); preencher(dlg, meta); }
                if (b.dataset.fo === 'logo-limpar') { gravar(meta, b.dataset.k, ''); preencher(dlg, meta); }
                if (b.dataset.fo === 'gerar') {
                    coletar(dlg, meta); a.projetoFolhas = meta; if (a.guardar) a.guardar();
                    const msg = dlg.querySelector('#fo-msg'); msg.textContent = 'Gerando…';
                    setTimeout(async () => {
                        try {
                            const r = gerar(meta, contexto(a)), bytes = await r.comprimido();
                            a.baixar(`${(meta.codigo || 'projeto').replace(/[^\w.-]+/g, '_')}-rev${meta.revisao || 0}.pdf`, bytes, 'application/pdf');
                            msg.textContent = `${r.folhas.length} folhas geradas (${Math.round(bytes.length / 1024)} kB).`;
                        } catch (e) { msg.textContent = 'Erro: ' + e.message; console.error(e); }
                    }, 30);
                }
            });
            dlg.addEventListener('change', (ev) => {
                const inp = ev.target; if (!inp.matches('input[type=file][data-k]')) return;
                const f = inp.files && inp.files[0]; if (!f) return;
                const img = new Image(), url = URL.createObjectURL(f);
                img.onload = () => { const s = Math.min(1, 600 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height); coletar(dlg, dlg._meta); gravar(dlg._meta, inp.dataset.k, cv.toDataURL('image/jpeg', 0.9)); URL.revokeObjectURL(url); preencher(dlg, dlg._meta); };
                img.src = url;
            });
        }
        dlg._app = app;
        dlg._meta = padrao({ nome: app.nomeProjeto || (app.projetoFolhas && app.projetoFolhas.titulo) || 'Circuito', els: app.ed.raiz, app, salvo: app.projetoFolhas });
        preencher(dlg, dlg._meta);
        dlg.querySelector('#fo-msg').textContent = '';
        if (!dlg.open) dlg.showModal();
    }
    function preencher(dlg, meta) {
        const corpo = dlg.querySelector('#fo-corpo');
        let h = '<p class="muted">Os dados vêm do circuito, da simulação e da última exportação. Tudo pode ser alterado e fica salvo com o circuito. O PDF sai com campos de assinatura digital (Projetou, Verificou, Aprovou e o responsável técnico), para assinar no leitor de PDF (Adobe, Foxit, Okular) ou no assinador do gov.br.</p>';
        h += `<fieldset class="fo-grupo"><legend>Folhas</legend><div class="fo-folhas">${FOLHAS_OPC.map(([k, r]) => `<label><input type="checkbox" data-folha="${k}"${meta.folhas[k] !== false ? ' checked' : ''}> ${escH(r)}</label>`).join('')}</div></fieldset>`;
        CAMPOS.forEach(([tit, cs]) => {
            h += `<fieldset class="fo-grupo"><legend>${escH(tit)}</legend><div class="fo-grade">`;
            cs.forEach(([k, r, tipo]) => {
                const v = ler(meta, k);
                if (tipo === 'area') h += `<label class="fo-largo">${escH(r)}<textarea data-k="${k}" rows="2">${escH(v)}</textarea></label>`;
                else if (tipo === 'revisoes') h += `<label class="fo-largo">${escH(r)}<textarea data-k="${k}" data-rev="1" rows="3">${escH((v || []).map((x) => [x.nr, x.data, x.desc].join('; ')).join('\n'))}</textarea></label>`;
                else if (tipo === 'logo') h += `<label>${escH(r)}<span class="fo-logo">${v ? `<img src="${escH(v)}" alt=""><button type="button" class="btn btn-secondary btn-sm" data-fo="logo-limpar" data-k="${k}">Remover</button>` : ''}<input type="file" accept="image/*" data-k="${k}"></span></label>`;
                else h += `<label>${escH(r)}<input type="text" data-k="${k}" value="${escH(v)}"></label>`;
            });
            h += '</div></fieldset>';
        });
        corpo.innerHTML = h;
    }
    function coletar(dlg, meta) {
        dlg.querySelectorAll('input[data-k], textarea[data-k]').forEach((i) => {
            if (i.type === 'file') return;
            if (i.dataset.rev) gravar(meta, i.dataset.k, i.value.split('\n').map((l) => l.split(';').map((s) => s.trim())).filter((p) => p.some(Boolean)).map(([nr, data, ...d]) => ({ nr: nr || '', data: data || '', desc: d.join('; ') })));
            else gravar(meta, i.dataset.k, i.value);
        });
        dlg.querySelectorAll('[data-folha]').forEach((i) => { meta.folhas[i.dataset.folha] = i.checked; });
    }
    /** Contexto do app: circuito, biblioteca, placa (a da janela da placa perfurada ou montada com as posições guardadas). */
    function contexto(app) {
        let placa = null;
        const UI = window.PerfuradaUI;
        try {
            placa = (UI && UI.placa) || (window.Perfurada && window.Perfurada.montar(app.plano(), app.lib, { chanfro: !UI || UI.chanfro !== false, esforcos: app.esforcos, fs: (UI && UI.fs) || 1.25, tamanho: (UI && UI.op && UI.op.tamanho) || '10x10', pers: UI && UI.op && UI.op.pers, tipo: (UI && UI.op && UI.op.tipo) || 'ilhas', livre: !!app.perfLivre, manuais: (app.perfLivre ? app.perfLivres : app.perfTrilhas) || {}, desacoplar: !UI || UI.desacoplar !== false }));
        } catch (e) { placa = null; }
        if (placa && !placa.pecas.length) placa = null;
        return { els: app.ed.raiz, lib: app.lib, placa, esforcos: app.esforcos || {}, fs: (UI && UI.fs) || 1.25 };
    }

    const API = { gerar, padrao, medir, abrir, contexto, FOLHAS_OPC, AREA, quadricula };
    if (nodeJS) module.exports = API; else raiz.Folhas = API;
})(typeof window !== 'undefined' ? window : globalThis);
