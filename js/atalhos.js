// © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
/**
 * Janela "Atalhos": lista as teclas do esquema e da placa perfurada com uma explicação curta.
 * Abre pelo botão ⌨ (topo e janela da placa) ou pela tecla ?.
 */
(function () {
    'use strict';
    const PLACA = [
        ['Ferramentas', [
            ['S, M ou V', 'Selecionar / mover (padrão): arrasta peças, clique num trecho seleciona'],
            ['T', 'Trilha (lápis): clique no pino começa; cada clique fixa um ponto, reto em qualquer direção'],
            ['Backspace ou C', 'Cortar (tesoura): clique numa trilha tira só o vão entre os dois furos (também embaixo de peça)'],
            ['Esc', 'Volta para selecionar (desenhando: para a trilha onde está e volta); não fecha a placa'], ['1', 'Volta para o esquemático (ou o botão Esquemático no topo)']
        ]],
        ['Desenhando uma trilha', [
            ['Clique', 'Fixa um ponto (curva)'],
            ['Duplo clique, botão direito ou Enter', 'Termina a trilha ali'],
            ['J ou roda do mouse', 'Troca de face: embaixo (verde) ↔ fio por cima (laranja)'],
            ['Backspace', 'Volta um ponto'],
            ['Pino/trilha da mesma ligação', 'Clicar nele fecha a trilha']
        ]],
        ['Peças e trechos', [
            ['R', 'Gira a peça selecionada (em volta do meio dos pinos)'],
            ['F', 'Passa a peça para a face de baixo e de volta (azul = embaixo)'],
            ['Delete / Backspace', 'Apaga o trecho selecionado'],
            ['Botão direito num trecho', 'Apaga só aquele trecho'],
            ['Arrastar a linha da trilha', 'Desloca o trecho, também embaixo de peça (no corpo fora da trilha, ou com Alt, arrasta a peça)'],
            ['Shift + clique', 'Põe/tira a peça ou trilha desenhada do grupo'], ['Shift + arrastar no fundo', 'Seleciona por retângulo'],
            ['Arrastar uma peça do grupo', 'Move o grupo todo (peças e trilhas desenhadas); Esc desfaz o grupo'],
            ['Mover/girar peça', 'As trilhas presas nos pinos dela vão junto; voltar a peça volta a trilha como era'],
            ['✂ Tirar pontas soltas', 'Roteamento livre: corta pontas de trilha que não chegam a nada'],
            ['Trilha em vermelho', 'Passa num furo de outra ligação (curto): mova a peça ou corte a trilha'],
            ['Pinos roxos', 'Na ferramenta Trilha, os pinos da mesma ligação do pino clicado']
        ]],
        ['Vista', [
            ['+ / −', 'Zoom'], ['0 ou f', 'Zoom 100 % (placa inteira)'], ['Ctrl + roda', 'Zoom no ponto do mouse'],
            ['Shift + Z', 'Zoom por janela (arraste um retângulo)'], ['Arrastar o fundo', 'Move a vista'],
            ['Ctrl + Z / Ctrl + Y', 'Desfazer / refazer'], ['?', 'Esta janela']
        ]]
    ];
    const ESQUEMA = [
        ['Geral', [
            ['Esc ou espaço', 'Volta para selecionar'], ['Delete / Backspace', 'Apaga a seleção'], ['Setas', 'Move a seleção um passo'],
            ['Ctrl + Z / Ctrl + Y', 'Desfazer / refazer'], ['Ctrl + C / X / V', 'Copiar / recortar / colar'], ['Ctrl + D', 'Duplicar'],
            ['Ctrl + A', 'Selecionar tudo'], ['Ctrl + S / Ctrl + O', 'Salvar / abrir'], ['/', 'Buscar na biblioteca de modelos'], ['?', 'Esta janela']
        ]],
        ['Componente selecionado', [
            ['R ou Tab', 'Gira 90° em volta do centro'], ['X', 'Espelha (esquerda ↔ direita)'], ['Y', 'Espelha (cima ↔ baixo)'],
            ['Duplo clique', 'Abre os parâmetros do modelo']
        ]],
        ['Subcircuitos', [
            ['Botão direito', 'Menu: subcircuitos prontos (aulas) e os seus; sobre uma caixa, editar, salvar ou desagrupar'],
            ['Duplo clique', 'Na caixa do subcircuito, abre o esquemático de dentro'], ['Esc', 'Dentro do subcircuito, volta um nível']
        ]],
        ['Vista', [
            ['+ / −', 'Zoom'], ['0', 'Zoom 1:1'], ['f', 'Enquadrar o circuito todo'], ['Shift + Z', 'Zoom por janela'], ['Ctrl + roda', 'Zoom no ponto do mouse (a roda sozinha rola a página; ligue "Roda = zoom" para o jeito do Falstad)'], ['Duplo clique rápido', 'Abre as propriedades (dois cliques lentos não abrem)'], ['2', 'Abre a placa perfurada']
        ]]
    ];
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const tabela = (grupos) => grupos.map(([titulo, linhas]) => `<h3>${esc(titulo)}</h3><table class="atalhos-tab">${linhas.map(([k, d]) => `<tr><td>${String(k).split(/(\s(?:ou|\/|\+)\s|,\s)/).map((p) => (/^\s(?:ou|\/|\+)\s$|^,\s$/.test(p) ? esc(p) : `<kbd>${esc(p)}</kbd>`)).join('')}</td><td>${esc(d)}</td></tr>`).join('')}</table>`).join('');
    /** Teclas das ferramentas do esquema, tiradas do catálogo (diferencia maiúscula). */
    function ferramentas() {
        const C = window.Componentes;
        if (!C) return [];
        const L = Object.values(C.DEFS).filter((d) => d.tecla && d.tecla.length === 1).map((d) => [d.tecla, d.curto || d.nome]);
        L.sort((a, b) => a[0].toLowerCase().localeCompare(b[0].toLowerCase()) || (a[0] < b[0] ? -1 : 1));
        return [['Ferramentas (sem nada selecionado)', L]];
    }
    function abrir(qual) {
        let d = document.getElementById('dlg-atalhos');
        if (!d) {
            d = document.createElement('dialog');
            d.id = 'dlg-atalhos'; d.className = 'fw-dialogo dlg-atalhos';
            d.innerHTML = `<div class="fw-topo"><h2>⌨ Atalhos do teclado</h2><button type="button" class="link-botao" data-fechar aria-label="Fechar">✕</button></div>
                <div class="abas" role="tablist"><button type="button" role="tab" class="aba" data-aba-at="placa">Placa perfurada</button><button type="button" role="tab" class="aba" data-aba-at="esquema">Esquema</button></div>
                <div data-painel-at="placa">${tabela(PLACA)}</div><div data-painel-at="esquema" hidden>${tabela(ESQUEMA.concat(ferramentas()))}</div>`;
            document.body.appendChild(d);
            d.addEventListener('click', (ev) => {
                if (ev.target.closest('[data-fechar]') || ev.target === d) { d.close(); return; }
                const b = ev.target.closest('[data-aba-at]');
                if (b) mostrar(d, b.dataset.abaAt);
            });
        }
        mostrar(d, qual === 'placa' ? 'placa' : 'esquema');
        if (!d.open) d.showModal();
    }
    function mostrar(d, qual) {
        d.querySelectorAll('[data-aba-at]').forEach((b) => { const s = b.dataset.abaAt === qual; b.classList.toggle('ativa', s); b.setAttribute('aria-selected', s); });
        d.querySelectorAll('[data-painel-at]').forEach((p) => { p.hidden = p.dataset.painelAt !== qual; });
    }
    window.Atalhos = { abrir, PLACA, ESQUEMA };
})();
