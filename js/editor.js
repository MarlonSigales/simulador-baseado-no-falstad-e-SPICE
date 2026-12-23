/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Editor no canvas, com a usabilidade do simulador do Prof. Falstad: arrastar para pôr componentes na grade,
 * cores pela tensão, pontos andando pela corrente, clique na chave para abrir/fechar, passar o mouse para ver valores.
 */

'use strict';

(function (raiz) {
    const C = raiz.Componentes, S = raiz.Spice;
    const G = C.GRADE;

    class Editor {
        // zoom de 2 % a 800 %: circuitos grandes (importados do Falstad, sistemas com vários blocos) cabem inteiros na tela
        constructor(canvas, app) {
            this.cv = canvas;
            this.g = canvas.getContext('2d');
            this.app = app;
            this._raiz = [];
            this.caminho = [];        // subcircuito aberto para edição: ids das caixas, de fora para dentro
            this.sel = null;          // principal (painel de propriedades)
            this.sels = new Set();    // seleção (vários com área, Shift+clique ou Ctrl+A)
            this.ferramenta = 'selecionar';
            this.vista = { ox: 40, oy: 20, z: 1 };
            this.arrasto = null;
            this.mouse = null;
            this.ligar();
            this.redimensionar();
            new ResizeObserver(() => this.redimensionar()).observe(canvas.parentElement);
        }

        /** Lista em edição: o circuito de cima ou o de dentro do subcircuito aberto (duplo clique). */
        get els() { const s = this.subAberto(); return s ? s.interno.els : this._raiz; }
        set els(v) { const s = this.subAberto(); if (s) s.interno.els = v; else this._raiz = v; }
        /** Circuito de cima (o que é salvo, desfeito e simulado). Trocar a raiz volta para fora dos subcircuitos. */
        get raiz() { return this._raiz; }
        set raiz(v) { this._raiz = v; if (this.caminho.length && !this.subAberto()) this.caminho = []; }
        subAberto() {
            if (!this.caminho.length) return null;
            const s = window.Subcircuitos.caminho(this._raiz, this.caminho);
            if (!s) this.caminho = [];
            return s;
        }
        /** Prefixo dos ids no circuito achatado (o que o motor simula): "SC1.SC2." dentro de subcircuitos. */
        get prefixo() { return this.caminho.length ? this.caminho.join('.') + '.' : ''; }

        // ------------------------------------------------------------ coordenadas
        redimensionar() {
            const r = this.cv.parentElement.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            this.w = Math.max(200, r.width); this.h = Math.max(200, r.height);
            // o tamanho na tela vem só do CSS (canvas absoluto, 100 % do pai); aqui só a resolução interna.
            // Antes o JS punha a largura em px e, com zoom do Windows (125 %), o arredondamento fazia o layout "tremer".
            const W = Math.round(this.w * dpr), H = Math.round(this.h * dpr);
            if (this.cv.width !== W) this.cv.width = W;
            if (this.cv.height !== H) this.cv.height = H;
            this.dpr = dpr;
        }
        mundo(ev) {
            const r = this.cv.getBoundingClientRect();
            return [(ev.clientX - r.left - this.vista.ox) / this.vista.z, (ev.clientY - r.top - this.vista.oy) / this.vista.z];
        }
        grade([x, y]) { return [Math.round(x / G) * G, Math.round(y / G) * G]; }
        centro() { return this.grade([(this.w / 2 - this.vista.ox) / this.vista.z, (this.h / 2 - this.vista.oy) / this.vista.z]); }

        el(id) { return this.els.find((e) => e.id === id) || null; }
        selecionarSo(el) { this.sels = new Set(el ? [el.id] : []); this.sel = el ? el.id : null; }
        selecionados() { return this.els.filter((e) => this.sels.has(e.id)); }
        selecionado() { return this.sel ? this.el(this.sel) : null; }

        // ------------------------------------------------------------ teste de clique
        distSeg([px, py], [[x1, y1], [x2, y2]]) {
            const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
            let t = L2 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0;
            t = Math.max(0, Math.min(1, t));
            return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
        }
        caixa(el) {
            const d = C.DEFS[el.tipo];
            if (d.bipolo) {
                const [[x1, y1], [x2, y2]] = el.p;
                return [Math.min(x1, x2) - 8, Math.min(y1, y2) - 8, Math.abs(x2 - x1) + 16, Math.abs(y2 - y1) + 16];
            }
            return d.caixa.call(d, el, this.app.lib);
        }
        acertar(pt, qualquerPonta) {
            const tol = 8 / this.vista.z;
            // pontas de bipolos (para esticar)
            for (let i = this.els.length - 1; i >= 0; i--) {
                const e = this.els[i];
                if (!C.DEFS[e.tipo].bipolo) continue;
                for (let k = 0; k < 2; k++) if (Math.hypot(pt[0] - e.p[k][0], pt[1] - e.p[k][1]) < tol && (e.id === this.sel || this.ferramenta === 'selecionar')) {
                    // só pega a ponta se o mouse estiver de fato sobre ela e o elemento estiver selecionado ou for fio
                    if (e.id === this.sel || e.tipo === 'fio' || qualquerPonta) return { el: e, ponta: k };
                }
            }
            // corpos: componentes antes dos fios
            const ordem = this.els.slice().sort((a, b) => (a.tipo === 'fio') - (b.tipo === 'fio'));
            for (const e of ordem) {
                const d = C.DEFS[e.tipo];
                if (d.bipolo) { if (this.distSeg(pt, e.p) < tol + (e.tipo === 'fio' ? 0 : 6)) return { el: e }; }
                else if (d.acerta) continue; // caixas (fora da placa): só depois, e só pela borda
                else { const [x, y, w, h] = this.caixa(e); if (pt[0] >= x && pt[0] <= x + w && pt[1] >= y && pt[1] <= y + h) return { el: e }; }
            }
            for (const e of ordem) {
                const d = C.DEFS[e.tipo];
                if (!d.acerta) continue;
                const r = d.acerta.call(d, e, pt, tol);
                if (r === 'canto') return { el: e, tamanho: true };
                if (r) return { el: e };
            }
            return null;
        }

        // ------------------------------------------------------------ eventos
        ligar() {
            const cv = this.cv;
            cv.addEventListener('pointerdown', (ev) => this.baixo(ev));
            cv.addEventListener('pointermove', (ev) => this.mover(ev));
            cv.addEventListener('pointerup', (ev) => this.cima(ev));
            cv.addEventListener('pointercancel', (ev) => this.cima(ev));
            cv.addEventListener('pointerleave', () => { this.mouse = null; this.app.infoHover(null); });
            // duplo clique: janela de propriedades com os parâmetros do modelo (como o editar do Falstad)
            // Só abre se os dois cliques forem rápidos (até 0,3 s): o tempo do sistema (0,5 s no Windows) pegava dois
            // cliques lentos, por exemplo ao ligar e desligar uma chave.
            cv.addEventListener('dblclick', (ev) => { if (this._pdAnt !== undefined && this._pd - this._pdAnt > Editor.DUPLO_MS) return; const h = this.acertar(this.mundo(ev)); if (h && h.el.tipo === 'subcircuito') { this.app.entrarSub(h.el); return; } if (h) { this.selecionarSo(h.el); this.app.selecionou(h.el); this.app.abrirPropriedades(h.el); } });
            cv.addEventListener('wheel', (ev) => {
                // Ctrl + roda (e a pinça do touchpad, que chega com ctrlKey) = zoom. Sem Ctrl a roda rola a página (para
                // descer até os gráficos), a não ser que "Roda = zoom" esteja ligado. Potenciômetro selecionado: a roda muda o valor.
                const h = this.acertar(this.mundo(ev)), zoomRoda = ev.ctrlKey || ev.metaKey || this.app.rodaZoom;
                if (h && C.DEFS[h.el.tipo].roda && (h.el.id === this.sel || this.app.rodaZoom)) {
                    ev.preventDefault();
                    this.app.antes(); C.DEFS[h.el.tipo].roda(h.el, ev.deltaY < 0 ? 1 : -1); this.app.mudouValor(h.el);
                    return;
                }
                if (!zoomRoda) return;
                ev.preventDefault();
                this.zoom(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev);
            }, { passive: false });
            cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
        }

        /** Mostra o retângulo (coordenadas do circuito) inteiro na tela, com margem m em pixels. */
        enquadrarRet(x0, y0, x1, y1, m = 40) {
            const W = this.w, H = this.h;
            const z = Math.max(Editor.ZMIN, Math.min(Editor.ZMAX, Math.min((W - 2 * m) / (x1 - x0 || 1), (H - 2 * m) / (y1 - y0 || 1))));
            this.vista = { z, ox: (W - (x1 - x0) * z) / 2 - x0 * z, oy: (H - (y1 - y0) * z) / 2 - y0 * z };
        }
        zoom(f, ev) {
            const r = this.cv.getBoundingClientRect();
            const mx = ev ? ev.clientX - r.left : this.w / 2, my = ev ? ev.clientY - r.top : this.h / 2;
            const z = Math.max(Editor.ZMIN, Math.min(Editor.ZMAX, this.vista.z * f));
            this.vista.ox = mx - (mx - this.vista.ox) * z / this.vista.z;
            this.vista.oy = my - (my - this.vista.oy) * z / this.vista.z;
            this.vista.z = z;
        }

        /**
         * Pinos/pontas que caem no meio de um fio (na mesma linha, entre as pontas) sem estarem ligados a ele.
         * Devolve Map "x,y" → [x, y, fio].
         */
        pontosSobreFio() {
            // guardado até a próxima mudança do circuito (o desenho chama isto a cada quadro)
            const ver = this.app.versaoTopo + '|' + this.els.length;
            if (this._sobre && this._sobreVer === ver && this._sobreEls === this.els && !this.arrasto) return this._sobre;
            const fios = this.els.filter((e) => e.tipo === 'fio'), r = new Map();
            this._sobre = r; this._sobreVer = ver; this._sobreEls = this.els;
            if (!fios.length) return r;
            const pontos = new Map();
            this.els.forEach((el) => C.pinos(el, this.app.lib).forEach((p) => pontos.set(p[0] + ',' + p[1], p)));
            pontos.forEach((p, k) => {
                for (const f of fios) {
                    const [[x1, y1], [x2, y2]] = f.p;
                    if ((p[0] === x1 && p[1] === y1) || (p[0] === x2 && p[1] === y2)) continue;
                    const cruz = (x2 - x1) * (p[1] - y1) - (y2 - y1) * (p[0] - x1);
                    if (Math.abs(cruz) > 1e-6) continue;
                    const t = ((p[0] - x1) * (x2 - x1) + (p[1] - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2 || 1);
                    if (t > 1e-9 && t < 1 - 1e-9) { r.set(k, [p[0], p[1], f]); break; }
                }
            });
            return r;
        }
        /** Liga o ponto ao fio: o fio vira dois, com a ponta comum no ponto. */
        ligarNoFio(x, y, fio) {
            this.app.antes();
            const [a, b] = fio.p;
            fio.p = [a, [x, y]];
            this.app.novo('fio', { p: [[x, y], b] });
            this.app.mudouTopologia();
            this.app.aviso('Ligado: o fio foi dividido nesse ponto.');
        }
        baixo(ev) {
            this._pdAnt = this._pd; this._pd = ev.timeStamp; // para o duplo clique valer só se for rápido (ver dblclick)
            this.cv.setPointerCapture(ev.pointerId);
            this.toques = this.toques || new Map();
            clearTimeout(this._longo);
            if (ev.pointerType === 'touch') {
                this.toques.set(ev.pointerId, [ev.clientX, ev.clientY]);
                // toque longo (sem mexer o dedo): o menu do botão direito (subcircuitos, CIs, relés, portas)
                if (this.toques.size === 1) {
                    const x0 = ev.clientX, y0 = ev.clientY;
                    this._longo = setTimeout(() => {
                        const t = this.toques && [...this.toques.values()][0];
                        if (!t || this.toques.size !== 1 || Math.hypot(t[0] - x0, t[1] - y0) > 10) return;
                        if (this.ferramenta !== 'selecionar' || (this.arrasto && this.arrasto.moveu)) return;
                        this.arrasto = null; this.toques.clear();
                        if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) { /* sem vibração */ }
                        const e2 = { clientX: x0, clientY: y0 };
                        this.app.menuSub(e2, this.grade(this.mundo(e2)));
                    }, 550);
                }
                if (this.toques.size === 2) { // dois dedos: pinça para zoom e arrastar a vista (desfaz o que o 1º dedo começou)
                    if (this.arrasto && this.arrasto.tipo === 'area') this.sels = new Set(this.arrasto.base); // retângulo começado: volta a seleção
                    else if (this.arrasto && this.arrasto.tipo !== 'pan' && this.app.desfazer.length) this.app.voltar(this.app.desfazer, []);
                    const [[x1, y1], [x2, y2]] = [...this.toques.values()];
                    this.arrasto = { tipo: 'pinca', d: Math.hypot(x2 - x1, y2 - y1), cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
                    return;
                }
            }
            const pt = this.mundo(ev), gp = this.grade(pt);
            const fer = this.ferramenta;
            // clique num ponto (anel laranja) que está em cima de um fio sem estar ligado: liga
            if (fer === 'selecionar' && ev.button === 0 && !ev.altKey) {
                const tol = 7 / this.vista.z;
                for (const [x, y, f] of this.pontosSobreFio().values()) if (Math.hypot(pt[0] - x, pt[1] - y) <= tol) { this.ligarNoFio(x, y, f); return; }
            }
            // como no Falstad: botão direito/do meio ou Alt+arrastar movem a vista
            if (ev.button === 1 || ev.button === 2 || ev.altKey) { this.arrasto = { tipo: 'pan', direito: ev.button === 2, x: ev.clientX, y: ev.clientY, ox: this.vista.ox, oy: this.vista.oy }; return; }
            if (fer !== 'selecionar') {
                const d = C.DEFS[fer];
                this.app.antes();
                if (d.bipolo) {
                    const el = this.app.novo(fer, { p: [gp, gp.slice()] });
                    this.arrasto = { tipo: 'criar', el, inicio: gp, moveu: false };
                } else if (d.criaArrastando) { // caixa: arrasta do canto de cima à esquerda até o de baixo à direita
                    const el = this.app.novo(fer, { pos: gp, rot: 0 });
                    this.arrasto = { tipo: 'tamanho', el, inicio: gp, criado: true, moveu: false };
                } else {
                    const el = this.app.novo(fer, { pos: gp, rot: 0 });
                    this.arrasto = { tipo: 'mover', grupo: [el], el, ultimo: gp, criado: true, moveu: true };
                }
                return;
            }
            const h = this.acertar(pt, ev.ctrlKey || ev.metaKey);
            if (h && h.el && C.DEFS[h.el.tipo] && C.DEFS[h.el.tipo].valorNoPonto && !ev.shiftKey) { // controle deslizante do bloco sensor
                const v = C.DEFS[h.el.tipo].valorNoPonto(h.el, pt);
                if (v !== null) { this.app.antes(); this.selecionarSo(h.el); this.app.selecionou(h.el); this.arrasto = { tipo: 'escala', el: h.el, moveu: false }; this.mudarEscala(h.el, v); return; }
            }
            if (h && h.tamanho) { this.app.antes(); this.selecionarSo(h.el); this.app.selecionou(h.el); this.arrasto = { tipo: 'tamanho', el: h.el, inicio: h.el.pos.slice(), moveu: false }; return; }
            if (h && h.ponta !== undefined) { this.app.antes(); this.selecionarSo(h.el); this.app.selecionou(h.el); this.arrasto = { tipo: 'ponta', el: h.el, ponta: h.ponta, moveu: false }; return; }
            if (h) {
                if (this.modoArea && !ev.shiftKey) { // modo "Selecionar vários": toque põe na seleção; tocar de novo (sem arrastar) tira
                    const jaEstava = this.sels.has(h.el.id);
                    if (!jaEstava) { this.sels.add(h.el.id); this.sel = h.el.id; }
                    this.app.selecionou(this.selecionado());
                    this.arrasto = { tipo: 'mover', grupo: this.selecionados(), el: h.el, ultimo: gp, inicio: gp.slice(), moveu: false, snapshot: JSON.stringify(this.els), alternar: jaEstava };
                    return;
                }
                if (ev.shiftKey) { // Shift+clique: põe/tira da seleção
                    if (this.sels.has(h.el.id)) this.sels.delete(h.el.id); else this.sels.add(h.el.id);
                    this.sel = this.sels.size ? [...this.sels].pop() : null;
                    this.app.selecionou(this.selecionado());
                    return;
                }
                if (!this.sels.has(h.el.id)) this.selecionarSo(h.el); else this.sel = h.el.id;
                this.app.selecionou(h.el);
                this.arrasto = { tipo: 'mover', grupo: this.selecionados(), el: h.el, ultimo: gp, inicio: gp.slice(), moveu: false, snapshot: JSON.stringify(this.els) };
                return;
            }
            // modo "zoom por janela": o retângulo arrastado vira a vista
            if (this.zoomJanela) { this.arrasto = { tipo: 'janela', inicio: pt, atual: pt }; return; }
            // fundo: arrastar move a vista; Shift+arrastar seleciona por área (como o Shift do Falstad)
            if (ev.shiftKey || this.modoArea) { this.arrasto = { tipo: 'area', inicio: pt, atual: pt, base: new Set(this.modoArea ? this.sels : this.sels) }; return; }
            this.selecionarSo(null); this.app.selecionou(null);
            this.arrasto = { tipo: 'pan', x: ev.clientX, y: ev.clientY, ox: this.vista.ox, oy: this.vista.oy };
        }

        /** Novo valor da escala física do sensor: refaz só o circuito (o motor é remontado com o novo valor elétrico). */
        mudarEscala(el, v) {
            const s = String(v);
            if (el.props.x === s) return;
            el.props.x = s;
            this.app.reconstruir();
        }
        mover(ev) {
            const pt = this.mundo(ev), gp = this.grade(pt);
            this.mouse = pt;
            if (this.toques && this.toques.has(ev.pointerId)) this.toques.set(ev.pointerId, [ev.clientX, ev.clientY]);
            const a = this.arrasto;
            if (a && a.tipo === 'pinca' && this.toques.size === 2) {
                const [[x1, y1], [x2, y2]] = [...this.toques.values()];
                const d = Math.hypot(x2 - x1, y2 - y1), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
                this.vista.ox += cx - a.cx; this.vista.oy += cy - a.cy;
                this.zoom(d / (a.d || d), { clientX: cx, clientY: cy });
                Object.assign(a, { d, cx, cy });
                return;
            }
            if (!a) { const h = this.acertar(pt); this.cv.style.cursor = this.ferramenta !== 'selecionar' ? 'crosshair' : h ? (h.tamanho ? 'nwse-resize' : h.ponta !== undefined ? 'move' : (C.DEFS[h.el.tipo].clicavel ? 'pointer' : 'grab')) : 'default'; this.app.infoHover(h ? h.el : null, pt); return; }
            if (a.tipo === 'pan') { this.vista.ox = a.ox + ev.clientX - a.x; this.vista.oy = a.oy + ev.clientY - a.y; this.cv.style.cursor = 'grabbing'; return; }
            if (a.tipo === 'janela') { a.atual = pt; return; }
            if (a.tipo === 'area') {
                a.atual = pt;
                const x0 = Math.min(a.inicio[0], pt[0]), x1 = Math.max(a.inicio[0], pt[0]), y0 = Math.min(a.inicio[1], pt[1]), y1 = Math.max(a.inicio[1], pt[1]);
                this.sels = new Set(a.base);
                this.els.forEach((e) => { const [x, y, w, h] = this.caixa(e); if (x <= x1 && x + w >= x0 && y <= y1 && y + h >= y0) this.sels.add(e.id); });
                return;
            }
            if (a.tipo === 'criar') {
                let q = gp;
                // como no Falstad: ângulos retos por padrão (Shift solta)
                if (!ev.shiftKey && a.el.tipo !== 'fio') { const dx = gp[0] - a.inicio[0], dy = gp[1] - a.inicio[1]; q = Math.abs(dx) >= Math.abs(dy) ? [gp[0], a.inicio[1]] : [a.inicio[0], gp[1]]; }
                if (q[0] !== a.el.p[1][0] || q[1] !== a.el.p[1][1]) { a.el.p[1] = q; a.moveu = true; }
                return;
            }
            if (a.tipo === 'escala') { const v = C.DEFS[a.el.tipo].valorNoPonto(a.el, pt, true); if (v !== null) { a.moveu = true; this.mudarEscala(a.el, v); } return; }
            if (a.tipo === 'tamanho') {
                const w = Math.max(32, gp[0] - a.el.pos[0]), h = Math.max(32, gp[1] - a.el.pos[1]);
                if (String(w) !== a.el.props.largura || String(h) !== a.el.props.altura) { a.el.props.largura = String(w); a.el.props.altura = String(h); a.moveu = true; }
                return;
            }
            if (a.tipo === 'ponta') { if (gp[0] !== a.el.p[a.ponta][0] || gp[1] !== a.el.p[a.ponta][1]) { a.el.p[a.ponta] = gp; a.moveu = true; this.app.mudouTopologia(); } return; }
            if (a.tipo === 'mover') {
                const dx = gp[0] - a.ultimo[0], dy = gp[1] - a.ultimo[1];
                if (!dx && !dy) return;
                if (!a.moveu && a.snapshot) this.app.antes(a.snapshot);
                a.moveu = true; a.ultimo = gp;
                this.deslocar(a.grupo || [a.el], dx, dy);
                this.app.mudouTopologia();
            }
        }

        deslocar(els, dx, dy) {
            els.forEach((e) => { if (e.p) e.p.forEach((p) => { p[0] += dx; p[1] += dy; }); else { e.pos[0] += dx; e.pos[1] += dy; } });
        }

        cima(ev) {
            if (this.toques && ev) this.toques.delete(ev.pointerId);
            if (this.arrasto && this.arrasto.tipo === 'pinca') { if (!this.toques || !this.toques.size) this.arrasto = null; return; }
            const a = this.arrasto;
            this.arrasto = null;
            if (!a) return;
            // botão direito sem arrastar: menu de subcircuitos (prontos e os seus); arrastando, só move a vista
            if (a.tipo === 'pan' && a.direito && ev && Math.hypot(ev.clientX - a.x, ev.clientY - a.y) < 5) { this.app.menuSub(ev, this.grade(this.mundo(ev))); return; }
            if (a.tipo === 'janela') {
                this.zoomJanela = false; this.app.marcarZoomJanela(false);
                const [x0, y0] = a.inicio, [x1, y1] = a.atual;
                if (Math.abs(x1 - x0) > 8 && Math.abs(y1 - y0) > 8) this.enquadrarRet(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), 0);
                return;
            }
            if (a.tipo === 'area') {
                if (this.modoArea && Math.hypot(a.atual[0] - a.inicio[0], a.atual[1] - a.inicio[1]) < 6) this.sels.clear(); // toque no fundo: limpa
                this.sel = this.sels.size === 1 ? [...this.sels][0] : (this.sels.size ? [...this.sels].pop() : null);
                this.app.selecionou(this.selecionado());
                return;
            }
            if (a.tipo === 'criar') {
                if (!a.moveu) { a.el.p[1] = [a.inicio[0] + 4 * G, a.inicio[1]]; } // clique simples: tamanho padrão
                this.selecionarSo(a.el); this.app.selecionou(a.el); this.app.mudouTopologia(); this.app.jogo('desenhar');
            } else if (a.tipo === 'mover' && !a.moveu && !a.criado && this.modoArea) {
                if (a.alternar) { this.sels.delete(a.el.id); this.sel = this.sels.size ? [...this.sels].pop() : null; this.app.selecionou(this.selecionado()); }
            } else if (a.tipo === 'mover' && !a.moveu && !a.criado) {
                const d = C.DEFS[a.el.tipo];
                if (d.clicavel) { this.app.antes(); d.clicar(a.el); this.app.mudouValor(a.el); }
                else if (this.sels.size > 1) { this.selecionarSo(a.el); this.app.selecionou(a.el); }
            } else if (a.tipo === 'escala') { this.app.guardar(); this.app.mostrarPropriedades(a.el);
            } else if (a.tipo === 'tamanho') {
                if (a.criado && !a.moveu) { a.el.props.largura = '160'; a.el.props.altura = '112'; } // só um clique: tamanho padrão
                this.selecionarSo(a.el); this.app.selecionou(a.el); this.app.mudouTopologia();
            } else if (a.tipo === 'mover' && a.moveu && !a.criado && ev) {
                // soltou o que arrastava em cima de um subcircuito: oferece pôr dentro dele
                const grupo = a.grupo || [a.el], ids = new Set(grupo.map((e) => e.id)), pt = this.mundo(ev);
                const alvo = this.els.find((e) => e.tipo === 'subcircuito' && !ids.has(e.id) && (() => { const [x, y, w, h] = this.caixa(e); return pt[0] >= x && pt[0] <= x + w && pt[1] >= y && pt[1] <= y + h; })());
                if (alvo && grupo.some((e) => e.tipo !== 'porta')) {
                    // as ligações são as de antes do arrasto: volta o grupo para onde estava e pergunta
                    if (a.inicio) { this.deslocar(grupo, a.inicio[0] - a.ultimo[0], a.inicio[1] - a.ultimo[1]); this.app.mudouTopologia(); }
                    this.app.oferecerPorDentro(grupo, alvo);
                }
            } else if (a.tipo === 'mover' && a.criado) { this.selecionarSo(a.el); this.app.selecionou(a.el); this.app.mudouTopologia(); this.app.jogo('desenhar'); }
            else if (a.tipo === 'ponta') {
                const e = a.el;
                if (e.p[0][0] === e.p[1][0] && e.p[0][1] === e.p[1][1]) this.app.excluir(e.id);
            }
        }

        // ------------------------------------------------------------ desenho
        desenhar() {
            const g = this.g, v = this.vista, app = this.app;
            g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            g.fillStyle = '#fbfdfc'; g.fillRect(0, 0, this.w, this.h);
            // grade
            const passo = G * v.z;
            if (passo >= 8) {
                g.fillStyle = '#d5e0dd';
                const x0 = ((v.ox % passo) + passo) % passo, y0 = ((v.oy % passo) + passo) % passo;
                for (let x = x0; x < this.w; x += passo) for (let y = y0; y < this.h; y += passo) g.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
            }
            g.setTransform(this.dpr * v.z, 0, 0, this.dpr * v.z, this.dpr * v.ox, this.dpr * v.oy);
            g.lineCap = 'round'; g.lineJoin = 'round';

            const contagem = {};
            g.save(); g.lineWidth = 1 / v.z; g.setLineDash([4 / v.z, 3 / v.z]);
            this.selecionados().forEach((sel) => {
                const [x, y, w, h] = this.caixa(sel);
                g.fillStyle = sel.id === this.sel ? 'rgba(168,225,86,.30)' : 'rgba(168,225,86,.18)'; g.strokeStyle = 'rgba(64,149,128,.8)';
                g.fillRect(x - 3, y - 3, w + 6, h + 6); g.strokeRect(x - 3, y - 3, w + 6, h + 6);
            });
            if (this.arrasto && (this.arrasto.tipo === 'area' || this.arrasto.tipo === 'janela')) {
                const { inicio: [x0, y0], atual: [x1, y1] } = this.arrasto;
                g.strokeStyle = '#085357'; g.fillStyle = 'rgba(8,83,87,.06)';
                g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
                g.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
            }
            g.restore();
            const ordem = this.els.slice().sort((a, b) => ((b.tipo === 'externo') * 2 + (b.tipo === 'fio')) - ((a.tipo === 'externo') * 2 + (a.tipo === 'fio')));
            for (const el of ordem) {
                const d = C.DEFS[el.tipo];
                if (!d) continue;
                const info = app.info(el);
                g.save();
                try { d.desenhar.call(d, g, el, info, app.lib); } catch (e) { /* desenho nunca derruba a simulação */ }
                g.restore();
                if (d.bipolo && d.texto) C.rotulo(g, el, d.texto(el));
                if (d.bipolo && el.tipo !== 'voltimetro') this.pontosCorrente(el, info);
                C.pinos(el, app.lib).forEach((p) => { const k = p[0] + ',' + p[1]; contagem[k] = (contagem[k] || 0) + 1; });
            }
            // componentes queimados: explosão (1,6 s) e depois a marca; a caixa do subcircuito explode junto
            if (window.Danos && app.queimados) {
                const qs = Object.keys(app.queimados);
                if (qs.length) {
                    const agora = performance.now();
                    for (const el of this.els) {
                        const id = this.prefixo + el.id;
                        let q = app.queimados[id];
                        if (!q && el.tipo === 'subcircuito') { const k = qs.find((x) => x.startsWith(id + '.')); if (k) q = Object.assign({ caixa: true }, app.queimados[k]); }
                        if (q) window.Danos.desenhar(g, el, app.lib, q, agora);
                    }
                }
            }
            // nós com 3 ou mais ligações e pinos soltos
            g.fillStyle = '#1d2b2b';
            const sobre = this.pontosSobreFio();
            Object.entries(contagem).forEach(([k, n]) => {
                const [x, y] = k.split(',').map(Number);
                if (n >= 3) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
                else if (n === 1 && !sobre.has(k)) { g.save(); g.strokeStyle = '#b3261e'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, 3, 0, 7); g.stroke(); g.restore(); }
            });
            // ponto que está em cima de um fio mas não ligado a ele: anel laranja; clicar liga (divide o fio ali)
            sobre.forEach(([x, y]) => { g.save(); g.strokeStyle = '#e65100'; g.lineWidth = 2; g.setLineDash([3, 2]); g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); g.restore(); });
            // tensões do ponto de operação do ngspice (Análises SPICE → Mostrar no desenho)
            const op = app.opOverlay;
            if (op && app.net) {
                const feitos = new Set();
                g.font = 'bold 10px Segoe UI, Roboto, Arial'; g.textBaseline = 'bottom'; g.textAlign = 'left';
                this.els.forEach((el) => (app.net.pinos[this.prefixo + el.id] || []).forEach((k, i) => {
                    if (!k || feitos.has(k) || op[k] === undefined) return;
                    feitos.add(k);
                    const [x, y] = C.pinos(el, app.lib)[i];
                    const t = S.formatar(op[k], 'V'), w = g.measureText(t).width + 6;
                    g.fillStyle = 'rgba(8,83,87,.88)'; g.fillRect(x + 4, y - 16, w, 13);
                    g.fillStyle = '#fff'; g.fillText(t, x + 7, y - 4);
                }));
            }
            // ponto sob o mouse
            if (this.mouse && this.ferramenta !== 'selecionar' && !this.arrasto) {
                const [x, y] = this.grade(this.mouse);
                g.strokeStyle = '#409580'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 5, 0, 7); g.stroke();
            }
            g.setTransform(1, 0, 0, 1, 0, 0);
        }

        pontosCorrente(el, info) {
            const i = info.i;
            if (!isFinite(i) || Math.abs(i) < 1e-6 || !this.app.mostrarCorrente) return; // abaixo de 1 µA não desenha (chave aberta, isolação)
            const [[x1, y1], [x2, y2]] = el.p;
            const L = Math.hypot(x2 - x1, y2 - y1);
            if (L < 1) return;
            const fase = el._fase || 0;
            const g = this.g;
            g.fillStyle = '#e0a800';
            for (let s = fase; s < L; s += G) {
                const t = s / L;
                g.beginPath(); g.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 2.3, 0, 7); g.fill();
            }
        }

        /** Faz os pontos andarem proporcionalmente à corrente (dtReal em s). */
        animarCorrente(dtReal) {
            const k = this.app.fatorCorrente;
            this.els.forEach((el) => {
                if (!C.DEFS[el.tipo] || !C.DEFS[el.tipo].bipolo) return;
                const i = this.app.info(el).i;
                if (!isFinite(i)) return;
                let vel = k * i;                       // px/s
                vel = Math.max(-220, Math.min(220, vel));
                el._fase = (((el._fase || 0) + vel * dtReal) % G + G) % G;
            });
        }
    }

    Editor.ZMIN = 0.02; Editor.ZMAX = 8; Editor.DUPLO_MS = 300;
    raiz.Editor = Editor;
})(window);
