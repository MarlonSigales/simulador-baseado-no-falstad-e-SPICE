/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Celular (tela estreita): o circuito ocupa a tela; osciloscópio, propriedades, biblioteca e ajuda ficam numa "gaveta" de
 * baixo com abas, que se arrasta pela alça (fechada, metade, quase toda). Quando a gaveta sobe, a área do circuito encolhe
 * junto (o circuito continua à vista em cima, com o osciloscópio embaixo). Barra de controles enxuta, com "⋯" para o resto,
 * e um botão "+" para pôr componentes. No computador nada muda.
 */

'use strict';

(function () {
    const $ = (s, r = document) => r.querySelector(s);
    const mq = window.matchMedia('(max-width: 760px)');
    const ABAS = [
        { id: 'osc', rot: '📈 Osciloscópio', sel: '.sim-osc-card' },
        { id: 'prop', rot: '⚙ Propriedades', sel: '#painel-prop' },
        { id: 'bib', rot: '📚 Biblioteca', sel: '#painel-biblioteca' },
        { id: 'ajuda', rot: '❓ Ajuda', sel: '#painel-ajuda' }
    ];
    const ALTURAS = { min: 0, meio: 0.46, cheio: 0.86 }; // fração da altura da tela (min = só as abas)
    const M = {
        ativo: false, estado: 'meio', aba: 'osc', lugares: [],
        iniciar() {
            const ajuda = [...document.querySelectorAll('.sim-direita > section.card')].find((s) => /Como usar/.test(s.textContent));
            if (ajuda) ajuda.id = 'painel-ajuda';
            // gaveta
            const f = document.createElement('section');
            f.className = 'folha'; f.id = 'folha'; f.hidden = true;
            f.innerHTML = `<div class="folha-alca" id="folha-alca" title="Arraste para cima ou para baixo"><span></span></div>
                <nav class="folha-abas" role="tablist">${ABAS.map((a) => `<button type="button" role="tab" data-aba="${a.id}">${a.rot}</button>`).join('')}</nav>
                <div class="folha-corpo" id="folha-corpo"></div>`;
            document.body.appendChild(f);
            f.addEventListener('click', (ev) => {
                const b = ev.target.closest('[data-aba]');
                if (!b) return;
                if (b.dataset.aba === this.aba && this.estado !== 'min') this.altura('min'); else { this.mostrarAba(b.dataset.aba); if (this.estado === 'min') this.altura('meio'); }
            });
            this.alca();
            // barra enxuta: o resto vai para "⋯"
            const barra = $('.sim-barra');
            const mais = document.createElement('button');
            mais.type = 'button'; mais.className = 'btn btn-secondary btn-sm barra-mais'; mais.textContent = '⋯'; mais.title = 'Mais controles';
            mais.addEventListener('click', () => { barra.classList.toggle('aberta'); mais.textContent = barra.classList.contains('aberta') ? '✕' : '⋯'; });
            barra.appendChild(mais);
            // botão "+" para abrir o menu de componentes
            const add = document.createElement('button');
            add.type = 'button'; add.className = 'fab-componente'; add.id = 'fab-componente'; add.setAttribute('aria-label', 'Pôr componente'); add.textContent = '+';
            add.addEventListener('click', () => { const t = $('.sidebar-toggle'); if (t) t.click(); });
            $('.sim-tela-card').appendChild(add);
            // botão de seleção: liga o modo "Selecionar vários" (arrastar no fundo faz retângulo; a tela anda com dois dedos)
            const selv = document.createElement('button');
            selv.type = 'button'; selv.className = 'fab-selecao'; selv.dataset.acao = 'modo-area';
            selv.setAttribute('aria-label', 'Selecionar vários'); selv.title = 'Selecionar vários: arraste no fundo para fazer um retângulo; toque nos componentes para pôr ou tirar. A tela anda com dois dedos.';
            selv.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3a2 2 0 0 0-2 2"/><path d="M19 3a2 2 0 0 1 2 2"/><path d="M21 19a2 2 0 0 1-2 2"/><path d="M5 21a2 2 0 0 1-2-2"/><path d="M9 3h1"/><path d="M9 21h1"/><path d="M14 3h1"/><path d="M14 21h1"/><path d="M3 9v1"/><path d="M21 9v1"/><path d="M3 14v1"/><path d="M21 14v1"/></svg>';
            $('.sim-tela-card').appendChild(selv);
            mq.addEventListener('change', () => this.aplicar());
            window.addEventListener('resize', () => this.medir());
            this.aplicar();
        },
        aplicar() {
            const movel = mq.matches;
            document.body.classList.toggle('movel', movel);
            $('#folha').hidden = !movel;
            if (movel && !this.ativo) {
                // leva os painéis para a gaveta (guardando o lugar para voltar no computador)
                this.lugares = ABAS.map((a) => { const el = $(a.sel); if (!el) return null; const marca = document.createComment('lugar-' + a.id); el.parentNode.insertBefore(marca, el); $('#folha-corpo').appendChild(el); el.dataset.aba = a.id; return { el, marca }; }).filter(Boolean);
                this.ativo = true;
                this.mostrarAba(this.aba); this.altura(this.estado);
            } else if (!movel && this.ativo) {
                this.lugares.forEach(({ el, marca }) => { marca.parentNode.insertBefore(el, marca); marca.remove(); el.hidden = false; });
                this.lugares = []; this.ativo = false;
                document.documentElement.style.removeProperty('--folha-h');
            }
            this.medir();
        },
        mostrarAba(id) {
            this.aba = id;
            document.querySelectorAll('.folha-abas [data-aba]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === id)));
            this.lugares.forEach(({ el }) => { el.hidden = el.dataset.aba !== id; });
            if (id === 'osc') window.dispatchEvent(new Event('resize')); // canvas do osciloscópio volta a ter tamanho
        },
        altura(estado) {
            this.estado = estado;
            this.medir();
        },
        /** Altura da gaveta e da área do circuito (que encolhe junto, para os dois ficarem à vista). */
        medir() {
            if (!this.ativo) return;
            const H = window.innerHeight, abasH = 92;
            const h = this.arrastando ? this.hLivre : Math.max(abasH, Math.round(H * ALTURAS[this.estado]) || abasH);
            document.documentElement.style.setProperty('--folha-h', h + 'px');
            const topo = $('.sim-tela-card').getBoundingClientRect().top + window.scrollY;
            document.documentElement.style.setProperty('--tela-movel-h', Math.max(180, H - (topo - window.scrollY) - h - 8) + 'px');
        },
        alca() {
            const a = $('#folha-alca');
            let y0 = 0, h0 = 0;
            a.addEventListener('pointerdown', (ev) => { this.arrastando = true; y0 = ev.clientY; h0 = $('#folha').getBoundingClientRect().height; a.setPointerCapture(ev.pointerId); });
            a.addEventListener('pointermove', (ev) => { if (!this.arrastando) return; this.hLivre = Math.max(92, Math.min(window.innerHeight * 0.9, h0 + (y0 - ev.clientY))); this.medir(); });
            const soltar = (ev) => {
                if (!this.arrastando) return;
                this.arrastando = false;
                const fr = this.hLivre / window.innerHeight, moveu = Math.abs(ev.clientY - y0) > 6;
                if (!moveu) this.altura(this.estado === 'min' ? 'meio' : 'min'); // toque na alça: abre/fecha
                else this.altura(fr < 0.25 ? 'min' : fr < 0.66 ? 'meio' : 'cheio');
            };
            a.addEventListener('pointerup', soltar); a.addEventListener('pointercancel', soltar);
        },
        /** Chamado quando um componente é selecionado: no celular, abre as propriedades. */
        selecionou(el) {
            if (!this.ativo || !el) return;
            this.mostrarAba('prop');
            if (this.estado === 'min') this.altura('meio');
        }
    };
    window.Movel = M;
    document.addEventListener('DOMContentLoaded', () => M.iniciar());
    if (document.readyState !== 'loading') M.iniciar();
})();

/* Primeiros passos: na 1ª visita, um cartão curto com o essencial (aparece uma vez; dá para rever em Ajuda). */
(function () {
    const CHAVE = 'simfs-primeiros-passos-v1';
    function mostrar(forcar) {
        try { if (!forcar && localStorage.getItem(CHAVE)) return; } catch (e) { /* sem armazenamento */ }
        if (document.getElementById('dlg-primeiros')) return;
        const movel = window.matchMedia('(max-width: 760px)').matches;
        const d = document.createElement('dialog');
        d.id = 'dlg-primeiros'; d.className = 'dlg-firmware dlg-primeiros';
        d.innerHTML = `<div class="fw-topo"><h2>👋 Primeiros passos</h2></div>
            <ol class="primeiros">
                <li><b>Abra um exemplo</b> no menu ${movel ? '☰' : 'da esquerda'} (Circuito → exemplos) e veja rodando.</li>
                <li><b>Ponha componentes:</b> ${movel ? 'toque no <b>+</b> verde' : 'clique no componente no menu (ou use a tecla dele)'} e <b>arraste na grade</b> de uma ponta à outra. Pontas que se tocam ficam ligadas.</li>
                <li><b>${movel ? 'Toque' : 'Clique'} num componente</b> para mudar o valor; <b>duplo ${movel ? 'toque' : 'clique'}</b> abre os parâmetros do modelo SPICE.</li>
                <li><b>Veja os sinais:</b> nas propriedades, "📈 No osciloscópio".${movel ? ' A gaveta de baixo tem Osciloscópio, Propriedades, Biblioteca e Ajuda: arraste a alça para abrir mais ou menos.' : ''}</li>
                <li><b>Errou?</b> ↶ desfaz (Ctrl+Z). <b>⤢</b> mostra o circuito inteiro.</li>
            </ol>
            <div class="fw-botoes"><button type="button" class="btn btn-primary" data-ok>Entendi</button></div>`;
        document.body.appendChild(d);
        d.querySelector('[data-ok]').addEventListener('click', () => { d.close(); d.remove(); try { localStorage.setItem(CHAVE, '1'); } catch (e) { /* idem */ } });
        d.showModal();
    }
    window.PrimeirosPassos = mostrar;
    window.addEventListener('load', () => setTimeout(() => mostrar(false), 600));
})();
