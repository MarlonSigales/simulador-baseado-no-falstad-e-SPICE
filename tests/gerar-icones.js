// Gera js/icones.js com só os ícones usados. Uso: npm i lucide-static (em qualquer pasta) e
//   LUCIDE=<pasta>/node_modules/lucide-static/icons/ node tests/gerar-icones.js js/icones.js
const fs = require('fs'), D = process.env.LUCIDE || '/tmp/luc/node_modules/lucide-static/icons/';
// emoji/símbolo → ícone Lucide (sequências mais longas primeiro)
const MAPA = {
  '🔍▭': 'scan-search', '⚠': 'triangle-alert', '⛔': 'ban', '✕': 'x', '▾': 'chevron-down', '◂': 'arrow-left', '▸': 'chevron-right', '✔': 'check', '📈': 'chart-line', '📊': 'chart-column',
  '✏': 'pencil', '✎': 'pencil-line', '✂': 'scissors', '↖': 'mouse-pointer-2', '▶': 'play', '⏸': 'pause', '⏭': 'skip-forward',
  '⌨': 'keyboard', '📂': 'folder-open', '📁': 'folder', '📄': 'file-text', '💾': 'save', '📦': 'package', '🌐': 'globe', '⏳': 'hourglass',
  '⛶': 'maximize', '⤢': 'maximize-2', '▭': 'rectangle-horizontal', '🟫': 'grid-3x3', '↶': 'undo-2', '↷': 'redo-2',
  '↻': 'refresh-cw', '↺': 'rotate-ccw', '⟲': 'rotate-ccw', '⟳': 'rotate-cw', '🗑': 'trash-2', '🔎': 'search', '🔍': 'zoom-in',
  '⚙': 'settings', '🌙': 'moon', '☀': 'sun', '❄': 'snowflake', '👋': 'hand', '❓': 'circle-help', '👥': 'users',
  '⇋': 'flip-horizontal-2', '⇵': 'flip-vertical-2', '⇄': 'arrow-left-right', '⇅': 'arrow-up-down', '↗': 'external-link',
  '⤓': 'download', '⤒': 'upload', '🖨': 'printer', '📏': 'ruler', '📚': 'library', '✚': 'plus', '⌫': 'delete', '☰': 'menu',
  '🏆': 'trophy', '🏅': 'medal', '🌱': 'sprout', '🔌': 'plug', '🔧': 'wrench', '🔬': 'microscope', '🎛': 'sliders-horizontal',
  '📡': 'radio-tower', '🔁': 'repeat', '💽': 'hard-drive', '💡': 'lightbulb', '⬚': 'square-dashed', '✦': 'sparkle', '⇢': 'arrow-right-from-line',
  '🔥': 'flame', '⊞': 'box', '⇥': 'arrow-right-to-line', '⮤': 'corner-left-up', '⊕': 'bookmark-plus', '⎘': 'file-output', '▦': 'circuit-board', '🌡': 'thermometer', '⚙': 'cog', '⟲': 'rotate-ccw', '✲': 'fan', '⎓': 'battery-charging', '⧉': 'copy', '📋': 'clipboard-paste', '⇲': 'log-in', '⊹': 'crosshair', '∑': 'sigma', '⌖': 'locate-fixed', '⊡': 'app-window'
};
const ICONES = {};
for (const n of new Set(Object.values(MAPA))) {
  const t = fs.readFileSync(D + n + '.svg', 'utf8');
  ICONES[n] = t.slice(t.indexOf('>', t.indexOf('<svg')) + 1, t.lastIndexOf('</svg>')).replace(/\s*\n\s*/g, '').trim();
}
const out = `// © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
// Ícones: Lucide (https://lucide.dev), licença ISC — Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of
// Feather (MIT); all other copyright (c) for Lucide are held by Lucide Contributors 2022. Só os ícones usados (gerado por tests/gerar-icones.js).
/**
 * Ícones em vez de emojis: Icones.svg(nome) devolve o SVG; e tudo o que aparece na tela com um emoji/símbolo do MAPA
 * (textos fixos, botões que mudam de nome, avisos, missões) é trocado na hora pelo ícone (MutationObserver).
 * Em atributos (title, aria-label, placeholder), opções de <select> e textos dentro de SVG o emoji só é retirado.
 */
(function () {
    'use strict';
    if (typeof window === 'undefined') return;
    const ICONES = ${JSON.stringify(ICONES)};
    const MAPA = ${JSON.stringify(MAPA)};
    const chaves = Object.keys(MAPA).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&'));
    const RE = new RegExp('(' + chaves.join('|') + ')\\\\uFE0F?', 'g'), TEM = new RegExp(chaves.join('|'));
    function svg(nome, cls) {
        const c = ICONES[nome];
        return c ? \`<svg class="ic\${cls ? ' ' + cls : ''}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-ic="\${nome}">\${c}</svg>\` : '';
    }
    const tira = (t) => t.replace(RE, '').replace(/^\\s+/, '').replace(/\\s{2,}/g, ' ');
    const PULA = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS', 'CODE', 'PRE']);
    function trocarTexto(n) {
        const t = n.nodeValue;
        if (!t || !TEM.test(t)) return;
        const p = n.parentNode;
        if (!p || PULA.has(p.nodeName)) return;
        if (p.nodeName === 'OPTION' || p.namespaceURI === 'http://www.w3.org/2000/svg' || p.closest && p.closest('svg, select, input')) { n.nodeValue = tira(t); return; }
        const tpl = document.createElement('template');
        tpl.innerHTML = t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(RE, (m, k) => svg(MAPA[k]));
        p.replaceChild(tpl.content, n);
    }
    function trocarAtributos(el) {
        ['title', 'aria-label', 'placeholder'].forEach((a) => { const v = el.getAttribute && el.getAttribute(a); if (v && TEM.test(v)) el.setAttribute(a, tira(v)); });
    }
    function trocar(raiz) {
        if (!raiz) return;
        if (raiz.nodeType === 3) { trocarTexto(raiz); return; }
        if (raiz.nodeType !== 1 || PULA.has(raiz.nodeName)) return;
        trocarAtributos(raiz);
        raiz.querySelectorAll && raiz.querySelectorAll('[title],[aria-label],[placeholder]').forEach(trocarAtributos);
        const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT), lista = [];
        while (w.nextNode()) if (TEM.test(w.currentNode.nodeValue)) lista.push(w.currentNode);
        lista.forEach(trocarTexto);
    }
    function ligar() {
        trocar(document.body);
        if (document.title && TEM.test(document.title)) document.title = tira(document.title);
        new MutationObserver((ms) => ms.forEach((m) => {
            if (m.type === 'characterData') trocarTexto(m.target);
            else if (m.type === 'attributes') trocarAtributos(m.target);
            else m.addedNodes.forEach(trocar);
        })).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder'] });
    }
    window.Icones = { svg, MAPA, ICONES, trocar, tira };
    if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligar); else ligar(); }
})();
`;
fs.writeFileSync(process.argv[2], out);
console.log(Object.keys(ICONES).length, 'ícones');
