/*
 * Simulador de circuitos (baseado nas ideias do Falstad e do SPICE)
 * Copyright (c) 2026 Marlon Sigales — licença MIT (veja LICENSE)
 *
 * Osciloscópios: o da página (principal) e janelas extras, cada um com os seus traços, tempo/div e disparo.
 *  - Traços de componente (V, I, P), traço da sonda (o ponto do circuito embaixo do mouse, como no Falstad) e traços
 *    matemáticos (A + B, A − B, A × B, A ÷ B) feitos com dois traços do mesmo osciloscópio.
 *  - Cursores como num osciloscópio de verdade: duas retas de tempo (t1, t2 → Δt e 1/Δt, e o valor de cada traço
 *    nelas) e duas de amplitude (y1, y2 → ΔV na escala do traço escolhido). Arrastam com o mouse ou o dedo.
 *  - A tela muda de altura pela alça do canto; as janelas extras mudam de tamanho e de lugar.
 * Grade de 10 × 8 divisões; as amostras de todos os traços de um osciloscópio andam juntas (mesmo índice = mesmo instante).
 */
(function (raiz) {
    'use strict';
    const CORES = ['#a8e156', '#ffd166', '#ff8a80', '#7cc4ff', '#e1a3ff', '#80ffd5', '#ffb36b', '#d7d7d7'];
    const COR_SONDA = '#ffffff';
    const DX = 10, DY = 8, MAX_TRACOS = 8;
    const TDIVS = [1e-9, 2e-9, 5e-9, 1e-8, 2e-8, 5e-8, 1e-7, 2e-7, 5e-7, 1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5];
    const ESCALAS = [1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
    const OPS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => (b === 0 ? NaN : a / b) };
    const OP_TXT = { '+': '+', '-': '−', '*': '×', '/': '÷' };
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const unidadeG = (g) => (g === 'I' ? 'A' : g === 'P' ? 'W' : 'V');
    /** Unidade do resultado de uma operação entre traços (V × A = W, V ÷ A = Ω...). */
    function unidadeOp(ua, op, ub) {
        if (op === '+' || op === '-') return ua === ub ? ua : ua + '±' + ub;
        if (op === '*') { if ((ua === 'V' && ub === 'A') || (ua === 'A' && ub === 'V')) return 'W'; return ua === ub ? ua + '²' : ua + '·' + ub; }
        if (ua === ub) return '';
        if (ua === 'V' && ub === 'A') return 'Ω';
        if (ua === 'W' && ub === 'V') return 'A';
        if (ua === 'W' && ub === 'A') return 'V';
        return ua + '/' + ub;
    }
    function escalaAuto(lim) { // menor 1-2-5 que põe o pico dentro de ±4 divisões
        const alvo = Math.max(lim, 1e-12) / 4, p = Math.pow(10, Math.floor(Math.log10(alvo)));
        for (const m of [1, 2, 5, 10]) if (m * p >= alvo) return m * p;
        return 10 * p;
    }
    function medidas(d, amostraT) {
        const f = d.filter(isFinite);
        if (!f.length) return null;
        let max = -Infinity, min = Infinity, soma = 0, q = 0;
        f.forEach((x) => { if (x > max) max = x; if (x < min) min = x; soma += x; q += x * x; });
        const media = soma / f.length, rms = Math.sqrt(q / f.length);
        // frequência: cruzamentos da média subindo (com histerese de 10 % do pico a pico)
        const h = (max - min) * 0.1, idx = [];
        let baixo = false;
        f.forEach((x, i) => { if (x < media - h) baixo = true; else if (baixo && x > media + h) { idx.push(i); baixo = false; } });
        const freq = idx.length >= 2 && max - min > 1e-12 ? (idx.length - 1) / ((idx[idx.length - 1] - idx[0]) * amostraT) : NaN;
        return { max, min, pp: max - min, media, rms, freq };
    }

    class Osciloscopio {
        /**
         * @param app   o simulador (dá valorOsc, valorSonda, dt, S.formatar...)
         * @param caixa elemento onde o osciloscópio se desenha (o card da página ou o corpo de uma janela)
         * @param op    { principal, nome, num }
         */
        constructor(app, caixa, op) {
            this.app = app; this.caixa = caixa;
            this.principal = !!op.principal; this.nome = op.nome || 'Osciloscópio'; this.num = op.num || 1;
            this.tracos = []; this.tdiv = 'auto'; this.trig = 'livre'; this.nivel = ''; this.congelado = false;
            this.cont = 0; this.ppa = 5; this.n = 5;
            this.cursores = null; // { t: [f1, f2], y: [f1, f2], alvo: índice do traço para ΔV }
            this.montar();
        }
        get S() { return raiz.Spice || (typeof require !== 'undefined' ? require('./spice.js') : null); }
        // ------------------------------------------------------------------ montagem
        montar() {
            const opTd = '<option value="auto">automático</option>' + TDIVS.map((v) => `<option value="${v}">${this.S.formatar(v, 's')}/div</option>`).join('');
            this.caixa.innerHTML = `
                <div class="card-topo osc-topo">
                    <h2 class="osc-titulo">${this.principal ? '📈 ' : ''}${esc(this.nome)}</h2>
                    <span class="osc-controles">
                        <label class="sim-campo">Tempo <select data-o="tdiv" title="Tempo por divisão (10 divisões na tela)">${opTd}</select></label>
                        <label class="sim-campo">Disparo <select data-o="trig" title="Disparo pelo 1º traço"><option value="livre">livre</option><option value="subida">subida</option><option value="descida">descida</option></select></label>
                        <label class="sim-campo">Nível <input data-o="nivel" type="text" size="5" placeholder="auto" title="Nível do disparo (vazio = meio do sinal); aceita sufixo SPICE" spellcheck="false"></label>
                        <button type="button" class="btn btn-secondary btn-sm" data-o="congelar">❄ Congelar</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-o="apagar" title="Apaga as curvas e recomeça">⌫ Apagar</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-o="cursores" title="Retas de tempo (Δt) e de amplitude (ΔV); arraste na tela">⊹ Cursores</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-o="mat" title="Traço calculado com dois traços deste osciloscópio: A + B, A − B, A × B ou A ÷ B">∑ Sinal matemático</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-o="sonda" title="Sonda: mostra a tensão (ao GND) do ponto do circuito embaixo do mouse, como no Falstad">⌖ Sonda (mouse)</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-o="limpar" title="Tira todos os traços">Tirar todos</button>
                        ${this.principal ? '<button type="button" class="btn btn-secondary btn-sm" data-o="nova" title="Abre outro osciloscópio numa janela separada (o botão “No osciloscópio” manda para o último que você usou)">⊡ Nova janela</button>' : ''}
                    </span>
                </div>
                <div class="osc-mat" hidden></div>
                <div class="osc-tracos"></div>
                <div class="osc-tela${this.principal ? ' osc-tela-principal' : ''}"><canvas${this.principal ? ' id="osc"' : ''}></canvas></div>
                ${this.principal ? '<div class="osc-alca" role="separator" aria-orientation="horizontal" title="Arraste para mudar a altura da tela do osciloscópio"></div>' : ''}
                <div class="osc-leitura" hidden></div>`;
            const q = (s) => this.caixa.querySelector(s);
            this.cv = q('canvas'); this.box = q('.osc-tracos'); this.leitura = q('.osc-leitura'); this.boxMat = q('.osc-mat');
            if (this.principal) { q('[data-o="tdiv"]').id = 'osc-tdiv'; q('[data-o="trig"]').id = 'osc-trig'; q('[data-o="nivel"]').id = 'osc-nivel'; this.box.id = 'osc-traços'; }
            q('[data-o="tdiv"]').addEventListener('change', (ev) => { this.tdiv = ev.target.value; this.apagar(); this.app.guardar(); });
            q('[data-o="trig"]').addEventListener('change', (ev) => { this.trig = ev.target.value; this.app.guardar(); });
            q('[data-o="nivel"]').addEventListener('change', (ev) => { this.nivel = ev.target.value.trim(); this.app.guardar(); });
            this.caixa.addEventListener('click', (ev) => {
                const b = ev.target.closest('[data-o]');
                if (b && b.tagName === 'BUTTON') this.acao(b.dataset.o, b);
                const t = ev.target.closest('[data-tirar]');
                if (t) this.tirar(+t.dataset.tirar);
            });
            this.caixa.addEventListener('pointerdown', () => this.app.ativarOsc(this), true);
            // altura da tela: guardada por osciloscópio
            const tela = q('.osc-tela');
            try { const hh = localStorage.getItem('simfs-osc-h-' + this.num); if (hh && this.principal) tela.style.height = hh; } catch (e) { /* sem armazenamento */ }
            const alca = q('.osc-alca');
            if (alca) alca.addEventListener('pointerdown', (ev) => { // alça embaixo da tela: muda a altura (mouse ou dedo)
                ev.preventDefault(); alca.setPointerCapture(ev.pointerId);
                const y0 = ev.clientY, h0 = tela.getBoundingClientRect().height;
                const mov = (e) => { tela.style.height = Math.max(110, Math.min(innerHeight * 0.85, h0 + e.clientY - y0)) + 'px'; };
                const fim = () => { alca.removeEventListener('pointermove', mov); alca.removeEventListener('pointerup', fim); try { localStorage.setItem('simfs-osc-h-' + this.num, tela.style.height); } catch (e) { /* sem armazenamento */ } };
                alca.addEventListener('pointermove', mov); alca.addEventListener('pointerup', fim);
            });
            this.ligarCursores();
            this.listar();
        }
        acao(a, b) {
            switch (a) {
                case 'congelar': this.congelado = !this.congelado; b.textContent = this.congelado ? '▶ Continuar' : '❄ Congelar'; break;
                case 'apagar': this.apagar(); break;
                case 'limpar': this.tracos = []; this.cursores = null; this.listar(); this.app.guardar(); break;
                case 'cursores':
                    this.cursores = this.cursores ? null : { t: [0.3, 0.7], y: [0.3, 0.6], alvo: 0 };
                    b.classList.toggle('ativo', !!this.cursores); this.leitura.hidden = !this.cursores; break;
                case 'mat': this.boxMat.hidden = !this.boxMat.hidden; this.montarMat(); break;
                case 'sonda': if (this.tracos.some((o) => o.tipo === 'sonda')) this.tirar(this.tracos.findIndex((o) => o.tipo === 'sonda')); else this.adicionar({ tipo: 'sonda', el: 'sonda', g: 'V' }); break;
                case 'nova': this.app.novaJanelaOsc(); break;
                default: break;
            }
        }
        // ------------------------------------------------------------------ traços
        chave(o) { return o.tipo === 'mat' ? `(${o.a}${o.op}${o.b})` : o.tipo === 'sonda' ? 'sonda' : `${o.el}|${o.g}`; }
        rotulo(o) {
            if (o.tipo === 'sonda') return `Sonda${this.app.sondaNome ? ' ' + this.app.sondaNome : ''}`;
            if (o.tipo === 'mat') { const a = this.porChave(o.a), b = this.porChave(o.b); return `${a ? this.rotulo(a) : '?'} ${OP_TXT[o.op]} ${b ? this.rotulo(b) : '?'}`; }
            return `${o.el} ${o.g}`;
        }
        unidade(o) {
            if (!o) return '';
            if (o.tipo === 'mat') return unidadeOp(this.unidade(this.porChave(o.a)), o.op, this.unidade(this.porChave(o.b)));
            return unidadeG(o.g);
        }
        porChave(k) { return this.tracos.find((o) => this.chave(o) === k); }
        /** Põe um traço: { el, g } de componente, { tipo: 'sonda' } ou { tipo: 'mat', a, op, b } (a e b = chaves). */
        adicionar(t) {
            const k = this.chave(t);
            if (this.tracos.some((o) => this.chave(o) === k)) return false;
            if (this.tracos.length >= MAX_TRACOS) { const i = this.tracos.findIndex((o) => o.tipo !== 'mat' && !this.tracos.some((m) => m.tipo === 'mat' && (m.a === this.chave(o) || m.b === this.chave(o)))); this.tracos.splice(i < 0 ? 0 : i, 1); }
            const usadas = this.tracos.map((o) => o.cor), len = this.tracos.length ? this.tracos[0].dados.length : 0;
            const cor = t.tipo === 'sonda' ? COR_SONDA : (CORES.find((c) => !usadas.includes(c)) || CORES[0]);
            this.tracos.push(Object.assign({ cor, escala: 'auto', pos: 0 }, t, { dados: new Array(len).fill(NaN) }));
            this.listar(); this.app.guardar();
            return true;
        }
        tirar(i) {
            const o = this.tracos[i]; if (!o) return;
            const k = this.chave(o);
            this.tracos = this.tracos.filter((x, j) => j !== i && !(x.tipo === 'mat' && (x.a === k || x.b === k))); // os matemáticos que usavam este saem junto
            this.listar(); this.app.guardar();
        }
        tirarEls(ids) {
            const antes = this.tracos.length;
            const fora = new Set(this.tracos.filter((o) => !o.tipo && ids.has(o.el)).map((o) => this.chave(o)));
            this.tracos = this.tracos.filter((o) => !fora.has(this.chave(o)) && !(o.tipo === 'mat' && (fora.has(o.a) || fora.has(o.b))));
            if (this.tracos.length !== antes) this.listar();
        }
        montarMat() {
            const fontes = this.tracos.filter((o) => o.tipo !== 'mat');
            if (fontes.length < 1) { this.boxMat.innerHTML = '<p class="muted">Ponha antes pelo menos um traço neste osciloscópio (o mesmo traço pode ser A e B).</p>'; return; }
            const opc = fontes.map((o) => `<option value="${esc(this.chave(o))}">${esc(this.rotulo(o))}</option>`).join('');
            this.boxMat.innerHTML = `<span class="osc-mat-linha"><b>Sinal matemático:</b>
                <select data-m="a" aria-label="Traço A">${opc}</select>
                <select data-m="op" aria-label="Operação"><option value="+">+ soma</option><option value="-">− diferença</option><option value="*">× produto</option><option value="/">÷ divisão</option></select>
                <select data-m="b" aria-label="Traço B">${opc}</select>
                <button type="button" class="btn btn-primary btn-sm" data-m="por">Pôr</button>
                <button type="button" class="btn btn-secondary btn-sm" data-m="fechar">Fechar</button></span>`;
            if (fontes[1]) this.boxMat.querySelector('[data-m="b"]').value = this.chave(fontes[1]);
            this.boxMat.querySelector('[data-m="por"]').addEventListener('click', () => {
                const v = (k) => this.boxMat.querySelector(`[data-m="${k}"]`).value;
                if (!this.adicionar({ tipo: 'mat', a: v('a'), op: v('op'), b: v('b') })) this.app.aviso('Esse sinal matemático já está no osciloscópio.');
                this.boxMat.hidden = true;
            });
            this.boxMat.querySelector('[data-m="fechar"]').addEventListener('click', () => { this.boxMat.hidden = true; });
        }
        listar() {
            const box = this.box, S = this.S;
            if (!this.tracos.length) {
                box.innerHTML = `<p class="muted">Selecione um componente e clique em “No osciloscópio” (V, I ou P)${this.app.oscs && this.app.oscs.length > 1 ? ` — vai para o osciloscópio ativo (${esc(this.app.oscAtivo().nome)})` : ''}. Ou ligue a ⌖ Sonda e passe o mouse no circuito.</p>`;
                return;
            }
            const escalas = (u) => ['auto', ...ESCALAS].map((v) => `<option value="${v}">${v === 'auto' ? 'automática' : S.formatar(v, u) + '/div'}</option>`).join('');
            box.innerHTML = `<table class="osc-tabela"><thead><tr><th></th><th>Traço</th><th>Grandeza</th><th>Escala</th><th>Posição (div)</th><th>Medidas na tela</th><th></th></tr></thead><tbody>
                ${this.tracos.map((o, i) => `<tr data-traco="${i}">
                    <td><span class="osc-cor" style="background:${o.cor}"></span></td>
                    <td><b>${esc(this.rotulo(o))}</b></td>
                    <td>${o.tipo ? `<span class="muted">${o.tipo === 'sonda' ? 'Tensão (ao GND)' : 'calculado'}</span>` : `<select data-osc="g"><option value="V" ${o.g === 'V' ? 'selected' : ''}>Tensão</option><option value="I" ${o.g === 'I' ? 'selected' : ''}>Corrente</option><option value="P" ${o.g === 'P' ? 'selected' : ''}>Potência</option></select>`}</td>
                    <td><select data-osc="escala">${escalas(this.unidade(o))}</select></td>
                    <td><input type="number" data-osc="pos" value="${o.pos}" step="0.5" min="-4" max="4"></td>
                    <td class="osc-medidas" data-medidas="${i}">—</td>
                    <td><button type="button" class="link-botao" data-tirar="${i}" title="Tirar do osciloscópio">✕</button></td></tr>`).join('')}
                </tbody></table>`;
            box.querySelectorAll('tr[data-traco]').forEach((tr) => {
                const o = this.tracos[+tr.dataset.traco];
                tr.querySelector('[data-osc="escala"]').value = String(o.escala);
                tr.querySelectorAll('[data-osc]').forEach((inp) => inp.addEventListener('change', () => {
                    const k = inp.dataset.osc;
                    if (k === 'g') { // muda a grandeza: a chave muda; os matemáticos que usavam o traço acompanham
                        const velha = this.chave(o); o.g = inp.value; const nova = this.chave(o);
                        this.tracos.forEach((m) => { if (m.tipo === 'mat') { if (m.a === velha) m.a = nova; if (m.b === velha) m.b = nova; } });
                        o.dados = o.dados.map(() => NaN); o.escala = 'auto'; this.listar();
                    } else if (k === 'escala') o.escala = inp.value === 'auto' ? 'auto' : parseFloat(inp.value);
                    else o.pos = Math.max(-4, Math.min(4, parseFloat(inp.value) || 0));
                    this.app.guardar();
                }));
            });
        }
        // ------------------------------------------------------------------ amostragem
        /** Passos por amostra: com tempo/div fixo, sai da largura da tela (1 amostra por pixel). */
        passosPorAmostra() {
            if (this.tdiv === 'auto' || !this.tdiv) return this.n || 5;
            const w = Math.max(100, Math.floor((this.cv.parentElement.clientWidth) || 600));
            return Math.max(1, Math.floor(parseFloat(this.tdiv) * 10 / (w * this.app.dt)));
        }
        amostrasNaTela(w) {
            if (this.tdiv === 'auto' || !this.tdiv) return Math.max(2, Math.floor(w));
            return Math.max(2, Math.round(parseFloat(this.tdiv) * 10 / (this.ppa * this.app.dt)));
        }
        amostrar() {
            if (!this.tracos.length || this.congelado) return;
            if (++this.cont < this.ppa) return;
            this.cont = 0;
            const val = new Map();
            this.tracos.forEach((o) => { if (o.tipo !== 'mat') val.set(this.chave(o), o.tipo === 'sonda' ? this.app.valorSonda() : this.app.valorOsc(o)); });
            this.tracos.forEach((o) => {
                const x = o.tipo === 'mat' ? (val.has(o.a) && val.has(o.b) ? OPS[o.op](val.get(o.a), val.get(o.b)) : NaN) : val.get(this.chave(o));
                o.dados.push(x);
                if (o.dados.length > 20000) o.dados.splice(0, o.dados.length - 20000);
            });
        }
        apagar() { this.tracos.forEach((o) => { o.dados = []; }); this.cont = 0; }
        /** Índice inicial da janela: com disparo, a última borda que ainda deixa a tela cheia. */
        inicioJanela(d, n) {
            const ini = Math.max(0, d.length - n);
            if (this.trig === 'livre' || !this.tracos.length) return ini;
            const fin = d.filter(isFinite);
            if (fin.length < 4) return ini;
            const S = this.S, nivel = this.nivel === '' || this.nivel === undefined || isNaN(S.valor(this.nivel)) ? (Math.max(...fin) + Math.min(...fin)) / 2 : S.valor(this.nivel);
            const sobe = this.trig === 'subida';
            for (let i = d.length - n; i > Math.max(1, d.length - 3 * n); i--) if (sobe ? (d[i - 1] < nivel && d[i] >= nivel) : (d[i - 1] > nivel && d[i] <= nivel)) return i;
            return ini;
        }
        // ------------------------------------------------------------------ cursores
        ligarCursores() {
            const cv = this.cv;
            const perto = (ev) => {
                if (!this.cursores) return null;
                const r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height, c = this.cursores;
                const tol = 9 / Math.max(r.width, 1), toly = 9 / Math.max(r.height, 1);
                let m = null;
                c.t.forEach((v, i) => { const d = Math.abs(v - x); if (d < tol && (!m || d < m.d)) m = { k: 't', i, d }; });
                c.y.forEach((v, i) => { const d = Math.abs(v - y) * (r.height / r.width); if (Math.abs(v - y) < toly && (!m || d < m.d)) m = { k: 'y', i, d }; });
                return m;
            };
            cv.addEventListener('pointerdown', (ev) => {
                const m = perto(ev); if (!m) return;
                ev.preventDefault(); cv.setPointerCapture(ev.pointerId); this.arrCursor = m;
            });
            cv.addEventListener('pointermove', (ev) => {
                const r = cv.getBoundingClientRect();
                if (this.arrCursor) {
                    const a = this.arrCursor, v = a.k === 't' ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
                    this.cursores[a.k][a.i] = Math.max(0, Math.min(1, v));
                    if (this.congelado) this.desenhar();
                    return;
                }
                const m = perto(ev); cv.style.cursor = m ? (m.k === 't' ? 'ew-resize' : 'ns-resize') : '';
            });
            const solta = () => { this.arrCursor = null; };
            cv.addEventListener('pointerup', solta); cv.addEventListener('pointercancel', solta);
            cv.style.touchAction = 'pan-y';
        }
        leituraCursores(janela, w, h) {
            const c = this.cursores, S = this.S; if (!c || !this.leitura) return;
            const { n, tracos } = janela, tA = this.ppa * this.app.dt;
            const t1 = c.t[0] * n * tA, t2 = c.t[1] * n * tA, dt = Math.abs(t2 - t1);
            const valEm = (d, f) => { const i = Math.max(0, Math.min(d.length - 1, Math.round(f * (n - 1)))); return d[i]; };
            const alvo = this.tracos[c.alvo] ? c.alvo : 0, oa = this.tracos[alvo];
            let html = `<span><b>Δt</b> = ${S.formatar(dt, 's')}${dt > 0 ? ` · 1/Δt = ${S.formatar(1 / dt, 'Hz')}` : ''}</span>`;
            tracos.forEach(({ o, d }) => {
                const u = this.unidade(o), a = valEm(d, c.t[0]), b = valEm(d, c.t[1]);
                html += `<span><i class="osc-cor" style="background:${o.cor}"></i>${esc(this.rotulo(o))}: t1 ${S.formatar(a, u)} · t2 ${S.formatar(b, u)} · Δ ${S.formatar(b - a, u)}</span>`;
            });
            if (oa && oa._div) {
                const v = (f) => ((h / 2 - f * h) / (h / DY) - oa.pos) * oa._div, u = this.unidade(oa), y1 = v(c.y[0]), y2 = v(c.y[1]);
                html += `<span><b>Amplitude</b> em <select data-cur="alvo" aria-label="Traço das retas de amplitude">${this.tracos.map((o, i) => `<option value="${i}" ${i === alvo ? 'selected' : ''}>${esc(this.rotulo(o))}</option>`).join('')}</select>: y1 ${S.formatar(y1, u)} · y2 ${S.formatar(y2, u)} · <b>ΔV</b> = ${S.formatar(Math.abs(y2 - y1), u)}</span>`;
            }
            if (this.leitura.dataset.html !== html && !this.leitura.contains(document.activeElement)) {
                this.leitura.dataset.html = html; this.leitura.innerHTML = html;
                const sel = this.leitura.querySelector('[data-cur="alvo"]');
                if (sel) sel.addEventListener('change', () => { this.cursores.alvo = +sel.value; });
            }
            void w;
        }
        // ------------------------------------------------------------------ desenho
        desenhar() {
            const cv = this.cv, wrap = cv.parentElement, S = this.S;
            const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1, w = wrap.clientWidth, h = wrap.clientHeight;
            if (!w || !h) return;
            if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
            this.ppa = this.passosPorAmostra();
            const g = cv.getContext('2d');
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.fillStyle = '#0d2b2c'; g.fillRect(0, 0, w, h);
            g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1;
            for (let i = 1; i < DX; i++) { g.beginPath(); g.moveTo(i * w / DX, 0); g.lineTo(i * w / DX, h); g.stroke(); }
            for (let i = 1; i < DY; i++) { g.beginPath(); g.moveTo(0, i * h / DY); g.lineTo(w, i * h / DY); g.stroke(); }
            g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
            const n = this.amostrasNaTela(w);
            const ref = this.tracos[0] ? this.tracos[0].dados : [];
            const ini = this.inicioJanela(ref, n);
            g.font = '11px Segoe UI, Roboto, Arial'; g.textBaseline = 'top';
            const agora = typeof performance !== 'undefined' ? performance.now() : 0, mede = (this._medT || 0) < agora - 300;
            const janela = { n, tracos: [] };
            this.tracos.forEach((o, k) => {
                const d = o.dados.slice(ini, ini + n);
                janela.tracos.push({ o, d });
                const fin = d.filter(isFinite);
                if (!fin.length) { o._div = o.escala === 'auto' ? null : o.escala; return; }
                let lim = 0; fin.forEach((x) => { if (Math.abs(x) > lim) lim = Math.abs(x); });
                const div = o.escala === 'auto' ? escalaAuto(lim) : o.escala;
                o._div = div;
                const y = (x) => h / 2 - (x / div + o.pos) * (h / DY);
                g.strokeStyle = o.cor; g.lineWidth = o.tipo === 'mat' ? 1.3 : 1.6; g.setLineDash(o.tipo === 'mat' ? [5, 3] : o.tipo === 'sonda' ? [2, 2] : []);
                g.beginPath();
                let caneta = false;
                d.forEach((x, i) => { if (!isFinite(x)) { caneta = false; return; } const px = i * w / n, py = y(x); if (caneta) g.lineTo(px, py); else g.moveTo(px, py); caneta = true; });
                g.stroke(); g.setLineDash([]);
                g.fillStyle = o.cor; g.beginPath(); g.moveTo(0, y(0) - 4); g.lineTo(6, y(0)); g.lineTo(0, y(0) + 4); g.fill(); // zero do traço
                const u = this.unidade(o);
                g.fillText(`${this.rotulo(o)}: ${S.formatar(d[d.length - 1], u)}   ${S.formatar(div, u)}/div${o.escala === 'auto' ? ' (auto)' : ''}`, 10, 4 + k * 14);
                const cel = this.box.querySelector(`[data-medidas="${k}"]`), m = mede && cel ? medidas(d, this.ppa * this.app.dt) : null;
                if (m) cel.textContent = `pp ${S.formatar(m.pp, u)} · méd ${S.formatar(m.media, u)} · RMS ${S.formatar(m.rms, u)}${isFinite(m.freq) ? ' · ' + S.formatar(m.freq, 'Hz') : ''}`;
            });
            if (mede) this._medT = agora;
            if (this.cursores) { // retas: tempo (amarelas, verticais) e amplitude (azuis, horizontais)
                const c = this.cursores;
                g.lineWidth = 1; g.setLineDash([6, 4]);
                c.t.forEach((f, i) => { g.strokeStyle = '#ffe082'; g.beginPath(); g.moveTo(f * w, 0); g.lineTo(f * w, h); g.stroke(); g.fillStyle = '#ffe082'; g.fillText('t' + (i + 1), f * w + 3, h - 28); });
                c.y.forEach((f, i) => { g.strokeStyle = '#80d8ff'; g.beginPath(); g.moveTo(0, f * h); g.lineTo(w, f * h); g.stroke(); g.fillStyle = '#80d8ff'; g.fillText('y' + (i + 1), w - 22, f * h + 2); });
                g.setLineDash([]);
                if (mede || this.arrCursor || this.congelado) this.leituraCursores(janela, w, h);
            }
            g.fillStyle = 'rgba(255,255,255,.6)'; g.textBaseline = 'bottom'; g.textAlign = 'right';
            const tdiv = n * this.ppa * this.app.dt / DX;
            g.fillText(`${S.formatar(tdiv, 's')}/div${this.tdiv === 'auto' ? ' (auto)' : ''}${this.trig !== 'livre' ? ' · disparo ' + this.trig : ''}${this.congelado ? ' · CONGELADO' : ''}`, w - 6, h - 4);
            g.textAlign = 'left';
        }
        // ------------------------------------------------------------------ arquivo
        dados() {
            return {
                tracos: this.tracos.map((o) => (o.tipo === 'mat' ? { tipo: 'mat', a: o.a, op: o.op, b: o.b, escala: o.escala, pos: o.pos } : o.tipo === 'sonda' ? { tipo: 'sonda', escala: o.escala, pos: o.pos } : { el: o.el, g: o.g, escala: o.escala, pos: o.pos })),
                tdiv: this.tdiv, trig: this.trig, nivel: this.nivel,
            };
        }
        aplicarControles() {
            const q = (s) => this.caixa.querySelector(s);
            q('[data-o="tdiv"]').value = this.tdiv; q('[data-o="trig"]').value = this.trig; q('[data-o="nivel"]').value = this.nivel;
        }
    }
    const API = { Osciloscopio, escalaAuto, medidas, unidadeOp, CORES, OPS };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    else raiz.Osciloscopios = API;
})(typeof window !== 'undefined' ? window : globalThis);
