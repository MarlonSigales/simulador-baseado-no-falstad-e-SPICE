/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Subcircuitos desenhados: uma caixa com entradas (à esquerda) e saídas (à direita) cujo conteúdo é um esquemático
 * comum (el.interno.els). Dentro dele, cada "porta" (elemento 'porta') vira um pino da caixa.
 *  - Duplo clique na caixa abre o esquemático de dentro para editar (app.entrarSub).
 *  - Antes de simular, montar a placa ou exportar o SPICE, achatar(els) põe o conteúdo de cada caixa no circuito, com
 *    ids "SC1.R1" e numa região própria do plano, e liga cada porta ao pino da caixa por um fio ideal.
 *  - Subcircuitos prontos (das aulas de Eletrônica Embarcada para Agricultura) e os do usuário (navegador) ficam em
 *    Subcircuitos.biblioteca() e aparecem no menu do botão direito.
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const { DEFS } = C;
    const G = C.GRADE || 16;

    // ------------------------------------------------------------ porta (pino do subcircuito)
    DEFS.porta = {
        icone: '⇥', nome: 'Porta do subcircuito (entrada ou saída)', curto: 'Porta', grupo: 'ferramentas', bipolo: false,
        props: { nome: 'IN', direcao: 'entrada' },
        campos: [{ k: 'nome', r: 'Nome do pino', texto: true },
            { k: 'direcao', r: 'Lado na caixa', tipo: 'sel', op: [['entrada', 'Entrada (à esquerda)'], ['saida', 'Saída (à direita)']] }],
        dica: 'Use dentro de um subcircuito: cada porta vira um pino da caixa (entradas à esquerda, saídas à direita, na ordem de cima para baixo).',
        pinos(el) { return [el.pos.slice()]; },
        // entrada: a seta fica à esquerda do pino e aponta para o circuito; saída: fica à direita e aponta para fora
        caixa(el) { const w = 16 + String(el.props.nome || '').length * 7; return el.props.direcao === 'saida' ? [el.pos[0], el.pos[1] - 9, w + 10, 18] : [el.pos[0] - w - 10, el.pos[1] - 9, w + 10, 18]; },
        desenhar(g, el, info) {
            const [x, y] = el.pos, nome = String(el.props.nome || ''), w = 16 + nome.length * 7, sai = el.props.direcao === 'saida';
            g.save();
            g.fillStyle = 'rgba(64,149,128,.14)'; g.strokeStyle = '#409580'; g.lineWidth = 1.5;
            g.beginPath();
            if (sai) { g.moveTo(x, y - 8); g.lineTo(x + w, y - 8); g.lineTo(x + w + 8, y); g.lineTo(x + w, y + 8); g.lineTo(x, y + 8); }
            else { g.moveTo(x, y); g.lineTo(x - 8, y - 8); g.lineTo(x - w - 8, y - 8); g.lineTo(x - w - 8, y + 8); g.lineTo(x - 8, y + 8); }
            g.closePath(); g.fill(); g.stroke();
            g.fillStyle = info && info.cor ? info.cor(info.v[0]) : '#085357'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
            g.fillStyle = '#085357'; g.font = 'bold 11px Segoe UI, Roboto, Arial'; g.textBaseline = 'middle'; g.textAlign = 'center';
            g.fillText(nome, sai ? x + w / 2 + 2 : x - w / 2 - 6, y);
            g.restore();
        },
        prims() {},
        spice() { return ''; }
    };

    // ------------------------------------------------------------ caixa do subcircuito
    /** Portas de dentro, na ordem dos pinos da caixa: entradas (de cima para baixo) e depois saídas. */
    function portas(el) {
        const ps = ((el.interno && el.interno.els) || []).filter((e) => e.tipo === 'porta');
        const ord = (a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0];
        return ps.filter((p) => p.props.direcao !== 'saida').sort(ord).concat(ps.filter((p) => p.props.direcao === 'saida').sort(ord));
    }
    function geometria(el) {
        const ps = portas(el), ent = ps.filter((p) => p.props.direcao !== 'saida'), sai = ps.filter((p) => p.props.direcao === 'saida');
        const linhas = Math.max(ent.length, sai.length, 1), h = (linhas + 1) * 32;
        const maxNome = Math.max(0, ...ps.map((p) => String(p.props.nome || '').length));
        const w = Math.max(112, Math.ceil((maxNome * 2 * 7 + 36) / 32) * 32);
        const offs = ent.map((_, i) => [-w / 2 - 16, -h / 2 + 32 * (i + 1)]).concat(sai.map((_, i) => [w / 2 + 16, -h / 2 + 32 * (i + 1)]));
        return { ps, offs, w, h, nEnt: ent.length };
    }
    DEFS.subcircuito = {
        icone: '⊞', nome: 'Subcircuito (caixa com entradas e saídas; duplo clique edita por dentro)', curto: 'Subcircuito', grupo: 'integrados', bipolo: false,
        props: { nome: 'Subcircuito', desc: '' },
        campos: [{ k: 'nome', r: 'Nome', texto: true }, { k: 'desc', r: 'Descrição', texto: true }],
        dica: 'Duplo clique edita o esquemático de dentro. Botão direito no esquema: subcircuitos prontos e os seus.',
        portas,
        nomesPinosDe(el) { return portas(el).map((p) => String(p.props.nome || '?')); },
        pinos(el) { return C.pinosPorOffsets(el, geometria(el).offs); },
        caixa(el) { const gm = geometria(el); return C.caixaGirada(el, -gm.w / 2 - 16, -gm.h / 2 - 18, gm.w + 32, gm.h + 18); },
        desenhar(g, el, info) {
            const gm = geometria(el), nomes = gm.ps.map((p) => String(p.props.nome || ''));
            C.comGiro(g, el, () => {
                gm.offs.forEach((o, i) => {
                    g.strokeStyle = info.cor(info.v[i]); g.lineWidth = 3; g.beginPath(); g.moveTo(o[0], o[1]); g.lineTo(o[0] < 0 ? -gm.w / 2 : gm.w / 2, o[1]); g.stroke();
                });
                g.fillStyle = 'rgba(64,149,128,.08)'; g.strokeStyle = '#085357'; g.lineWidth = 2;
                g.fillRect(-gm.w / 2, -gm.h / 2, gm.w, gm.h); g.strokeRect(-gm.w / 2, -gm.h / 2, gm.w, gm.h);
                // canto dobrado: indica que tem um esquemático dentro
                g.beginPath(); g.moveTo(gm.w / 2 - 12, -gm.h / 2); g.lineTo(gm.w / 2, -gm.h / 2 + 12); g.stroke();
                g.font = '10px Segoe UI, Roboto, Arial'; g.textBaseline = 'middle'; g.fillStyle = '#085357';
                gm.offs.forEach((o, i) => { g.textAlign = o[0] < 0 ? 'left' : 'right'; g.fillText(nomes[i], o[0] < 0 ? -gm.w / 2 + 5 : gm.w / 2 - 5, o[1]); });
                g.save(); g.rotate(C.desGiro(el));
                g.font = 'bold 11px Segoe UI, Roboto, Arial'; g.textAlign = 'center'; g.fillStyle = '#085357';
                g.fillText(el.props.nome || 'Subcircuito', 0, -gm.h / 2 - 9);
                g.restore();
            });
        },
        prims() {},
        spice() { return ''; }
    };

    // ------------------------------------------------------------ achatar (hierarquia → circuito plano)
    const clonar = (o) => JSON.parse(JSON.stringify(o));
    const mover = (el, [dx, dy]) => { if (el.pos) el.pos = [el.pos[0] + dx, el.pos[1] + dy]; if (el.p) el.p = el.p.map(([x, y]) => [x + dx, y + dy]); return el; };
    /**
     * Circuito plano: o conteúdo de cada subcircuito entra com id "<caixa>.<id>" numa região própria (100 000 px de
     * distância, uma por caixa, sem somar deslocamentos), e um fio ideal liga cada porta ao pino da caixa.
     * Caixas dentro de caixas também. Sem subcircuitos, devolve a mesma lista.
     */
    function achatar(els, lib) {
        if (!els || !els.some((e) => e.tipo === 'subcircuito')) return els;
        const out = [];
        let n = 0;
        const desce = (lista, prefixo, off, prof) => {
            if (prof > 12) throw new Error('Subcircuito dentro dele mesmo (mais de 12 níveis).');
            lista.forEach((el) => {
                if (!DEFS[el.tipo]) return;
                if (!prefixo && el.tipo !== 'subcircuito') { out.push(el); return; } // nível de cima: o próprio elemento
                const c = mover(clonar(Object.assign({}, el, { interno: undefined, props: undefined, perf: undefined, perfRot: undefined, perfDesac: undefined, perfBorne: undefined, perfEnc: undefined })), off);
                c.id = prefixo + el.id;
                c.props = el.props; // mesmo objeto: o que a placa muda (fileiras, borne) fica no componente de dentro
                // posição na placa perfurada: fica no elemento de dentro do subcircuito (vai junto no arquivo)
                ['perf', 'perfRot', 'perfDesac', 'perfBorne', 'perfEnc'].forEach((k) => Object.defineProperty(c, k, { enumerable: true, configurable: true, get: () => el[k], set: (v) => { if (v === undefined) delete el[k]; else el[k] = v; } }));
                if (el.tipo !== 'subcircuito') { out.push(c); return; }
                c.interno = el.interno; // a caixa precisa das portas para saber os pinos
                out.push(c);
                n++;
                const offIn = [n * 100000, n * 100000];
                const pinosCaixa = C.pinos(c, lib);
                portas(el).forEach((pt, i) => {
                    const pp = [pt.pos[0] + offIn[0], pt.pos[1] + offIn[1]];
                    out.push({ id: c.id + '.~' + (i + 1), tipo: 'fio', p: [pp, pinosCaixa[i]], props: { R: '0' }, interno: true });
                });
                desce((el.interno && el.interno.els) || [], c.id + '.', offIn, prof + 1);
            });
        };
        desce(els, '', [0, 0], 0);
        return out;
    }
    /** Encontra o subcircuito por um caminho de ids (["SC1", "SC2"]) a partir da lista de cima. */
    function caminho(els, ids) {
        let lista = els, el = null;
        for (const id of ids) { el = lista.find((e) => e.id === id && e.tipo === 'subcircuito'); if (!el) return null; lista = el.interno.els; }
        return el;
    }

    // ------------------------------------------------------------ biblioteca: prontos (aulas) + do usuário
    const CHAVE_MEUS = 'simfs-subcircuitos-v1';
    function meus() { try { return JSON.parse(localStorage.getItem(CHAVE_MEUS) || '[]'); } catch (e) { return []; } }
    function salvarMeu(nome, interno, desc) {
        const l = meus().filter((s) => s.nome !== nome);
        l.push({ nome, desc: desc || '', interno: clonar(interno), quando: new Date().toISOString() });
        try { localStorage.setItem(CHAVE_MEUS, JSON.stringify(l)); } catch (e) { throw new Error('Não deu para salvar no navegador (espaço cheio?).'); }
        return l;
    }
    function excluirMeu(nome) { const l = meus().filter((s) => s.nome !== nome); try { localStorage.setItem(CHAVE_MEUS, JSON.stringify(l)); } catch (e) { /* sem espaço */ } return l; }
    function importarMeus(lista) { const l = meus(); (lista || []).forEach((s) => { if (s && s.nome && s.interno) { const i = l.findIndex((x) => x.nome === s.nome); if (i >= 0) l[i] = s; else l.push(s); } }); localStorage.setItem(CHAVE_MEUS, JSON.stringify(l)); return l; }

    /** Cria o elemento caixa a partir de um item da biblioteca, com ids internos novos. */
    function instanciar(item, pos, id) {
        return { id, tipo: 'subcircuito', pos: pos.slice(), rot: 0, props: { nome: item.nome, desc: item.desc || '' }, interno: clonar(item.interno) };
    }
    function vazio() {
        return { els: [
            { id: 'P1', tipo: 'porta', pos: [96, 160], rot: 0, props: { nome: 'IN', direcao: 'entrada' } },
            { id: 'P2', tipo: 'porta', pos: [416, 160], rot: 0, props: { nome: 'OUT', direcao: 'saida' } },
            { id: 'P3', tipo: 'porta', pos: [96, 288], rot: 0, props: { nome: 'GND', direcao: 'entrada' } }
        ] };
    }

    const API = { DEFS, portas, geometria, achatar, caminho, meus, salvarMeu, excluirMeu, importarMeus, instanciar, vazio, CHAVE_MEUS,
        prontos: () => (raiz.SubcircuitosProntos || (nodeJS ? require('./subcircuitos-prontos.js') : [])) };
    if (nodeJS) module.exports = API; else raiz.Subcircuitos = API;
})(typeof window !== 'undefined' ? window : globalThis);
