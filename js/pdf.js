/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Gerador de PDF próprio, sem bibliotecas: páginas, fontes padrão (Helvetica, Helvetica-Bold, Courier, Symbol, em
 * WinAnsi), imagens JPEG, transparência, marcadores, links internos e campos de assinatura digital vazios (AcroForm /Sig,
 * para assinar no Adobe Acrobat/Reader, Foxit, Okular ou no assinador do gov.br).
 * CtxPDF imita o contexto 2D do canvas (caminhos, arcos, texto, transformações, tracejado), então qualquer função de
 * desenho do simulador desenha direto no PDF, em vetor. svg() interpreta o SVG simples da placa perfurada.
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    // larguras (1/1000 em) dos caracteres 32 a 255 em WinAnsi: métricas padrão das fontes Helvetica (AFM da Adobe)
    const LARG = {
        F1: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
        F2: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]
    };
    // Unicode → código WinAnsi (0x80 a 0x9F) e → glifo da fonte Symbol (letras gregas e sinais que o WinAnsi não tem)
    const WIN = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E,
        0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F, 0x2212: 0x2D, 0x2010: 0x2D, 0x2011: 0x2D, 0x00A0: 0x20, 0x2009: 0x20, 0x202F: 0x20 };
    const SYM = { 'Ω': ['W', 768], 'Δ': ['D', 612], 'π': ['p', 549], 'α': ['a', 631], 'β': ['b', 549], 'γ': ['g', 411], 'δ': ['d', 494], 'ε': ['e', 439], 'θ': ['q', 521], 'λ': ['l', 549], 'σ': ['s', 603], 'τ': ['t', 439], 'φ': ['f', 521],
        'ω': ['w', 686], 'η': ['h', 603], 'ρ': ['r', 549], 'Φ': ['F', 763], 'Σ': ['S', 592], 'Θ': ['Q', 741], 'Λ': ['L', 686], 'Ψ': ['Y', 795], 'ψ': ['y', 686], 'ν': ['n', 521], 'κ': ['k', 549], 'χ': ['c', 549], 'ζ': ['z', 494], 'ξ': ['x', 493],
        '≈': ['\xbb', 549], '≤': ['\xa3', 549], '≥': ['\xb3', 549], '≠': ['\xb9', 549], '→': ['\xae', 987], '←': ['\xac', 987], '↑': ['\xad', 603], '↓': ['\xaf', 603], '↔': ['\xab', 1042], '∞': ['\xa5', 713], '√': ['\xd6', 549], '∫': ['\xf2', 274],
        '∂': ['\xb6', 494], '∑': ['\xe5', 713], '∏': ['\xd5', 823], '⇒': ['\xde', 987], '⇔': ['\xdb', 1042], '∠': ['\xd0', 768], '∝': ['\xb5', 713], '⊥': ['\x5e', 658], '·': ['\xd7', 250], 'ℜ': ['\xc2', 795], '∅': ['\xc6', 823], '∈': ['\xce', 713], '∇': ['\xd1', 713], '∼': ['\x7e', 549], '≡': ['\xba', 549], '′': ['\xa2', 247], '″': ['\xb2', 411], '⊕': ['\xc5', 768], '⊗': ['\xc4', 768], '↵': ['\xbf', 658] };
    // Symbol para o resto: troca por texto equivalente
    const TROCA = { '⚠': '!', '✓': 'v', '✔': 'v', '✗': 'x', '✕': 'x', '✘': 'x', '★': '*', '●': '\u2022', '○': 'o', '■': '#', '□': '[ ]', '▶': '>', '◀': '<', '▲': '^', '▼': 'v', '⏚': '', '\u200b': '', '\ufeff': '' };

    /** Texto em trechos de mesma fonte: [{ f: 'F1'|'F2'|'F3'|'F4', s: bytes latin-1 }] e a largura total (em 1/1000 do tamanho). */
    function trechos(texto, fonte) {
        const out = []; let w = 0;
        const add = (f, ch, lw) => { const u = out[out.length - 1]; if (u && u.f === f) u.s += ch; else out.push({ f, s: ch }); w += lw; };
        for (const c of String(texto ?? '')) {
            if (SYM[c]) { add('F4', SYM[c][0], SYM[c][1]); continue; }
            let t = TROCA[c] !== undefined ? TROCA[c] : c;
            for (const d of t) {
                let k = d.codePointAt(0);
                if (WIN[k] !== undefined) k = WIN[k];
                else if (k > 255) { const n = d.normalize('NFD').codePointAt(0); k = n < 256 ? n : -1; }
                if (k < 32 && k !== -1) k = 32;
                if (k < 0) continue; // caractere sem glifo nas fontes padrão: some
                add(fonte, String.fromCharCode(k), fonte === 'F3' ? 600 : (LARG[fonte] || LARG.F1)[k - 32] || 556);
            }
        }
        return { partes: out, w };
    }
    const largura = (texto, tam, fonte = 'F1') => trechos(texto, fonte).w * tam / 1000;
    const escStr = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
    const n = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? '0' : String(r); };

    // ---------------------------------------------------------------- cores
    const NOMES = { black: '#000', white: '#fff', red: '#f00', green: '#008000', blue: '#00f', gray: '#808080', grey: '#808080', yellow: '#ff0', orange: '#ffa500', silver: '#c0c0c0', navy: '#000080', darkgreen: '#006400', brown: '#a52a2a', purple: '#800080', cyan: '#0ff', magenta: '#f0f', lightgray: '#d3d3d3', darkgray: '#a9a9a9', gold: '#ffd700', pink: '#ffc0cb', teal: '#008080', maroon: '#800000', olive: '#808000', lime: '#0f0' };
    /** '#rgb', '#rrggbb', 'rgb()', 'rgba()', 'hsl()' e nomes → [r, g, b, a] (0..1) ou null para nenhuma. */
    function cor(c) {
        if (c && typeof c === 'object') c = c.cor || '#000'; // gradiente: usa a primeira cor
        c = String(c || '').trim().toLowerCase();
        if (!c || c === 'none' || c === 'transparent') return null;
        if (NOMES[c]) c = NOMES[c];
        let m;
        if (c[0] === '#') {
            const h = c.slice(1), x = h.length <= 4 ? h.split('').map((d) => d + d).join('') : h;
            const a = x.length >= 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1;
            return [parseInt(x.slice(0, 2), 16) / 255, parseInt(x.slice(2, 4), 16) / 255, parseInt(x.slice(4, 6), 16) / 255, a];
        }
        if ((m = /^rgba?\(([^)]+)\)/.exec(c))) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] === undefined ? 1 : p[3]]; }
        if ((m = /^hsla?\(([^)]+)\)/.exec(c))) {
            const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat), h = ((p[0] % 360) + 360) % 360 / 360, s = p[1] / 100, l = p[2] / 100;
            const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? q0 + (q1 - q0) * 6 * t : t < 0.5 ? q1 : t < 2 / 3 ? q0 + (q1 - q0) * (2 / 3 - t) * 6 : q0; };
            const q1 = l < 0.5 ? l * (1 + s) : l + s - l * s, q0 = 2 * l - q1;
            return [f(h + 1 / 3), f(h), f(h - 1 / 3), p[3] === undefined ? 1 : p[3]];
        }
        return [0, 0, 0, 1];
    }

    // ---------------------------------------------------------------- matrizes [a b c d e f]
    const mul = (m, k) => [m[0] * k[0] + m[2] * k[1], m[1] * k[0] + m[3] * k[1], m[0] * k[2] + m[2] * k[3], m[1] * k[2] + m[3] * k[3], m[0] * k[4] + m[2] * k[5] + m[4], m[1] * k[4] + m[3] * k[5] + m[5]];
    const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

    /** Contexto 2D do canvas que escreve operadores de PDF. Coordenadas em pontos, origem no canto de cima, y para baixo. */
    class CtxPDF {
        constructor(pagina) {
            this.pg = pagina; this.ops = pagina.ops; this.base = [1, 0, 0, -1, 0, pagina.h];
            this.pilha = []; this.caminho = []; this.atual = null; this.inicio = null;
            Object.assign(this, { m: [1, 0, 0, 1, 0, 0], fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, font: '10px sans-serif',
                textAlign: 'start', textBaseline: 'alphabetic', globalAlpha: 1, traco: [], lineDashOffset: 0, globalCompositeOperation: 'source-over', shadowBlur: 0, shadowColor: 'transparent', imageSmoothingEnabled: true, direction: 'ltr' });
            this.canvas = { width: pagina.w, height: pagina.h };
        }
        // estado
        save() { this.pilha.push({ m: this.m.slice(), fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, lineCap: this.lineCap, lineJoin: this.lineJoin, font: this.font, textAlign: this.textAlign, textBaseline: this.textBaseline, globalAlpha: this.globalAlpha, traco: this.traco.slice(), lineDashOffset: this.lineDashOffset }); this.ops.push('q'); }
        restore() { const s = this.pilha.pop(); if (!s) return; Object.assign(this, s); this.ops.push('Q'); }
        setTransform(a, b, c, d, e, f) { if (a && typeof a === 'object') ({ a, b, c, d, e, f } = a); this.m = [a, b, c, d, e, f]; }
        resetTransform() { this.m = [1, 0, 0, 1, 0, 0]; }
        getTransform() { const [a, b, c, d, e, f] = this.m; return { a, b, c, d, e, f }; }
        transform(a, b, c, d, e, f) { this.m = mul(this.m, [a, b, c, d, e, f]); }
        translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
        scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
        rotate(a) { const c = Math.cos(a), s = Math.sin(a); this.transform(c, s, -s, c, 0, 0); }
        setLineDash(d) { this.traco = (d || []).filter((x) => isFinite(x)); }
        getLineDash() { return this.traco.slice(); }
        get esc() { return Math.sqrt(Math.abs(this.m[0] * this.m[3] - this.m[1] * this.m[2])) || 1; }
        // caminho (guardado já em coordenadas da página)
        P(x, y) { return ap(mul(this.base, this.m), x, y); }
        beginPath() { this.caminho = []; this.atual = null; this.inicio = null; }
        moveTo(x, y) { const p = this.P(x, y); this.caminho.push(`${n(p[0])} ${n(p[1])} m`); this.atual = [x, y]; this.inicio = [x, y]; }
        lineTo(x, y) { if (!this.atual) return this.moveTo(x, y); const p = this.P(x, y); this.caminho.push(`${n(p[0])} ${n(p[1])} l`); this.atual = [x, y]; }
        bezierCurveTo(x1, y1, x2, y2, x, y) { if (!this.atual) this.moveTo(x1, y1); const a = this.P(x1, y1), b = this.P(x2, y2), c = this.P(x, y); this.caminho.push(`${n(a[0])} ${n(a[1])} ${n(b[0])} ${n(b[1])} ${n(c[0])} ${n(c[1])} c`); this.atual = [x, y]; }
        quadraticCurveTo(cx, cy, x, y) { if (!this.atual) this.moveTo(cx, cy); const [x0, y0] = this.atual; this.bezierCurveTo(x0 + 2 / 3 * (cx - x0), y0 + 2 / 3 * (cy - y0), x + 2 / 3 * (cx - x), y + 2 / 3 * (cy - y), x, y); }
        closePath() { if (this.caminho.length) this.caminho.push('h'); if (this.inicio) this.atual = this.inicio.slice(); }
        rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
        roundRect(x, y, w, h, r) {
            r = Array.isArray(r) ? r[0] || 0 : +r || 0; r = Math.min(Math.abs(r), Math.abs(w) / 2, Math.abs(h) / 2);
            if (!r) return this.rect(x, y, w, h);
            this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
        }
        arcTo(x1, y1, x2, y2, r) {
            if (!this.atual) return this.moveTo(x1, y1);
            const [x0, y0] = this.atual, a = Math.atan2(y0 - y1, x0 - x1), b = Math.atan2(y2 - y1, x2 - x1);
            let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
            const meio = Math.abs(d) / 2, t = r / Math.tan(meio);
            if (!isFinite(t) || meio < 1e-6) return this.lineTo(x1, y1);
            const p1 = [x1 + Math.cos(a) * t, y1 + Math.sin(a) * t], p2 = [x1 + Math.cos(b) * t, y1 + Math.sin(b) * t];
            const bis = a + d / 2, dc = r / Math.sin(meio), c = [x1 + Math.cos(bis) * dc, y1 + Math.sin(bis) * dc];
            this.lineTo(p1[0], p1[1]);
            const a0 = Math.atan2(p1[1] - c[1], p1[0] - c[0]), a1 = Math.atan2(p2[1] - c[1], p2[0] - c[0]);
            let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
            this.arc(c[0], c[1], r, a0, a0 + da, da < 0);
        }
        ellipse(x, y, rx, ry, rot, a0, a1, ccw) {
            let d = a1 - a0;
            if (ccw) { if (d > 0) d = d - Math.ceil(d / (2 * Math.PI)) * 2 * Math.PI; if (d < -2 * Math.PI || a1 - a0 <= -2 * Math.PI) d = -2 * Math.PI; }
            else { if (d < 0) d = d + Math.ceil(-d / (2 * Math.PI)) * 2 * Math.PI; if (d > 2 * Math.PI) d = 2 * Math.PI; }
            const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0), pt = (t) => { const ex = rx * Math.cos(t), ey = ry * Math.sin(t); return [x + ex * cr - ey * sr, y + ex * sr + ey * cr]; };
            const der = (t) => { const ex = -rx * Math.sin(t), ey = ry * Math.cos(t); return [ex * cr - ey * sr, ex * sr + ey * cr]; };
            const p0 = pt(a0);
            if (this.atual) this.lineTo(p0[0], p0[1]); else this.moveTo(p0[0], p0[1]);
            const k = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2))), h = d / k, al = 4 / 3 * Math.tan(h / 4);
            for (let i = 0; i < k; i++) {
                const t0 = a0 + i * h, t1 = t0 + h, q0 = pt(t0), q1 = pt(t1), d0 = der(t0), d1 = der(t1);
                this.bezierCurveTo(q0[0] + al * d0[0], q0[1] + al * d0[1], q1[0] - al * d1[0], q1[1] - al * d1[1], q1[0], q1[1]);
            }
        }
        arc(x, y, r, a0, a1, ccw) { this.ellipse(x, y, Math.abs(r), Math.abs(r), 0, a0, a1, ccw); }
        // pintura
        corOp(estilo, traco) {
            const c = cor(estilo); if (!c) return null;
            const a = c[3] * this.globalAlpha;
            return `${this.pg.doc.alfa(a, traco)}${n(c[0])} ${n(c[1])} ${n(c[2])} ${traco ? 'RG' : 'rg'}`;
        }
        tracoOps() {
            const e = this.esc, lw = Math.max(this.lineWidth * e, 0.05);
            const cap = { butt: 0, round: 1, square: 2 }[this.lineCap] || 0, join = { miter: 0, round: 1, bevel: 2 }[this.lineJoin] || 0;
            const d = this.traco.length ? `[${(this.traco.length % 2 ? this.traco.concat(this.traco) : this.traco).map((v) => n(v * e)).join(' ')}] ${n(this.lineDashOffset * e)} d` : '[] 0 d';
            return `${n(lw)} w ${cap} J ${join} j ${d}`;
        }
        fill(a, b) {
            const regra = (typeof a === 'string' ? a : b) === 'evenodd';
            const c = this.corOp(this.fillStyle, false); if (!c || !this.caminho.length) return;
            this.ops.push(`q ${c} ${this.caminho.join(' ')} ${regra ? 'f*' : 'f'} Q`);
        }
        stroke() {
            const c = this.corOp(this.strokeStyle, true); if (!c || !this.caminho.length || this.lineWidth <= 0) return;
            this.ops.push(`q ${c} ${this.tracoOps()} ${this.caminho.join(' ')} S Q`);
        }
        clip(a) { if (!this.caminho.length) return; this.ops.push(`${this.caminho.join(' ')} ${a === 'evenodd' ? 'W*' : 'W'} n`); }
        fillRect(x, y, w, h) { const s = this.caminho; this.beginPath(); this.rect(x, y, w, h); this.fill(); this.caminho = s; }
        strokeRect(x, y, w, h) { const s = this.caminho; this.beginPath(); this.rect(x, y, w, h); this.stroke(); this.caminho = s; }
        clearRect(x, y, w, h) { const f = this.fillStyle, a = this.globalAlpha; this.fillStyle = '#fff'; this.globalAlpha = 1; this.fillRect(x, y, w, h); this.fillStyle = f; this.globalAlpha = a; }
        isPointInPath() { return false; }
        isPointInStroke() { return false; }
        createLinearGradient() { const g = { cor: null, addColorStop(_, c) { if (!g.cor) g.cor = c; } }; return g; }
        createRadialGradient() { return this.createLinearGradient(); }
        createConicGradient() { return this.createLinearGradient(); }
        createPattern() { return '#999'; }
        // texto
        fonteAtual() {
            const f = String(this.font || ''), m = /(\d+(?:\.\d+)?)px/.exec(f) || /(\d+(?:\.\d+)?)pt/.exec(f);
            const tam = m ? parseFloat(m[1]) * (/pt/.test(m[0]) ? 4 / 3 : 1) : 10;
            const mono = /mono|courier|consolas|menlo/i.test(f), neg = /bold|\b[6-9]00\b/i.test(f);
            return { tam, id: mono ? 'F3' : neg ? 'F2' : 'F1' };
        }
        measureText(t) { const { tam, id } = this.fonteAtual(), w = largura(t, tam, id); return { width: w, actualBoundingBoxAscent: tam * 0.72, actualBoundingBoxDescent: tam * 0.21, fontBoundingBoxAscent: tam * 0.9, fontBoundingBoxDescent: tam * 0.25 }; }
        texto(t, x, y, traco, maxW) {
            const { tam, id } = this.fonteAtual(), tr = trechos(t, id); if (!tr.partes.length) return;
            let w = tr.w * tam / 1000, sx = 1;
            if (maxW && w > maxW) { sx = maxW / w; w = maxW; }
            const al = this.textAlign, dx = al === 'center' ? -w / 2 : (al === 'right' || al === 'end') ? -w : 0;
            const bl = this.textBaseline, dy = bl === 'middle' ? tam * 0.35 : (bl === 'top' || bl === 'hanging') ? tam * 0.75 : (bl === 'bottom' || bl === 'ideographic') ? -tam * 0.22 : 0;
            const M = mul(mul(this.base, this.m), [sx, 0, 0, -1, x + dx, y + dy]);
            const c = this.corOp(traco ? this.strokeStyle : this.fillStyle, traco); if (!c) return;
            const corpo = tr.partes.map((p) => { this.pg.doc.usar(p.f); return `/${p.f} ${n(tam)} Tf (${escStr(p.s)}) Tj`; }).join(' ');
            this.ops.push(`q ${c} ${traco ? this.tracoOps() + ' 1 Tr ' : ''}BT ${M.map(n).join(' ')} Tm ${corpo} ET Q`);
        }
        fillText(t, x, y, maxW) { this.texto(t, x, y, false, maxW); }
        strokeText(t, x, y, maxW) { this.texto(t, x, y, true, maxW); }
        /** Imagem JPEG registrada no documento (doc.imagemJpeg): desenha no retângulo (x, y, w, h). Outras imagens são ignoradas. */
        drawImage(img, x, y, w, h) {
            if (!img || !img.pdfNome) return;
            if (w === undefined) { w = img.w; h = img.h; }
            const p = this.P(x, y + h), M = mul(mul(this.base, this.m), [w, 0, 0, -h, x, y + h]);
            this.ops.push(`q ${this.pg.doc.alfa(this.globalAlpha, false)}${M.map(n).join(' ')} cm /${img.pdfNome} Do Q`); void p;
        }
        getImageData() { return { data: [] }; }
        putImageData() {}
    }

    // ---------------------------------------------------------------- documento
    class Pagina {
        constructor(doc, w, h) { this.doc = doc; this.w = w; this.h = h; this.ops = []; this.anot = []; }
        ctx() { return new CtxPDF(this); }
        /** Campo de assinatura digital vazio (x, y = canto de cima à esquerda, em pontos). */
        assinatura(nome, x, y, w, h) { this.anot.push({ tipo: 'sig', nome, r: [x, this.h - y - h, x + w, this.h - y] }); }
        /** Link interno para outra página (índice da página, a partir de 0). */
        link(destino, x, y, w, h) { this.anot.push({ tipo: 'link', destino, r: [x, this.h - y - h, x + w, this.h - y] }); }
        /** Link externo. */
        url(endereco, x, y, w, h) { this.anot.push({ tipo: 'url', endereco, r: [x, this.h - y - h, x + w, this.h - y] }); }
    }
    class Documento {
        constructor(info = {}) { this.info = info; this.paginas = []; this.imagens = []; this.alfas = new Map(); this.fontes = new Set(['F1']); this.marcadores = []; }
        pagina(w = 842, h = 595) { const p = new Pagina(this, w, h); this.paginas.push(p); return p; }
        usar(f) { this.fontes.add(f); }
        alfa(a, traco) {
            if (!(a < 0.999)) return '';
            const k = Math.round(Math.max(0, a) * 100) / 100;
            if (!this.alfas.has(k)) this.alfas.set(k, 'GA' + this.alfas.size);
            return `/${this.alfas.get(k)} gs `;
        }
        /** Marcador (sumário lateral do leitor) para a página indicada. */
        marcador(titulo, pagina) { this.marcadores.push({ titulo, pagina }); }
        /** Registra um JPEG (bytes) e devolve o objeto para drawImage. */
        imagemJpeg(bytes) {
            const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
            let i = 2, w = 0, h = 0, comp = 3;
            while (i < b.length) {
                if (b[i] !== 0xFF) { i++; continue; }
                const mk = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
                if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) { h = (b[i + 5] << 8) | b[i + 6]; w = (b[i + 7] << 8) | b[i + 8]; comp = b[i + 9]; break; }
                i += 2 + len;
            }
            if (!w || !h) throw new Error('JPEG inválido');
            const img = { pdfNome: 'Im' + this.imagens.length, bytes: b, w, h, comp };
            this.imagens.push(img);
            return img;
        }
        /** Gera o arquivo: Uint8Array. */
        /** Igual a gerar(), com o conteúdo das páginas comprimido (FlateDecode): CompressionStream no navegador, zlib no Node. */
        async gerarComprimido() {
            const textos = this.paginas.map((p) => latin1(p.ops.join('\n')));
            let z = null;
            if (typeof CompressionStream === 'function') z = (b) => new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer().then((a) => new Uint8Array(a));
            else if (nodeJS) { const zl = require('zlib'); z = async (b) => new Uint8Array(zl.deflateSync(b)); }
            if (!z) return this.gerar();
            try { return this.gerar(await Promise.all(textos.map(z))); } catch (e) { return this.gerar(); }
        }
        gerar(comprimidos) {
            const partes = [], objs = [];
            const novo = () => { objs.push(null); return objs.length; };
            const cat = novo(), pags = novo(), infoId = novo();
            const fontesId = {}, DEF = { F1: 'Helvetica', F2: 'Helvetica-Bold', F3: 'Courier', F4: 'Symbol' };
            Object.keys(DEF).forEach((f) => {
                if (!this.fontes.has(f)) return;
                fontesId[f] = novo();
                let tu = '';
                if (f === 'F4') { // ToUnicode: o texto copiado/pesquisado sai como Ω, µ, ≈... e não como W, m, »
                    const h4 = (v) => v.toString(16).toUpperCase().padStart(4, '0'), h2 = (v) => v.toString(16).toUpperCase().padStart(2, '0');
                    const pares = Object.entries(SYM).map(([u, [c]]) => `<${h2(c.charCodeAt(0))}> <${h4(u.codePointAt(0))}>`);
                    const cm = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /SimSymbol def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange ${pares.length} beginbfchar ${pares.join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
                    const id = novo(); objs[id - 1] = { bin: latin1(cm), dic: `<< /Length ${cm.length} >>` }; tu = ` /ToUnicode ${id} 0 R`;
                }
                objs[fontesId[f] - 1] = `<< /Type /Font /Subtype /Type1 /BaseFont /${DEF[f]}${f === 'F4' ? '' : ' /Encoding /WinAnsiEncoding'}${tu} >>`;
            });
            const gsId = {}; this.alfas.forEach((nome, a) => { gsId[nome] = novo(); objs[gsId[nome] - 1] = `<< /Type /ExtGState /ca ${a} /CA ${a} >>`; });
            const imgId = {}; this.imagens.forEach((im) => { imgId[im.pdfNome] = novo(); objs[imgId[im.pdfNome] - 1] = { bin: im.bytes, dic: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /${im.comp === 1 ? 'DeviceGray' : im.comp === 4 ? 'DeviceCMYK' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>` }; });
            const res = `<< /Font << ${Object.entries(fontesId).map(([k, v]) => `/${k} ${v} 0 R`).join(' ')} >>${Object.keys(gsId).length ? ` /ExtGState << ${Object.entries(gsId).map(([k, v]) => `/${k} ${v} 0 R`).join(' ')} >>` : ''}${this.imagens.length ? ` /XObject << ${Object.entries(imgId).map(([k, v]) => `/${k} ${v} 0 R`).join(' ')} >>` : ''} >>`;
            const pgIds = this.paginas.map(() => novo());
            const campos = [];
            this.paginas.forEach((p, k) => {
                const cont = novo(), z = comprimidos && comprimidos[k];
                if (z) objs[cont - 1] = { bin: z, dic: `<< /Length ${z.length} /Filter /FlateDecode >>` };
                else { const b = latin1(p.ops.join('\n')); objs[cont - 1] = { bin: b, dic: `<< /Length ${b.length} >>` }; }
                const anots = p.anot.map((a) => {
                    const id = novo(), r = `[${a.r.map(n).join(' ')}]`;
                    if (a.tipo === 'sig') { objs[id - 1] = `<< /Type /Annot /Subtype /Widget /FT /Sig /T (${escStr(trechos(a.nome, 'F1').partes.map((x) => x.s).join(''))}) /Rect ${r} /F 4 /P ${pgIds[k]} 0 R /MK << /BC [0.03 0.33 0.34] >> >>`; campos.push(id); }
                    else if (a.tipo === 'link') objs[id - 1] = `<< /Type /Annot /Subtype /Link /Rect ${r} /Border [0 0 0] /Dest [${pgIds[a.destino]} 0 R /Fit] >>`;
                    else objs[id - 1] = `<< /Type /Annot /Subtype /Link /Rect ${r} /Border [0 0 0] /A << /S /URI /URI (${escStr(a.endereco)}) >> >>`;
                    return id;
                });
                objs[pgIds[k] - 1] = `<< /Type /Page /Parent ${pags} 0 R /MediaBox [0 0 ${n(p.w)} ${n(p.h)}] /Resources ${res} /Contents ${cont} 0 R${anots.length ? ` /Annots [${anots.map((i) => i + ' 0 R').join(' ')}]` : ''} >>`;
            });
            objs[pags - 1] = `<< /Type /Pages /Kids [${pgIds.map((i) => i + ' 0 R').join(' ')}] /Count ${pgIds.length} >>`;
            let outl = '';
            if (this.marcadores.length) {
                const raizO = novo(), ids = this.marcadores.map(() => novo());
                this.marcadores.forEach((m, i) => { objs[ids[i] - 1] = `<< /Title ${textoPdf(m.titulo)} /Parent ${raizO} 0 R${i ? ` /Prev ${ids[i - 1]} 0 R` : ''}${i < ids.length - 1 ? ` /Next ${ids[i + 1]} 0 R` : ''} /Dest [${pgIds[Math.min(m.pagina, pgIds.length - 1)]} 0 R /Fit] >>`; });
                objs[raizO - 1] = `<< /Type /Outlines /First ${ids[0]} 0 R /Last ${ids[ids.length - 1]} 0 R /Count ${ids.length} >>`;
                outl = ` /Outlines ${raizO} 0 R /PageMode /UseOutlines`;
            }
            objs[cat - 1] = `<< /Type /Catalog /Pages ${pags} 0 R${outl}${campos.length ? ` /AcroForm << /Fields [${campos.map((i) => i + ' 0 R').join(' ')}] /SigFlags 0 >>` : ''} >>`;
            const I = this.info, data = dataPdf(I.data || new Date());
            objs[infoId - 1] = `<< /Title ${textoPdf(I.titulo || '')} /Author ${textoPdf(I.autor || '')} /Subject ${textoPdf(I.assunto || '')} /Keywords ${textoPdf(I.palavras || '')} /Creator ${textoPdf('Simulador de Circuitos (Falstad + SPICE)')} /Producer ${textoPdf('Simulador de Circuitos - gerador de PDF próprio')} /CreationDate (${data}) /ModDate (${data}) >>`;
            // montagem
            let pos = 0; const ofs = [];
            const put = (x) => { const b = typeof x === 'string' ? latin1(x) : x; partes.push(b); pos += b.length; };
            put('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
            objs.forEach((o, i) => {
                ofs.push(pos);
                if (o && typeof o === 'object') { put(`${i + 1} 0 obj\n${o.dic}\nstream\n`); put(o.bin); put('\nendstream\nendobj\n'); }
                else put(`${i + 1} 0 obj\n${o}\nendobj\n`);
            });
            const xref = pos;
            put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${ofs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info ${infoId} 0 R /ID [<${idHex(this)}> <${idHex(this)}>] >>\nstartxref\n${xref}\n%%EOF\n`);
            const out = new Uint8Array(pos); let k = 0; partes.forEach((b) => { out.set(b, k); k += b.length; });
            return out;
        }
    }
    function latin1(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
    /** Texto de metadados em UTF-16BE (aceita qualquer caractere). */
    function textoPdf(t) { let h = 'FEFF'; for (const c of String(t)) { const u = c.codePointAt(0); if (u > 0xFFFF) { const v = u - 0x10000; h += (0xD800 + (v >> 10)).toString(16).padStart(4, '0') + (0xDC00 + (v & 0x3FF)).toString(16).padStart(4, '0'); } else h += u.toString(16).padStart(4, '0'); } return `<${h.toUpperCase()}>`; }
    function dataPdf(d) { const z = (v) => String(v).padStart(2, '0'), o = -d.getTimezoneOffset(); return `D:${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}${o >= 0 ? '+' : '-'}${z(Math.floor(Math.abs(o) / 60))}'${z(Math.abs(o) % 60)}'`; }
    function idHex(doc) { let h = 2166136261; const s = JSON.stringify(doc.info) + doc.paginas.length + doc.paginas.map((p) => p.ops.length).join(','); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return (h.toString(16).padStart(8, '0')).repeat(4); }

    // ---------------------------------------------------------------- SVG simples → contexto
    /**
     * Desenha um SVG (o gerado pelo simulador: svg, g, rect, circle, ellipse, line, polyline, polygon, path, text) no
     * contexto g, com o canto de cima do viewBox em (x, y) e a escala dada (unidades do viewBox → unidades do contexto).
     */
    function svg(g, texto, x = 0, y = 0, escala = 1) {
        const pilha = [{ fill: '#000', stroke: 'none', 'stroke-width': '1', 'font-size': '16', 'text-anchor': 'start', opacity: '1', 'fill-opacity': '1', 'stroke-opacity': '1' }];
        const RE = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|([^<]+)/g;
        const attrs = (s) => { const o = {}; s.replace(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { o[k] = dec(a !== undefined ? a : b); return ''; }); if (o.style) o.style.split(';').forEach((p) => { const [k, v] = p.split(':'); if (k && v !== undefined) o[k.trim()] = v.trim(); }); return o; };
        const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, d) => String.fromCodePoint(parseInt(d, 16))).replace(/&amp;/g, '&');
        const HER = ['fill', 'stroke', 'stroke-width', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'fill-opacity', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin'];
        let ignorar = 0, textoAtual = null;
        g.save(); g.translate(x, y); g.scale(escala, escala);
        const aplicarTransform = (t) => {
            if (!t) return;
            t.replace(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g, (_, f, a) => {
                const v = a.split(/[\s,]+/).filter(Boolean).map(parseFloat);
                if (f === 'matrix') g.transform(...v);
                else if (f === 'translate') g.translate(v[0], v[1] || 0);
                else if (f === 'scale') g.scale(v[0], v[1] === undefined ? v[0] : v[1]);
                else if (f === 'rotate') { if (v.length > 2) { g.translate(v[1], v[2]); g.rotate(v[0] * Math.PI / 180); g.translate(-v[1], -v[2]); } else g.rotate(v[0] * Math.PI / 180); }
                return '';
            });
        };
        const pintar = (st, fechado = true) => {
            const op = parseFloat(st.opacity) || (st.opacity === '0' ? 0 : 1);
            if (st.fill !== 'none' && fechado) { g.globalAlpha = op * (+st['fill-opacity']); g.fillStyle = st.fill; g.fill(st['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero'); }
            if (st.stroke && st.stroke !== 'none') {
                g.globalAlpha = op * (+st['stroke-opacity']); g.strokeStyle = st.stroke; g.lineWidth = parseFloat(st['stroke-width']) || 0;
                g.lineCap = st['stroke-linecap'] || 'butt'; g.lineJoin = st['stroke-linejoin'] || 'miter';
                g.setLineDash(st['stroke-dasharray'] && st['stroke-dasharray'] !== 'none' ? st['stroke-dasharray'].split(/[\s,]+/).map(parseFloat) : []);
                g.stroke();
            }
            g.globalAlpha = 1;
        };
        let m;
        while ((m = RE.exec(texto))) {
            if (m[5] !== undefined) { if (textoAtual && !ignorar) textoAtual.t += dec(m[5]); continue; }
            if (!m[2]) continue;
            const fecha = m[1] === '/', tag = m[2].toLowerCase(), auto = m[4] === '/';
            if (fecha) {
                if (tag === 'title' || tag === 'defs' || tag === 'style' || tag === 'desc' || tag === 'clippath' || tag === 'mask') { ignorar = Math.max(0, ignorar - 1); continue; }
                if (tag === 'text' && textoAtual) { desenharTexto(textoAtual); textoAtual = null; }
                if (tag === 'tspan') continue;
                if (pilha.length > 1) { pilha.pop(); g.restore(); }
                continue;
            }
            if (tag === 'title' || tag === 'defs' || tag === 'style' || tag === 'desc' || tag === 'clippath' || tag === 'mask') { if (!auto) ignorar++; continue; }
            if (ignorar || tag === 'tspan') continue;
            const a = attrs(m[3] || ''), pai = pilha[pilha.length - 1], st = Object.assign({}, pai);
            HER.forEach((k) => { if (a[k] !== undefined) st[k] = a[k]; });
            st.opacity = String((parseFloat(pai.opacity) || 0) * (a.opacity !== undefined ? parseFloat(a.opacity) : 1));
            if (a['fill-rule']) st['fill-rule'] = a['fill-rule'];
            g.save(); pilha.push(st); aplicarTransform(a.transform);
            const N = (k, p = 0) => (a[k] !== undefined ? parseFloat(a[k]) : p);
            if (tag === 'svg' && a.viewBox && pilha.length === 2) { const vb = a.viewBox.split(/[\s,]+/).map(parseFloat); g.translate(-vb[0], -vb[1]); }
            else if (tag === 'rect') { g.beginPath(); g.roundRect(N('x'), N('y'), N('width'), N('height'), N('rx', N('ry'))); pintar(st); }
            else if (tag === 'circle') { g.beginPath(); g.arc(N('cx'), N('cy'), N('r'), 0, 2 * Math.PI); g.closePath(); pintar(st); }
            else if (tag === 'ellipse') { g.beginPath(); g.ellipse(N('cx'), N('cy'), N('rx'), N('ry'), 0, 0, 2 * Math.PI); g.closePath(); pintar(st); }
            else if (tag === 'line') { g.beginPath(); g.moveTo(N('x1'), N('y1')); g.lineTo(N('x2'), N('y2')); pintar(st, false); }
            else if (tag === 'polyline' || tag === 'polygon') {
                const v = String(a.points || '').split(/[\s,]+/).filter(Boolean).map(parseFloat); g.beginPath();
                for (let i = 0; i + 1 < v.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, v[i], v[i + 1]);
                if (tag === 'polygon') g.closePath(); pintar(st, tag === 'polygon' || st.fill !== 'none');
            } else if (tag === 'path') { g.beginPath(); caminhoSvg(g, a.d || ''); pintar(st, true); }
            else if (tag === 'text') { textoAtual = { t: '', x: N('x'), y: N('y'), st, dx: N('dx'), dy: N('dy') }; if (auto) { desenharTexto(textoAtual); textoAtual = null; } }
            if (auto) { pilha.pop(); g.restore(); }
        }
        while (pilha.length > 1) { pilha.pop(); g.restore(); }
        g.restore();
        function desenharTexto(t) {
            const st = t.st, s = t.t.replace(/\s+/g, ' ').trim(); if (!s) return;
            const tam = parseFloat(st['font-size']) || 16, neg = /bold|[6-9]00/.test(st['font-weight'] || '');
            g.font = `${neg ? 'bold ' : ''}${tam}px ${/mono|courier/i.test(st['font-family'] || '') ? 'monospace' : 'Arial'}`;
            g.textAlign = { middle: 'center', end: 'right' }[st['text-anchor']] || 'left';
            const db = st['dominant-baseline']; g.textBaseline = db === 'central' || db === 'middle' ? 'middle' : db === 'hanging' ? 'top' : 'alphabetic';
            g.globalAlpha = parseFloat(st.opacity) * (+st['fill-opacity']);
            if (st.fill !== 'none') { g.fillStyle = st.fill; g.fillText(s, t.x + t.dx, t.y + t.dy); }
            g.globalAlpha = 1;
        }
    }
    /** Comandos de path do SVG (M L H V C S Q T A Z, absolutos e relativos). */
    function caminhoSvg(g, d) {
        const tk = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
        let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0;
        const num = () => parseFloat(tk[i++]);
        while (i < tk.length) {
            if (/[a-zA-Z]/.test(tk[i])) cmd = tk[i++];
            const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
            if (C === 'Z') { g.closePath(); x = sx; y = sy; continue; }
            if (i >= tk.length || /[a-zA-Z]/.test(tk[i])) { if (C !== 'Z') i++; continue; }
            if (C === 'M') { x = ox + num(); y = oy + num(); g.moveTo(x, y); sx = x; sy = y; cmd = rel ? 'l' : 'L'; cx = x; cy = y; }
            else if (C === 'L') { x = ox + num(); y = oy + num(); g.lineTo(x, y); cx = x; cy = y; }
            else if (C === 'H') { x = ox + num(); g.lineTo(x, y); cx = x; cy = y; }
            else if (C === 'V') { y = (rel ? y : 0) + num(); g.lineTo(x, y); cx = x; cy = y; }
            else if (C === 'C') { const a = [ox + num(), oy + num(), ox + num(), oy + num(), ox + num(), oy + num()]; g.bezierCurveTo(...a); cx = a[2]; cy = a[3]; x = a[4]; y = a[5]; }
            else if (C === 'S') { const a = [2 * x - cx, 2 * y - cy, ox + num(), oy + num(), ox + num(), oy + num()]; g.bezierCurveTo(...a); cx = a[2]; cy = a[3]; x = a[4]; y = a[5]; }
            else if (C === 'Q') { const a = [ox + num(), oy + num(), ox + num(), oy + num()]; g.quadraticCurveTo(...a); cx = a[0]; cy = a[1]; x = a[2]; y = a[3]; }
            else if (C === 'T') { const q = [2 * x - cx, 2 * y - cy]; const a = [ox + num(), oy + num()]; g.quadraticCurveTo(q[0], q[1], a[0], a[1]); cx = q[0]; cy = q[1]; x = a[0]; y = a[1]; }
            else if (C === 'A') {
                let rx = Math.abs(num()), ry = Math.abs(num()); const fi = num() * Math.PI / 180, fa = num(), fs = num(), x2 = ox + num(), y2 = oy + num();
                if (!rx || !ry) { g.lineTo(x2, y2); x = x2; y = y2; continue; }
                const c = Math.cos(fi), s = Math.sin(fi), dx = (x - x2) / 2, dy = (y - y2) / 2, x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
                const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
                const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
                const k = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num2 / den)), cxp = k * rx * y1p / ry, cyp = -k * ry * x1p / rx;
                const ccx = c * cxp - s * cyp + (x + x2) / 2, ccy = s * cxp + c * cyp + (y + y2) / 2;
                const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
                const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
                if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
                g.ellipse(ccx, ccy, rx, ry, fi, t1, t1 + dt, !fs);
                x = x2; y = y2; cx = x; cy = y;
            } else i++;
        }
    }

    const API = { Documento, CtxPDF, svg, caminhoSvg, largura, trechos, cor, A4: { w: 841.89, h: 595.28 }, MM: 72 / 25.4 };
    if (nodeJS) module.exports = API; else raiz.PDF = API;
})(typeof window !== 'undefined' ? window : globalThis);
