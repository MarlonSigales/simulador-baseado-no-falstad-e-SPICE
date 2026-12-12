/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 * Regera js/modelos-embutidos.js e modelos/indice.json a partir de modelos/*.lib.   Uso: node tests/gerar-embutidos.js
 * Subpastas de modelos/ (ex.: modelos/bordodynov/ com lib/cmp e lib/sub do LTspice) entram só no índice, como bibliotecas
 * grandes que o app carrega quando o usuário pede (botão na Biblioteca); não vão para a cópia embutida.
 */
'use strict';
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../modelos');
const o = {};
fs.readdirSync(dir).filter((f) => /\.lib$/i.test(f)).forEach((f) => { o[f] = fs.readFileSync(path.join(dir, f), 'utf8'); });
const cab = `/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Cópia embutida de modelos/*.lib (para funcionar também abrindo index.html direto do disco, sem servidor).
 * Gerado a partir dos arquivos .lib: se mudar algum .lib, rode  node tests/gerar-embutidos.js
 */
'use strict';
`;
fs.writeFileSync(path.join(__dirname, '../js/modelos-embutidos.js'), cab + 'var MODELOS_EMBUTIDOS = ' + JSON.stringify(o, null, 1) + ';\nif (typeof module !== \'undefined\' && module.exports) module.exports = MODELOS_EMBUTIDOS;\n');
const EXT = /\.(lib|mod|sub|cir|txt|bjt|dio|mos|jft|res|cap|ind|bead|sp|spi|spice|inc|mdl|sp3|lib1)$/i;
const pastas = {};
fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).forEach((d) => {
    const lista = [];
    const andar = (rel) => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).forEach((e) => {
        const r = rel + '/' + e.name;
        if (e.isDirectory()) andar(r); else if (EXT.test(e.name)) lista.push(r);
    });
    andar(d.name);
    // grupos: até 3 níveis (ex.: bordodynov/lib/cmp e bordodynov/lib/sub viram dois botões); pasta "pacotes" fica de fora
    lista.filter((f) => !/\/pacotes\//.test(f)).sort().forEach((f) => { const k = f.split('/').slice(0, -1).slice(0, 3).join('/'); (pastas[k] = pastas[k] || []).push(f); });
});
fs.writeFileSync(path.join(dir, 'indice.json'), JSON.stringify({ arquivos: Object.keys(o), pastas }, null, 1) + '\n');
Object.entries(pastas).forEach(([k, l]) => console.log(`pasta ${k}: ${l.length} arquivos (carregados sob demanda)`));
console.log('modelos embutidos:', Object.keys(o).join(', '));
