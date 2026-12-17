/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Bloco Microcontrolador. Dois modos, ambos sincronizados com o tempo simulado do motor:
 *  - "mcu": firmware em C (estilo Arduino: setup/loop, pinMode, digitalWrite, analogRead, delay, millis, printf...)
 *    interpretado no navegador pelo JSCPP (vendor/jscpp, MIT). A cada passo do motor o firmware anda
 *    "instruções por segundo" × dt passos do interpretador; delay() espera o tempo simulado.
 *  - "arduino": emulação do ATmega328P (Arduino Uno) instrução por instrução com o avr8js (vendor/avr8js, MIT),
 *    rodando o .hex que o Arduino IDE exporta ("Sketch → Exportar binário compilado").
 * Os pinos viram primitivos PINO no motor: saída = fonte (com Rout), entrada = alta impedância (com pull-up opcional).
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const S = nodeJS ? require('./spice.js') : raiz.Spice;
    const P = nodeJS ? require('./placas.js') : raiz.Placas;
    const vendor = (nome, arq) => {
        if (raiz[nome]) return raiz[nome];
        if (nodeJS) { require('vm').runInThisContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'vendor', arq), 'utf8')); return globalThis[nome]; }
        return null;
    };

    // ------------------------------------------------------------ pinos e desenho comum
    const numeroPino = (nome) => {
        const m = String(nome).trim().toUpperCase().match(/^(D|A)?(\d+)$/);
        if (!m) return null;
        return m[1] === 'A' ? 14 + parseInt(m[2], 10) : parseInt(m[2], 10);
    };
    /** Caixa dos blocos com pinos escolhidos: pinos dos lados + VCC (em cima) e GND (embaixo), nos dois últimos lugares. */
    function geometria(nomes) {
        const esq = Math.ceil(nomes.length / 2), dir = nomes.length - esq;
        const h = (Math.max(esq, dir, 1) + 1) * 16, w = 96;
        const offs = nomes.map((_, i) => (i < esq ? [-w / 2 - 16, -h / 2 + 16 * (i + 1)] : [w / 2 + 16, -h / 2 + 16 * (i - esq + 1)]));
        offs.push([16, -h / 2 - 16], [16, h / 2 + 16]);
        return { offs, w, h };
    }
    const fmt = (x) => P.fmtV(x);
    /** Linha de estado embaixo do bloco: alimentação primeiro, depois o firmware. */
    function textoEstado(estado, a, rodando) {
        const al = estado && estado.alim;
        if (al && al.queimou) return { t: 'queimado: ' + al.queimou, c: '#b3261e' };
        if (al && !al.liga) {
            return { t: a.chip ? `sem alimentação: ${a.vcc} = ${fmt(al.vcc)} V (precisa de ${fmt(a.faixa[0])}–${fmt(a.faixa[1])} V)`
                : `sem alimentação: ${a.entrada} = ${fmt(al.vin)} V (use ${fmt(a.faixa[0])}–${fmt(a.faixa[1])} V)`, c: '#b3261e' };
        }
        if (!estado) return { t: '', c: '#409580' };
        if (estado.erro) return { t: 'erro no firmware', c: '#b3261e' };
        if (al && al.aviso) return { t: al.aviso, c: '#c77700' };
        return { t: estado.fim ? 'parado' : rodando, c: '#409580' };
    }
    function desenhar(g, el, info, nomes, titulo, estado) {
        const gm = geometria(nomes), a = alimDe(el), n = nomes.length;
        g.save(); g.translate(el.pos[0], el.pos[1]); g.rotate((el.rot || 0) * Math.PI / 2); if (el.esp) g.scale(-1, 1);
        gm.offs.forEach((o, i) => {
            g.strokeStyle = info.cor(info.v[i]); g.lineWidth = 3; g.beginPath(); g.moveTo(o[0], o[1]);
            if (i < n) g.lineTo(o[0] < 0 ? -gm.w / 2 : gm.w / 2, o[1]); else g.lineTo(o[0], o[1] < 0 ? -gm.h / 2 : gm.h / 2);
            g.stroke();
        });
        g.fillStyle = '#123c3e'; g.strokeStyle = '#085357'; g.lineWidth = 2;
        g.fillRect(-gm.w / 2, -gm.h / 2, gm.w, gm.h); g.strokeRect(-gm.w / 2, -gm.h / 2, gm.w, gm.h);
        g.font = '10px Consolas, monospace'; g.textBaseline = 'middle'; g.fillStyle = '#e8f3ef';
        gm.offs.slice(0, n).forEach((o, i) => { g.textAlign = o[0] < 0 ? 'left' : 'right'; g.fillText(nomes[i], o[0] < 0 ? -gm.w / 2 + 4 : gm.w / 2 - 4, o[1]); });
        g.textAlign = 'center'; g.fillStyle = a.modo === 'ideal' ? '#6f8581' : '#ffd166';
        g.fillText('VCC', 16, -gm.h / 2 + 7); g.fillStyle = '#9fb3ae'; g.fillText('GND', 16, gm.h / 2 - 7);
        g.textAlign = 'right'; g.font = 'bold 11px Segoe UI, Roboto, Arial'; g.fillStyle = '#085357';
        g.fillText(titulo, 8, -gm.h / 2 - 8);
        g.font = '9px Segoe UI, Roboto, Arial';
        const st = textoEstado(estado, a, 'rodando');
        g.fillStyle = st.c; g.fillText(st.t, 8, gm.h / 2 + 9);
        if (a.modo !== 'ideal') { g.fillStyle = '#c77700'; g.textAlign = 'left'; g.fillText(fmt(a.faixa[0]) + '–' + fmt(a.faixa[1]) + ' V', 24, -gm.h / 2 - 8); }
        if (estado && estado.lcd) desenharLcd(g, estado.lcd, gm.h / 2 + 22);
        g.restore();
    }
    /** Modo de alimentação: 'pinos' (VCC/GND ou VIN ligados no circuito), 'usb' (placas com USB) ou 'ideal' (fonte interna, sem ligar nada). */
    function modoAlim(el, a) { const m = el.props.alim || 'pinos'; return m === 'usb' && (!a || a.chip || !a.usb) ? 'pinos' : m; }
    /** Alimentação de um bloco: dados da placa/chip + modo. */
    function alimDe(el) {
        const pl = el.tipo === 'arduino' ? P.PLACAS.atmega328p : placaDe(el);
        const a = P.alimentacao(pl, el.tipo === 'mcu' && !pl ? S.valor(el.props.VDD) || 5 : null);
        return Object.assign({}, a, { modo: modoAlim(el, a), nominal: pl ? pl.vdd : S.valor(el.props.VDD) || 5 });
    }
    const MODELO_DREG = { tipo: 'D', params: { IS: 1e-8, N: 0.2 } }; // diodo quase ideal na saída do regulador (só fornece corrente)
    /** Consumo do chip (resistor VCC–GND, papel 'carga': o Gerente lê a tensão de alimentação nele). */
    function carga(ctx, el, kv, kg, v, i) { ctx.add({ tipo: 'R', nome: el.id + '.carga', nos: [kv, kg], valor: v / Math.max(i, 1e-4) }, { papel: 'carga' }); }
    function primsPinos(el, n, ctx, nomes) {
        const rout = C.num(el.props.Rout), a = alimDe(el), ideal = a.modo === 'ideal';
        const kv = n[nomes.length], kg = n[nomes.length + 1];
        if (!ideal) carga(ctx, el, kv, kg, a.nominal, a.i);
        nomes.forEach((nome, i) => {
            ctx.add({ tipo: 'PINO', nos: [n[i], ideal ? 0 : kg], modo: 'entrada', valor: 0, vdd: a.nominal, rout: rout > 0 && isFinite(rout) ? rout : 0, rpu: S.valor(el.props.Rpu) || 35e3 }, { papel: 'pino' + numeroPino(nome) });
        });
    }

    // ------------------------------------------------------------ firmware em C (JSCPP)
    const FIRMWARE_PADRAO = `// Firmware de exemplo (C, no estilo Arduino).
// Pisca o LED da placa (LED_BUILTIN: D13 no Arduino, GPIO2 no ESP32/NodeMCU, PC13 na Blue Pill)
// e a velocidade depende da tensão em A0 (ligue um potenciômetro).

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  printf("Firmware iniciado\\n");
}

void loop() {
  int leitura = analogRead(A0);          // 0 a 1023 no AVR, 0 a 4095 no ESP32/STM32 (0 V a VDD)
  digitalWrite(LED_BUILTIN, HIGH);
  delay(100 + leitura / 4);
  digitalWrite(LED_BUILTIN, LOW);
  delay(100 + leitura / 4);
}
`;
    const CABECALHO = `#include <microcontrolador.h>
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define DHT11 11
#define DHT22 22
#define AM2302 22
#define DEVICE_DISCONNECTED_C -127
#define SHT4X_HIGH_PRECISION 0
#define SHT4X_MED_PRECISION 1
#define SHT4X_LOW_PRECISION 2
#define SHT4X_NO_HEATER 0
`;
    /** Cabeçalho com as macros dos pinos da placa escolhida (A0, D13, PB5, RB0, GPIO2, PC13, LED_BUILTIN...). */
    function cabecalho(macros) {
        return CABECALHO + Object.entries(macros).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    }
    const MACROS_GENERICO = { A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, LED_BUILTIN: 13 };

    /** Troca as chamadas das bibliotecas do Arduino por funções do HAL, sem mudar o número de linhas. */
    function traduzirArduino(c) {
        c = c.replace(/^[ \t]*#include\s*[<"](Arduino|Servo|LiquidCrystal|LiquidCrystal_I2C|Wire|SPI|OneWire|DallasTemperature|DHT|DHT_U|Adafruit_Sensor|Adafruit_BME280|Adafruit_BMP280|Adafruit_SHT4x)\.h[>"][^\n]*/gm, '');
        c = c.replace(/\bSerial\s*\.\s*(begin|println|print|available|read|peek|parseInt)\s*\(/g, '_serial_$1(');
        const objetos = [];
        // Servo a, b;   →   int a = 1, b = 2;
        let k = 0;
        c = c.replace(/\bServo\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*;/g, (m, nomes) => nomes.split(',').map((n) => n.trim()).map((n) => { objetos.push([n, 'servo']); return `int ${n} = ${++k};`; }).join(' '));
        // LiquidCrystal lcd(12, 11, 5, 4, 3, 2);  /  LiquidCrystal_I2C lcd(0x27, 16, 2);
        c = c.replace(/\bLiquidCrystal(?:_I2C)?\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*;/g, (m, n, a) => { objetos.push([n, 'lcd']); return `int ${n} = _lcd_novo${a.split(',').length}(${a});`; });
        // OneWire ow(2);  DallasTemperature sensores(&ow);  DHT dht(4, DHT22);  → o sensor ligado ao pino é lido direto (sem os bits do protocolo)
        c = c.replace(/\bOneWire\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*;/g, (m, n, a) => `int ${n} = ${a};`);
        c = c.replace(/\bDallasTemperature\s+([A-Za-z_]\w*)\s*\(\s*&?\s*([A-Za-z_]\w*)\s*\)\s*;/g, (m, n, a) => { objetos.push([n, 'dt']); return `int ${n} = ${a};`; });
        c = c.replace(/\bDHT\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*;/g, (m, n, a) => { objetos.push([n, 'dht']); const ar = a.split(',').slice(0, 2); if (ar.length < 2) ar.push('DHT11'); return `int ${n} = _dht_novo(${ar.join(',')});`; });
        // Adafruit_BME280 bme;  /  Adafruit_BMP280 bmp;  (I²C)
        c = c.replace(/\bAdafruit_BM([EP])280\s+([A-Za-z_]\w*)\s*;/g, (m, t, n) => { objetos.push([n, 'bme']); return `int ${n} = _bme_novo(${t === 'E' ? 1 : 0});`; });
        // Adafruit_SHT4x sht4 = Adafruit_SHT4x();  sensors_event_t umid, temp;  sht4.getEvent(&umid, &temp);  temp.temperature  umid.relative_humidity
        c = c.replace(/\bAdafruit_SHT4x\s+([A-Za-z_]\w*)\s*(?:=\s*Adafruit_SHT4x\s*\(\s*\))?\s*;/g, (m, n) => { objetos.push([n, 'sht']); return `int ${n} = _sht_novo(0);`; });
        c = c.replace(/\bsensors_event_t\s+([^;]+);/g, (m, l) => `int ${l.split(',').map((x) => x.trim() + ' = 0').join(', ')};`);
        const eventos = [];
        c = c.replace(/\b([A-Za-z_]\w*)\s*\.\s*getEvent\s*\(\s*&\s*(\w+)\s*,\s*&\s*(\w+)\s*\)/g, (m, o, h, t) => { eventos.push([o, h, t]); return `_sht_getEvent(${o})`; });
        eventos.forEach(([o, h, t]) => {
            c = c.replace(new RegExp(`\\b${h}\\s*\\.\\s*relative_humidity\\b`, 'g'), `_sht_h(${o})`);
            c = c.replace(new RegExp(`\\b${t}\\s*\\.\\s*temperature\\b`, 'g'), `_sht_t(${o})`);
        });
        objetos.forEach(([n, tipo]) => {
            c = c.replace(new RegExp(`\\b${n}\\s*\\.\\s*(\\w+)\\s*\\(\\s*\\)`, 'g'), `_${tipo}_$1(${n})`);
            c = c.replace(new RegExp(`\\b${n}\\s*\\.\\s*(\\w+)\\s*\\(`, 'g'), `_${tipo}_$1(${n}, `);
        });
        // o interpretador não escolhe sobrecarga pelo número de argumentos: os padrões das bibliotecas vão explícitos
        c = c.replace(/\b_bme_begin\(\s*(\w+)\s*\)/g, '_bme_begin($1, 0x77)'); // begin() sem endereço = 0x77, como na Adafruit
        c = c.replace(/\b_dht_readTemperature\(\s*(\w+)\s*,/g, '_dht_readTemperatureF($1,');
        return c;
    }

    class FirmwareC {
        constructor(codigo, opcoes) {
            this.codigo = codigo;
            this.op = opcoes; // { vdd, ips }
            this.serial = '';
            this.pinos = {};   // número → { modo, alto, pwm }
            this.t = 0; this.ate = 0; this.orcamento = 0;
            this.erro = ''; this.fim = false;
            this.lerTensao = () => 0;
            this.lerDigital = () => null;
            this.lerI2C = () => null;
            this.linhasCab = 0;
            this.entrada = []; this.servos = {}; this.lcd = null;
            try { this.compilar(); } catch (e) { this.erro = this.ajustarLinha(e.message); }
        }
        /** Mensagem curta em português, com a linha do código do usuário (sem o cabeçalho que o app põe antes). */
        ajustarLinha(msg) {
            msg = String(msg);
            const lc = msg.match(/line (\d+) \(column (\d+)\)/i), achou = msg.match(/but (.+?) found/);
            if (lc) {
                const l = Math.max(1, lc[1] - this.linhasCab);
                return `Erro de sintaxe na linha ${l}, coluna ${lc[2]}${achou ? `: não esperava ${achou[1]} ali` : ''}.`;
            }
            const rt = msg.match(/^(\d+):(\d+) (.*)/s);
            if (rt) {
                const txt = rt[3].replace(/variable (\S+) does not exist/, '"$1" não existe (variável ou função não declarada)')
                    .replace(/No matching function/i, 'nenhuma função com esses parâmetros').split('\n')[0];
                return `Erro na linha ${Math.max(1, rt[1] - this.linhasCab)}, coluna ${rt[2]}: ${txt}`;
            }
            return msg.replace(/line (\d+)/gi, (m, l) => `linha ${Math.max(1, l - this.linhasCab)}`).replace(/^ERROR: /, '').split('\n')[0];
        }
        pino(p) { if (!this.pinos[p]) this.pinos[p] = { modo: 'entrada', alto: false, pwm: null }; return this.pinos[p]; }
        compilar() {
            const L = vendor('JSCPPLib', 'jscpp/jscpp.min.js');
            if (!L) throw new Error('Interpretador C (vendor/jscpp) não carregou');
            const eu = this;
            const hal = {
                load(rt) {
                    const I = rt.intTypeLiteral, V = rt.voidTypeLiteral, D = rt.doubleTypeLiteral, g = 'global';
                    // NAN em float/double (como no C): o interpretador recusa por "overflow"; deixa passar só nos tipos de ponto flutuante
                    const inr = rt.inrange.bind(rt);
                    rt.inrange = (t, v, msg) => (Number.isNaN(v) && rt.isFloatType && rt.isFloatType(t) ? true : inr(t, v, msg));
                    const an = eu.op.an || ((p) => (p < 14 ? p + 14 : p)); // analogRead(0) = A0, como no Arduino
                    const adcMax = eu.op.adcMax || 1023;
                    rt.regFunc((rt, _t, p, m) => { const q = eu.pino(p.v); q.modo = m.v === 1 ? 'saida' : m.v === 2 ? 'pullup' : 'entrada'; q.pwm = null; }, g, 'pinMode', [I, I], V);
                    rt.regFunc((rt, _t, p, v) => { const q = eu.pino(p.v); q.pwm = null; if (q.modo === 'saida') q.alto = !!v.v; else q.modo = v.v ? 'pullup' : 'entrada'; }, g, 'digitalWrite', [I, I], V);
                    rt.regFunc((rt, _t, p) => rt.val(I, eu.lerTensao(p.v) > eu.op.vdd / 2 ? 1 : 0), g, 'digitalRead', [I], I);
                    rt.regFunc((rt, _t, p) => rt.val(I, Math.max(0, Math.min(adcMax, Math.round(eu.lerTensao(an(p.v)) / eu.op.vdd * adcMax)))), g, 'analogRead', [I], I);
                    rt.regFunc((rt, _t, p, v) => { const q = eu.pino(p.v); q.modo = 'saida'; q.pwm = Math.max(0, Math.min(255, v.v)) / 255; }, g, 'analogWrite', [I, I], V);
                    // frequência do PWM do pino (ESP32: analogWriteFrequency; o padrão aqui é 490 Hz, como no Uno/Nano)
                    rt.regFunc((rt, _t, p, f) => { eu.pino(p.v).freq = Math.max(1, Math.min(100000, f.v)); }, g, 'analogWriteFrequency', [I, I], V);
                    rt.regFunc((rt, _t, ms) => { eu.ate = eu.t + Math.max(0, ms.v) * 1e-3; }, g, 'delay', [I], V);
                    rt.regFunc((rt, _t, us) => { eu.ate = eu.t + Math.max(0, us.v) * 1e-6; }, g, 'delayMicroseconds', [I], V);
                    rt.regFunc((rt) => rt.val(I, Math.floor(eu.t * 1e3) | 0), g, 'millis', [], I);
                    rt.regFunc((rt) => rt.val(I, Math.floor(eu.t * 1e6) | 0), g, 'micros', [], I);
                    rt.regFunc((rt, _t, x, a, b, c, d) => rt.val(I, Math.trunc((x.v - a.v) * (d.v - c.v) / (b.v - a.v) + c.v)), g, 'map', [I, I, I, I, I], I);
                    rt.regFunc((rt, _t, x, a, b) => rt.val(I, Math.max(a.v, Math.min(b.v, x.v))), g, 'constrain', [I, I, I], I);
                    rt.regFunc((rt, _t, a, b) => rt.val(I, a.v + Math.floor(Math.random() * (b.v - a.v))), g, 'random', [I, I], I);
                    rt.regFunc((rt) => rt.val(D, eu.t), g, 'tempo', [], D); // tempo simulado em segundos (extra)
                    // Serial do Arduino (Serial.begin/print/println viram estas funções antes de compilar; a saída vai para o monitor serial)
                    const P = rt.normalPointerType(rt.charTypeLiteral), escr = (t) => { eu.serial = (eu.serial + t).slice(-8000); };
                    const txt = (rt, x) => rt.getStringFromCharArray(x).replace(/\x01([0-9a-f]{5})/g, (m, h) => String.fromCodePoint(parseInt(h, 16)));
                    const num = (x) => (Number.isNaN(x) ? 'nan' : Number.isInteger(x) ? String(x) : x.toFixed(2)); // como o Arduino: 2 casas e "nan"
                    rt.regFunc(() => {}, g, '_serial_begin', [I], V);
                    [['_serial_print', ''], ['_serial_println', '\r\n']].forEach(([nome, fim]) => {
                        rt.regFunc((rt, _t, x) => escr(num(x.v) + fim), g, nome, [I], V);
                        rt.regFunc((rt, _t, x) => escr(num(x.v) + fim), g, nome, [D], V);
                        rt.regFunc((rt, _t, x) => escr(num(x.v) + fim), g, nome, [rt.floatTypeLiteral], V); // float também (senão fica ambíguo)
                        rt.regFunc((rt, _t, x) => escr(String.fromCharCode(x.v) + fim), g, nome, [rt.charTypeLiteral], V); // Serial.print('a')
                        rt.regFunc((rt, _t, x) => escr(txt(rt, x) + fim), g, nome, [P], V);
                    });
                    rt.regFunc(() => escr('\r\n'), g, '_serial_println', [], V);
                    rt.regFunc((rt) => rt.val(I, eu.entrada.length), g, '_serial_available', [], I);
                    rt.regFunc((rt) => rt.val(I, eu.entrada.length ? eu.entrada.shift() : -1), g, '_serial_read', [], I);
                    rt.regFunc((rt) => rt.val(I, eu.entrada.length ? eu.entrada[0] : -1), g, '_serial_peek', [], I);
                    rt.regFunc((rt) => { // lê o próximo número inteiro que chegou (como Serial.parseInt)
                        while (eu.entrada.length && !/[-0-9]/.test(String.fromCharCode(eu.entrada[0]))) eu.entrada.shift();
                        let t = ''; while (eu.entrada.length && /[-0-9]/.test(String.fromCharCode(eu.entrada[0]))) t += String.fromCharCode(eu.entrada.shift());
                        return rt.val(I, parseInt(t, 10) || 0);
                    }, g, '_serial_parseInt', [], I);
                    // Servo: pulso de 0,5 a 2,5 ms a cada 20 ms no pino (como a biblioteca Servo do Arduino)
                    rt.regFunc((rt, _t, s, p) => { eu.servos[s.v] = { pino: p.v, us: 1500 }; const q = eu.pino(p.v); q.modo = 'saida'; q.servo = 1500e-6; return rt.val(I, p.v); }, g, '_servo_attach', [I, I], I);
                    const servoUs = (s, us) => { const sv = eu.servos[s]; if (!sv) return; sv.us = Math.max(500, Math.min(2500, us)); eu.pino(sv.pino).servo = sv.us * 1e-6; };
                    rt.regFunc((rt, _t, s, a) => servoUs(s.v, a.v <= 180 ? 544 + (2400 - 544) * a.v / 180 : a.v), g, '_servo_write', [I, I], V);
                    rt.regFunc((rt, _t, s, us) => servoUs(s.v, us.v), g, '_servo_writeMicroseconds', [I, I], V);
                    rt.regFunc((rt, _t, s) => rt.val(I, eu.servos[s.v] ? Math.round((eu.servos[s.v].us - 544) * 180 / (2400 - 544)) : 0), g, '_servo_read', [I], I);
                    rt.regFunc((rt, _t, s) => { const sv = eu.servos[s.v]; if (sv) eu.pino(sv.pino).servo = null; delete eu.servos[s.v]; }, g, '_servo_detach', [I], V);
                    // DS18B20 (DallasTemperature) e DHT11/DHT22: o valor vem do bloco sensor ligado ao pino (eu.lerDigital); sem sensor,
                    // sem alimentação ou sem pull-up no fio de dados → −127 (DS18B20) ou NAN (DHT), como nas bibliotecas
                    const dsT = (pino) => { const r = eu.lerDigital(pino, 'ds18b20'); return r ? r.lista.map((x) => Math.round(Math.max(-55, Math.min(125, x.temp)) * 16) / 16) : []; };
                    rt.regFunc(() => {}, g, '_dt_begin', [I], V);
                    rt.regFunc(() => {}, g, '_dt_setResolution', [I, I], V);
                    rt.regFunc((rt, _t, s) => { eu.ate = eu.t + 0.75; }, g, '_dt_requestTemperatures', [I], V); // conversão de 12 bits: 750 ms
                    const dsLer = (s, i) => { const l = dsT(s); return l[i] !== undefined ? l[i] : -127; };
                    rt.regFunc((rt, _t, s, i) => rt.val(D, dsLer(s.v, i.v)), g, '_dt_getTempCByIndex', [I, I], D);
                    rt.regFunc((rt, _t, s, i) => { const t = dsLer(s.v, i.v); return rt.val(D, t === -127 ? -196.6 : t * 9 / 5 + 32); }, g, '_dt_getTempFByIndex', [I, I], D);
                    rt.regFunc((rt, _t, s) => rt.val(I, dsT(s.v).length), g, '_dt_getDeviceCount', [I], I);
                    eu.dhts = {};
                    rt.regFunc((rt, _t, p, tp) => { const k = Object.keys(eu.dhts).length + 1; eu.dhts[k] = { pino: p.v, tipo: tp.v }; return rt.val(I, k); }, g, '_dht_novo', [I, I], I);
                    rt.regFunc(() => {}, g, '_dht_begin', [I], V);
                    const dhtLer = (k, campo) => {
                        const d = eu.dhts[k], r = d && eu.lerDigital(d.pino, 'dht');
                        if (!r || !r.lista.length) return NaN;
                        const v = r.lista[0][campo];
                        return d.tipo === 11 ? Math.round(campo === 'umid' ? Math.max(20, Math.min(90, v)) : Math.max(0, Math.min(50, v))) : Math.round(v * 10) / 10;
                    };
                    rt.regFunc((rt, _t, k) => rt.val(D, dhtLer(k.v, 'temp'), false, true), g, '_dht_readTemperature', [I], D);
                    rt.regFunc((rt, _t, k, f) => { const t = dhtLer(k.v, 'temp'); return rt.val(D, f.v ? t * 9 / 5 + 32 : t, false, true); }, g, '_dht_readTemperatureF', [I, I], D);
                    rt.regFunc((rt, _t, k) => rt.val(D, dhtLer(k.v, 'umid'), false, true), g, '_dht_readHumidity', [I], D);
                    rt.regFunc((rt, _t, x) => rt.val(I, Number.isNaN(x.v) ? 1 : 0), g, 'isnan', [D], I);
                    rt.regFunc((rt, _t, x) => rt.val(I, Number.isNaN(x.v) ? 1 : 0), g, 'isnan', [rt.floatTypeLiteral], I);
                    // BME280/BMP280 (Adafruit): o módulo com SDA/SCL em pinos deste microcontrolador e o endereço certo responde
                    eu.bmes = {};
                    rt.regFunc((rt, _t, e) => { const k = Object.keys(eu.bmes).length + 1; eu.bmes[k] = { umid: !!e.v, end: null }; return rt.val(I, k); }, g, '_bme_novo', [I], I);
                    const bmeAchar = (k) => { const b = eu.bmes[k]; if (!b || b.end === null) return null; const r = eu.lerI2C(b.umid ? 'bme280' : 'bmp280', b.end); return r && r.lista[0]; };
                    const bmeBegin = (k, end) => { const b = eu.bmes[k]; if (!b) return 0; b.end = end; return bmeAchar(k) ? 1 : 0; };
                    rt.regFunc((rt, _t, k, a) => rt.val(I, bmeBegin(k.v, a.v)), g, '_bme_begin', [I, I], I);
                    const bmeV = (k, f) => { const d = bmeAchar(k); return d ? f(d) : NaN; };
                    rt.regFunc((rt, _t, k) => rt.val(D, bmeV(k.v, (d) => Math.round(d.temp * 100) / 100), false, true), g, '_bme_readTemperature', [I], D);
                    rt.regFunc((rt, _t, k) => rt.val(D, eu.bmes[k.v] && eu.bmes[k.v].umid ? bmeV(k.v, (d) => Math.round(d.umid * 100) / 100) : NaN, false, true), g, '_bme_readHumidity', [I], D);
                    rt.regFunc((rt, _t, k) => rt.val(D, bmeV(k.v, (d) => Math.round(d.pressao * 100) / 100), false, true), g, '_bme_readPressure', [I], D);
                    rt.regFunc((rt, _t, k, p0) => rt.val(D, bmeV(k.v, (d) => 44330 * (1 - Math.pow(d.pressao / 100 / p0.v, 0.1903))), false, true), g, '_bme_readAltitude', [I, D], D);
                    // SHT4x (Adafruit_SHT4x): getEvent() guarda a medida; temp.temperature e umid.relative_humidity leem dela
                    eu.shts = {};
                    rt.regFunc((rt) => { const k = Object.keys(eu.shts).length + 1; eu.shts[k] = { med: null }; return rt.val(I, k); }, g, '_sht_novo', [I], I);
                    const shtAchar = () => { const r = eu.lerI2C('sht4x', 0x44); return r && r.lista[0]; };
                    rt.regFunc((rt) => rt.val(I, shtAchar() ? 1 : 0), g, '_sht_begin', [I], I);
                    rt.regFunc(() => {}, g, '_sht_setPrecision', [I, I], V);
                    rt.regFunc(() => {}, g, '_sht_setHeater', [I, I], V);
                    rt.regFunc((rt, _t, k) => { const d = shtAchar(), o = eu.shts[k.v]; if (o) o.med = d ? { t: Math.round(d.temp * 100) / 100, h: Math.round(Math.max(0, Math.min(100, d.umid)) * 100) / 100 } : null; eu.ate = eu.t + 0.0083; return rt.val(I, d ? 1 : 0); }, g, '_sht_getEvent', [I], I);
                    rt.regFunc((rt, _t, k) => { const o = eu.shts[k.v]; return rt.val(D, o && o.med ? o.med.t : NaN, false, true); }, g, '_sht_t', [I], D);
                    rt.regFunc((rt, _t, k) => { const o = eu.shts[k.v]; return rt.val(D, o && o.med ? o.med.h : NaN, false, true); }, g, '_sht_h', [I], D);
                    // LiquidCrystal (e LiquidCrystal_I2C): o texto aparece no visor desenhado no bloco e no painel
                    const lcdNovo = (rt) => { eu.lcd = { col: 16, lin: 2, x: 0, y: 0, txt: [' '.repeat(16), ' '.repeat(16)] }; return rt.val(I, 1); };
                    [3, 6, 7, 10, 11].forEach((n) => rt.regFunc(lcdNovo, g, '_lcd_novo' + n, new Array(n).fill(I), I)); // I2C, 4 bits, 4 bits com RW, 8 bits
                    rt.regFunc((rt, _t, l, c, r) => { const d = eu.lcd; if (!d) return; d.col = c.v; d.lin = r.v; d.txt = Array.from({ length: r.v }, () => ' '.repeat(c.v)); d.x = 0; d.y = 0; }, g, '_lcd_begin', [I, I, I], V);
                    rt.regFunc(() => {}, g, '_lcd_init', [I], V);
                    rt.regFunc(() => {}, g, '_lcd_backlight', [I], V);
                    rt.regFunc((rt, _t, l) => { const d = eu.lcd; if (!d) return; d.txt = d.txt.map(() => ' '.repeat(d.col)); d.x = 0; d.y = 0; }, g, '_lcd_clear', [I], V);
                    rt.regFunc((rt, _t, l) => { const d = eu.lcd; if (d) { d.x = 0; d.y = 0; } }, g, '_lcd_home', [I], V);
                    rt.regFunc((rt, _t, l, c, r) => { const d = eu.lcd; if (d) { d.x = c.v; d.y = Math.min(d.lin - 1, r.v); } }, g, '_lcd_setCursor', [I, I, I], V);
                    const lcdTxt = (t) => { const d = eu.lcd; if (!d) return; let ln = d.txt[d.y] || ''; for (const ch of t) { if (d.x < d.col) ln = ln.slice(0, d.x) + ch + ln.slice(d.x + 1); d.x++; } d.txt[d.y] = ln; };
                    rt.regFunc((rt, _t, l, x) => lcdTxt(num(x.v)), g, '_lcd_print', [I, I], V);
                    rt.regFunc((rt, _t, l, x) => lcdTxt(num(x.v)), g, '_lcd_print', [I, D], V);
                    rt.regFunc((rt, _t, l, x) => lcdTxt(txt(rt, x)), g, '_lcd_print', [I, P], V);
                }
            };
            const config = {
                stdio: { drain: () => '', write: (s) => { eu.serial = (eu.serial + String(s).replace(/\x01([0-9a-f]{5})/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))).slice(-8000); } },
                includes: Object.assign({}, L.includes, { 'microcontrolador.h': hal, 'stdio.h': L.includes.cstdio, 'stdlib.h': L.includes.cstdlib, 'math.h': L.includes.cmath }),
                unsigned_overflow: 'warn'
            };
            const rt = new L.CRuntime(config);
            const cab = cabecalho(this.op.macros || MACROS_GENERICO);
            this.linhasCab = cab.split('\n').length - 1;
            // Bibliotecas do Arduino em C: Serial.xxx( → _serial_xxx(, objetos Servo/LiquidCrystal viram números e os métodos
            // viram funções (_servo_write(s, 90)...). As trocas não mudam o número de linhas (erros continuam na linha certa).
            const cod = traduzirArduino(this.codigo);
            let fonte = cab + cod;
            if (!/\bint\s+main\s*\(/.test(cod)) fonte += '\nint main() { setup(); while (1) { loop(); } return 0; }\n';
            // o pré-processador do JSCPP mexe dentro das aspas (troca macros, cola ", " e trava com acentos): os textos saem
            // antes e voltam depois, com cada acento como \x01 + código (5 dígitos hexadecimais), que as funções de impressão decodificam
            const textos = [];
            fonte = fonte.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"((?:\\.|[^"\\\n])*)"/g, (m, corpo) => {
                if (corpo === undefined) return m;
                textos.push(corpo); return `"__TXT${textos.length - 1}__"`;
            });
            fonte = L.preprocessor.parse(rt, fonte);
            const ascii = (t) => t.replace(/[^\x00-\x7f]/g, (ch) => '\\x01' + ch.codePointAt(0).toString(16).padStart(5, '0'));
            fonte = fonte.replace(/"__TXT(\d+)__"/g, (m, k) => `"${ascii(textos[k])}"`);
            const res = L.PEGUtil.parse(L.ast, fonte);
            if (res.error) throw new Error(L.PEGUtil.errorMessage(res.error, true));
            const it = new L.Interpreter(rt);
            const gen = it.run(res.ast, fonte);
            while (!gen.next().done);
            this.main = rt.getFunc('global', 'main', [])(rt, null);
        }
        /** Roda o firmware até o tempo t (chamado depois de cada passo do motor). */
        avancar(t, dt) {
            this.t = t;
            if (this.erro || this.fim || !this.main) return;
            this.orcamento = Math.min(this.orcamento + this.op.ips * dt, 200000);
            try {
                while (this.orcamento >= 1 && this.t >= this.ate) {
                    this.orcamento--;
                    if (this.main.next().done) { this.fim = true; break; }
                }
                if (this.t < this.ate) this.orcamento = 0; // dormindo no delay(): não acumula
            } catch (e) { this.erro = this.ajustarLinha(e.message); }
        }
        /** Estado elétrico de um pino: { modo, alto } (PWM a 490 Hz como o Arduino). */
        saida(num, t) {
            const q = this.pinos[num];
            if (!q) return { modo: 'entrada', alto: false };
            if (q.servo && q.modo === 'saida') return { modo: 'saida', alto: (t % 0.02) < q.servo };
            if (q.pwm !== null && q.modo === 'saida') return { modo: 'saida', alto: ((t * (q.freq || 490)) % 1) < q.pwm };
            return { modo: q.modo, alto: q.alto };
        }
    }

    // ------------------------------------------------------------ ATmega328P (avr8js)
    function lerHex(txt) {
        const prog = new Uint8Array(0x8000);
        let base = 0, achou = false;
        String(txt).split(/\r?\n/).forEach((l) => {
            l = l.trim();
            if (!l.startsWith(':')) return;
            const b = l.slice(1).match(/../g).map((x) => parseInt(x, 16));
            const n = b[0], end = (b[1] << 8) | b[2], tipo = b[3];
            if (tipo === 0) { for (let i = 0; i < n; i++) if (base + end + i < prog.length) prog[base + end + i] = b[4 + i]; achou = true; }
            else if (tipo === 2) base = ((b[4] << 8) | b[5]) << 4;
            else if (tipo === 4) base = ((b[4] << 8) | b[5]) << 16;
        });
        if (!achou) throw new Error('Arquivo .hex vazio ou inválido');
        return new Uint16Array(prog.buffer);
    }

    class Atmega328 {
        constructor(hex, opcoes) {
            this.op = opcoes; // { vdd, clock }
            this.serial = ''; this.erro = ''; this.fim = false; this.t = 0;
            this.lerTensao = () => 0;
            try {
                const A = vendor('AVR8', 'avr8js/avr8js.min.js');
                if (!A) throw new Error('Emulador AVR (vendor/avr8js) não carregou');
                this.A = A;
                this.cpu = new A.CPU(lerHex(hex));
                this.timers = [new A.AVRTimer(this.cpu, A.timer0Config), new A.AVRTimer(this.cpu, A.timer1Config), new A.AVRTimer(this.cpu, A.timer2Config)];
                this.portas = { B: new A.AVRIOPort(this.cpu, A.portBConfig), C: new A.AVRIOPort(this.cpu, A.portCConfig), D: new A.AVRIOPort(this.cpu, A.portDConfig) };
                this.usart = new A.AVRUSART(this.cpu, A.usart0Config, this.op.clock);
                this.usart.onByteTransmit = (b) => { this.serial = (this.serial + String.fromCharCode(b)).slice(-8000); };
                this.adc = new A.AVRADC(this.cpu, A.adcConfig);
                this.adc.avcc = this.op.vdd;
            } catch (e) { this.erro = e.message; }
        }
        /** D0–D7 = PORTD, D8–D13 = PORTB, A0–A5 (14–19) = PORTC. */
        porta(num) { return num < 8 ? ['D', num] : num < 14 ? ['B', num - 8] : num < 20 ? ['C', num - 14] : null; }
        avancar(t, dt) {
            this.t = t;
            if (this.erro) return;
            // entradas: nível digital e tensão do ADC
            for (let num = 0; num < 20; num++) {
                const [p, bit] = this.porta(num), v = this.lerTensao(num);
                this.portas[p].setPin(bit, v > this.op.vdd / 2);
                if (num >= 14) this.adc.channelValues[num - 14] = v;
            }
            // bytes digitados no monitor serial entram na USART (um por vez, quando o registrador de recepção estiver livre)
            if (this.filaUsart && this.filaUsart.length && this.usart.rxBusy === false) this.usart.writeByte(this.filaUsart.shift());
            const alvo = this.cpu.cycles + Math.round(dt * this.op.clock);
            try {
                while (this.cpu.cycles < alvo) { this.A.avrInstruction(this.cpu); this.cpu.tick(); }
            } catch (e) { this.erro = e.message; }
        }
        saida(num) {
            const pp = this.porta(num);
            if (!pp) return { modo: 'entrada', alto: false };
            const s = this.portas[pp[0]].pinState(pp[1]);
            // PinState: 0 Low, 1 High, 2 Input, 3 InputPullUp
            return s === 0 ? { modo: 'saida', alto: false } : s === 1 ? { modo: 'saida', alto: true } : { modo: s === 3 ? 'pullup' : 'entrada', alto: false };
        }
    }

    // ------------------------------------------------------------ componentes
    const NOMES_UNO = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
    const nomesMCU = (el) => String(el.props.pinos || '').split(',').map((x) => x.trim()).filter((x) => numeroPino(x) !== null);
    const CAMPOS_ELETRICOS = [
        { k: 'VDD', r: 'Alimentação (VDD)', u: 'V' },
        C.DEFS.resistor ? { k: 'Rout', r: 'Resistência de saída dos pinos', u: 'Ω', ni: true, dica: '0 = ideal; ATmega328P ≈ 25 Ω' } : null,
        { k: 'Rpu', r: 'Pull-up interno (INPUT_PULLUP)', u: 'Ω' }
    ].filter(Boolean);

    C.GRUPOS.splice(C.GRUPOS.findIndex((x) => x.id === 'instrumentos'), 0, { id: 'microcontrolador', nome: 'Microcontrolador' });

    // ------------------------------------------------------------ caixa com os pinos da placa/chip original
    function placaDe(el) { const p = P.PLACAS[el.props.placa]; return p && !p.generico ? p : null; }
    /** Geometria da caixa: pinos na ordem física; esquerda de cima para baixo; direita de cima para baixo (DIP: do último para o meio). */
    function geometriaPlaca(pl) {
        const fis = P.pinosFisicos(pl);
        let esq = fis.filter((q) => q.lado === 'esq'), dir = fis.filter((q) => q.lado === 'dir');
        if (pl.dip) dir = dir.slice().reverse();
        const linhas = Math.max(esq.length, dir.length);
        const maxRot = Math.max(...fis.map((q) => q.rotulo.length));
        const w = Math.max(96, Math.ceil((maxRot * 6.2 * 2 + 30) / 16) * 16), h = (linhas + 1) * 16;
        const pos = new Map();
        esq.forEach((q, i) => pos.set(q, [-w / 2 - 16, -h / 2 + 16 * (i + 1)]));
        dir.forEach((q, i) => pos.set(q, [w / 2 + 16, -h / 2 + 16 * (i + 1)]));
        return { fis, offs: fis.map((q) => pos.get(q)), w, h, nomes: fis.map((q) => q.rotulo) };
    }
    function desenharPlaca(g, el, info, pl, estado) {
        const gm = geometriaPlaca(pl);
        g.save(); g.translate(el.pos[0], el.pos[1]); g.rotate((el.rot || 0) * Math.PI / 2); if (el.esp) g.scale(-1, 1);
        gm.offs.forEach((o, i) => { g.strokeStyle = info.cor(info.v[i]); g.lineWidth = 3; g.beginPath(); g.moveTo(o[0], o[1]); g.lineTo(o[0] < 0 ? -gm.w / 2 : gm.w / 2, o[1]); g.stroke(); });
        g.fillStyle = pl.dip ? '#1f2a2b' : '#123c3e'; g.strokeStyle = '#085357'; g.lineWidth = 2;
        g.fillRect(-gm.w / 2, -gm.h / 2, gm.w, gm.h); g.strokeRect(-gm.w / 2, -gm.h / 2, gm.w, gm.h);
        if (pl.dip) { g.beginPath(); g.arc(0, -gm.h / 2, 7, 0, Math.PI); g.strokeStyle = '#a8e156'; g.stroke(); } // chanfro do pino 1
        g.font = '10px Consolas, monospace'; g.textBaseline = 'middle';
        gm.offs.forEach((o, i) => {
            const q = gm.fis[i], t = P.tipoPino(q.rotulo, pl);
            g.fillStyle = t === 'io' ? '#e8f3ef' : t === 'gnd' ? '#9fb3ae' : t === 'nc' ? '#6f8581' : '#ffd166';
            g.textAlign = o[0] < 0 ? 'left' : 'right';
            g.fillText(q.rotulo, o[0] < 0 ? -gm.w / 2 + 4 : gm.w / 2 - 4, o[1]);
            g.fillStyle = '#8fa8a3'; g.font = '8px Consolas, monospace'; g.textAlign = 'center';
            g.fillText(String(q.num), o[0] < 0 ? o[0] + 8 : o[0] - 8, o[1] - 6); g.font = '10px Consolas, monospace';
        });
        g.textAlign = 'center'; g.font = 'bold 11px Segoe UI, Roboto, Arial'; g.fillStyle = '#085357';
        g.fillText(pl.nome, 0, -gm.h / 2 - 21);
        const a = alimDe(el);
        g.font = '9px Segoe UI, Roboto, Arial';
        g.fillStyle = a.modo === 'ideal' ? '#6f8581' : '#c77700';
        g.fillText(a.modo === 'ideal' ? 'alimentação ideal (interna)' : a.modo === 'usb' ? 'alimentado pelo USB (5 V)' : 'alimentação: ' + P.textoAlim(a), 0, -gm.h / 2 - 9);
        const st = textoEstado(estado, a, 'rodando · firmware C');
        g.fillStyle = st.c; g.fillText(st.t, 0, gm.h / 2 + 9);
        if (estado && estado.lcd) desenharLcd(g, estado.lcd, gm.h / 2 + 18);
        g.restore();
    }
    /** Visor LCD (LiquidCrystal) desenhado abaixo do bloco, com o texto que o firmware escreveu. */
    function desenharLcd(g, linhas, y0) {
        const cw = 7.2, w = Math.max(...linhas.map((l) => l.length)) * cw + 12, h = linhas.length * 13 + 8;
        g.fillStyle = '#2f4f1f'; g.fillRect(-w / 2 - 3, y0 - 3, w + 6, h + 6);
        g.fillStyle = '#9bc53d'; g.fillRect(-w / 2, y0, w, h);
        g.fillStyle = '#18300c'; g.font = '12px Consolas, monospace'; g.textAlign = 'left'; g.textBaseline = 'top';
        linhas.forEach((l, i) => g.fillText(l, -w / 2 + 6, y0 + 4 + i * 13));
    }
    function primsPlaca(el, n, ctx, pl) {
        const rout = C.num(el.props.Rout), a = alimDe(el), fis = P.pinosFisicos(pl);
        const base = (q) => q.rotulo.split('/')[0].toUpperCase();
        if (a.modo === 'ideal') { // como antes: GND no terra do circuito, saídas dos reguladores sempre ligadas
            fis.forEach((q, i) => {
                const t = P.tipoPino(q.rotulo, pl), k = n[i];
                if (t === 'gnd') ctx.add({ tipo: 'R', nos: [k, 0], valor: C.RMIN });
                else if (t === 'v33' || t === 'v5') {
                    const kk = ctx.novoNo('REG' + i);
                    ctx.add({ tipo: 'V', nos: [kk, 0], fonte: { forma: 'dc', dc: t === 'v33' ? 3.3 : 5 } });
                    ctx.add({ tipo: 'R', nos: [kk, k], valor: 0.1 });
                }
            });
            pinosIO(el, n, ctx, pl, rout, 0, pl.vdd);
            return;
        }
        // pinos com o mesmo nome (GND, 3V3, 5V…) são o mesmo nó dentro da placa
        const no = {};
        fis.forEach((q, i) => {
            const t = P.tipoPino(q.rotulo, pl), r = t === 'gnd' ? 'GND' : base(q);
            if (t !== 'gnd' && t !== 'v33' && t !== 'v5' && t !== 'alim') return;
            if (no[r] === undefined) no[r] = n[i];
            else ctx.add({ tipo: 'R', nos: [no[r], n[i]], valor: C.RMIN });
        });
        const kg = no.GND !== undefined ? no.GND : ctx.novoNo('GND');
        const noDe = (r) => (no[r] !== undefined ? no[r] : (no[r] = ctx.novoNo(r)));
        Object.entries(a.extra || {}).forEach(([r, de]) => { if (no[r] !== undefined) ctx.add({ tipo: 'R', nos: [noDe(de), no[r]], valor: C.RMIN }); });
        if (a.chip) {
            carga(ctx, el, noDe(a.vcc), kg, pl.vdd, a.i);
        } else {
            // reguladores lineares: saída = min(entrada − queda, nominal), só fornecem corrente; a entrada consome o que sai + 2 mA
            (a.regs || []).forEach((g, j) => {
                const kde = noDe(g.de), kpara = noDe(g.para), ki = ctx.novoNo('REGI' + j), nd = el.id + '.dreg' + j;
                ctx.add({ tipo: 'B', nome: el.id + '.reg' + j, nos: [ki, kg], modo: 'V', deps: [{ t: 'v', a: kde, b: kg }],
                    f: (val) => Math.max(0, Math.min(val[0] - g.queda, g.v)) + 0.06 });
                ctx.add({ tipo: 'D', nome: nd, nos: [ki, kpara], modelo: MODELO_DREG });
                ctx.add({ tipo: 'B', nome: el.id + '.ireg' + j, nos: [kde, kg], modo: 'I', deps: [{ t: 'i', ref: nd }, { t: 'v', a: kde, b: kg }],
                    f: (val) => Math.max(0, val[0]) + 0.002 * Math.min(1, Math.max(0, val[1] / 3)) }, j === 0 ? { papel: 'entrada' } : undefined);
            });
            if (a.modo === 'usb') { // cabo USB do computador: 5 V por um diodo (polifusível/Schottky)
                const ku = ctx.novoNo('USB');
                ctx.add({ tipo: 'V', nome: el.id + '.usb', nos: [ku, kg], fonte: { forma: 'dc', dc: 5.1 } });
                ctx.add({ tipo: 'D', nome: el.id + '.dusb', nos: [ku, noDe(a.usb)], modelo: MODELO_DREG });
            }
            carga(ctx, el, noDe(a.mcu), kg, pl.vdd, a.i);
        }
        pinosIO(el, n, ctx, pl, rout, kg, pl.vdd);
    }
    function pinosIO(el, n, ctx, pl, rout, kg, vdd) {
        const vistos = new Set();
        P.pinosFisicos(pl).forEach((q, i) => {
            if (P.tipoPino(q.rotulo, pl) !== 'io') return;
            const id = P.idPino(q.rotulo, pl);
            if (vistos.has(id)) return;
            vistos.add(id);
            ctx.add({ tipo: 'PINO', nos: [n[i], kg], modo: 'entrada', valor: 0, vdd, rout: rout > 0 && isFinite(rout) ? rout : 0, rpu: S.valor(el.props.Rpu) || 35e3 }, { papel: 'pino' + id });
        });
    }
    function opcoesFirmware(el) {
        const pl = placaDe(el);
        if (!pl) return { vdd: S.valor(el.props.VDD) || 5, ips: S.valor(el.props.ips) || 1e6 };
        const base = pl.familia === 'mega' ? 54 : pl.familia === 'arduino' ? 14 : null;
        return {
            vdd: pl.vdd, ips: S.valor(el.props.ips) || 1e6, macros: P.macros(pl), adcMax: pl.adcBits ? Math.pow(2, pl.adcBits) - 1 : 0,
            an: base !== null ? (p) => (p < base ? p + base : p) : (p) => p
        };
    }
    const OPCOES_PLACAS = Object.entries(P.PLACAS).map(([k, p]) => [k, p.nome]);
    /** Campo "Alimentação": mostra a faixa da placa/chip escolhido. */
    const elFalso = (p, tipo) => ({ tipo, props: p });
    const CAMPO_ALIM = {
        k: 'alim', r: 'Alimentação', tipo: 'sel',
        op: (p) => {
            const tipo = p.hex !== undefined ? 'arduino' : 'mcu', a = alimDe(elFalso(p, tipo));
            const o = [['pinos', a.chip ? `pelos pinos ${a.vcc} e GND: ${P.textoAlim(a)}` : `pelo ${a.entrada}: ${P.fmtV(a.faixa[0])}–${P.fmtV(a.faixa[1])} V recomendado, máx. ${P.fmtV(a.lim[1])} V`]];
            if (!a.chip && a.usb) o.push(['usb', 'pelo USB (5 V do computador)']);
            o.push(['ideal', 'ideal (interna, sem ligar a alimentação)']);
            return o;
        },
        dica: 'Fora da faixa o microcontrolador não liga; acima do máximo ele queima (até reiniciar a simulação).'
    };

    C.DEFS.mcu = {
        icone: 'μ', nome: 'Microcontrolador (firmware em C)', curto: 'Microcontrolador (C)', grupo: 'microcontrolador', bipolo: false, tecla: 'u',
        props: { placa: 'nano', alim: 'pinos', firmware: FIRMWARE_PADRAO, pinos: 'D2, D3, D4, D5, D6, D7, D8, D9, D10, D11, D12, D13, A0, A1, A2, A3, A4, A5', VDD: '5', ips: '1meg', Rout: '0', Rpu: '35k' },
        campos: [{ k: 'placa', r: 'Placa / chip (pinos do original)', tipo: 'sel', op: OPCOES_PLACAS }, CAMPO_ALIM,
            { k: 'fileiras', r: 'Distância entre as fileiras (placa perfurada)', tipo: 'sel', se: (p) => { const pl = P.PLACAS[p.placa]; return !!(pl && pl.larguras); },
                op: (p) => { const pl = P.PLACAS[p.placa]; return [['', `padrão (${(P.largura(pl) / 10).toFixed(1).replace('.', ',')}")`]].concat(pl.larguras.map((l) => [String(l), `${(l / 10).toFixed(1).replace('.', ',')}" (${(l * 2.54).toFixed(2).replace('.', ',')} mm)`])); } },
            { k: 'firmware', r: 'Firmware (C)', tipo: 'firmware' },
            { k: 'pinos', r: 'Pinos (D0–D13, A0–A5, separados por vírgula)', texto: true, se: (p) => p.placa === 'generico' },
            { k: 'VDD', r: 'Tensão nominal (VDD)', u: 'V', se: (p) => p.placa === 'generico' },
            { k: 'ips', r: 'Velocidade: passos do interpretador por segundo simulado' }].concat(CAMPOS_ELETRICOS.filter((c) => c.k !== 'VDD')),
        nomesPinosDe: (el) => { const pl = placaDe(el); return pl ? P.pinosFisicos(pl).map((q) => q.rotulo) : nomesMCU(el).concat(['VCC', 'GND']); },
        pinos: (el) => {
            const pl = placaDe(el), offs = pl ? geometriaPlaca(pl).offs : geometria(nomesMCU(el)).offs;
            return offs.map((o) => { const [dx, dy] = C.girarEl(o, el); return [el.pos[0] + dx, el.pos[1] + dy]; });
        },
        caixa: (el) => {
            const pl = placaDe(el), gm = pl ? geometriaPlaca(pl) : geometria(nomesMCU(el));
            return C.caixaGirada(el, -gm.w / 2 - 16, -gm.h / 2 - 16, gm.w + 32, gm.h + 32);
        },
        desenhar(g, el, info) { const pl = placaDe(el); if (pl) desenharPlaca(g, el, info, pl, info.mcu); else desenhar(g, el, info, nomesMCU(el), 'μC · firmware C', info.mcu); },
        prims(el, n, ctx) { const pl = placaDe(el); if (pl) primsPlaca(el, n, ctx, pl); else primsPinos(el, n, ctx, nomesMCU(el)); },
        spice(el) { return `* ${el.id}: microcontrolador (firmware não vai para o netlist)`; },
        criarExecucao: (el) => new FirmwareC(el.props.firmware, opcoesFirmware(el)),
        chaveExecucao: (el) => `${el.props.placa}|${el.props.firmware}|${el.props.ips}|${el.props.VDD}|${el.props.alim}`
    };

    C.DEFS.arduino = {
        icone: '∞', nome: 'Arduino Uno (ATmega328P, roda o .hex)', curto: 'Arduino Uno (.hex)', grupo: 'microcontrolador', bipolo: false,
        props: { hex: '', nomeHex: '', ino: '', alim: 'pinos', VDD: '5', clock: '16meg', Rout: '0', Rpu: '35k' },
        campos: [{ k: 'hex', r: 'Programa (.hex do Arduino IDE)', tipo: 'hex' }, CAMPO_ALIM, { k: 'clock', r: 'Clock', u: 'Hz' }].concat(CAMPOS_ELETRICOS.filter((c) => c.k !== 'VDD')),
        nomesPinosDe: () => NOMES_UNO.concat(['VCC', 'GND']),
        pinos: (el) => geometria(NOMES_UNO).offs.map((o) => { const [dx, dy] = C.girarEl(o, el); return [el.pos[0] + dx, el.pos[1] + dy]; }),
        caixa: (el) => { const gm = geometria(NOMES_UNO); return C.caixaGirada(el, -gm.w / 2 - 16, -gm.h / 2 - 16, gm.w + 32, gm.h + 32); },
        desenhar(g, el, info) { desenhar(g, el, info, NOMES_UNO, 'Arduino Uno · ' + (el.props.nomeHex || 'sem .hex'), info.mcu); },
        prims(el, n, ctx) { primsPinos(el, n, ctx, NOMES_UNO); },
        spice(el) { return `* ${el.id}: Arduino Uno emulado (firmware não vai para o netlist)`; },
        criarExecucao: (el) => (el.props.hex ? new Atmega328(el.props.hex, { vdd: el.props.alim === 'ideal' ? S.valor(el.props.VDD) || 5 : 5, clock: S.valor(el.props.clock) || 16e6 }) : null),
        chaveExecucao: (el) => `${el.props.hex.length}|${el.props.hex.slice(0, 200)}|${el.props.hex.slice(-200)}|${el.props.clock}|${el.props.VDD}|${el.props.alim}`
    };

    /**
     * Gerencia as execuções (uma por bloco) e liga com o motor:
     * depois de cada passo, lê as tensões dos pinos, avança o firmware e acerta os PINOs para o passo seguinte.
     */
    class Gerente {
        constructor() { this.exec = {}; }
        reiniciar() { this.exec = {}; }
        sincronizar(els) {
            const vivos = new Set();
            els.forEach((el) => {
                const d = C.DEFS[el.tipo];
                if (!d || !d.criarExecucao) return;
                vivos.add(el.id);
                const ch = d.chaveExecucao(el);
                if (!this.exec[el.id] || this.exec[el.id].chave !== ch) this.exec[el.id] = { chave: ch, x: d.criarExecucao(el), el, d, alim: alimDe(el), ligado: false, rodou: false };
                else this.exec[el.id].el = el;
            });
            Object.keys(this.exec).forEach((id) => { if (!vivos.has(id)) delete this.exec[id]; });
        }
        /**
         * Alimentação lida no passo: tensão VCC–GND do chip (no resistor de consumo) e, nas placas, a da entrada (VIN/RAW/5V).
         * Abaixo do mínimo o chip fica desligado (pinos em alta impedância) e reinicia quando a tensão volta; acima do máximo, queima.
         */
        alimentacao(ex, m, pap) {
            const a = ex.alim, al = ex.estAlim || (ex.estAlim = { vcc: 0, vin: 0, liga: false, queimou: '', aviso: '' });
            if (a.modo === 'ideal') { al.vcc = a.nominal; al.liga = true; al.aviso = ''; return al; }
            const dif = (papel) => { const p = pap[papel] && m.prim(pap[papel]); return p ? m.v(p.nos[0]) - m.v(p.nos[1]) : 0; };
            al.vcc = dif('carga'); al.vin = a.chip ? al.vcc : dif('entrada');
            const fx = a.chip ? a.faixa : a.mcuFaixa, max = a.chip ? a.max : a.mcuMax;
            if (!al.queimou) {
                if (al.vcc > max) al.queimou = `${a.chip ? a.vcc : 'alimentação do chip'} chegou a ${fmt(al.vcc)} V (máx. ${fmt(max)} V)`;
                else if (!a.chip && a.modo === 'pinos' && al.vin > a.lim[1]) al.queimou = `${a.entrada} = ${fmt(al.vin)} V passou do máximo de ${fmt(a.lim[1])} V (regulador)`;
            }
            al.liga = !al.queimou && al.vcc >= fx[0];
            al.aviso = '';
            if (al.liga) {
                if (a.chip && a.rec && (al.vcc < a.rec[0] || al.vcc > a.rec[1])) al.aviso = `${a.vcc} = ${fmt(al.vcc)} V: fora do recomendado (${fmt(a.rec[0])}–${fmt(a.rec[1])} V)`;
                else if (!a.chip && a.modo === 'pinos' && (al.vin < a.faixa[0] - 0.05 || al.vin > a.faixa[1] + 0.05)) al.aviso = `${a.entrada} = ${fmt(al.vin)} V: fora do recomendado (${fmt(a.faixa[0])}–${fmt(a.faixa[1])} V)`;
            }
            return al;
        }
        /** Chamado pelo motor depois de cada passo. net = netlist (papéis dos pinos). */
        passo(m, net, dt) {
            Object.entries(this.exec).forEach(([id, ex]) => {
                const pap = (net.papeis && net.papeis[id]) || {};
                const al = this.alimentacao(ex, m, pap);
                const pinos = Object.entries(pap).filter(([papel]) => papel.startsWith('pino'));
                if (!al.liga) { // desligado: pinos em alta impedância; volta do começo quando a tensão voltar
                    if (ex.ligado && ex.rodou) ex.reiniciar = true;
                    ex.ligado = false;
                    pinos.forEach(([, nome]) => { const p = m.prim(nome); if (p) { p.modo = 'entrada'; p.valor = 0; } });
                    return;
                }
                if (ex.reiniciar) { ex.x = ex.d.criarExecucao(ex.el); ex.reiniciar = false; }
                ex.ligado = true;
                const x = ex.x;
                if (!x) return;
                ex.rodou = true;
                const vcc = al.vcc;
                if (x.op) x.op.vdd = vcc;
                if (x.adc) x.adc.avcc = vcc;
                x.lerTensao = (num) => { const p = pap['pino' + num] && m.prim(pap['pino' + num]); return p ? m.v(p.nos[0]) - m.v(p.nos[1]) : 0; };
                // sensores digitais (DS18B20, DHT) com o fio de dados neste pino: só respondem alimentados e com o barramento em nível alto (pull-up)
                x.lerDigital = (num, tipo) => {
                    const p = pap['pino' + num] && m.prim(pap['pino' + num]);
                    // fios são resistências mínimas entre nós: o barramento é o conjunto de nós ligados por fios
                    if (!net._fios) {
                        const pai = {}, raiz = (k) => { while (pai[k] !== undefined && pai[k] !== k) k = pai[k]; return k; };
                        net.prims.forEach((q) => { if (q.tipo === 'R' && q.valor <= 1.0001e-4 && q.nos[0] !== q.nos[1]) { const a = raiz(q.nos[0]), b = raiz(q.nos[1]); if (a !== b) pai[a] = b; } });
                        net._fios = raiz;
                    }
                    if (!p) return null;
                    const no = net._fios(p.nos[0]);
                    const lista = (net.digitais || []).filter((d) => d.tipo === tipo && net._fios(d.nos[d.dq]) === no).filter((d) => {
                        const vs = m.v(d.nos[d.vdd]) - m.v(d.nos[d.gnd]), vb = m.v(d.nos[d.dq]) - m.v(d.nos[d.gnd]);
                        return vs >= d.vmin && vb > 0.7 * Math.min(vs, vcc);
                    });
                    return { lista };
                };
                // I²C: SDA e SCL do módulo em pinos deste microcontrolador, módulo alimentado e barramento em nível alto
                x.lerI2C = (tipo, end) => {
                    x.lerDigital(-1, '');
                    const meus = new Set((net.pinos[id] || []).map((k) => net._fios(k)));
                    const lista = (net.digitais || []).filter((d) => d.tipo === tipo && d.endereco === end && meus.has(net._fios(d.nos[d.sda])) && meus.has(net._fios(d.nos[d.scl]))).filter((d) => {
                        const vs = m.v(d.nos[0]) - m.v(d.nos[d.gnd]);
                        return vs >= d.vmin && m.v(d.nos[d.sda]) - m.v(d.nos[d.gnd]) > 2 && m.v(d.nos[d.scl]) - m.v(d.nos[d.gnd]) > 2;
                    });
                    return { lista };
                };
                x.avancar(m.t, dt);
                pinos.forEach(([papel, nome]) => {
                    const p = m.prim(nome), s = x.saida(parseInt(papel.slice(4), 10), m.t);
                    if (p) { p.vdd = vcc; p.modo = s.modo; p.valor = s.alto ? vcc : 0; }
                });
            });
        }
        estado(id) {
            const ex = this.exec[id];
            if (!ex) return null;
            const al = ex.estAlim && ex.alim.modo !== 'ideal' ? Object.assign({}, ex.estAlim) : null;
            if (!ex.x) return al ? { alim: al } : null;
            return { erro: ex.x.erro, fim: ex.x.fim, serial: ex.x.serial, lcd: ex.x.lcd ? ex.x.lcd.txt.slice() : null, alim: al };
        }
        /** Texto digitado no monitor serial: vai para Serial.read()/available() do firmware (e para a USART do Uno). */
        enviar(id, texto) {
            const ex = this.exec[id], x = ex && ex.x;
            if (!x) return false;
            const bytes = Array.from(texto).map((ch) => ch.charCodeAt(0) & 255);
            if (x.entrada) { x.entrada.push(...bytes); return true; }
            if (x.usart) { x.filaUsart = (x.filaUsart || []).concat(bytes); return true; }
            return false;
        }
    }

    // .hex de exemplo (pisca D13 a cada ~0,26 s), montado por tests/gerar-hex-pisca.js
    const HEX_PISCA = ':1000000000E204B910E225B1212725B935E140E02D\n:1000100050E05A95F1F74A95D9F73A95C1F7F3CFE1\n:00000001FF';

    const API = { FirmwareC, Atmega328, Gerente, alimDe, lerHex, numeroPino, FIRMWARE_PADRAO, NOMES_UNO, HEX_PISCA, placaDe, geometriaPlaca };
    if (nodeJS) module.exports = API;
    else raiz.MCU = API;
})(typeof window !== 'undefined' ? window : globalThis);
