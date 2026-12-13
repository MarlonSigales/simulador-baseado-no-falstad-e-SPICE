// © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
/**
 * Lista de colaboradores (aba "Colaboradores" do painel da direita; não vai no rodapé).
 * Para incluir alguém: acrescente um item em LISTA, com o nome completo.
 */
(function () {
    'use strict';
    const LISTA = [
        { nome: 'Marlon Soares Sigales', papel: 'Autor e desenvolvedor', vinculo: 'Engenharia Agrícola · Centro de Engenharias · UFPel' },
        { nome: 'Alexandre Filgueira', papel: 'Colaborador' },
        { nome: 'Alan Junio da Silva Borela', papel: 'Colaborador' }
    ];
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    function montar() {
        const ul = document.getElementById('lista-colaboradores');
        if (ul) ul.innerHTML = LISTA.map((c) => `<li><b>${esc(c.nome)}</b> — ${esc(c.papel)}${c.vinculo ? `<br><small class="muted">${esc(c.vinculo)}</small>` : ''}</li>`).join('');
        // abas do cartão de ajuda
        document.querySelectorAll('.abas').forEach((abas) => {
            const card = abas.parentElement;
            abas.addEventListener('click', (ev) => {
                const b = ev.target.closest('[data-aba]');
                if (!b) return;
                abas.querySelectorAll('[data-aba]').forEach((x) => { const sim = x === b; x.classList.toggle('ativa', sim); x.setAttribute('aria-selected', sim ? 'true' : 'false'); });
                card.querySelectorAll(':scope > [data-painel]').forEach((p) => { p.hidden = p.dataset.painel !== b.dataset.aba; });
            });
        });
    }
    /** Modo escuro: data-tema="escuro" no <html>, guardado no navegador. */
    function ligarTema() {
        const b = document.getElementById('btn-tema'), raiz = document.documentElement;
        const marcar = () => { const esc = raiz.dataset.tema === 'escuro'; if (b) { b.textContent = esc ? '☀️' : '🌙'; b.title = esc ? 'Voltar ao modo claro' : 'Modo escuro'; } };
        marcar();
        if (b) b.addEventListener('click', () => {
            if (raiz.dataset.tema === 'escuro') delete raiz.dataset.tema; else raiz.dataset.tema = 'escuro';
            try { localStorage.setItem('simfs-tema', raiz.dataset.tema === 'escuro' ? 'escuro' : 'claro'); } catch (e) { /* sem armazenamento */ }
            marcar();
        });
    }
    window.Colaboradores = { LISTA, montar };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligarTema); else ligarTema();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
