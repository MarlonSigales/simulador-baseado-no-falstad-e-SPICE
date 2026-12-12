/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Compila um sketch .ino do Arduino Uno/Nano para .hex no próprio navegador, com o avr-gcc do Arduino em WebAssembly
 * (vendor/avr-gcc, @silinx/avr-gcc: avr-gcc 7.3.0 + Arduino AVR core 1.8.8). Os arquivos (~25 MB) só são baixados na
 * primeira compilação e ficam no cache do navegador.
 */

'use strict';

(function (raiz) {
    let pronto = null;
    const BASE = 'vendor/avr-gcc/';
    function carregar() {
        if (!pronto) {
            pronto = import(new URL(BASE + 'src/index.js', document.baseURI).href).then((m) => m.createAvrGcc({
                read: (p) => fetch(new URL(BASE + 'dist/' + p, document.baseURI).href).then((r) => { if (!r.ok) throw new Error(`faltou ${p}`); return r.arrayBuffer(); })
            })).catch((e) => { pronto = null; throw e; });
        }
        return pronto;
    }
    /** Compila: { ok, hex, log, tamanho } */
    async function compilar(codigo, nome = 'sketch.ino') {
        const gcc = await carregar();
        const r = await gcc.buildSketch({ files: { [nome]: codigo } });
        return { ok: !!r.ok, hex: r.hex || '', log: String(r.log || ''), tamanho: r.size };
    }
    raiz.CompiladorIno = { compilar, carregar };
})(window);
