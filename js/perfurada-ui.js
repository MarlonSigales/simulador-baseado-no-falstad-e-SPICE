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
        app: null, placa: null, sel: null, lado: 'componentes', ligacoes: true,
        montar(app) {
            this.app = app;
            const d = document.createElement('dialog');
            d.id = 'dlg-perfurada'; d.className = 'dlg-analises';
            d.innerHTML = `
                <div class="fw-topo"><h2>🟫 Placa perfurada 10 × 10 cm (furos de 2,54 mm)</h2><button type="button" class="link-botao" data-pf="fechar" aria-label="Fechar">✕</button></div>
                <div class="pf-grade">
                    <div class="pf-tela" id="pf-tela"></div>
                    <div class="pf-lado">
                        <div class="prop-botoes">
                            <button type="button" class="btn btn-primary btn-sm" data-pf="auto" title="Recoloca todas as peças">⟳ Posicionar de novo</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="girar" title="Gira a peça selecionada (tecla R)">⟲ Girar (R)</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="lado">↔ Ver lado da solda</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="ligacoes">Ligações: sim</button>
                        </div>
                        <div class="prop-botoes">
                            <button type="button" class="btn btn-primary btn-sm" data-pf="imprimir">🖨 Imprimir (1:1)</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="svg-top">⤓ SVG componentes</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-pf="svg-solda">⤓ SVG solda</button>
                        </div>
                        <div id="pf-fileiras"></div>
                        <p class="muted">Arraste as peças na placa; as ligações (fios pelos furos) são refeitas sozinhas. Furo vermelho = pino sem ligação no esquema. Tracejado vermelho = jumper por cima.
                            As fontes contínuas vão no borne do canto e alimentam as faixas de cobre (barramentos); a linha cheia do furo até a faixa é um fio curto.
                            ESP32, NodeMCU e Blue Pill: escolha a distância entre as fileiras abaixo ou dê duplo clique no módulo.</p>
                        <ul class="pf-avisos" id="pf-avisos"></ul>
                        <h3>Lista de materiais</h3>
                        <div id="pf-bom"></div>
                    </div>
                </div>`;
            document.body.appendChild(d);
            d.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pf]'); if (b) this.acao(b.dataset.pf, b); });
            d.addEventListener('keydown', (ev) => { if ((ev.key === 'r' || ev.key === 'R') && this.sel && !ev.target.closest('input,textarea,select')) { ev.preventDefault(); this.girar(); } });
            const tela = $('#pf-tela');
            tela.addEventListener('pointerdown', (ev) => this.baixo(ev));
            tela.addEventListener('pointermove', (ev) => this.mover(ev));
            tela.addEventListener('pointerup', (ev) => this.cima(ev));
            // duplo clique num módulo de largura variável: passa para a próxima distância entre fileiras
            tela.addEventListener('dblclick', (ev) => { const g = ev.target.closest('[data-ref]'); const pc = g && this.placa.pecas.find((p) => p.ref === g.dataset.ref); if (pc && pc.peg.larguras) this.proximaFileira(pc); });
        },
        abrir() {
            this.sel = null;
            this.refazer();
            $('#dlg-perfurada').showModal();
        },
        refazer(auto) {
            const els = this.app.ed.els;
            if (auto) els.forEach((e) => { delete e.perf; });
            this.placa = PF.montar(els, this.app.lib, { auto });
            // guarda as posições no circuito (vão junto no .json)
            this.placa.pecas.forEach((pc) => { if (pc.x !== null && !pc.fora && !pc.canto) pc.el.perf = { x: pc.x, y: pc.y, rot: pc.rot }; });
            this.app.guardar();
            this.desenhar();
        },
        desenhar() {
            const pl = this.placa;
            $('#pf-tela').innerHTML = PF.svg(pl, { lado: this.lado, ligacoes: this.ligacoes, selecionada: this.sel, titulo: 'Simulador de Circuitos' })
                .replace('width="100mm" height="100mm"', 'width="100%" height="100%"');
            this.mostrarFileiras();
            $('#pf-avisos').innerHTML = pl.avisos.map((a) => `<li>⚠ ${esc(a)}</li>`).join('') || '<li class="ok-txt">✔ Todas as ligações cabem na grade.</li>';
            $('#pf-bom').innerHTML = `<table class="osc-tabela"><thead><tr><th>Ref.</th><th>Valor</th><th>Encapsulamento</th><th>Posição</th></tr></thead><tbody>
                ${PF.listaMateriais(pl).map((b) => `<tr><td><b>${esc(b.ref)}</b></td><td>${esc(b.valor)}</td><td>${esc(b.enc)}</td><td>${esc(b.pos)}</td></tr>`).join('')}</tbody></table>`;
        },
        /** Módulos cuja distância entre fileiras muda conforme o fabricante (ESP32, NodeMCU, Blue Pill): escolha por clique. */
        mostrarFileiras() {
            const mods = this.placa.pecas.filter((pc) => pc.peg.larguras);
            $('#pf-fileiras').innerHTML = mods.map((pc) => `<div class="pf-fileiras"><b>${esc(pc.ref)}</b> ${esc(pc.peg.valor)} — distância entre as fileiras:
                <div class="prop-botoes">${pc.peg.larguras.map((l) => `<button type="button" class="btn btn-sm ${l === pc.peg.largura ? 'btn-primary' : 'btn-secondary'}" data-pf="fileiras" data-ref="${esc(pc.ref)}" data-larg="${l}">${(l / 10).toFixed(1).replace('.', ',')}" (${(l * 2.54).toFixed(2).replace('.', ',')} mm)</button>`).join('')}</div></div>`).join('');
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
        furoDe(ev) {
            const svg = $('#pf-tela svg'), r = svg.getBoundingClientRect();
            const mm = PF.PLACA_MM, N = this.placa.N, m = (mm - (N - 1) * PF.PASSO) / 2;
            let xmm = (ev.clientX - r.left) / r.width * mm;
            const ymm = (ev.clientY - r.top) / r.height * mm;
            let i = Math.round((xmm - m) / PF.PASSO);
            if (this.lado === 'solda') i = N - 1 - i;
            return [i, Math.round((ymm - m) / PF.PASSO)];
        },
        baixo(ev) {
            const g = ev.target.closest('[data-ref]');
            if (!g) { this.sel = null; this.desenhar(); return; }
            this.sel = g.dataset.ref;
            const pc = this.placa.pecas.find((p) => p.ref === this.sel);
            if (pc.canto) { this.desenhar(); this.app.aviso('A fonte de alimentação fica no borne do canto, ligada aos barramentos.'); return; }
            this.arr = { pc, ini: this.furoDe(ev), x0: pc.x, y0: pc.y };
            $('#pf-tela').setPointerCapture(ev.pointerId);
            this.desenhar();
        },
        mover(ev) {
            const a = this.arr;
            if (!a) return;
            const [i, j] = this.furoDe(ev), nx = a.x0 + i - a.ini[0], ny = a.y0 + j - a.ini[1];
            if (nx === a.pc.x && ny === a.pc.y) return;
            const occ = PF.ocupacao(this.placa.pecas, this.placa.N, a.pc);
            if (!PF.cabe(a.pc, nx, ny, a.pc.rot, this.placa.N, occ)) return;
            a.pc.x = nx; a.pc.y = ny;
            this.desenhar();
        },
        cima() {
            const a = this.arr;
            this.arr = null;
            if (!a || (a.pc.x === a.x0 && a.pc.y === a.y0)) return;
            a.pc.el.perf = { x: a.pc.x, y: a.pc.y, rot: a.pc.rot };
            this.refazer();
        },
        girar() {
            const pc = this.placa.pecas.find((p) => p.ref === this.sel);
            if (!pc || pc.canto) return;
            const occ = PF.ocupacao(this.placa.pecas, this.placa.N, pc), rot = (pc.rot + 1) % 4;
            if (!PF.cabe(pc, pc.x, pc.y, rot, this.placa.N, occ)) { this.app.aviso('Não cabe girada aí: arraste para um lugar livre e tente de novo.'); return; }
            pc.el.perf = { x: pc.x, y: pc.y, rot };
            this.refazer();
        },
        acao(a, b) {
            switch (a) {
                case 'fechar': $('#dlg-perfurada').close(); break;
                case 'auto': this.refazer(true); break;
                case 'girar': this.girar(); break;
                case 'lado': this.lado = this.lado === 'solda' ? 'componentes' : 'solda'; b.textContent = this.lado === 'solda' ? '↔ Ver lado dos componentes' : '↔ Ver lado da solda'; this.desenhar(); break;
                case 'ligacoes': this.ligacoes = !this.ligacoes; b.textContent = 'Ligações: ' + (this.ligacoes ? 'sim' : 'não'); this.desenhar(); break;
                case 'svg-top': this.app.baixar('placa-componentes.svg', PF.svg(this.placa, { lado: 'componentes', ligacoes: this.ligacoes, titulo: 'Simulador de Circuitos' }), 'image/svg+xml'); break;
                case 'svg-solda': this.app.baixar('placa-solda.svg', PF.svg(this.placa, { lado: 'solda', titulo: 'Simulador de Circuitos' }), 'image/svg+xml'); break;
                case 'imprimir': this.imprimir(); break;
                case 'fileiras': this.trocarFileiras(b.dataset.ref, +b.dataset.larg); break;
            }
        },
        imprimir() {
            const top = PF.svg(this.placa, { lado: 'componentes', ligacoes: this.ligacoes, titulo: 'Simulador de Circuitos' });
            const sol = PF.svg(this.placa, { lado: 'solda', titulo: 'Simulador de Circuitos' });
            const bom = PF.listaMateriais(this.placa).map((b) => `<tr><td>${esc(b.ref)}</td><td>${esc(b.valor)}</td><td>${esc(b.enc)}</td><td>${esc(b.pos)}</td></tr>`).join('');
            const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Placa perfurada</title>
                <style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;font-size:10pt;margin:0}svg{width:100mm;height:100mm;display:block}
                h1{font-size:12pt;margin:0 0 3mm}.quebra{page-break-before:always}table{border-collapse:collapse;margin-top:4mm}td,th{border:1px solid #999;padding:1mm 2mm;font-size:9pt}</style></head>
                <body><h1>Lado dos componentes (top) — imprima em 100 %, sem "ajustar à página"</h1>${top}
                <table><tr><th>Ref.</th><th>Valor</th><th>Encapsulamento</th><th>Posição (coluna, linha)</th></tr>${bom}</table>
                <div class="quebra"></div><h1>Lado da solda (espelhado)</h1>${sol}
                <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`;
            const w = window.open('', '_blank');
            if (!w) { this.app.baixar('placa-perfurada.html', html, 'text/html'); this.app.aviso('O navegador bloqueou a janela de impressão: baixei a página para você abrir e imprimir.'); return; }
            w.document.write(html); w.document.close();
        }
    };
    window.PerfuradaUI = UI;
})();
