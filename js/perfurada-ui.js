/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Janela "Placa perfurada": mostra a placa de 10 × 10 cm montada a partir do esquema, deixa arrastar e girar as peças
 * (as ligações são refeitas a cada mudança), e imprime/baixa a face dos componentes (top) e a face da solda em escala 1:1.
 */

'use strict';

(function () {
    const $ = (s, r = document) => r.querySelector(s);
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const PF = window.Perfurada;

    const UI = {
        app: null, placa: null, sel: null, fs: 1.25, lado: 'componentes', ligacoes: true, op: { tamanho: '10x10', tipo: 'ilhas' }, zoom: 1, janela: false,
        montar(app) {
            this.app = app;
            const d = document.createElement('dialog');
            d.id = 'dlg-perfurada'; d.className = 'dlg-analises';
            d.innerHTML = `
                <div class="fw-topo"><h2>🟫 Placa perfurada (furos de 2,54 mm)</h2>
                    <span class="pf-topo-botoes">
                        <button type="button" class="btn btn-primary btn-sm" data-pf="fechar" title="Volta para o esquemático (tecla 1; a tecla 2 abre a placa de novo)">◂ Esquemático (1)</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-pf="atalhos" title="Lista de teclas de atalho (?)">⌨ Atalhos</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-pf="tela-cheia" title="Tela cheia (F11 do navegador também serve)">⛶ Tela cheia</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-pf="nova-aba" title="Abre a placa sozinha em outra aba; as mudanças valem nas duas">↗ Abrir em nova aba</button>
                        <button type="button" class="link-botao" data-pf="fechar" aria-label="Fechar">✕</button>
                    </span></div>
                <div class="pf-grade">
                    <div class="pf-coluna">
                        <div class="pf-zoom" aria-label="Zoom da placa">
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="zoom-mais" title="Aproximar (+ ou Ctrl+roda)">+</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="zoom-menos" title="Afastar (−)">−</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="zoom-janela" title="Zoom por janela: arraste um retângulo (Shift+Z)">🔍▭</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="zoom-total" title="Placa inteira (f)">⤢</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="desfazer" title="Desfazer (Ctrl+Z)">↶</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="refazer" title="Refazer (Ctrl+Y)">↷</button>
                            <span class="muted" id="pf-zoom-txt">100 %</span>
                        </div>
                        <div class="pf-modo-selo" aria-live="polite">Ferramenta: <b id="pf-modo-txt">↖ Mover</b></div>
                        <div class="pf-alerta" id="pf-alerta" hidden></div>
                        <div class="pf-trecho" id="pf-trecho" hidden></div>
                        <div class="pf-tela" id="pf-tela"></div>
                        <section class="pf-bandeja" id="pf-bandeja" aria-label="Peças fora da placa"></section>
                    </div>
                    <div class="pf-lado">
                        <div class="pf-escolhas">
                            <label class="campo"><span>Tamanho</span><select id="pf-tamanho">${Object.values(PF.TAMANHOS).map((t) => `<option value="${t.id}">${esc(t.nome)} — ${t.N} × ${t.M} furos</option>`).join('')}<option value="pers">Personalizada (furos X × Y)…</option></select></label>
                            <div class="pf-pers" id="pf-pers" hidden>
                                <label class="campo"><span>Medida X (cm)</span><input type="text" id="pf-pers-w" inputmode="decimal" placeholder="ex.: 10"></label>
                                <label class="campo"><span>Medida Y (cm)</span><input type="text" id="pf-pers-h" inputmode="decimal" placeholder="ex.: 5"></label>
                                <label class="campo"><span>Furos X</span><input type="number" id="pf-pers-n" min="4" max="200"></label>
                                <label class="campo"><span>Furos Y</span><input type="number" id="pf-pers-m" min="4" max="200"></label>
                                <small class="dica-campo">Digite a medida da sua placa: os furos são estimados (passo 2,54 mm); conte os furos da placa e corrija se for diferente.</small>
                            </div>
                            <label class="campo"><span>Tipo</span><select id="pf-tipo"><option value="ilhas">ilhada (furos soltos, fios por baixo)</option><option value="tiras">stripboard (tiras de cobre)</option></select></label>
                        </div>
                        <div class="prop-botoes">
                            <button type="button" class="btn btn-primary btn-sm" data-pf="auto" title="Recoloca todas as peças">⟳ Posicionar de novo</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="face" title="Passa a peça selecionada para a face de baixo (lado da solda) e de volta; na face de baixo ela fica azul (F)">⇅ Face (F)</button><button type="button" class="btn btn-secondary btn-sm" data-pf="girar" title="Gira a peça selecionada (tecla R)">⟲ Girar (R)</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="livre" title="Tira as trilhas automáticas: as ligações que faltam aparecem em linhas amarelas e você desenha clicando de pino em pino (J troca entre trilha por baixo e fio por cima)">✎ Roteamento livre: não</button>
                            <span class="pf-modos" role="group" aria-label="Ferramenta da placa">
                                <button type="button" class="btn btn-secondary btn-sm pf-modo" data-pf="modo-mover" title="Selecionar e mover peças e trechos (S, M ou V; Esc volta para cá)">↖ Selecionar</button>
                                <button type="button" class="btn btn-secondary btn-sm pf-modo" data-pf="modo-trilha" title="Desenhar trilha (T): clique no pino, clique fixa ponto, duplo clique/botão direito para, roda ou J troca de face">✏ Trilha</button>
                                <button type="button" class="btn btn-secondary btn-sm pf-modo" data-pf="modo-cortar" title="Cortar (Backspace ou C): clique num trecho de trilha para apagá-lo">✂ Cortar</button>
                            </span>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="livre-limpar" title="Apaga as trilhas desenhadas no roteamento livre" hidden>🗑 Apagar trilhas desenhadas</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="podar" title="Corta as pontas de trilha que não chegam a nenhum pino, trilha ou barramento da mesma ligação (apêndices)" hidden>✂ Tirar pontas soltas</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="trilhas-auto" title="Desfaz as trilhas que você arrastou e refaz todas automaticamente">↺ Trilhas automáticas</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="nomes-auto" title="Volta os nomes arrastados para a posição automática">↺ Nomes automáticos</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="lado">↔ Ver lado da solda</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="ligacoes">Ligações: sim</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="chanfro" title="Nas trilhas automáticas, as curvas de 90° viram 45° quando o furo do canto e o do lado oposto estão livres">Cantos a 45°: sim</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="desacoplar" title="Par 10 µF eletrolítico + 10 nF cerâmico em cada alimentação, regulador, CI e microcontrolador">Desacoplamento: sim</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="valores" title="Os valores ficam na legenda; ligue para escrever também na placa">Valores na placa: não (na legenda)</button>
                        </div>
                        <div class="prop-botoes">
                            <button type="button" class="btn btn-primary btn-sm" data-pf="imprimir">🖨 Imprimir (1:1)</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="folhas" title="Folhas de projeto em PDF A4 com todas as camadas e listas da placa">📄 Folhas de projeto (PDF)</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="svg-top">⤓ SVG componentes</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="svg-solda">⤓ SVG solda</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="gerber" title="Cobre, serigrafia, contorno e furação (.zip) para fresar ou mandar fabricar">⤓ Gerber (.zip)</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="kicad" title="Projeto do KiCad: esta placa (.kicad_pcb) e o esquemático (.kicad_sch)">⎘ KiCad (.zip)</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="gabarito" title="Imprima em 1:1 e encaixe a sua placa para descobrir a distância entre as fileiras">📏 Gabarito dos módulos</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="csv" title="Lista de materiais agrupada, abre no Excel/LibreOffice">⤓ Materiais (CSV)</button>
                        </div>
                        <div id="pf-fileiras"></div>
                        <p class="muted">Arraste as peças na placa; as ligações (fios pelos furos) são refeitas sozinhas. Furo vermelho = pino sem ligação no esquema. O nome fica dentro da peça (com +/− e o sinal de cada borne) e o valor, a potência e a tensão ficam na legenda abaixo, para dar para pôr peças lado a lado. As trilhas automáticas embaixo (solda) deixam um furo de folga da trilha de outra ligação (as feitas à mão podem correr em paralelo); quando não há caminho com folga, a ligação vira <b style="color:#e65100">fio por cima</b> (laranja, lado dos componentes). Trilha pode passar por baixo de uma peça (no lado da solda): o corpo dela fica meio transparente para a trilha aparecer. Tracejado vermelho = jumper reto.
                            As fontes contínuas vão no borne do canto e alimentam as faixas de cobre (barramentos); a linha cheia do furo até a faixa é um fio curto.
                            ESP32, NodeMCU e Blue Pill: escolha a distância entre as fileiras abaixo ou dê duplo clique no módulo.</p>
                        <ul class="pf-avisos" id="pf-avisos"></ul>
                        <h3>Lista de materiais dimensionada</h3>
                        <div class="pf-fs"><label>Fator de segurança: <input type="number" id="pf-fs" min="25" max="300" step="5" value="25"> % acima do calculado</label>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="atualizar-lista" title="Atualiza com as medidas da simulação até agora">↻ Atualizar medidas</button></div>
                        <div id="pf-bom"></div>
                    </div>
                </div>`;
            document.body.appendChild(d);
            d.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pf]'); if (b) this.acao(b.dataset.pf, b); });
            d.addEventListener('keydown', (ev) => {
                this.engolirEsc = false; // vale só para o Esc desta tecla
                if (ev.key === 'Escape') ev.preventDefault(); // Esc nunca fecha a placa (o Chrome fecha o <dialog> no 2º Esc mesmo cancelando o "cancel")
                if (ev.target.closest('input,textarea,select')) return;
                const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
                if (ctrl && (k === 'z' || k === 'Z' || k === 'y')) { ev.preventDefault(); this.app.acao(k === 'y' || ev.shiftKey ? 'refazer' : 'desfazer'); return; }
                if (k === '1' && !ctrl && !ev.altKey && !this.desenho) { ev.preventDefault(); this.acao('fechar'); return; } // 1 = esquemático, 2 = placa
                if (k === '?' || (k === 'F1')) { ev.preventDefault(); if (window.Atalhos) window.Atalhos.abrir('placa'); return; }
                if (!this.desenho && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { // ferramentas: S/M/V selecionar e mover, T trilha, C cortar
                    const m = { s: 'mover', S: 'mover', m: 'mover', M: 'mover', v: 'mover', V: 'mover', t: 'trilha', T: 'trilha', c: 'cortar', C: 'cortar' }[k];
                    if (m) { ev.preventDefault(); this.mudarModo(m); return; }
                }
                if (!this.desenho && this.trechoSel && (k === 'Delete' || k === 'Backspace')) { ev.preventDefault(); this.acaoTrecho('trecho'); return; }
                if (!this.desenho && this.temGrupo() && k === 'Escape') { ev.preventDefault(); this.engolirEsc = true; this.limparGrupo(); this.desenhar(); return; }
                if (!this.desenho && this.trechoSel && k === 'Escape') { ev.preventDefault(); this.engolirEsc = true; this.trechoSel = null; this.desenhar(); return; }
                // Backspace sem nada selecionado: tesoura (✂ Cortar)
                if (!this.desenho && k === 'Backspace' && this.livre) { ev.preventDefault(); this.mudarModo('cortar'); return; }
                // Esc fora do desenho: volta para selecionar/mover (só fecha a janela se já estiver em selecionar)
                if (!this.desenho && k === 'Escape' && this.livre && this.modo && this.modo !== 'mover') { ev.preventDefault(); this.engolirEsc = true; this.mudarModo('mover'); return; }
                if (this.desenho) { // desenhando trilha: Esc para (fica o que já foi fixado) e volta para selecionar; Backspace volta um ponto; Enter termina
                    if (k === 'Escape') { ev.preventDefault(); this.engolirEsc = true; this.terminarDesenho(); this.mudarModo('mover'); return; }
                    if (k === 'Backspace') {
                        ev.preventDefault();
                        const d = this.desenho;
                        if (d.pontos.length > 1) d.pontos.pop();
                        else if (d.feitos && d.feitos.length) { const f = d.feitos.pop(); d.pontos = f.pontos.slice(0, -1).length ? f.pontos.slice() : [f.pontos[0]]; d.cima = f.camada === 'top'; } // desfaz a troca de camada
                        else this.desenho = null;
                        if (this.desenho) this.previaDesenho = { pontos: d.pontos.slice(), ok: true, cima: d.cima, feitos: d.feitos };
                        this.desenhar(); return;
                    }
                    if (k === 'Enter') { ev.preventDefault(); this.terminarDesenho(); return; }
                    if (k === 'j' || k === 'J') { ev.preventDefault(); this.trocarCamada(); return; }
                }
                if ((k === 'r' || k === 'R') && this.sel) { ev.preventDefault(); this.girar(); return; }
                if ((k === 'f' || k === 'F') && this.sel && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); this.virarFace(); return; }
                if (k === '+' || k === '=') this.mudarZoom(this.zoom * 1.25);
                else if (k === '-') this.mudarZoom(this.zoom / 1.25);
                else if (k === 'f' || k === '0') this.mudarZoom(1);
                else if (k === 'Z' && ev.shiftKey) this.acao('zoom-janela');
                else if (k === 'Escape' && this.janela) { ev.preventDefault(); this.janela = false; this.marcarJanela(); }
            });
            // Esc nunca fecha a placa (apertar Esc várias vezes deixava a pessoa de volta no esquema sem querer):
            // para voltar ao esquemático, o botão "Esquemático" no topo ou a tecla 1
            d.addEventListener('cancel', (ev) => { ev.preventDefault(); this.engolirEsc = false; });
            const tela = $('#pf-tela');
            d.addEventListener('change', (ev) => {
                const c = ev.target.dataset && ev.target.dataset.pfBorne; if (c) this.trocarBorne(c, ev.target.value);
                if (ev.target.dataset && ev.target.dataset.pfEnc) this.trocarEnc(ev.target.value);
            });
            tela.addEventListener('pointerdown', (ev) => this.baixo(ev));
            tela.addEventListener('wheel', (ev) => {
                if (this.desenho && !ev.ctrlKey && !ev.metaKey) { // desenhando: a roda do mouse troca de face (como o J)
                    ev.preventDefault();
                    const agora = performance.now();
                    if (!this.ultRoda || agora - this.ultRoda > 300) { this.ultRoda = agora; this.trocarCamada(); }
                    return;
                }
                if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); this.mudarZoom(this.zoom * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), ev); }, { passive: false });
            try { Object.assign(this.op, JSON.parse(localStorage.getItem('sim-perfurada') || '{}')); } catch (e) { /* sem armazenamento */ }
            $('#pf-tamanho').value = this.op.tamanho; $('#pf-tipo').value = this.op.tipo;
            // placa personalizada: medida em cm → furos estimados (editáveis)
            this.op.pers = Object.assign({ N: 38, M: 19, w: 100, h: 50 }, this.op.pers || {});
            const pers = () => {
                $('#pf-pers').hidden = this.op.tamanho !== 'pers';
                $('#pf-pers-w').value = String(this.op.pers.w / 10).replace('.', ','); $('#pf-pers-h').value = String(this.op.pers.h / 10).replace('.', ',');
                $('#pf-pers-n').value = this.op.pers.N; $('#pf-pers-m').value = this.op.pers.M;
            };
            pers();
            const guardarOp = () => { try { localStorage.setItem('sim-perfurada', JSON.stringify(this.op)); } catch (e) { /* sem armazenamento */ } };
            [['w', 'N'], ['h', 'M']].forEach(([k, f]) => $('#pf-pers-' + k).addEventListener('change', (ev) => {
                const cm = parseFloat(String(ev.target.value).replace(',', '.'));
                if (!(cm > 0)) { pers(); return; }
                this.op.pers[k] = cm * 10; this.op.pers[f] = PF.furosNaMedida(cm * 10);
                pers(); guardarOp(); this.refazer(true);
            }));
            ['n', 'm'].forEach((k) => $('#pf-pers-' + k).addEventListener('change', (ev) => {
                const n = Math.max(4, Math.min(200, parseInt(ev.target.value, 10) || 0));
                if (!n) { pers(); return; }
                this.op.pers[k.toUpperCase()] = n;
                // a medida tem que caber os furos
                const dim = k === 'n' ? 'w' : 'h'; if (this.op.pers[dim] < (n - 1) * PF.PASSO + 2) this.op.pers[dim] = Math.round(((n - 1) * PF.PASSO + 6) * 10) / 10;
                pers(); guardarOp(); this.refazer(true);
            }));
            this.mostrarPers = pers;
            // fator de segurança da lista de materiais: no mínimo 25 % acima do calculado
            $('#pf-fs').addEventListener('change', (ev) => { const v = Math.max(25, parseFloat(String(ev.target.value).replace(',', '.')) || 25); ev.target.value = v; this.fs = 1 + v / 100; this.desenhar(); });
            ['tamanho', 'tipo'].forEach((k) => $('#pf-' + k).addEventListener('change', (ev) => {
                this.op[k] = ev.target.value;
                try { localStorage.setItem('sim-perfurada', JSON.stringify(this.op)); } catch (e) { /* sem armazenamento */ }
                if (this.mostrarPers) this.mostrarPers();
                this.refazer(true);
            }));
            tela.addEventListener('contextmenu', (ev) => {
                if (!this.livre) return;
                ev.preventDefault();
                if (this.desenho) { this.terminarDesenho(); return; } // botão direito: para (fica o que já foi fixado)
                const tr = this.trDe(ev);
                if (tr) this.apagarTrecho(+tr.dataset.tr, +tr.dataset.seg); // só aquele pedaço
            });
            const reajustar = () => { if (d.open && this.placa) this.desenhar(); };
            window.addEventListener('resize', reajustar);
            document.addEventListener('fullscreenchange', () => { const b = d.querySelector('[data-pf="tela-cheia"]'); if (b) b.textContent = document.fullscreenElement ? '⛶ Sair da tela cheia' : '⛶ Tela cheia'; setTimeout(reajustar, 50); });
            tela.addEventListener('pointermove', (ev) => this.mover(ev));
            tela.addEventListener('pointerup', (ev) => this.cima(ev));
            // duplo clique num módulo de largura variável: passa para a próxima distância entre fileiras
            tela.addEventListener('dblclick', (ev) => {
                if (this.desenho) { ev.preventDefault(); this.terminarDesenho(); return; } // duplo clique: para a trilha ali mesmo
                const g = ev.target.closest('[data-ref]'); const pc = g && this.placa.pecas.find((p) => p.ref === g.dataset.ref); if (pc && pc.peg.larguras) this.proximaFileira(pc); });
        },
        /** Posição de uma peça arrastada/girada: no próprio componente ou, se for capacitor de desacoplamento, no dono. */
        guardarPos(pc, pos) {
            // a face (de cima/de baixo) acompanha a peça quando ela é movida ou girada
            const face = pos.face !== undefined ? pos.face : pc.face;
            pos = Object.assign({}, pos); if (face === 'baixo') pos.face = 'baixo'; else delete pos.face;
            if (pc.extra) { const d = pc.extra.dono; d.perfDesac = Object.assign({}, d.perfDesac, { [pc.extra.chave]: pos }); }
            else pc.el.perf = pos;
        },
        abrir() {
            this.app.jogo('placa');
            this.sel = null;
            $('#dlg-perfurada').showModal();
            this.refazer();
        },
        refazer(auto) {
            const els = this.app.plano(); // subcircuitos abertos: as peças de dentro também vão para a placa
            // peça de subcircuito: "perf" é um acessor que grava no componente de dentro; apagar o acessor faria as posições
            // novas ficarem só na cópia (e se perderem). Então só limpa o valor.
            const limpar = (k) => els.forEach((e) => { const d = Object.getOwnPropertyDescriptor(e, k); if (d && d.set) e[k] = undefined; else delete e[k]; });
            if (auto) limpar('perf');
            if (auto) this.app.perfTrilhas = null;
            if (auto) limpar('perfDesac');
            if (auto) this.app.perfLivres = null;
            this.livre = !!this.app.perfLivre;
            // trilhas guardadas com apêndices (de versões antigas ou de arrastes): limpa antes de montar
            ['perfLivres', 'perfTrilhas'].forEach((ch) => {
                const m = this.app[ch]; if (!m) return;
                let mudou = false; const n = {};
                Object.entries(m).forEach(([r, ls]) => {
                    n[r] = (Array.isArray(ls) ? ls : []).map((l) => { if (!Array.isArray(l)) return l; const c = PF.limparTrajeto(l, this.manterDe(r, l, ls)); if (JSON.stringify(c) !== JSON.stringify(l)) mudou = true; return c; }).filter((l) => !Array.isArray(l) || l.length >= 2);
                    if (n[r].length !== ls.length) mudou = true;
                });
                if (mudou) this.app[ch] = n;
            });
            if (!this.livre) this.modo = 'mover'; else if (!this.modo) this.modo = 'trilha';
            this.placa = PF.montar(els, this.app.lib, { auto, chanfro: this.chanfro !== false, esforcos: this.app.esforcos, fs: this.fs, tamanho: this.op.tamanho, pers: this.op.pers, tipo: this.op.tipo, livre: this.livre, manuais: (this.livre ? this.app.perfLivres : this.app.perfTrilhas) || {}, desacoplar: this.desacoplar !== false });
            const bl = document.querySelector('[data-pf="livre"]'); if (bl) { bl.textContent = '✎ Roteamento livre: ' + (this.livre ? 'sim' : 'não'); bl.classList.toggle('ativo', this.livre); }
            const bx = document.querySelector('[data-pf="livre-limpar"]'); if (bx) bx.hidden = !this.livre;
            // trilhas arrastadas no modo automático: ponta solta nunca é de propósito, sai sozinha
            if (!this.livre && this.app.perfTrilhas && !this._podando) { this._podando = true; try { if (this.podar(true)) { this._podando = false; return; } } finally { this._podando = false; } }
            const bpd = document.querySelector('[data-pf="podar"]'); if (bpd) bpd.hidden = !this.livre || !this.pontasSoltas().length;
            // guarda as posições no circuito (vão junto no .json); borne no canto guarda o canto
            // capacitores de desacoplamento: a posição fica no componente dono (eles não existem no esquema)
            const fc = (pc) => (pc.face === 'baixo' ? { face: 'baixo' } : {});
            this.placa.pecas.forEach((pc) => { if (pc.extra && pc.x !== null) { const d = pc.extra.dono; d.perfDesac = Object.assign({}, d.perfDesac, { [pc.extra.chave]: Object.assign({ x: pc.x, y: pc.y, rot: pc.rot }, fc(pc)) }); } });
            this.placa.pecas.forEach((pc) => { if (!pc.extra && pc.x !== null && !pc.fora) pc.el.perf = pc.canto ? { canto: pc.canto } : Object.assign({ x: pc.x, y: pc.y, rot: pc.rot }, pc.el.perf && pc.el.perf.semCanto ? { semCanto: true } : {}, fc(pc)); });
            this.app.guardar();
            this.desenhar();
        },
        /** Barra do trecho selecionado: cortar só ali, apagar o trecho reto ou a trilha inteira. */
        desenharTrecho() {
            const b = $('#pf-trecho'); if (!b) return;
            const s = this.trechoSel, t = s && this.placa.trilhas[s.tr];
            if (!t) { b.hidden = true; b.innerHTML = ''; if (s) this.trechoSel = null; return; }
            const cima = t.camada === 'top';
            b.innerHTML = `<span>${cima ? 'Fio por cima' : 'Trilha'} da rede <b>${esc(t.rede)}</b>${t.manual && this.livre ? '' : ' (automática)'}</span>`
                + (cima ? '' : '<button type="button" class="btn btn-primary btn-sm" data-pf="trecho-cortar" title="Tira só o pedaço entre os dois furos tocados">✂ Cortar aqui</button>')
                + (cima ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-pf="trecho-apagar" title="Apaga o trecho reto (entre duas curvas) — tecla Delete">Apagar trecho reto</button>')
                + '<button type="button" class="btn btn-secondary btn-sm" data-pf="trecho-trilha">Apagar ' + (cima ? 'o fio' : 'a trilha inteira') + '</button>'
                + '<button type="button" class="btn btn-secondary btn-sm" data-pf="trecho-fechar" title="Desmarcar (Esc)">✕</button>';
            b.hidden = false;
        },
        desenhar() {
            const pl = this.placa;
            // placa + camada por cima (linhas amarelas e trilha em desenho), que não inverte as cores no modo escuro
            const op = { lado: this.lado, ligacoes: this.ligacoes, valores: this.valores, selecionada: this.sel, titulo: 'Simulador de Circuitos', interativo: true, previa: this.previa, desenho: this.desenho && this.previaDesenho, trechoSel: this.trechoSel,
                selecionadas: this.grupo && this.grupo.size ? this.grupo : null, trilhasSel: this.temGrupo() ? this.indicesGrupoTr() : null,
                banda: this.arrBanda || null,
                redeDestaque: (this.desenho && this.desenho.rede) || (this.trechoSel && this.trechoSel.rede) || this.redeTocada || null };
            const tl = $('#pf-tela'), rol = [tl.scrollLeft, tl.scrollTop];
            $('#pf-tela').innerHTML = `<div class="pf-quadro" style="width:${this.larguraTela().toFixed(0)}px">` + PF.svg(pl, Object.assign({ semSobreposicao: true }, op))
                .replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'class="pf-principal" style="display:block;width:100%;height:auto"') + PF.sobreposicao(pl, op) + '</div>';
            tl.scrollLeft = rol[0]; tl.scrollTop = rol[1]; // redesenhar não mexe na vista (zoom e rolagem)
            this.marcarModo();
            if (this.retJanela) $('#pf-tela').insertAdjacentHTML('beforeend', `<div class="pf-ret" style="left:${this.retJanela.x}px;top:${this.retJanela.y}px;width:${this.retJanela.w}px;height:${this.retJanela.h}px"></div>`);
            $('#pf-zoom-txt').textContent = Math.round(this.zoom * 100) + ' %';
            this.app.atualizarDesfazer();
            this.mostrarFileiras();
            // placa pequena: peças que não couberam ficam fora (sem ligação) — aviso no alto e sugestão de placa maior
            const al = $('#pf-alerta'), fora = pl.naoCouberam || [];
            if (fora.length) {
                const atual = pl.N * pl.M, preciso = (pl.areaPecas || 0) * 1.7;
                const cands = Object.values(PF.TAMANHOS).filter((t) => t.N * t.M > atual).sort((a, b) => a.N * a.M - b.N * b.M);
                const barr = !!(PF.TAMANHOS[pl.tamanho] && PF.TAMANHOS[pl.tamanho].barramentos), mesmo = cands.filter((t) => t.barramentos === barr); // prefere o mesmo tipo (com/sem barramentos)
                const sug = mesmo.find((t) => t.N * t.M >= preciso) || cands.find((t) => t.N * t.M >= preciso) || mesmo[mesmo.length - 1] || cands[cands.length - 1];
                al.innerHTML = `<b>⚠ Placa pequena:</b> ${fora.length} peça(s) não couberam e ficaram fora da placa, sem ligação: <b>${fora.map(esc).join(', ')}</b>. `
                    + (sug ? `<button type="button" class="btn btn-primary btn-sm" data-pf="usar-tamanho" data-t="${esc(sug.id)}">Usar ${esc(sug.nome)}</button> ` : '')
                    + 'ou escolha outro tamanho, aproxime as peças e use "Posicionar de novo".';
                al.hidden = false;
            } else { al.hidden = true; al.innerHTML = ''; }
            this.desenharBandeja();
            this.desenharTrecho();
            // 1º aviso = verificação da placa (verde se ok, vermelho se houver curto ou ligação aberta)
            $('#pf-avisos').innerHTML = pl.avisos.map((a) => (/^✔/.test(a) ? `<li class="pf-verif ok">${esc(a)}</li>` : /^⚠ Verificação/.test(a) ? `<li class="pf-verif erro">${esc(a)}</li>` : `<li>⚠ ${esc(a)}</li>`)).join('');
            $('#pf-bom').innerHTML = PF.legendaHtml(pl, this.app.esforcos || {}, this.app.motor && this.app.motor.t, this.fs).replace('class="pf-legenda"', 'class="osc-tabela pf-legenda"') + `<h4 class="pf-sub">Posições</h4><table class="osc-tabela"><thead><tr><th>Ref.</th><th>Valor</th><th>Encapsulamento</th><th>Posição</th></tr></thead><tbody>
                ${PF.listaMateriais(pl).map((b) => `<tr><td><b>${esc(b.ref)}</b></td><td>${esc(b.valor)}</td><td>${esc(b.enc)}</td><td>${esc(b.pos)}</td></tr>`).join('')}</tbody></table>`;
        },
        /**
         * Ferramenta da placa: mover (↖), trilha (✏) ou cortar (✂). Trilha e cortar ligam o roteamento livre. O cursor
         * vira o ícone da ferramenta e o botão dela fica marcado, para saber sempre o que está ativo.
         */
        mudarModo(m) {
            if (m !== 'mover' && !this.app.perfLivre) { this.app.antes(); this.ligarLivre(); }
            if (this.desenho && m !== 'trilha') { this.desenho = null; this.previaDesenho = null; }
            this.modo = m; this.trechoSel = null; this.redeTocada = null;
            this.marcarModo(); this.desenhar();
        },
        marcarModo() {
            const m = this.livre ? this.modo || 'mover' : 'mover';
            document.querySelectorAll('.pf-modo').forEach((b) => { const sim = b.dataset.pf === 'modo-' + m; b.classList.toggle('ativo', sim); b.setAttribute('aria-pressed', sim); });
            const t = $('#pf-tela');
            if (t) { t.classList.remove('modo-mover', 'modo-trilha', 'modo-cortar'); t.classList.add('modo-' + m); }
            const e = $('#pf-modo-txt');
            if (e) e.textContent = { mover: '↖ Selecionar / mover', trilha: '✏ Trilha' + (this.desenho && this.desenho.cima ? ' (por cima)' : ''), cortar: '✂ Cortar' }[m];
        },
        /** Largura da placa na tela: cabe inteira (largura e altura) no zoom 100 %. */
        larguraTela() {
            // base (zoom 100 %) medida só quando a janela muda de tamanho: redesenhar (arrastar peça) não muda o zoom
            const t = $('#pf-tela'), chave = t.clientWidth + 'x' + (this.zoom === 1 ? t.clientHeight : this.baseAlt) + 'x' + this.placa.W + 'x' + this.placa.H;
            if (!this.base || this.baseChave !== chave) {
                const w = Math.max(200, t.clientWidth - 8), alt = this.zoom === 1 ? t.clientHeight : this.baseAlt || t.clientHeight;
                const h = alt > 150 ? alt - 8 : w * this.placa.H / this.placa.W;
                this.base = Math.min(w, h * this.placa.W / this.placa.H); this.baseAlt = alt; this.baseChave = chave;
            }
            return this.base * this.zoom;
        },
        /** Módulos cuja distância entre fileiras muda conforme o fabricante (ESP32, NodeMCU, Blue Pill): escolha por clique. */
        mostrarFileiras() {
            const mods = this.placa.pecas.filter((pc) => pc.peg.larguras);
            const pcB = this.placa.pecas.find((pc) => pc.ref === this.sel && pc.peg.borne);
            const PASSOS = (window.Componentes && window.Componentes.DEFS.borne && window.Componentes.DEFS.borne.PASSOS) || [['5.08', '5,08 mm']];
            const minV = pcB ? pcB.peg.pads.filter((q) => q.pino !== 'livre').length : 1;
            const htmlBorne = pcB ? `<div class="pf-fileiras"><b>${esc(pcB.ref)}</b> borne — ${pcB.peg.noCanto ? 'no canto da placa (2 vias, 5,08 mm); mude o passo ou as vias para tirá-lo do canto' : 'escolha o modelo do seu borne'}:
                <div class="pf-escolhas"><label class="campo"><span>Passo</span><select data-pf-borne="passo">${PASSOS.map(([v, t]) => `<option value="${v}" ${Math.abs(parseFloat(v) - pcB.peg.passoMm) < 1e-9 ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
                ${this.placa.barramentos && pcB.peg.vias === 2 && pcB.peg.k === 2 ? `<label class="campo"><span>Canto</span><select data-pf-borne="canto"><option value="">fora do canto</option>${Object.entries(PF.CANTOS).map(([k, c]) => `<option value="${k}" ${pcB.canto === k ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>` : ''}
                <label class="campo"><span>Vias</span><select data-pf-borne="vias">${Array.from({ length: 12 - minV + 1 }, (_, i) => i + minV).map((n) => `<option value="${n}" ${n === pcB.peg.vias ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div></div>` : '';
            // tamanho da pegada do componente selecionado (resistor 1 W, eletrolítico grande, TO-220...)
            const pcE = this.placa.pecas.find((pc) => pc.ref === this.sel && pc.el && PF.opcoesEnc(pc.el));
            const htmlEnc = pcE ? `<div class="pf-fileiras"><b>${esc(pcE.ref)}</b> tamanho da pegada${pcE.peg.encDim ? ' <small>(pela lista de materiais dimensionada)</small>' : pcE.peg.encAuto ? ' <small>(automático pelo valor)</small>' : ''}:
                <div class="pf-escolhas"><label class="campo"><span>Encapsulamento</span><select data-pf-enc="1"><option value="">automático (${esc((PF.opcoesEnc(pcE.el).find(([k]) => k === (pcE.el.perfEnc ? PF.encAuto(pcE.el) : pcE.peg.encId)) || ['', ''])[1])})</option>${PF.opcoesEnc(pcE.el).map(([k, t]) => `<option value="${esc(k)}" ${pcE.el.perfEnc === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div></div>` : '';
            $('#pf-fileiras').innerHTML = htmlEnc + htmlBorne + mods.map((pc) => `<div class="pf-fileiras"><b>${esc(pc.ref)}</b> ${esc(pc.peg.valor)} — distância entre as fileiras:
                <div class="prop-botoes">${pc.peg.larguras.map((l) => `<button type="button" class="btn btn-sm ${l === pc.peg.largura ? 'btn-primary' : 'btn-secondary'}" data-pf="fileiras" data-ref="${esc(pc.ref)}" data-larg="${l}">${(l / 10).toFixed(1).replace('.', ',')}" (${(l * 2.54).toFixed(2).replace('.', ',')} mm)</button>`).join('')}</div></div>`).join('');
        },
        /** Muda o passo ou o número de vias do borne selecionado (componente Borne ou o borne de uma fonte). */
        /** Muda o tamanho da pegada do componente selecionado ("" = automático pelo valor). */
        trocarEnc(valor) {
            const pc = this.placa.pecas.find((p) => p.ref === this.sel);
            if (!pc || !pc.el) return;
            this.app.antes();
            if (valor) pc.el.perfEnc = valor; else { pc.el.perfEnc = undefined; delete pc.el.perfEnc; }
            pc.el.perf = undefined; delete pc.el.perf; // tamanho mudou: posição nova
            this.refazer();
        },
        trocarBorne(campo, valor) {
            const pc = this.placa.pecas.find((p) => p.ref === this.sel);
            if (!pc) return;
            this.app.antes();
            if (campo === 'canto') { pc.el.perf = valor ? { canto: valor } : { semCanto: true }; this.refazer(); return; }
            if (pc.el.tipo === 'borne') pc.el.props[campo] = String(valor);
            else pc.el.perfBorne = Object.assign({ passo: String(pc.peg.passoMm), vias: String(pc.peg.vias) }, pc.el.perfBorne || {}, { [campo]: String(valor) });
            pc.el.perf = undefined; delete pc.el.perf; // tamanho mudou: posição nova
            this.refazer();
        },
        trocarFileiras(ref, larg) {
            const pc = this.placa.pecas.find((p) => p.ref === ref);
            if (!pc) return;
            this.app.antes();
            pc.el.props.fileiras = String(larg);
            this.sel = ref;
            this.refazer();
        },
        proximaFileira(pc) {
            const ls = pc.peg.larguras, i = ls.indexOf(pc.peg.largura);
            this.trocarFileiras(pc.ref, ls[(i + 1) % ls.length]);
        },
        /** Posição do toque em furos, sem arredondar (para saber entre quais dois furos foi o corte). */
        furoReal(ev) {
            const svg = $('#pf-tela svg'), r = svg.getBoundingClientRect();
            const pl = this.placa, { mx, my } = PF.margens(pl);
            let x = ((ev.clientX - r.left) / r.width * pl.W - mx) / PF.PASSO;
            if (this.lado === 'solda') x = pl.N - 1 - x;
            return [x, ((ev.clientY - r.top) / r.height * pl.H - my) / PF.PASSO];
        },
        furoDe(ev) {
            const svg = $('#pf-tela svg'), r = svg.getBoundingClientRect();
            const pl = this.placa, N = pl.N, { mx, my } = PF.margens(pl);
            const xmm = (ev.clientX - r.left) / r.width * pl.W, ymm = (ev.clientY - r.top) / r.height * pl.H;
            let i = Math.round((xmm - mx) / PF.PASSO);
            if (this.lado === 'solda') i = N - 1 - i;
            return [i, Math.round((ymm - my) / PF.PASSO)];
        },
        /** Zoom da placa (1 = placa inteira, até 8×); com evento, mantém o ponto do mouse no lugar. */
        mudarZoom(z, ev) {
            const tela = $('#pf-tela'), r = tela.getBoundingClientRect();
            const mx = ev ? ev.clientX - r.left : r.width / 2, my = ev ? ev.clientY - r.top : r.height / 2;
            const fx = (tela.scrollLeft + mx) / (tela.scrollWidth || 1), fy = (tela.scrollTop + my) / (tela.scrollHeight || 1);
            this.zoom = Math.max(1, Math.min(8, z));
            this.desenhar();
            tela.scrollLeft = fx * tela.scrollWidth - mx; tela.scrollTop = fy * tela.scrollHeight - my;
        },
        marcarJanela() { document.querySelectorAll('[data-pf="zoom-janela"]').forEach((b) => b.classList.toggle('ativo', this.janela)); $('#pf-tela').style.cursor = this.janela ? 'zoom-in' : ''; },
        baixo(ev) {
            const tela = $('#pf-tela');
            if (this.janela) { // zoom por janela: o retângulo arrastado vira a vista
                const r = tela.getBoundingClientRect();
                this.arrJanela = { x0: ev.clientX - r.left + tela.scrollLeft, y0: ev.clientY - r.top + tela.scrollTop };
                tela.setPointerCapture(ev.pointerId); return;
            }
            if (ev.button === 2) return; // botão direito: menu de contexto (apaga trilha no roteamento livre)
            if (this.colocando) { // peça escolhida na bandeja: vai para o furo tocado
                const [i, j] = this.furoDe(ev), pc = this.placa.pecas.find((p) => p.ref === this.colocando);
                this.colocando = null;
                if (pc && i >= 0 && j >= 0 && i < this.placa.N && j < this.placa.M) {
                    this.app.antes(); pc.el.perf = { x: i, y: j, rot: 0 }; this.sel = pc.ref; this.refazer(false);
                    this.app.aviso(`${pc.ref} posta na placa (arraste para ajustar; R gira).`);
                } else { this.app.aviso('Toque dentro da placa para pôr a peça.'); this.desenhar(); }
                return;
            }
            if (ev.shiftKey && !this.desenho && (!this.livre || this.modo === 'mover' || !this.modo)) { this.baixoShift(ev); return; }
            if (!ev.shiftKey && !this.desenho && this.temGrupo()) { // arrastar uma peça do grupo move o grupo todo
                const g0 = ev.target.closest('[data-ref]'), tr0 = this.trDe(ev);
                const noGrupo = (g0 && this.grupo.has(g0.dataset.ref)) || (tr0 && this.grupoTr.has(this.chaveTr(+tr0.dataset.tr)));
                if (noGrupo && (!this.livre || this.modo === 'mover' || !this.modo)) { this.iniciarGrupo(ev); return; }
                this.limparGrupo();
            }
            if (this.livre && this.placa.tipo !== 'tiras') {
                if (this.desenho) { this.cliqueDesenho(ev); return; }
                const f = this.furoDe(ev), rede = this.redeEm(f), trEl = this.trDe(ev);
                if (this.modo === 'cortar') { // ✂: corta só o vão tocado; vale também para trilha embaixo de peça (o desenho da peça fica por cima)
                    const fr = this.furoReal(ev), ti = trEl ? +trEl.dataset.tr : this.trilhaPerto(fr);
                    if (ti !== null) this.cortarEm(ti, fr);
                    else this.app.aviso('✂ Cortar: toque em cima de uma trilha; sai só o pedaço entre os dois furos tocados.');
                    return;
                }
                if (this.modo === 'trilha') { // ✏: clique num pino ou trilha já começa a desenhar (não arrasta peça)
                    this.redeTocada = rede || null; // pinos da mesma ligação ficam roxos
                    if (rede) { this.talvezDesenho = { x: ev.clientX, y: ev.clientY, furo: f, rede }; this.talvezDesenho.forcar = true; tela.setPointerCapture(ev.pointerId); this.cima(); }
                    else this.app.aviso('✏ Trilha: comece clicando num pino ou numa trilha (a ponta de uma linha amarela).');
                    return;
                }
                if (trEl) { // trilha: 1º clique seleciona o trecho (Delete apaga); clique de novo nele começa uma trilha dali
                    const sel = { tr: +trEl.dataset.tr, seg: +trEl.dataset.seg, f: this.furoReal(ev), rede: (this.placa.trilhas[+trEl.dataset.tr] || {}).rede };
                    const ja = this.trechoSel && this.trechoSel.tr === sel.tr && this.trechoSel.seg === sel.seg;
                    tela.setPointerCapture(ev.pointerId);
                    if (ja) return;
                    const t = this.placa.trilhas[sel.tr];
                    if (t && t.camada !== 'top' && t.pontos[sel.seg]) { // arrastar desloca o trecho; soltar sem mover só seleciona
                        this.trechoSel = null;
                        this.arrTr = { t, i: sel.seg, ti: sel.tr, f: sel.f, ini: f, hz: t.pontos[sel.seg - 1][1] === t.pontos[sel.seg][1], snap: this.app.estadoDesfazer() };
                        return;
                    }
                    this.trechoSel = sel; this.desenhar();
                    return;
                }
                if (this.trechoSel) { this.trechoSel = null; this.desenhar(); }
            }
            // trilha: arrastar desloca o trecho (para cima/baixo ou para os lados)
            const tr = this.trDe(ev);
            if (tr && this.placa.trilhas[+tr.dataset.tr].camada !== 'top') {
                const t = this.placa.trilhas[+tr.dataset.tr], i = +tr.dataset.seg;
                this.arrTr = { t, i, ti: +tr.dataset.tr, f: this.furoReal(ev), ini: this.furoDe(ev), hz: t.pontos[i - 1][1] === t.pontos[i][1], snap: this.app.estadoDesfazer() };
                tela.setPointerCapture(ev.pointerId); return;
            }
            // nome (referência ou valor): arrastar escolhe a posição dele
            const rot = ev.target.closest('[data-rotulo]');
            if (rot) {
                const gg = rot.closest('[data-ref]'), pc = this.placa.pecas.find((p) => p.ref === gg.dataset.ref);
                this.arrRot = { pc, qual: rot.dataset.rotulo, ini: this.mmDe(ev), x0: +rot.getAttribute('x'), y0: +rot.getAttribute('y'), el: rot, snap: this.app.estadoDesfazer() };
                tela.setPointerCapture(ev.pointerId); return;
            }
            const g = ev.target.closest('[data-ref]');
            if (!g) { // fundo: arrastar move a vista (quando aproximada)
                this.sel = null; this.desenhar();
                this.arrPan = { x: ev.clientX, y: ev.clientY, sl: tela.scrollLeft, st: tela.scrollTop };
                tela.setPointerCapture(ev.pointerId); return;
            }
            this.sel = g.dataset.ref;
            const pc = this.placa.pecas.find((p) => p.ref === this.sel);
            this.arr = { pc, ini: this.furoDe(ev), x0: pc.x, y0: pc.y, rot0: pc.rot, canto0: pc.canto, snap: this.app.estadoDesfazer() };
            $('#pf-tela').setPointerCapture(ev.pointerId);
            this.desenhar();
        },
        mover(ev) {
            const tela = $('#pf-tela');
            if (this.arrJanela) {
                const r = tela.getBoundingClientRect(), x = ev.clientX - r.left + tela.scrollLeft, y = ev.clientY - r.top + tela.scrollTop, a0 = this.arrJanela;
                this.retJanela = { x: Math.min(x, a0.x0), y: Math.min(y, a0.y0), w: Math.abs(x - a0.x0), h: Math.abs(y - a0.y0) };
                const el = tela.querySelector('.pf-ret');
                if (el) Object.assign(el.style, { left: this.retJanela.x + 'px', top: this.retJanela.y + 'px', width: this.retJanela.w + 'px', height: this.retJanela.h + 'px' });
                else tela.insertAdjacentHTML('beforeend', `<div class="pf-ret" style="left:${this.retJanela.x}px;top:${this.retJanela.y}px"></div>`);
                return;
            }
            if (this.desenho) { this.moverDesenho(ev); return; }
            if (this.talvezDesenho && Math.hypot(ev.clientX - this.talvezDesenho.x, ev.clientY - this.talvezDesenho.y) > 5) this.talvezDesenho = null;
            if (this.arrPan) { tela.scrollLeft = this.arrPan.sl - (ev.clientX - this.arrPan.x); tela.scrollTop = this.arrPan.st - (ev.clientY - this.arrPan.y); return; }
            if (this.arrTr) { this.moverTrilha(ev); return; }
            if (this.arrBanda) { this.moverBanda(ev); return; }
            if (this.arrGrupo) { this.moverGrupo(ev); return; }
            if (this.arrRot) { // move só o texto (sem redesenhar a placa)
                const a = this.arrRot, [x, y] = this.mmDe(ev);
                a.dx = x - a.ini[0]; a.dy = y - a.ini[1];
                a.el.setAttribute('x', (a.x0 + a.dx).toFixed(2)); a.el.setAttribute('y', (a.y0 + a.dy).toFixed(2));
                return;
            }
            const a = this.arr;
            if (!a) { // cursor: em cima de uma trilha que passa embaixo de peça, mostra que dá para arrastar a trilha
                if (ev.buttons || !ev.target.closest || !ev.target.closest('[data-ref]')) return;
                const h = this.trDe(ev), alvo = ev.target.closest('[data-ref]');
                const t = h && h.sintetico && this.placa.trilhas[+h.dataset.tr], q = t && t.pontos[+h.dataset.seg], p0 = t && t.pontos[+h.dataset.seg - 1];
                alvo.style.cursor = t ? (p0[1] === q[1] ? 'ns-resize' : 'ew-resize') : 'move';
                return;
            }
            const [i, j] = this.furoDe(ev), nx = a.x0 + i - a.ini[0], ny = a.y0 + j - a.ini[1];
            // borne de 2 vias com passo de 5,08 mm perto de um canto: encaixa nos 2 furos do canto
            const pc = a.pc, pl = this.placa;
            const cantoOk = pl.barramentos && pc.peg.borne && pc.peg.vias === 2 && pc.peg.k === 2;
            const ck = cantoOk ? PF.cantoPerto(pl, nx, ny) : null;
            if (ck) {
                const [cx, cy] = PF.CANTOS[ck].pos(pl.N, pl.M), p0 = pc.peg.pads[0], p1 = pc.peg.pads[1];
                let r = 0; for (; r < 4; r++) { const v = PF.girarPad(p1.dx - p0.dx, p1.dy - p0.dy, r); if (v[0] === 0 && v[1] === 2) break; }
                const o = PF.girarPad(p0.dx, p0.dy, r);
                a.canto = ck; pc.x = cx - o[0]; pc.y = cy - o[1]; pc.rot = r % 4; this.desenhar(); return;
            }
            a.canto = null;
            if (nx === pc.x && ny === pc.y && pc.rot === a.rot0) return;
            const occ = PF.ocupacaoJusta(pl.pecas, pl.N, pc, pl.M);
            if (!PF.cabe(pc, nx, ny, a.rot0, pl.N, occ, pl.M, pl.barramentos)) return;
            pc.x = nx; pc.y = ny; pc.rot = a.rot0;
            this.desenhar();
        },
        cima() {
            this.arrPan = null;
            if (this.talvezDesenho) { // clique parado num pino/trilha: começa a desenhar a trilha a partir dele
                const t = this.talvezDesenho; this.talvezDesenho = null;
                if (this.arr) { const a = this.arr; this.arr = null; a.pc.x = a.x0; a.pc.y = a.y0; a.pc.rot = a.rot0; }
                this.desenho = { rede: t.rede, pontos: [t.furo], inicio: t.furo };
                this.previaDesenho = { pontos: [t.furo], ok: true };
                this.desenhar();
                this.app.aviso(`Desenhando a trilha de ${t.rede}: cada clique fixa um ponto (reto, em qualquer direção); duplo clique ou botão direito para; chegar num pino/trilha da mesma ligação também fecha. J ou a roda do mouse troca de face (laranja = por cima). Backspace volta um ponto, Esc cancela.`);
                return;
            }
            if (this.arrJanela) {
                const tela = $('#pf-tela'), rj = this.retJanela;
                this.arrJanela = null; this.retJanela = null; this.janela = false; this.marcarJanela();
                if (rj && rj.w > 10 && rj.h > 10) {
                    const fx = (rj.x + rj.w / 2) / tela.scrollWidth, fy = (rj.y + rj.h / 2) / tela.scrollHeight;
                    const z = this.zoom * Math.min(tela.clientWidth / rj.w, tela.clientHeight / rj.h);
                    this.zoom = Math.max(1, Math.min(8, z)); this.desenhar();
                    tela.scrollLeft = fx * tela.scrollWidth - tela.clientWidth / 2; tela.scrollTop = fy * tela.scrollHeight - tela.clientHeight / 2;
                } else this.desenhar();
                return;
            }
            if (this.arrTr) { this.soltarTrilha(); return; }
            if (this.arrBanda) { this.soltarBanda(); return; }
            if (this.arrGrupo) { this.soltarGrupo(); return; }
            if (this.arrRot) {
                const a = this.arrRot; this.arrRot = null;
                if (!a.dx && !a.dy) return;
                this.app.antes(a.snap);
                // guarda relativo ao 1º furo da peça (vai junto quando a peça muda de lugar)
                const ax = PF.margens(this.placa).mx + a.pc.x * PF.PASSO, ay = PF.margens(this.placa).my + a.pc.y * PF.PASSO;
                const nx = a.x0 + a.dx, ny = a.y0 + a.dy;
                // no lado da solda o desenho é espelhado: a distância horizontal muda de sinal
                const axv = this.lado === 'solda' ? this.placa.W - ax : ax;
                const w = a.qual === 'ref' ? a.pc.ref.length * 0.95 + 0.3 : String(a.pc.peg.valor || '').length * 0.66 + 0.3; // mesma largura usada no desenho
                const dx = this.lado === 'solda' ? axv - nx - w : nx - axv;
                a.pc.el.perfRot = Object.assign({}, a.pc.el.perfRot, { [a.qual]: [dx, ny - ay] });
                this.refazer();
                return;
            }
            const a = this.arr;
            this.arr = null;
            if (!a) return;
            if (a.canto) { if (a.canto === a.canto0) { this.desenhar(); return; } this.app.antes(a.snap); a.pc.el.perf = { canto: a.canto }; this.refazer(); this.app.aviso('Borne encaixado no ' + PF.CANTOS[a.canto].nome + '.'); return; }
            if (a.pc.x === a.x0 && a.pc.y === a.y0 && a.pc.rot === a.rot0) return;
            this.app.antes(a.snap); // Ctrl+Z volta a peça para onde estava
            this.seguirTrilhas([{ pc: a.pc, x0: a.x0, y0: a.y0, rot0: a.rot0, x1: a.pc.x, y1: a.pc.y, rot1: a.pc.rot }]);
            this.guardarPos(a.pc, { x: a.pc.x, y: a.pc.y, rot: a.pc.rot });
            this.refazer();
        },
        /**
         * Peça movida ou girada: as trilhas desenhadas/arrastadas que terminavam num pino dela vão atrás do pino (ganham
         * um trecho em L até o lugar novo), em vez de ficarem com a ponta solta no furo antigo. Voltar a peça desfaz o
         * trecho (limparTrajeto tira a ida e volta). movs: [{ pc, x0, y0, rot0, x1, y1, rot1 }].
         */
        seguirTrilhas(movs, pular) {
            const chave = this.livre ? 'perfLivres' : 'perfTrilhas', man = this.app[chave];
            if (!man || !movs.length) return;
            const mapa = new Map(); // "x,y|rede" antigo -> [x, y] novo
            movs.forEach(({ pc, x0, y0, rot0, x1, y1, rot1 }) => {
                if (x0 === null || x0 === undefined) return;
                pc.peg.pads.forEach((q) => {
                    if (!q.rede) return;
                    const a = PF.girarPad(q.dx, q.dy, rot0), b = PF.girarPad(q.dx, q.dy, rot1);
                    const de = [x0 + a[0], y0 + a[1]], para = [x1 + b[0], y1 + b[1]];
                    if (de[0] !== para[0] || de[1] !== para[1]) mapa.set(de.join(',') + '|' + q.rede, para);
                });
            });
            if (!mapa.size) return;
            const perna = (de, para) => (de[0] === para[0] || de[1] === para[1] ? [para] : [[para[0], de[1]], para]);
            let mudou = false; const n = {};
            Object.entries(man).forEach(([rede, ls]) => {
                n[rede] = (Array.isArray(ls) ? ls : []).map((l) => {
                    const ehLinha = Array.isArray(l), pts = ehLinha ? l : l && l.pontos;
                    if (!pts || pts.length < 2 || (pular && pular.has(rede + '|' + JSON.stringify(pts)))) return l;
                    let novo = pts.map((q) => q.slice());
                    const fim = mapa.get(novo[novo.length - 1].join(',') + '|' + rede), ini = mapa.get(novo[0].join(',') + '|' + rede);
                    if (!fim && !ini) return l;
                    mudou = true;
                    if (!ehLinha) { if (ini) novo[0] = ini; if (fim) novo[novo.length - 1] = fim; return Object.assign({}, l, { pontos: novo }); } // fio por cima: só a ponta
                    if (fim) novo = novo.concat(perna(novo[novo.length - 1], fim));
                    if (ini) novo = [ini].concat(perna(ini, novo[0]), novo.slice(1));
                    return PF.limparTrajeto(novo);
                }).filter((l) => !Array.isArray(l) || l.length >= 2);
            });
            if (mudou) this.app[chave] = n;
        },
        /** Pontas de trilha (embaixo) que não chegam a pino, outra trilha, fio por cima ou barramento da mesma rede. */
        pontasSoltas() {
            const pl = this.placa; if (!pl) return [];
            const liga = new Map(), k = (c) => c[0] + ',' + c[1], marca = (c, r) => { const q = k(c); if (!liga.has(q)) liga.set(q, new Set()); liga.get(q).add(r); };
            pl.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((q) => { if (!q.rede) return; const [dx, dy] = PF.girarPad(q.dx, q.dy, pc.rot); marca([pc.x + dx, pc.y + dy], q.rede); }); });
            (pl.barras || []).forEach((b) => marca(b.furo, b.rede));
            const out = [];
            pl.trilhas.forEach((t, ti) => {
                if (t.camada === 'top' || !t.manual) return;
                const proprias = PF.celulas(t.pontos);
                [0, 1].forEach((fim) => {
                    const e = fim ? t.pontos[t.pontos.length - 1] : t.pontos[0];
                    if (liga.has(k(e)) && liga.get(k(e)).has(t.rede)) return;
                    if (proprias.filter((c) => c[0] === e[0] && c[1] === e[1]).length > 1) return;
                    const outra = pl.trilhas.some((u, ui) => ui !== ti && u.rede === t.rede && (u.camada === 'top' ? [u.pontos[0], u.pontos[u.pontos.length - 1]] : PF.celulas(u.pontos)).some((c) => c[0] === e[0] && c[1] === e[1]));
                    if (!outra) out.push({ ti, fim });
                });
            });
            return out;
        },
        /**
         * Corta as pontas soltas: anda de furo em furo a partir da ponta até chegar num furo que liga em algo (pino,
         * outra trilha da rede, barramento). Trilha que não liga em nada sai inteira. Devolve quantas pontas cortou.
         */
        podar(silencioso) {
            const soltas = this.pontasSoltas(); if (!soltas.length) return 0;
            const pl = this.placa, k = (c) => c[0] + ',' + c[1], chave = this.livre ? 'perfLivres' : 'perfTrilhas';
            const ligados = (t, ti) => { // furos onde a trilha t encosta em algo da mesma rede
                const s = new Set();
                pl.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((q) => { if (q.rede !== t.rede) return; const [dx, dy] = PF.girarPad(q.dx, q.dy, pc.rot); s.add(k([pc.x + dx, pc.y + dy])); }); });
                (pl.barras || []).forEach((b) => { if (b.rede === t.rede) s.add(k(b.furo)); });
                pl.trilhas.forEach((u, ui) => { if (ui !== ti && u.rede === t.rede) (u.camada === 'top' ? [u.pontos[0], u.pontos[u.pontos.length - 1]] : PF.celulas(u.pontos)).forEach((c) => s.add(k(c))); });
                return s;
            };
            const man = Object.assign({}, this.app[chave] || {}); let n = 0;
            const porTr = new Map(); soltas.forEach((p) => { if (!porTr.has(p.ti)) porTr.set(p.ti, []); porTr.get(p.ti).push(p.fim); });
            porTr.forEach((fins, ti) => {
                const t = pl.trilhas[ti], lig = ligados(t, ti); let cs = PF.celulas(t.pontos);
                if (fins.includes(1)) { let j = cs.length - 1; while (j > 0 && !lig.has(k(cs[j]))) j--; cs = cs.slice(0, j + 1); }
                if (fins.includes(0)) { let j = 0; while (j < cs.length - 1 && !lig.has(k(cs[j]))) j++; cs = cs.slice(j); }
                const novo = cs.length >= 2 ? PF.simplificar(cs) : null, alvo = JSON.stringify(t.pontos), lista = (man[t.rede] || []).slice();
                const i = lista.findIndex((l) => JSON.stringify(Array.isArray(l) ? l : l.pontos) === alvo);
                if (i < 0) return;
                if (novo) lista[i] = novo; else lista.splice(i, 1);
                man[t.rede] = lista; n += fins.length;
            });
            if (!n) return 0;
            this.app[chave] = man; this.refazer();
            if (!silencioso) this.app.aviso(`${n} ponta(s) solta(s) cortada(s).`);
            return n;
        },
        /** Furos que a limpeza de uma trilha não pode pular: pinos (de qualquer rede) e emendas com as outras trilhas da rede. */
        manterDe(rede, linha, outras) {
            const s = new Set(), k = (c) => c[0] + ',' + c[1];
            const pl = this.placa;
            if (pl) pl.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((q) => { const [dx, dy] = PF.girarPad(q.dx, q.dy, pc.rot); s.add(k([pc.x + dx, pc.y + dy])); }); });
            (outras || []).forEach((o) => { const pts = Array.isArray(o) ? o : o && o.pontos; if (!pts || pts === linha || JSON.stringify(pts) === JSON.stringify(linha)) return; (Array.isArray(o) ? PF.celulas(pts) : [pts[0], pts[pts.length - 1]]).forEach((c) => s.add(k(c))); });
            return s;
        },
        // ---------------------------------------------------------------- seleção em grupo (Shift)
        // Shift + clique numa peça ou trilha desenhada põe/tira do grupo; Shift + arrastar no fundo seleciona por retângulo.
        // Arrastar qualquer peça do grupo move tudo junto (peças e trilhas desenhadas), mantendo as distâncias.
        temGrupo() { return (this.grupo && this.grupo.size) || (this.grupoTr && this.grupoTr.size); },
        limparGrupo() { this.grupo = new Set(); this.grupoTr = new Set(); },
        /** Trilha desenhada é guardada pelo trajeto (o índice muda quando a placa é refeita). */
        chaveTr(ti) { const t = this.placa.trilhas[ti]; return t ? t.rede + '|' + JSON.stringify(t.pontos) : ''; },
        indicesGrupoTr() { const out = []; this.placa.trilhas.forEach((t, ti) => { if (this.grupoTr && this.grupoTr.has(this.chaveTr(ti))) out.push(ti); }); return out; },
        baixoShift(ev) {
            if (!this.grupo) this.limparGrupo();
            if (this.sel && !this.grupo.size) this.grupo.add(this.sel); // a peça que já estava selecionada entra no grupo
            const g = ev.target.closest('[data-ref]'), tr = this.trDe(ev);
            if (tr && this.placa.trilhas[+tr.dataset.tr] && this.placa.trilhas[+tr.dataset.tr].manual) {
                const k = this.chaveTr(+tr.dataset.tr); if (this.grupoTr.has(k)) this.grupoTr.delete(k); else this.grupoTr.add(k);
            } else if (g) {
                const pc = this.placa.pecas.find((p) => p.ref === g.dataset.ref);
                if (pc && !pc.extra) { if (this.grupo.has(pc.ref)) this.grupo.delete(pc.ref); else this.grupo.add(pc.ref); }
            } else { // fundo: retângulo de seleção
                this.arrBanda = { a: this.furoReal(ev), b: this.furoReal(ev) };
                $('#pf-tela').setPointerCapture(ev.pointerId);
            }
            this.sel = null; this.trechoSel = null; this.desenhar(); this.avisoGrupo();
        },
        avisoGrupo() {
            const n = this.grupo ? this.grupo.size : 0, t = this.grupoTr ? this.grupoTr.size : 0;
            if (n || t) this.app.aviso(`Grupo: ${n} peça(s)${t ? ` e ${t} trilha(s)` : ''}. Arraste uma delas para mover tudo junto; Esc desfaz o grupo.`);
        },
        moverBanda(ev) { this.arrBanda.b = this.furoReal(ev); this.desenhar(); },
        soltarBanda() {
            const { a, b } = this.arrBanda; this.arrBanda = null;
            const x0 = Math.min(a[0], b[0]) - 0.5, x1 = Math.max(a[0], b[0]) + 0.5, y0 = Math.min(a[1], b[1]) - 0.5, y1 = Math.max(a[1], b[1]) + 0.5;
            const dentro = ([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
            this.placa.pecas.forEach((pc) => {
                if (pc.x === null || pc.fora || pc.extra) return;
                if (pc.peg.pads.some((p) => { const [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot); return dentro([pc.x + dx, pc.y + dy]); })) this.grupo.add(pc.ref);
            });
            this.placa.trilhas.forEach((t, ti) => { if (t.manual && t.pontos.every(dentro)) this.grupoTr.add(this.chaveTr(ti)); });
            this.desenhar(); this.avisoGrupo();
        },
        iniciarGrupo(ev) {
            const pecas = this.placa.pecas.filter((pc) => this.grupo.has(pc.ref) && pc.x !== null && !pc.fora);
            const trs = this.indicesGrupoTr().map((ti) => ({ ti, t: this.placa.trilhas[ti], orig: this.placa.trilhas[ti].pontos.map((q) => q.slice()) }));
            this.arrGrupo = { ini: this.furoDe(ev), dx: 0, dy: 0, pecas: pecas.map((pc) => ({ pc, x0: pc.x, y0: pc.y })), trs, snap: this.app.estadoDesfazer() };
            $('#pf-tela').setPointerCapture(ev.pointerId);
        },
        moverGrupo(ev) {
            const a = this.arrGrupo, pl = this.placa, [i, j] = this.furoDe(ev);
            const dx = i - a.ini[0], dy = j - a.ini[1]; // furoDe já desespelha o lado da solda
            if (dx === a.dx && dy === a.dy) return;
            const noGrupo = new Set(a.pecas.map((q) => q.pc));
            const occ = PF.ocupacaoJusta(pl.pecas.filter((pc) => !noGrupo.has(pc)), pl.N, null, pl.M);
            const cabeTudo = a.pecas.every(({ pc, x0, y0 }) => PF.cabe(pc, x0 + dx, y0 + dy, pc.rot, pl.N, occ, pl.M, pl.barramentos));
            const trOk = a.trs.every(({ orig }) => orig.every(([x, y]) => x + dx >= 0 && y + dy >= 0 && x + dx < pl.N && y + dy < pl.M));
            if (!cabeTudo || !trOk) return;
            a.dx = dx; a.dy = dy;
            a.pecas.forEach(({ pc, x0, y0 }) => { pc.x = x0 + dx; pc.y = y0 + dy; });
            a.trs.forEach(({ t, orig }) => { t.pontos = orig.map(([x, y]) => [x + dx, y + dy]); });
            this.desenhar();
        },
        soltarGrupo() {
            const a = this.arrGrupo; this.arrGrupo = null;
            if (!a.dx && !a.dy) { this.desenhar(); return; }
            this.app.antes(a.snap);
            a.pecas.forEach(({ pc }) => this.guardarPos(pc, { x: pc.x, y: pc.y, rot: pc.rot }));
            // trilhas desenhadas (roteamento livre) ou arrastadas: o trajeto guardado anda junto
            const chave = this.livre ? 'perfLivres' : 'perfTrilhas', man = Object.assign({}, this.app[chave] || {}), novas = new Set();
            a.trs.forEach(({ t, orig }) => {
                const alvo = JSON.stringify(orig), lista = (man[t.rede] || []).slice();
                const k = lista.findIndex((l) => JSON.stringify(Array.isArray(l) ? l : l.pontos) === alvo);
                const nov = orig.map(([x, y]) => [x + a.dx, y + a.dy]);
                if (k >= 0) { lista[k] = Array.isArray(lista[k]) ? nov : Object.assign({}, lista[k], { pontos: nov }); man[t.rede] = lista; }
                novas.add(t.rede + '|' + JSON.stringify(nov));
            });
            if (a.trs.length) this.app[chave] = man;
            this.seguirTrilhas(a.pecas.map(({ pc, x0, y0 }) => ({ pc, x0, y0, rot0: pc.rot, x1: pc.x, y1: pc.y, rot1: pc.rot })), novas);
            this.grupoTr = novas;
            this.refazer();
        },
        /** Posição do ponteiro em mm da placa. */
        mmDe(ev) {
            const svg = $('#pf-tela svg'), r = svg.getBoundingClientRect();
            return [(ev.clientX - r.left) / r.width * this.placa.W, (ev.clientY - r.top) / r.height * this.placa.H];
        },
        /** Arrastar um trecho de trilha: desloca o trecho inteiro; as pontas ganham dobras até os furos de origem. */
        moverTrilha(ev) {
            const a = this.arrTr, [i, j] = this.furoDe(ev);
            let off = a.hz ? j - a.ini[1] : (this.lado === 'solda' ? -(i - a.ini[0]) : i - a.ini[0]);
            if (this.lado === 'solda' && a.hz) off = j - a.ini[1];
            if (a.off === off) return;
            a.off = off;
            const ps = a.t.pontos, p0 = ps[a.i - 1], p1 = ps[a.i];
            const d = a.hz ? [0, off] : [off, 0];
            const q0 = [p0[0] + d[0], p0[1] + d[1]], q1 = [p1[0] + d[0], p1[1] + d[1]];
            const novo = PF.limparTrajeto(ps.slice(0, a.i).concat([q0, q1], ps.slice(a.i)), this.manterDe(a.t.rede, ps, this.placa.trilhas.filter((t) => t.rede === a.t.rede && t.camada !== 'top').map((t) => t.pontos))); // sem apêndices
            a.novo = novo;
            this.previa = off ? { pontos: novo, ok: PF.trilhaValida(this.placa, a.t.rede, novo, a.t) } : null;
            this.desenhar();
        },
        soltarTrilha() {
            const a = this.arrTr; this.arrTr = null;
            const pv = this.previa; this.previa = null;
            if (!pv || !a.off) { // toque sem arrastar: seleciona o trecho (barra com Cortar aqui / Apagar)
                this.trechoSel = { tr: a.ti, seg: a.i, f: a.f, rede: a.t.rede }; this.desenhar(); return;
            }
            if (!pv.ok) { this.app.aviso('Aí a trilha passaria por um pino ou trilha de outra ligação.'); this.desenhar(); return; }
            this.app.antes(a.snap);
            if (this.livre) { // roteamento livre: troca só esta trilha desenhada pelo trajeto novo
                const ml = Object.assign({}, this.app.perfLivres || {}), alvo = JSON.stringify(a.orig || a.t.pontos), lista = (ml[a.t.rede] || []).slice();
                const k = lista.findIndex((l) => JSON.stringify(Array.isArray(l) ? l : l.pontos) === alvo);
                if (k < 0) { this.app.aviso('Não achei essa trilha no desenho.'); this.desenhar(); return; }
                lista[k] = a.novo; ml[a.t.rede] = lista; this.app.perfLivres = ml; this.refazer(); return;
            }
            // a rede passa a ter trilhas manuais: todas as dela, com o trecho mudado
            const man = Object.assign({}, this.app.perfTrilhas || {});
            man[a.t.rede] = this.placa.trilhas.filter((t) => t.rede === a.t.rede).map((t) => (t === a.t ? a.novo : t.pontos));
            this.app.perfTrilhas = man;
            this.refazer();
        },
        // ------------------------------------------------------------ roteamento livre (desenho de trilhas)
        /** Rede no furo: pino com ligação ou trilha de baixo (null se o furo estiver livre). */
        redeEm([x, y]) {
            const pl = this.placa;
            for (const pc of pl.pecas) {
                if (pc.x === null || pc.fora) continue;
                for (const p of pc.peg.pads) { const [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot); if (pc.x + dx === x && pc.y + dy === y) return p.rede || null; }
            }
            for (const t of pl.trilhas) if ((t.camada === 'top' ? (t.caminho ? [t.pontos[0], t.pontos[t.pontos.length - 1]] : t.pontos) : PF.celulas(t.pontos)).some((c) => c[0] === x && c[1] === y)) return t.rede;
            return null;
        },
        /** Do último ponto fixado até o furo do mouse, reto, em qualquer direção (clique fixa o ponto). */
        /**
         * Do último ponto fixado até o furo: reto (horizontal, vertical ou 45°) ou, fora dessas direções, um trecho a 45° e
         * outro reto (com Shift, primeiro o reto e depois o de 45°).
         */
        caminhoAte(f) {
            const d = this.desenho, u = d.pontos[d.pontos.length - 1];
            if (f[0] === u[0] && f[1] === u[1]) return d.pontos.slice();
            const dx = f[0] - u[0], dy = f[1] - u[1], ax = Math.abs(dx), ay = Math.abs(dy);
            if (!dx || !dy || ax === ay) return d.pontos.concat([f]);
            const n = Math.min(ax, ay), sx = Math.sign(dx), sy = Math.sign(dy);
            const meio = this.shift ? (ax > ay ? [f[0] - sx * n, u[1]] : [u[0], f[1] - sy * n]) : [u[0] + sx * n, u[1] + sy * n];
            return d.pontos.concat([meio, f]);
        },
        moverDesenho(ev) {
            this.shift = !!ev.shiftKey;
            const f = this.furoDe(ev), c = this.caminhoAte(f);
            if (this.previaDesenho && JSON.stringify(this.previaDesenho.pontos) === JSON.stringify(c)) return;
            this.previaDesenho = { pontos: c, ok: c.length < 2 || this.trechoValido(c), cima: this.desenho.cima, feitos: this.desenho.feitos };
            this.desenhar();
        },
        trechoValido(c) { const d = this.desenho; return d.cima ? PF.fioCimaValido(this.placa, d.rede, c) : PF.trilhaValida(this.placa, d.rede, c); },
        /**
         * J: troca de camada no último ponto. Embaixo (trilha, verde) ↔ por cima (fio/jumper, laranja: passa por cima das
         * trilhas e peças, só as pontas e curvas furam a placa). O furo da troca precisa estar livre (o fio atravessa nele).
         */
        trocarCamada() {
            const d = this.desenho;
            if (!d) return;
            const u = d.pontos[d.pontos.length - 1];
            if (!PF.fioCimaValido(this.placa, d.rede, [u])) { this.app.aviso('Para trocar de camada o furo precisa estar livre (o fio atravessa a placa ali). Clique num furo livre e aperte J.'); return; }
            if (d.pontos.length > 1) (d.feitos = d.feitos || []).push({ pontos: d.pontos.slice(), camada: d.cima ? 'top' : 'bottom' });
            d.pontos = [u]; d.cima = !d.cima;
            this.previaDesenho = { pontos: [u], ok: true, cima: d.cima, feitos: d.feitos };
            this.desenhar();
            this.app.aviso(d.cima ? 'Fio por cima (laranja): passa por cima das trilhas; aperte J de novo num furo livre para voltar a rotear por baixo.' : 'De volta à trilha por baixo (verde).');
        },
        cliqueDesenho(ev) {
            this.shift = !!ev.shiftKey;
            const f = this.furoDe(ev), agora = performance.now(), u = this.ultClique;
            this.ultClique = { t: agora, f };
            // duplo clique (dois cliques no mesmo furo em até 0,45 s): para a trilha ali (o desenho é refeito entre os cliques,
            // então o "dblclick" do navegador nem sempre chega)
            if (u && agora - u.t < 450 && u.f[0] === f[0] && u.f[1] === f[1]) { this.ultClique = null; this.terminarDesenho(); return; }
            const c = this.caminhoAte(f), d = this.desenho;
            if (c.length < 2) return;
            if (!this.trechoValido(c)) { this.app.aviso(d.cima ? 'A ponta do fio por cima cairia num furo de outra ligação.' : 'Aí a trilha passaria por um pino ou trilha de outra ligação (ou encostaria nela). Aperte J para passar por cima.'); return; }
            d.pontos = c;
            const r = this.redeEm(f);
            const ini = d.inicio, fechou = r === d.rede && !(f[0] === ini[0] && f[1] === ini[1]);
            if (fechou || this.naFaixaDaRede(f, d.rede)) { this.terminarDesenho(); return; }
            this.previaDesenho = { pontos: c, ok: true, cima: d.cima, feitos: d.feitos };
            this.desenhar();
        },
        /** Furo da borda junto da faixa (barramento) da rede: a trilha liga na faixa. */
        naFaixaDaRede([x, y], rede) {
            const fx = this.placa.faixas || {}, N = this.placa.N, M = this.placa.M || N;
            return Object.keys(fx).some((l) => fx[l] === rede && (l === 'esq' ? x === 0 : l === 'dir' ? x === N - 1 : l === 'cima' ? y === 0 : y === M - 1));
        },
        terminarDesenho() {
            const d = this.desenho; this.desenho = null; this.previaDesenho = null;
            const partes = (d && d.feitos ? d.feitos : []).concat(d && d.pontos.length > 1 ? [{ pontos: d.pontos, camada: d.cima ? 'top' : 'bottom' }] : []);
            if (!partes.length) { this.desenhar(); return; }
            this.app.antes();
            const man = Object.assign({}, this.app.perfLivres || {});
            man[d.rede] = (man[d.rede] || []).concat(partes.map((p) => (p.camada === 'top' ? { pontos: p.pontos, camada: 'top' } : PF.simplificar(p.pontos))));
            this.app.perfLivres = man;
            this.refazer();
        },
        /**
         * Liga o roteamento livre mantendo as trilhas que já estão na placa (automáticas ou arrastadas): elas viram
         * trilhas desenhadas, que dá para cortar e apagar. Se já havia desenho à mão guardado, ele é que vale.
         */
        ligarLivre() {
            const pl = this.placa, tem = this.app.perfLivres && Object.keys(this.app.perfLivres).length;
            if (!tem && pl && pl.tipo !== 'tiras') {
                const man = {}, add = (r, l) => { (man[r] = man[r] || []).push(l); };
                pl.trilhas.forEach((t) => {
                    if (t.camada === 'top') add(t.rede, Object.assign({ pontos: t.pontos.map((q) => q.slice()), camada: 'top' }, !t.manual || t.caminho ? { caminho: true } : {}));
                    else add(t.rede, PF.simplificar(t.pontos.map((q) => q.slice())));
                });
                (pl.jumpers || []).forEach((j) => { if (j.de && j.para && !j.fio) add(j.rede, { pontos: [j.de.slice(), j.para.slice()], camada: 'top' }); });
                this.app.perfLivres = Object.keys(man).length ? man : null;
            }
            this.app.perfLivre = true; this.trechoSel = null;
            this.refazer();
            this.app.aviso(tem ? 'Roteamento livre ligado (vale o desenho à mão que já estava guardado).' : 'Roteamento livre ligado: as trilhas da placa continuam e agora dá para cortar e apagar pedaços.');
        },
        /**
         * Trecho de trilha sob o ponteiro, mesmo embaixo de uma peça (o desenho da peça fica por cima e pegava o clique).
         * Em cima de uma peça vale a trilha quando o clique é bem em cima da linha dela e fora dos furos dos pinos; no resto
         * do corpo (e com Alt) continua pegando a peça. Devolve { dataset: { tr, seg } } como o elemento da trilha.
         */
        trDe(ev) {
            const el = ev.target.closest && ev.target.closest('[data-tr]');
            if (el) return el;
            const g = ev.target.closest && ev.target.closest('[data-ref]');
            if (!g || ev.altKey || !this.placa || !$('#pf-tela svg')) return null;
            const f = this.furoReal(ev), pl = this.placa;
            const pc = pl.pecas.find((p) => p.ref === g.dataset.ref);
            if (pc && pc.peg.pads.some((q) => { const [dx, dy] = PF.girarPad(q.dx, q.dy, pc.rot); return Math.hypot(pc.x + dx - f[0], pc.y + dy - f[1]) < 0.45; })) return null; // no pino: é a peça
            let melhor = null;
            pl.trilhas.forEach((t, ti) => {
                if (t.camada === 'top') return;
                for (let i = 1; i < t.pontos.length; i++) {
                    const d = this.distSeg(t.pontos[i - 1], t.pontos[i], f).dist;
                    if (d < 0.32 && (!melhor || d < melhor.d)) melhor = { ti, i, d };
                }
            });
            return melhor ? { dataset: { tr: String(melhor.ti), seg: String(melhor.i) }, sintetico: true } : null;
        },
        /** Índice da trilha (embaixo de preferência) que passa a menos de meio furo do ponto f, mesmo sob uma peça; null se nenhuma. */
        trilhaPerto(f) {
            let melhor = null;
            this.placa.trilhas.forEach((t, ti) => {
                for (let i = 1; i < t.pontos.length; i++) {
                    const d = this.distSeg(t.pontos[i - 1], t.pontos[i], f).dist + (t.camada === 'top' ? 0.2 : 0);
                    if (d < 0.55 && (!melhor || d < melhor.d)) melhor = { ti, d };
                }
            });
            return melhor ? melhor.ti : null;
        },
        /** Trilha desenhada (índice e segmento) da rede que passa pelo ponto f (em furos); null se não houver. */
        acharTrecho(rede, f) {
            let melhor = null;
            this.placa.trilhas.forEach((t, ti) => {
                if (!t.manual || t.rede !== rede) return;
                for (let i = 1; i < t.pontos.length; i++) {
                    const d = this.distSeg(t.pontos[i - 1], t.pontos[i], f);
                    if (d.dist < 0.75 && (!melhor || d.dist < melhor.dist)) melhor = { tr: ti, seg: i, dist: d.dist };
                }
            });
            return melhor;
        },
        /** Distância do ponto f ao segmento a→b e a posição ao longo dele (0 = a, n = b, n = nº de vãos). */
        distSeg(a, b, f) {
            const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.max(Math.abs(dx), Math.abs(dy)) || 1, L2 = dx * dx + dy * dy || 1;
            const u = Math.max(0, Math.min(1, ((f[0] - a[0]) * dx + (f[1] - a[1]) * dy) / L2));
            return { dist: Math.hypot(a[0] + u * dx - f[0], a[1] + u * dy - f[1]), pos: u * n, n };
        },
        /**
         * ✂ Corta a trilha só no vão entre os dois furos tocados (o resto fica, em dois pedaços). Fio por cima sai inteiro.
         * Trilha automática: liga o roteamento livre antes (as trilhas atuais são mantidas) e corta a mesma posição.
         */
        cortarEm(ti, f) {
            let t = this.placa.trilhas[ti];
            if (!t) return;
            if (!t.manual || !this.livre) {
                const rede = t.rede; this.app.antes(); this.ligarLivre();
                const a = this.acharTrecho(rede, f);
                if (!a) { this.app.aviso('Não achei a trilha nesse ponto: toque bem em cima dela.'); return; }
                ti = a.tr; t = this.placa.trilhas[ti];
            } else this.app.antes();
            if (t.camada === 'top') { this.apagarTrilha(t, true); return; }
            let seg = 1, best = Infinity, pos = 0, n = 1;
            for (let i = 1; i < t.pontos.length; i++) { const d = this.distSeg(t.pontos[i - 1], t.pontos[i], f); if (d.dist < best) { best = d.dist; seg = i; pos = d.pos; n = d.n; } }
            const A = t.pontos[seg - 1], B = t.pontos[seg], ux = Math.sign(B[0] - A[0]), uy = Math.sign(B[1] - A[1]);
            const k = Math.max(0, Math.min(n - 1, Math.floor(pos))), P = [A[0] + k * ux, A[1] + k * uy], Q = [A[0] + (k + 1) * ux, A[1] + (k + 1) * uy];
            const igual = (p, q) => p[0] === q[0] && p[1] === q[1], limpa = (ps) => ps.filter((p, i) => !i || !igual(p, ps[i - 1]));
            const a = limpa(t.pontos.slice(0, seg).concat([P])), b = limpa([Q].concat(t.pontos.slice(seg)));
            const man = Object.assign({}, this.app.perfLivres || {}), alvo = JSON.stringify(t.pontos), lista = man[t.rede] || [];
            const kk = lista.findIndex((l) => JSON.stringify(Array.isArray(l) ? l : l.pontos) === alvo);
            if (kk < 0) return;
            man[t.rede] = lista.slice(0, kk).concat([a, b].filter((p) => p.length >= 2), lista.slice(kk + 1));
            if (!man[t.rede].length) delete man[t.rede];
            this.app.perfLivres = man; this.trechoSel = null; this.refazer();
            this.app.aviso(`Trilha cortada entre os furos (${P[0] + 1}, ${P[1] + 1}) e (${Q[0] + 1}, ${Q[1] + 1}).`);
        },
        /** Ações da barra do trecho selecionado (no celular não há tecla Delete). */
        acaoTrecho(qual) {
            const s = this.trechoSel; if (!s) return;
            if (qual === 'cortar') { this.cortarEm(s.tr, s.f); return; }
            let t = this.placa.trilhas[s.tr], seg = s.seg;
            if (t && (!t.manual || !this.livre)) {
                this.app.antes(); this.ligarLivre();
                const a = this.acharTrecho(s.rede, s.f);
                if (!a) { this.app.aviso('Não achei a trilha nesse ponto.'); return; }
                t = this.placa.trilhas[a.tr]; seg = a.seg; s.tr = a.tr;
            }
            this.trechoSel = null;
            if (qual === 'trecho') this.apagarTrecho(s.tr, seg); else this.apagarTrilha(t);
        },
        /** Apaga só um trecho (entre duas curvas) de uma trilha desenhada: o resto fica, em um ou dois pedaços. */
        apagarTrecho(ti, seg) {
            const t = this.placa.trilhas[ti];
            if (!t || !t.manual) { this.app.aviso('Só dá para apagar trechos das trilhas desenhadas (roteamento livre).'); return; }
            if (t.caminho) { this.apagarTrilha(t); return; } // fio por cima automático: liga só as pontas, sai inteiro
            const man = Object.assign({}, this.app.perfLivres || {}), alvo = JSON.stringify(t.pontos), lista = man[t.rede] || [];
            const k = lista.findIndex((l) => JSON.stringify(Array.isArray(l) ? l : l.pontos) === alvo);
            if (k < 0) return;
            const a = t.pontos.slice(0, seg), b = t.pontos.slice(seg), cima = t.camada === 'top';
            const novos = [a, b].filter((p) => p.length >= 2).map((p) => (cima ? { pontos: p, camada: 'top' } : p));
            this.app.antes();
            man[t.rede] = lista.slice(0, k).concat(novos, lista.slice(k + 1));
            if (!man[t.rede].length) delete man[t.rede];
            this.app.perfLivres = man; this.trechoSel = null; this.refazer();
            this.app.aviso('Trecho apagado.');
        },
        apagarTrilha(t, semAntes) {
            if (!t || !t.manual) return;
            const man = Object.assign({}, this.app.perfLivres || {}), alvo = JSON.stringify(t.pontos);
            man[t.rede] = (man[t.rede] || []).filter((l) => JSON.stringify(Array.isArray(l) ? l : l.pontos) !== alvo);
            if (!man[t.rede].length) delete man[t.rede];
            if (!semAntes) this.app.antes();
            this.app.perfLivres = man; this.trechoSel = null; this.refazer();
            this.app.aviso('Trilha apagada.');
        },
        /** Placa sozinha numa aba nova (mesmo circuito; as mudanças passam de uma aba para a outra). */
        abrirNovaAba() {
            this.app.salvarAgora();
            const u = new URL(location.href); u.hash = ''; u.searchParams.set('placa', '1');
            window.open(u.toString(), '_blank', 'noopener');
        },
        /**
         * Passa a peça selecionada para a outra face. A pegada espelha (componente de furo montado do outro lado); a peça
         * fica no mesmo lugar (meio dos pinos), procurando o furo vizinho se precisar. Na face de baixo ela é desenhada em azul.
         */
        virarFace() {
            const pc = this.placa.pecas.find((p) => p.ref === this.sel);
            if (!pc) { this.app.aviso('Selecione uma peça na placa para trocar de face.'); return; }
            if (pc.canto) { this.app.aviso('O borne no canto fica em cima; arraste-o para fora do canto para trocar de face.'); return; }
            const meio = (peg, x, y, r) => { const ps = peg.pads.map((p) => PF.girarPad(p.dx, p.dy, r)); return [x + ps.reduce((a, p) => a + p[0], 0) / ps.length, y + ps.reduce((a, p) => a + p[1], 0) / ps.length]; };
            const m0 = meio(pc.peg, pc.x, pc.y, pc.rot);
            const novo = { el: pc.el, peg: JSON.parse(JSON.stringify(pc.peg)), face: pc.face, rot: pc.rot, ref: pc.ref };
            PF.virarPeg(novo);
            const m1 = meio(novo.peg, 0, 0, pc.rot), bx = m0[0] - m1[0], by = m0[1] - m1[1];
            const occ = PF.ocupacaoJusta(this.placa.pecas, this.placa.N, pc, this.placa.M), cands = [];
            for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) cands.push([Math.round(bx) + dx, Math.round(by) + dy]);
            cands.sort((a, b) => Math.hypot(a[0] - bx, a[1] - by) - Math.hypot(b[0] - bx, b[1] - by));
            const ok = cands.find(([x, y]) => PF.cabe(novo, x, y, pc.rot, this.placa.N, occ, this.placa.M, this.placa.barramentos));
            if (!ok) { this.app.aviso('Não cabe na outra face aí: arraste para um lugar livre e tente de novo.'); return; }
            this.app.antes();
            this.guardarPos(pc, { x: ok[0], y: ok[1], rot: pc.rot, face: novo.face || 'cima' });
            this.refazer();
            this.app.aviso(novo.face === 'baixo' ? `${pc.ref} na face de baixo (azul): a pegada espelhou, confira a posição dos pinos.` : `${pc.ref} de volta na face de cima.`);
        },
        girar() {
            const pc = this.placa.pecas.find((p) => p.ref === this.sel);
            if (!pc) return;
            if (pc.canto) { this.app.aviso('No canto o borne fica em pé; arraste-o para fora do canto para girar.'); return; }
            const occ = PF.ocupacaoJusta(this.placa.pecas, this.placa.N, pc, this.placa.M), rot = (pc.rot + 1) % 4;
            // gira em volta do meio dos pinos (pivô num furo ou no meio de 4 furos): exato, sem arredondar; o pivô fica guardado
            // entre giros, então 4 giros voltam ao lugar (2 pinos: as 4 posições de um quadrado de 2 × 2, como a chave S1).
            // Se não couber ali, tenta o furo vizinho mais perto.
            const g0 = this.giroCentro, mesmo = g0 && g0.ref === pc.ref && g0.x === pc.x && g0.y === pc.y && g0.rot === pc.rot;
            const pivo = mesmo ? g0.pivo : PF.pivoGiro(pc.peg, pc.x, pc.y, pc.rot);
            const [bx, by] = PF.girarEmVolta(pc.x, pc.y, pivo), cands = [];
            for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) cands.push([Math.round(bx) + dx, Math.round(by) + dy]);
            cands.sort((a, b) => Math.hypot(a[0] - bx, a[1] - by) - Math.hypot(b[0] - bx, b[1] - by));
            const ok = cands.find(([x, y]) => PF.cabe(pc, x, y, rot, this.placa.N, occ, this.placa.M, this.placa.barramentos));
            if (!ok) { this.app.aviso('Não cabe girada aí: arraste para um lugar livre e tente de novo.'); return; }
            this.app.antes();
            this.giroCentro = ok[0] === bx && ok[1] === by ? { ref: pc.ref, x: ok[0], y: ok[1], rot, pivo } : null;
            this.seguirTrilhas([{ pc, x0: pc.x, y0: pc.y, rot0: pc.rot, x1: ok[0], y1: ok[1], rot1: rot }]);
            this.guardarPos(pc, { x: ok[0], y: ok[1], rot });
            this.refazer();
        },
        /** Mini desenho da pegada (furos e corpo), para a bandeja. */
        miniPeg(pc) {
            const pg = pc.peg, e = PF.extensao(pg, 0), x0 = e.x0 - 0.8, y0 = e.y0 - 0.8, w = e.x1 - e.x0 + 1.6, h = e.y1 - e.y0 + 1.6, k = 9;
            const c = pg.corpo && pg.corpo.t === 'rect' ? `<rect x="${pg.corpo.x0}" y="${pg.corpo.y0}" width="${pg.corpo.x1 - pg.corpo.x0}" height="${pg.corpo.y1 - pg.corpo.y0}" rx="0.3" fill="#e6efec" stroke="#5b6b69" stroke-width="0.12"/>`
                : pg.corpo && pg.corpo.t === 'circ' ? `<circle cx="${pg.corpo.cx}" cy="${pg.corpo.cy}" r="${pg.corpo.r}" fill="#e6efec" stroke="#5b6b69" stroke-width="0.12"/>` : '';
            const pads = pg.pads.map((p) => `<circle cx="${p.dx}" cy="${p.dy}" r="0.32" fill="#c8742c" stroke="#7a4512" stroke-width="0.08"/>`).join('');
            return `<svg viewBox="${x0} ${y0} ${w} ${h}" width="${Math.min(140, w * k).toFixed(0)}" height="${Math.min(90, h * k).toFixed(0)}" aria-hidden="true">${c}${pads}</svg>`;
        },
        /**
         * Bandeja: as peças que estão fora da placa (as que não couberam e as guardadas), agrupadas pelo subcircuito e
         * depois pelo tipo. Toque numa e depois no furo onde ela vai.
         */
        desenharBandeja() {
            const bj = $('#pf-bandeja'), pl = this.placa; if (!bj) return;
            const fora = pl.pecas.filter((pc) => (pc.guardada || (pc.fora && pc.x === null && !pc.unido && !pc.externo)) && !pc.extra);
            const nomeSub = (ref) => { const i = ref.lastIndexOf('.'); return i > 0 ? `Subcircuito ${ref.slice(0, i)}` : 'Circuito principal'; };
            const tipo = (pc) => { const d = window.Componentes.DEFS[pc.el.tipo]; return (d && (d.curto || d.nome)) || pc.el.tipo; };
            const grupos = new Map();
            fora.forEach((pc) => { const g = nomeSub(pc.ref), t = tipo(pc); if (!grupos.has(g)) grupos.set(g, new Map()); const gt = grupos.get(g); if (!gt.has(t)) gt.set(t, []); gt.get(t).push(pc); });
            const ordG = [...grupos.keys()].sort((a, b) => (a === 'Circuito principal') - (b === 'Circuito principal') || a.localeCompare(b, 'pt', { numeric: true }));
            if (this.bandejaMin === undefined) { try { this.bandejaMin = localStorage.getItem('simfs-pf-bandeja-min') === '1'; } catch (e) { this.bandejaMin = false; } }
            const min = this.bandejaMin; bj.classList.toggle('min', min);
            const bMin = `<button type="button" class="btn btn-secondary btn-sm pf-bandeja-min" data-pf="bandeja-min" title="${min ? 'Mostrar a bandeja' : 'Minimizar a bandeja'}" aria-expanded="${!min}">${min ? '▸' : '▾'}</button>`;
            if (min) { bj.innerHTML = `<div class="pf-bandeja-topo">${bMin}<b>Fora da placa</b> <span class="muted">${fora.length ? `${fora.length} peça(s)` : 'nenhuma peça'}</span></div>`; return; }
            let h = `<div class="pf-bandeja-topo">${bMin}<b>Fora da placa</b> <span class="muted">${fora.length ? `${fora.length} peça(s): toque numa e depois no furo onde ela vai` : 'nenhuma peça'}</span>
                <span class="pf-bandeja-botoes"><button type="button" class="btn btn-secondary btn-sm" data-pf="bandeja-guardar" title="Tira da placa a peça selecionada">⇥ Tirar a selecionada</button><button type="button" class="btn btn-secondary btn-sm" data-pf="bandeja-tudo" title="Todas as peças para fora, para montar à mão">⇥ Tirar todas</button>${fora.length ? '<button type="button" class="btn btn-secondary btn-sm" data-pf="bandeja-auto" title="As da bandeja vão para lugares livres da placa">⟳ Pôr as de fora sozinhas</button>' : ''}</span></div>`;
            ordG.forEach((g) => {
                h += `<div class="pf-bandeja-grupo"><h4>${esc(g)}</h4>`;
                [...grupos.get(g).entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt')).forEach(([t, lst]) => {
                    h += `<div class="pf-bandeja-tipo"><span class="pf-bandeja-rot">${esc(t)} (${lst.length})</span><div class="pf-bandeja-itens">`
                        + lst.sort((a, b) => a.ref.localeCompare(b.ref, 'pt', { numeric: true })).map((pc) => `<button type="button" class="pf-bandeja-item${this.colocando === pc.ref ? ' ativo' : ''}" data-pf="bandeja-escolher" data-ref="${esc(pc.ref)}" title="${esc(pc.peg.enc || '')}">${this.miniPeg(pc)}<span>${esc(pc.ref.slice(pc.ref.lastIndexOf('.') + 1))}</span><small>${esc(pc.peg.valor || '')}</small></button>`).join('')
                        + '</div></div>';
                });
                h += '</div>';
            });
            bj.innerHTML = h;
        },
        acao(a, b) {
            switch (a) {
                case 'bandeja-min': this.bandejaMin = !this.bandejaMin; try { localStorage.setItem('simfs-pf-bandeja-min', this.bandejaMin ? '1' : '0'); } catch (e) { /* sem armazenamento */ } this.desenharBandeja(); break;
                case 'bandeja-escolher': this.colocando = this.colocando === b.dataset.ref ? null : b.dataset.ref; this.desenhar(); if (this.colocando) this.app.aviso(`Agora toque no furo da placa onde vai ${this.colocando}.`); break;
                case 'bandeja-guardar': { // tira a peça selecionada da placa
                    const pc = this.sel && this.placa.pecas.find((p) => p.ref === this.sel);
                    if (!pc || pc.extra) { this.app.aviso('Selecione uma peça da placa (os capacitores de desacoplamento são automáticos).'); break; }
                    this.app.antes(); pc.el.perf = { guardada: true }; this.sel = null; this.refazer(false); break;
                }
                case 'bandeja-tudo': this.app.antes(); this.placa.pecas.forEach((pc) => { if (!pc.extra && !pc.unido) pc.el.perf = { guardada: true }; }); this.sel = null; this.refazer(false); this.app.aviso('Todas as peças foram para fora da placa: toque numa e depois no furo onde ela vai.'); break;
                case 'bandeja-auto': this.app.antes(); this.placa.pecas.forEach((pc) => { if (pc.guardada) pc.el.perf = undefined; }); /* acessor nas peças de subcircuito: não usar delete */ this.colocando = null; this.refazer(false); break;
                case 'fechar': if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $('#dlg-perfurada').close(); break;
                case 'tela-cheia': {
                    const dl = $('#dlg-perfurada');
                    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                    else if (dl.requestFullscreen) dl.requestFullscreen().catch(() => this.app.aviso('O navegador não deixou entrar em tela cheia.'));
                    break;
                }
                case 'nova-aba': this.abrirNovaAba(); break;
                case 'livre':
                    this.app.antes(); this.desenho = null;
                    if (this.app.perfLivre) { this.app.perfLivre = false; this.modo = 'mover'; this.refazer(); } else { this.modo = 'trilha'; this.ligarLivre(); }
                    this.app.aviso(this.app.perfLivre ? 'Roteamento livre: linhas amarelas = ligações que faltam. Clique num pino e vá clicando até a próxima ilha; botão direito numa trilha apaga.' : 'Roteamento automático de volta.');
                    break;
                case 'face': this.virarFace(); break;
                case 'atalhos': if (window.Atalhos) window.Atalhos.abrir('placa'); break;
                case 'modo-mover': this.mudarModo('mover'); break;
                case 'modo-trilha': this.mudarModo('trilha'); break;
                case 'modo-cortar': this.mudarModo('cortar'); break;
                case 'trecho-cortar': this.acaoTrecho('cortar'); break;
                case 'trecho-apagar': this.acaoTrecho('trecho'); break;
                case 'trecho-trilha': this.acaoTrecho('trilha'); break;
                case 'trecho-fechar': this.trechoSel = null; this.desenhar(); break;
                case 'podar': { this.app.antes(); const n = this.podar(); if (!n) this.app.aviso('Nenhuma ponta solta.'); break; }
                case 'livre-limpar': this.app.antes(); this.app.perfLivres = null; this.desenho = null; this.refazer(); break;
                case 'auto': this.app.antes(); this.refazer(true); break;
                case 'usar-tamanho': {
                    const t = b.dataset.t; if (!PF.TAMANHOS[t]) break;
                    this.op.tamanho = t; $('#pf-tamanho').value = t; if (this.mostrarPers) this.mostrarPers();
                    try { localStorage.setItem('sim-perfurada', JSON.stringify(this.op)); } catch (e) { /* sem armazenamento */ }
                    this.app.antes(); this.refazer(true); break;
                }
                case 'trilhas-auto': this.app.antes(); this.app.perfTrilhas = null; this.refazer(); break;
                case 'nomes-auto': this.app.antes(); this.app.plano().forEach((e) => { e.perfRot = undefined; delete e.perfRot; }); this.refazer(); break;
                case 'zoom-mais': this.mudarZoom(this.zoom * 1.25); break;
                case 'zoom-menos': this.mudarZoom(this.zoom / 1.25); break;
                case 'zoom-total': this.mudarZoom(1); break;
                case 'zoom-janela': this.janela = !this.janela; this.marcarJanela(); break;
                case 'desfazer': this.app.acao('desfazer'); break;
                case 'refazer': this.app.acao('refazer'); break;
                case 'girar': this.girar(); break;
                case 'lado': this.lado = this.lado === 'solda' ? 'componentes' : 'solda'; b.textContent = this.lado === 'solda' ? '↔ Ver lado dos componentes' : '↔ Ver lado da solda'; this.desenhar(); break;
                case 'ligacoes': this.ligacoes = !this.ligacoes; b.textContent = 'Ligações: ' + (this.ligacoes ? 'sim' : 'não'); this.desenhar(); break;
                case 'svg-top': this.app.baixar('placa-componentes.svg', PF.svg(this.placa, { lado: 'componentes', ligacoes: this.ligacoes, valores: this.valores, titulo: 'Simulador de Circuitos' }), 'image/svg+xml'); break;
                case 'svg-solda': this.app.baixar('placa-solda.svg', PF.svg(this.placa, { lado: 'solda', titulo: 'Simulador de Circuitos' }), 'image/svg+xml'); break;
                case 'imprimir': this.imprimir(); break;
                case 'kicad': this.app.exportarKicad(this.placa); break;
                case 'folhas': if (window.Folhas) window.Folhas.abrir(this.app); break;
                case 'gerber': this.app.jogo('imprimir'); this.app.baixar('placa-gerber.zip', PF.zip(PF.gerber(this.placa)), 'application/zip'); this.app.aviso('Gerber de uma face: cobre embaixo, serigrafia em cima, contorno e furação (mm).'); break;
                case 'gabarito': this.abrirImpressao(PF.gabarito(), 'Gabarito dos módulos'); break;
                case 'csv': this.app.baixar('lista-de-materiais.csv', '\ufeff' + PF.materiaisCSV(this.placa, this.app.esforcos, this.fs), 'text/csv'); break;
                case 'atualizar-lista': this.desenhar(); break;
                case 'chanfro': this.chanfro = this.chanfro === false; b.textContent = 'Cantos a 45°: ' + (this.chanfro ? 'sim' : 'não'); this.refazer(); break;
                case 'desacoplar': this.desacoplar = this.desacoplar === false; b.textContent = 'Desacoplamento: ' + (this.desacoplar ? 'sim' : 'não'); this.refazer(); break;
                case 'valores': this.valores = !this.valores; b.textContent = 'Valores na placa: ' + (this.valores ? 'sim' : 'não (na legenda)'); this.desenhar(); break;
                case 'fileiras': this.trocarFileiras(b.dataset.ref, +b.dataset.larg); break;
            }
        },
        imprimir() {
            this.app.jogo('imprimir');
            const top = PF.svg(this.placa, { lado: 'componentes', ligacoes: this.ligacoes, valores: this.valores, titulo: 'Simulador de Circuitos' });
            const sol = PF.svg(this.placa, { lado: 'solda', titulo: 'Simulador de Circuitos' });
            const bom = PF.listaMateriais(this.placa).map((b) => `<tr><td>${esc(b.ref)}</td><td>${esc(b.valor)}</td><td>${esc(b.enc)}</td><td>${esc(b.pos)}</td></tr>`).join('');
            const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Placa perfurada</title>
                <style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;font-size:10pt;margin:0}svg{display:block}
                h1{font-size:12pt;margin:0 0 3mm}.quebra{page-break-before:always}table{border-collapse:collapse;margin-top:4mm}td,th{border:1px solid #999;padding:1mm 2mm;font-size:9pt}</style></head>
                <body><h1>${esc(this.placa.nome)} — lado dos componentes (top). Imprima em 100 %, sem "ajustar à página"</h1>${top}
                ${PF.legendaHtml(this.placa, this.app.esforcos || {}, this.app.motor && this.app.motor.t, this.fs)}
                <table><tr><th>Ref.</th><th>Valor</th><th>Encapsulamento</th><th>Posição (coluna, linha)</th></tr>${bom}</table>
                <div class="quebra"></div><h1>Lado da solda (espelhado)</h1>${sol}
                <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`;
            this.abrirImpressao(html);
        },
        abrirImpressao(html, nome = 'Placa perfurada') {
            const w = window.open('', '_blank');
            if (!w) { this.app.baixar(nome.toLowerCase().replace(/\s+/g, '-') + '.html', html, 'text/html'); this.app.aviso('O navegador bloqueou a janela de impressão: baixei a página para você abrir e imprimir.'); return; }
            w.document.write(html); w.document.close();
        }
    };
    window.PerfuradaUI = UI;
})();
