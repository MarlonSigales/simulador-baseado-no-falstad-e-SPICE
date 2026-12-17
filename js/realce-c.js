/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Realce de sintaxe do C/Arduino no editor de firmware, com as cores das IDEs: comentário, diretiva (#include/#define),
 * tipo, palavra de controle, comando do Arduino (pinMode, Serial, delay...), função, constante, variável, número e texto.
 * O texto continua num <textarea> (edição normal); por baixo fica um <pre> com as cores, rolando junto.
 */

'use strict';

(function (raiz) {
    const TIPOS = new Set(('void int long short char float double bool boolean byte word unsigned signed const static volatile struct enum union typedef '
        + 'uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t size_t String auto extern register').split(' '));
    const CONTROLE = new Set('if else for while do switch case default break continue return goto sizeof new delete'.split(' '));
    const CONSTANTES = new Set('HIGH LOW INPUT OUTPUT INPUT_PULLUP INPUT_PULLDOWN LED_BUILTIN true false NULL PI'.split(' '));
    const COMANDOS = new Set(('pinMode digitalWrite digitalRead analogRead analogWrite analogWriteFrequency analogReadResolution delay delayMicroseconds millis micros '
        + 'map constrain random randomSeed min max abs pow sqrt sin cos tan atan atan2 exp log log10 floor ceil round fabs isnan isinf '
        + 'tone noTone pulseIn shiftOut shiftIn attachInterrupt detachInterrupt printf sprintf '
        + 'Serial Wire SPI begin print println available read peek parseInt write attach writeMicroseconds detach setCursor clear home '
        + 'backlight init requestTemperatures getTempCByIndex getTempFByIndex getDeviceCount setResolution readTemperature readHumidity '
        + 'readPressure readAltitude getEvent setPrecision setHeater OneWire DallasTemperature DHT Servo LiquidCrystal LiquidCrystal_I2C '
        + 'Adafruit_BME280 Adafruit_BMP280 Adafruit_SHT4x sensors_event_t setup loop').split(' '));

    const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const sp = (cls, t) => `<span class="cr-${cls}">${esc(t)}</span>`;

    /** HTML com as cores (só spans; o texto é o mesmo, caractere por caractere). */
    function realcar(cod) {
        const re = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(^[ \t]*#[^\n]*)|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(\b(?:0x[0-9a-fA-F]+|\d+\.?\d*(?:[eE][-+]?\d+)?[fFuUlL]*|\.\d+(?:[eE][-+]?\d+)?)\b)|([A-Za-z_]\w*)/gm;
        let html = '', i = 0, m;
        while ((m = re.exec(cod))) {
            html += esc(cod.slice(i, m.index));
            const [t, com, dir, str, numero, id] = m;
            if (com) html += sp('comentario', t);
            else if (dir) {
                // #include <x.h> / #define NOME valor: a diretiva em roxo, o resto realçado de novo
                const d = t.match(/^([ \t]*#\s*\w+)([\s\S]*)$/);
                html += sp('diretiva', d[1]) + (d[2].trim().startsWith('<') ? sp('texto', d[2]) : realcar(d[2]));
            } else if (str) html += sp('texto', t);
            else if (numero) html += sp('numero', t);
            else if (id) {
                const depois = cod.slice(m.index + t.length).match(/^\s*\(/);
                if (TIPOS.has(t)) html += sp('tipo', t);
                else if (CONTROLE.has(t)) html += sp('controle', t);
                else if (CONSTANTES.has(t) || /^[A-Z][A-Z0-9_]+$/.test(t)) html += sp('constante', t);
                else if (COMANDOS.has(t)) html += sp('comando', t);
                else if (depois) html += sp('funcao', t);
                else html += sp('variavel', t);
            } else html += esc(t);
            i = m.index + t.length;
        }
        return html + esc(cod.slice(i)) + '\n';
    }

    /** Põe o realce num <textarea>: cria o <pre> por baixo e acompanha digitação, rolagem e troca do valor por código. */
    function ligar(ta) {
        if (!ta || ta.dataset.realce) return;
        ta.dataset.realce = '1';
        const caixa = document.createElement('div');
        caixa.className = 'cr-editor';
        ta.parentNode.insertBefore(caixa, ta);
        const pre = document.createElement('pre');
        pre.className = 'cr-realce'; pre.setAttribute('aria-hidden', 'true');
        caixa.appendChild(pre); caixa.appendChild(ta);
        const atualizar = () => { pre.innerHTML = realcar(ta.value); pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; };
        ta.addEventListener('input', atualizar);
        ta.addEventListener('scroll', () => { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; });
        // o app troca ta.value direto (abrir firmware, arquivo .ino): intercepta para realçar também
        const d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
        Object.defineProperty(ta, 'value', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); atualizar(); }, configurable: true });
        if (window.ResizeObserver) new ResizeObserver(() => { pre.style.height = ta.offsetHeight + 'px'; }).observe(ta);
        atualizar();
    }

    const API = { realcar, ligar };
    if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.RealceC = API;
})(typeof window !== 'undefined' ? window : globalThis);
