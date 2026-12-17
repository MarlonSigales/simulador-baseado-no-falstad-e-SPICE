/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Exemplos de sensores com ESP32 (DevKit V1, 30 pinos) e o condicionamento de cada um: divisores, pontes, amplificadores
 * (amp-op rail-to-rail de alimentação simples 0–3,3 V, como o MCP6002; na placa o V+ vai no 3V3 e o V− no GND), polarização em 1,65 V para sinais CA, pull-ups e o firmware
 * que converte a leitura de volta para a grandeza física (a mesma equação da folha de dados, invertida).
 * As ligações usam rótulos de nó (mesmo nome = mesmo fio), como num esquema profissional.
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    if (nodeJS) { require('./mcu.js'); require('./sensores.js'); require('./atuadores.js'); require('./solenoide.js'); require('./conversores.js'); require('./componentes-extra.js'); }

    // biblioteca embutida (cis.lib): a geometria da caixa de um CI depende do subcircuito de verdade
    let libE = null;
    const libEmbutida = () => {
        if (libE) return libE;
        const B = nodeJS ? require('./biblioteca.js').Biblioteca : raiz.Biblioteca;
        const M = nodeJS ? require('./modelos-embutidos.js') : (typeof MODELOS_EMBUTIDOS !== 'undefined' ? MODELOS_EMBUTIDOS : {}); // eslint-disable-line no-undef
        libE = new B(); Object.entries(M).forEach(([k, t]) => libE.adicionar(k, t, 'embutido'));
        return libE;
    };
    const ESP = { x: 160, y: 320 };
    const COL = (i) => 448 + i * 224;   // colunas das peças do condicionamento
    const SX = 1232;                    // coluna dos sensores

    /** Monta um exemplo: f(c) põe as peças; c.esp(pino, rótulo) liga um pino da ESP32 a um rótulo. */
    function montar(def) {
        const els = [], ligar = [];
        const mcu = { tipo: 'mcu', pos: [ESP.x, ESP.y], rot: 0, props: { placa: 'esp32_30', alim: 'pinos', firmware: def.codigo } };
        els.push(mcu);
        const nomes = C.DEFS.mcu.nomesPinosDe(Object.assign({}, mcu, { props: Object.assign({}, C.DEFS.mcu.props, mcu.props) }));
        const pinos = C.pinos(Object.assign({}, mcu, { props: Object.assign({}, C.DEFS.mcu.props, mcu.props) }));
        const usados = new Set();
        const L = (x, y, nome) => { if (nome === 'GND') els.push({ tipo: 'terra', pos: [x, y], rot: 0, props: {} }); else if (nome) els.push({ tipo: 'rotuloNo', pos: [x, y], rot: 0, props: { nome } }); };
        const W = (a, b) => els.push({ tipo: 'fio', p: [a, b], props: {} });
        const c = {
            esp(pino, rotulo) {
                const i = nomes.findIndex((n) => n.split('/').includes(pino));
                if (i < 0) throw new Error(`ESP32 sem o pino ${pino}`);
                if (usados.has(pino)) return; usados.add(pino);
                const [px, py] = pinos[i], dx = px < ESP.x ? -48 : 48;
                ligar.push([0, pino, [px + dx, py], nomes.slice(0, i + 1).filter((n) => n === nomes[i]).length - 1]);
                L(px + dx, py, rotulo);
            },
            /** Bipolo horizontal (96 px) com rótulos nas pontas. */
            bip(tipo, col, y, a, b, props, comp) { const x = COL(col), w = comp || 96; els.push({ tipo, p: [[x, y], [x + w, y]], props }); L(x, y, a); L(x + w, y, b); },
            R(col, y, valor, a, b, P) { this.bip('resistor', col, y, a, b, Object.assign({ R: valor }, P ? { Pn: P } : {})); },
            Cp(col, y, valor, a, b) { this.bip(/u$/.test(valor) && parseFloat(valor) >= 1 ? 'eletrolitico' : 'capacitor', col, y, a, b, { C: valor }); },
            led(col, y, a, b) { this.bip('led', col, y, a, b, { cor: 'vermelho' }); },
            /** Amp-op ideal de alimentação simples (0 a 3,3 V). */
            op(col, y, out, mais, menos, vmax) {
                const x = COL(col) + 64;
                els.push({ tipo: 'ampop', pos: [x, y], rot: 0, props: { vmax: String(vmax || 3.3), vmin: '0', alimPlaca: '3V3, GND' } });
                W([x - 32, y + 16], [x - 64, y + 16]); L(x - 64, y + 16, mais);
                W([x - 32, y - 16], [x - 64, y - 16]); L(x - 64, y - 16, menos);
                W([x + 48, y], [x + 96, y]); L(x + 96, y, out);
            },
            /** Fonte (trilho) com rótulo. */
            fonte(col, y, rotulo, props) { const x = COL(col); els.push({ tipo: 'trilho', pos: [x, y], rot: 0, props: Object.assign({ forma: 'dc' }, props) }); W([x, y], [x + 48, y]); L(x + 48, y, rotulo); },
            /** Sensor na coluna dos sensores; rot[i] = rótulo do pino i ('GND' vira terra). */
            sensor(y, modelo, rot, props) {
                const el = { tipo: 'sensor', pos: [SX, y], rot: 0, props: Object.assign({ modelo }, props || {}) };
                els.push(el);
                C.DEFS.sensor.pinos(Object.assign({}, el, { props: Object.assign({}, C.DEFS.sensor.props, el.props) })).forEach(([px, py], i) => { if (!rot[i]) return; W([px, py], [px - 48, py]); L(px - 48, py, rot[i]); });
            },
            /** Caixa "fora da placa": o que fica dentro (cargas, bateria) vira borne na placa perfurada. */
            fora(col, y, w, h, nome) { els.push({ tipo: 'externo', pos: [COL(col) - 32, y], rot: 0, props: { nome, passo: '5.08', largura: String(w), altura: String(h) } }); },
            /** Peça qualquer em (x, y) com um rótulo por pino (fio curto para fora; 'GND' vira terra). ci: true para caixa de CI da biblioteca embutida. */
            peca(tipo, x, y, props, rot, ci) {
                const el = { tipo, pos: [x, y], rot: 0, props: Object.assign({}, props) };
                els.push(el);
                const libF = ci ? libEmbutida() : null;
                C.pinos(Object.assign({}, el, { props: Object.assign({}, C.DEFS[tipo].props, el.props) }), libF).forEach(([px, py], i) => {
                    if (!rot[i]) return;
                    const dx = px - x, dy = py - y, h = tipo === 'caixa' || Math.abs(dx) >= Math.abs(dy), q = h ? [px + Math.sign(dx || -1) * 32, py] : [px, py + Math.sign(dy) * 32];
                    W([px, py], q); L(q[0], q[1], rot[i]);
                });
            },
            txt(col, y, texto) { els.push({ tipo: 'texto', pos: [COL(col), y], rot: 0, props: { texto } }); }
        };
        // alimentação da ESP32: 5 V no VIN (o regulador da placa dá os 3,3 V no pino 3V3)
        c.esp('VIN', '5V'); c.esp('GND', 'GND'); c.esp('3V3', '3V3');
        if (!def.semFonte5V) { // sem ela, os 5 V vêm de um conversor do próprio exemplo
            els.push({ tipo: 'trilho', pos: [ESP.x - 112, ESP.y - 224], rot: 0, props: { forma: 'dc', V: '5' } });
            L(ESP.x - 112, ESP.y - 224, '5V');
        }
        def.montar(c);
        return { id: def.id, nome: def.nome, grupo: def.grupo || 'Sensores com ESP32', dica: def.dica, passo: def.passo || 50e-6, velocidade: def.velocidade || '0.1', els, ligar, osc: def.osc, placa: def.placa };
    }

    // ---------------------------------------------------------------- os exemplos (firmware no estilo Arduino)
    const CAB = (titulo) => `// ${titulo}\n// ESP32: ADC de 12 bits (0 a 4095 para 0 a 3,3 V). Monitor serial em 115200.\n`;
    const DEFS = [
        {
            id: 'esp32-rtd', nome: 'ESP32 + RTD: PT100 em ponte com amplificador diferencial e PT1000 em divisor',
            dica: 'PT100: ponte de Wheatstone (1 kΩ/1 kΩ/100 Ω) e amp-op diferencial com ganho 20 (0 a ~185 °C). PT1000: divisor com 1 kΩ. Arraste o controle dos sensores e veja a temperatura no monitor serial da ESP32.',
            montar(c) {
                c.esp('D34', 'IO34'); c.esp('D35', 'IO35');
                c.txt(0, -40, 'PT100: ponte + amplificador diferencial (G = 2M/100k = 20)');
                c.R(0, 0, '1k', '3V3', 'PTA'); c.R(0, 64, '1k', '3V3', 'PTB'); c.R(0, 128, '100', 'PTB', 'GND');
                c.R(1, 0, '100k', 'PTB', 'OPN'); c.R(1, 64, '2meg', 'OPN', 'IO34'); c.R(1, 128, '100k', 'PTA', 'OPP'); c.R(1, 192, '2meg', 'OPP', 'GND');
                c.op(2, 64, 'IO34', 'OPP', 'OPN');
                c.sensor(64, 'PT100', ['PTA', 'GND']);
                c.txt(0, 280, 'PT1000: divisor com 1 kΩ (leitura proporcional: não depende do 3,3 V)');
                c.R(0, 320, '1k', '3V3', 'IO35');
                c.sensor(352, 'PT1000', ['IO35', 'GND']);
            },
            codigo: CAB('RTD: PT100 em ponte + amp-op (IO34) e PT1000 em divisor (IO35)') + `#include <math.h>

// Callendar-Van Dusen (IEC 60751), acima de 0 °C: R = R0 (1 + A t + B t²)
const float A = 3.9083e-3;
const float B = -5.775e-7;

float temperaturaRTD(float r, float r0) {
  // inverte a equação: t = (-A + raiz(A² - 4 B (1 - R/R0))) / (2 B)
  return (-A + sqrt(A * A - 4 * B * (1 - r / r0))) / (2 * B);
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  // PT100: Vsaida = 20 (V_PTA - V_PTB); tudo proporcional ao 3,3 V da ponte
  int leitura = analogRead(34);
  float razao = leitura / 4095.0 / 20.0 + 100.0 / 1100.0;   // V_PTA / Vcc
  float rPT100 = 1000.0 * razao / (1 - razao);
  // PT1000: divisor com 1 kΩ em cima
  int leitura2 = analogRead(35);
  float rPT1000 = 1000.0 * leitura2 / (4095.0 - leitura2);

  Serial.print("PT100: ");
  Serial.print(temperaturaRTD(rPT100, 100));
  Serial.print(" C   PT1000: ");
  Serial.print(temperaturaRTD(rPT1000, 1000));
  Serial.println(" C");
  delay(500);
}
`
        },
        {
            id: 'esp32-termistores', nome: 'ESP32 + termistores: NTC 10k, NTC 100k, PTC KTY81-210 e PTC de proteção com alarme',
            dica: 'Cada termistor está num divisor com um resistor do mesmo valor nominal. O firmware calcula R e inverte a equação (β no NTC, 2º grau no KTY81). O PTC de 80 °C acende o LED do IO2 quando passa da temperatura de chaveamento.',
            montar(c) {
                ['D34', 'D35', 'D32', 'D33', 'D2'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.R(0, 0, '10k', '3V3', 'IO34'); c.sensor(32, 'NTC10K', ['IO34', 'GND']);
                c.R(0, 192, '100k', '3V3', 'IO35'); c.sensor(224, 'NTC100K', ['IO35', 'GND']);
                c.R(0, 384, '2k', '3V3', 'IO32'); c.sensor(416, 'KTY81-210', ['IO32', 'GND']);
                c.R(0, 576, '1k', '3V3', 'IO33'); c.sensor(608, 'PTC-80C', ['IO33', 'GND']);
                c.R(1, 768, '330', 'IO2', 'LEDA'); c.led(2, 768, 'LEDA', 'GND');
                c.txt(0, -40, 'Divisores: R de referência em cima, termistor embaixo');
            },
            codigo: CAB('Termistores em divisores (IO34, IO35, IO32, IO33) e alarme no IO2') + `#include <math.h>

// resistência do sensor no divisor (resistor de referência em cima)
float resistencia(int leitura, float rRef) {
  return rRef * leitura / (4095.0 - leitura);
}

// NTC pelo modelo beta: 1/T = 1/T0 + ln(R/R0)/beta
float ntc(float r, float r0, float beta) {
  return 1.0 / (1.0 / 298.15 + log(r / r0) / beta) - 273.15;
}

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
}

void loop() {
  float t1 = ntc(resistencia(analogRead(34), 10000), 10000, 3950);
  float t2 = ntc(resistencia(analogRead(35), 100000), 100000, 3950);
  // KTY81-210: R = 2000 (1 + A d + B d²), d = T - 25 (NXP)
  float r3 = resistencia(analogRead(32), 2000);
  float a = 7.874e-3, b = 1.874e-5;
  float t3 = 25 + (-a + sqrt(a * a + 4 * b * (r3 / 2000 - 1))) / (2 * b);
  // PTC de proteção: acima de ~1 kΩ passou dos 80 °C
  float r4 = resistencia(analogRead(33), 1000);
  int alarme = r4 > 1000;
  digitalWrite(2, alarme ? HIGH : LOW);

  Serial.print("NTC10k: "); Serial.print(t1);
  Serial.print("  NTC100k: "); Serial.print(t2);
  Serial.print("  KTY81: "); Serial.print(t3);
  Serial.print("  PTC: "); Serial.println(alarme ? "QUENTE" : "ok");
  delay(500);
}
`
        },
        {
            id: 'esp32-lm35-termopar', nome: 'ESP32 + LM35 e termopares K e J com amplificador não inversor e compensação de junção fria',
            dica: 'O LM35 (alimentado em 5 V, saída de 10 mV/°C direto no ADC) mede a junção fria. Os termopares passam por amp-ops não inversores de ganho 101. Deixe a "temperatura da junção fria" dos termopares igual à do LM35.',
            montar(c) {
                ['D34', 'D35', 'D32'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.sensor(32, 'LM35', ['5V', 'IO34', 'GND']);
                c.txt(0, 160, 'Termopar K: G = 1 + 100k/1k = 101');
                c.R(0, 256, '100k', 'IO35', 'NK'); c.R(0, 320, '1k', 'NK', 'GND'); c.op(1, 288, 'IO35', 'TK', 'NK');
                c.sensor(288, 'TERMOPAR_K', ['TK', 'GND'], { x: '300' });
                c.txt(0, 416, 'Termopar J: G = 101');
                c.R(0, 512, '100k', 'IO32', 'NJ'); c.R(0, 576, '1k', 'NJ', 'GND'); c.op(1, 544, 'IO32', 'TJ', 'NJ');
                c.sensor(544, 'TERMOPAR_J', ['TJ', 'GND'], { x: '200' });
            },
            codigo: CAB('LM35 (IO34) como junção fria; termopar K (IO35) e J (IO32), amplificados 101 vezes') + `const float VREF = 3.28;    // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
const float GANHO = 101.0;  // 1 + 100k/1k

void setup() {
  Serial.begin(115200);
}

void loop() {
  float tFria = analogRead(34) * VREF / 4095.0 / 0.010;           // LM35: 10 mV/°C
  float vK = analogRead(35) * VREF / 4095.0 / GANHO;              // tensão do termopar K
  float vJ = analogRead(32) * VREF / 4095.0 / GANHO;
  float tK = tFria + vK / 41.276e-6;   // tipo K: ~41,3 µV/°C
  float tJ = tFria + vJ / 54.79e-6;    // tipo J: ~54,8 µV/°C

  Serial.print("Junção fria: "); Serial.print(tFria);
  Serial.print(" C   K: "); Serial.print(tK);
  Serial.print(" C   J: "); Serial.print(tJ);
  Serial.println(" C");
  delay(500);
}
`
        },
        {
            id: 'esp32-ds18b20-dht', nome: 'ESP32 + sensores digitais 1 fio: DS18B20, DHT22 e DHT11 (com pull-ups)',
            dica: 'O DS18B20 usa pull-up de 4,7 kΩ no DQ; os DHT, de 10 kΩ no DATA (os DHT estão em 5 V e o pull-up em 3,3 V, seguro para a ESP32). Tire um pull-up e veja a leitura falhar (−127 ou nan).',
            montar(c) {
                ['D4', 'D15', 'D5'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.R(0, 32, '4.7k', '3V3', 'IO4'); c.sensor(32, 'DS18B20', ['3V3', 'IO4', 'GND']);
                c.R(0, 224, '10k', '3V3', 'IO15'); c.sensor(224, 'DHT22', ['5V', 'IO15', 'GND'], { x2: '65' });
                c.R(0, 416, '10k', '3V3', 'IO5'); c.sensor(416, 'DHT11', ['5V', 'IO5', 'GND'], { x2: '40' });
            },
            codigo: CAB('DS18B20 (IO4), DHT22 (IO15) e DHT11 (IO5)') + `#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>

OneWire barramento(4);
DallasTemperature ds(&barramento);
DHT dht22(15, DHT22);
DHT dht11(5, DHT11);

void setup() {
  Serial.begin(115200);
  ds.begin();
  dht22.begin();
  dht11.begin();
}

void loop() {
  ds.requestTemperatures();             // conversão de 12 bits: 750 ms
  float tDs = ds.getTempCByIndex(0);
  if (tDs == DEVICE_DISCONNECTED_C) Serial.println("DS18B20 não respondeu");

  float t22 = dht22.readTemperature();
  float h22 = dht22.readHumidity();
  float t11 = dht11.readTemperature();
  float h11 = dht11.readHumidity();
  if (isnan(t22)) Serial.println("DHT22 não respondeu");

  Serial.print("DS18B20: "); Serial.print(tDs);
  Serial.print(" C  DHT22: "); Serial.print(t22); Serial.print(" C "); Serial.print(h22);
  Serial.print(" %  DHT11: "); Serial.print(t11); Serial.print(" C "); Serial.print(h11);
  Serial.println(" %");
  delay(2000);
}
`
        },
        {
            id: 'esp32-i2c-ambiente', nome: 'ESP32 + I²C: BME280, BMP280 e SHT45 no mesmo barramento (SDA 21, SCL 22)',
            dica: 'Três módulos no mesmo par SDA/SCL, cada um com seu endereço: BME280 0x76, BMP280 0x77 (SDO no VCC) e SHT45 0x44. Os módulos já têm pull-ups e regulador de 3,3 V. Mude a pressão nas propriedades e veja a altitude.',
            montar(c) {
                c.esp('D21', 'SDA'); c.esp('D22', 'SCL');
                c.sensor(32, 'BME280', ['3V3', 'GND', 'SCL', 'SDA'], { endereco: '0x76' });
                c.sensor(256, 'BMP280', ['3V3', 'GND', 'SCL', 'SDA'], { endereco: '0x77', x3: '950' });
                c.sensor(480, 'SHT45', ['3V3', 'GND', 'SCL', 'SDA'], { endereco: '0x44', x2: '55' });
            },
            codigo: CAB('BME280 (0x76), BMP280 (0x77) e SHT45 (0x44) na I2C') + `#include <Wire.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_BME280.h>
#include <Adafruit_BMP280.h>
#include <Adafruit_SHT4x.h>

Adafruit_BME280 bme;
Adafruit_BMP280 bmp;
Adafruit_SHT4x sht4 = Adafruit_SHT4x();

void setup() {
  Serial.begin(115200);
  if (!bme.begin(0x76)) Serial.println("BME280 não encontrado");
  if (!bmp.begin(0x77)) Serial.println("BMP280 não encontrado");
  if (!sht4.begin()) Serial.println("SHT45 não encontrado");
  sht4.setPrecision(SHT4X_HIGH_PRECISION);
}

void loop() {
  sensors_event_t umidade, temp;
  sht4.getEvent(&umidade, &temp);

  Serial.print("BME280: "); Serial.print(bme.readTemperature()); Serial.print(" C ");
  Serial.print(bme.readHumidity()); Serial.print(" % ");
  Serial.print(bme.readPressure() / 100.0); Serial.println(" hPa");
  Serial.print("BMP280: "); Serial.print(bmp.readPressure() / 100.0); Serial.print(" hPa, altitude ");
  Serial.print(bmp.readAltitude(1013.25)); Serial.println(" m");
  Serial.print("SHT45: "); Serial.print(temp.temperature); Serial.print(" C ");
  Serial.print(umidade.relative_humidity); Serial.println(" %");
  delay(1000);
}
`
        },
        {
            id: 'esp32-umidade-capacitivo', nome: 'ESP32 + umidade: HIH-4000 com divisor e sensores capacitivos medidos pelo tempo de carga RC',
            dica: 'HIH-4000 em 5 V: a saída passa por um divisor 10k/20k (5 V → 3,3 V). Capacitivos: o IO25/IO26 carrega o sensor por 47 MΩ/470 MΩ e o firmware mede o tempo até o IO35/IO27 virar 1 (t = RC·ln 2).',
            passo: 5e-6, velocidade: '0.01',
            montar(c) {
                ['D34', 'D35', 'D25', 'D26', 'D27'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.R(0, 32, '10k', 'HIH', 'IO34'); c.R(1, 32, '20k', 'IO34', 'GND');
                c.sensor(32, 'HIH-4000', ['5V', 'HIH', 'GND']);
                c.R(0, 256, '47meg', 'IO25', 'IO35'); c.sensor(288, 'CAP-UMIDADE', ['IO35', 'GND']);
                c.R(0, 448, '470meg', 'IO26', 'IO27'); c.sensor(480, 'CAP-PLACAS', ['IO27', 'GND'], { x: '1' });
            },
            codigo: CAB('HIH-4000 (IO34) e capacitivos pelo tempo de carga (IO25→IO35, IO26→IO27)') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
#include <math.h>

// tempo (µs) para o capacitor chegar à metade da tensão, carregando pelo pino 'carga'
long tempoCarga(int carga, int leitura) {
  pinMode(carga, OUTPUT);
  digitalWrite(carga, LOW);
  delay(20);                                  // descarrega (vários RC)
  long t0 = micros();
  digitalWrite(carga, HIGH);
  while (digitalRead(leitura) == LOW && micros() - t0 < 20000) { }
  return micros() - t0;
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  // HIH-4000: Vout = 5 (0,0062 UR + 0,16); o divisor entrega 2/3 de Vout
  float vout = analogRead(34) * VREF / 4095.0 * 1.5;
  float ur = (vout / 5.0 - 0.16) / 0.0062;

  // C = t / (R ln 2)
  float c1 = tempoCarga(25, 35) * 1e-6 / (47e6 * 0.6931);
  float c2 = tempoCarga(26, 27) * 1e-6 / (470e6 * 0.6931);
  float er = c1 / (8.854e-12 * 5e-4 / 1e-3);  // permissividade do solo
  float theta = (er - 3) / 0.6;                // regressão linear do sensor
  float d = 8.854e-12 * 10e-4 / c2 * 1000;     // distância entre as placas (mm)

  Serial.print("HIH-4000: "); Serial.print(ur);
  Serial.print(" %UR  solo: "); Serial.print(theta);
  Serial.print(" %  placas: "); Serial.print(d);
  Serial.println(" mm");
  delay(200);
}
`
        },
        {
            id: 'esp32-luz', nome: 'ESP32 + luz: LDR em divisor e fotodiodo BPW34 com amplificador de transimpedância',
            dica: 'LDR embaixo de um resistor de 10 kΩ: mais luz, menos tensão. BPW34: a fotocorrente passa pelo resistor de realimentação de 4,7 kΩ do amp-op (Vout = I·Rf), sem tensão no fotodiodo.',
            montar(c) {
                c.esp('D34', 'IO34'); c.esp('D35', 'IO35');
                c.R(0, 32, '10k', '3V3', 'IO34'); c.sensor(64, 'LDR', ['IO34', 'GND']);
                c.txt(0, 192, 'Transimpedância: Vout = I · 4,7 kΩ');
                c.R(0, 256, '4.7k', 'PDK', 'IO35'); c.op(1, 320, 'IO35', 'GND', 'PDK');
                c.sensor(320, 'BPW34', ['PDK', 'GND']);
            },
            codigo: CAB('LDR (IO34) e fotodiodo BPW34 em transimpedância (IO35)') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
#include <math.h>

void setup() {
  Serial.begin(115200);
}

void loop() {
  int a = analogRead(34);
  float rLdr = 10000.0 * a / (4095.0 - a);
  float luxLdr = 10 * pow(rLdr / 15000.0, -1 / 0.7);   // GL5528: R = 15k (E/10)^-0,7

  float v = analogRead(35) * VREF / 4095.0;
  float i = v / 4700.0;                                // fotocorrente (A)
  float luxPd = i / 75e-9;                             // BPW34: 75 nA/lux

  Serial.print("LDR: "); Serial.print(luxLdr);
  Serial.print(" lux   BPW34: "); Serial.print(luxPd);
  Serial.println(" lux");
  delay(500);
}
`
        },
        {
            id: 'esp32-corrente-hall', nome: 'ESP32 + corrente por efeito Hall (ACS712 de 5, 20 e 30 A) e tensão (módulo 0–25 V)',
            dica: 'O ACS712 é alimentado em 5 V e tem saída em 2,5 V com corrente zero; o divisor 10k/20k leva a saída para a faixa da ESP32. O módulo de tensão (divisor 30k/7,5k, ÷5) mede uma bateria de 12 V: até 16,5 V cabe nos 3,3 V do ADC.',
            montar(c) {
                ['D34', 'D35', 'D32'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                [['ACS712-05B', 'A5', 'IO34', 1.5], ['ACS712-20A', 'A20', 'IO35', -8], ['ACS712-30A', 'A30', 'IO32', 20]].forEach(([m, n, io, x], k) => {
                    c.R(0, 32 + k * 192, '10k', n, io); c.R(1, 32 + k * 192, '20k', io, 'GND');
                    c.sensor(32 + k * 192, m, ['5V', n, 'GND'], { x: String(x) });
                });
                c.esp('D33', 'IO33');
                c.fonte(0, 576, 'BAT', { V: '12' });
                c.sensor(608, 'SENS-TENSAO-25V', ['BAT', 'IO33', 'GND']);
            },
            codigo: CAB('ACS712-05B (IO34), -20A (IO35), -30A (IO32) e tensão da bateria (IO33)') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
// tensão na saída do sensor (antes do divisor de 2/3)
float vSensor(int pino) {
  return analogRead(pino) * VREF / 4095.0 * 1.5;
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  float i5 = (vSensor(34) - 2.5) / 0.185;    // 185 mV/A
  float i20 = (vSensor(35) - 2.5) / 0.100;   // 100 mV/A
  float i30 = (vSensor(32) - 2.5) / 0.066;   // 66 mV/A
  Serial.print("5 A: "); Serial.print(i5);
  Serial.print(" A   20 A: "); Serial.print(i20);
  Serial.print(" A   30 A: "); Serial.print(i30);
  Serial.print(" A   Bateria: "); Serial.print(analogRead(33) * VREF / 4095.0 * 5.0);   // módulo 0-25 V: divide por 5
  Serial.println(" V");
  delay(500);
}
`
        },
        {
            id: 'esp32-trafo-corrente', nome: 'ESP32 + transformador de corrente SCT-013 (000 e 030): resistor de carga, polarização em 1,65 V e cálculo do RMS',
            dica: 'O SCT-013-000 dá corrente: o resistor de carga de 22 Ω transforma em tensão. Os dois TCs ficam sobre 1,65 V (divisor 10k/10k com 10 µF) para o sinal CA caber no ADC. O firmware amostra 2 ciclos de 60 Hz e calcula o valor eficaz.',
            montar(c) {
                c.esp('D34', 'IO34'); c.esp('D35', 'IO35');
                c.R(0, 0, '10k', '3V3', 'MEIO'); c.R(0, 64, '10k', 'MEIO', 'GND'); c.Cp(1, 64, '10u', 'MEIO', 'GND');
                c.R(0, 192, '22', 'IO34', 'MEIO'); c.sensor(224, 'SCT-013-000', ['IO34', 'MEIO'], { x: '40' });
                c.sensor(416, 'SCT-013-030', ['IO35', 'MEIO'], { x: '12' });
            },
            codigo: CAB('SCT-013-000 com carga de 22 ohms (IO34) e SCT-013-030 (IO35)') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
#include <math.h>

const int N = 200;   // 200 amostras a cada 166 µs = 2 ciclos de 60 Hz

float vRms(int pino) {
  float soma = 0, soma2 = 0;
  for (int i = 0; i < N; i++) {
    float v = analogRead(pino) * VREF / 4095.0;
    soma = soma + v;
    soma2 = soma2 + v * v;
    delayMicroseconds(166);
  }
  float media = soma / N;                     // tira a polarização de 1,65 V
  return sqrt(soma2 / N - media * media);
}

void setup() {
  Serial.begin(115200);
  delay(300);   // espera o capacitor de 10 µF da polarização (1,65 V) carregar
}

void loop() {
  float i1 = vRms(34) / 22.0 * 2000.0;   // relação 2000:1 e carga de 22 ohms
  float i2 = vRms(35) * 30.0;            // 1 V RMS = 30 A
  Serial.print("SCT-013-000: "); Serial.print(i1);
  Serial.print(" A   SCT-013-030: "); Serial.print(i2);
  Serial.println(" A");
  delay(200);
}
`
        },
        {
            id: 'esp32-shunt', nome: 'ESP32 + shunts de 75 mV (50 e 100 A) com amplificador diferencial de ganho 40',
            dica: 'Bateria de 12 V com duas cargas pelo lado baixo (shunt entre a carga e o terra), fora da placa. O amp-op diferencial multiplica os 75 mV por 40: 3,0 V com a corrente nominal.',
            montar(c) {
                ['D34', 'D35'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.fora(0, -288, 480, 160, 'BATERIA E CARGAS');
                c.fonte(0, -224, 'BAT', { V: '12' });
                c.R(1, -224, '0.6', 'BAT', 'C1', '500'); c.R(1, -160, '0.2', 'BAT', 'C2', '1000');
                c.sensor(32, 'SHUNT-50A', ['C1', 'GND', 'S1P', 'S1N']);
                c.R(0, 128, '1k', 'S1N', 'N1'); c.R(0, 192, '40k', 'N1', 'IO34'); c.R(1, 128, '1k', 'S1P', 'P1'); c.R(1, 192, '40k', 'P1', 'GND'); c.op(2, 160, 'IO34', 'P1', 'N1');
                c.sensor(320, 'SHUNT-100A', ['C2', 'GND', 'S2P', 'S2N']);
                c.R(0, 416, '1k', 'S2N', 'N2'); c.R(0, 480, '40k', 'N2', 'IO35'); c.R(1, 416, '1k', 'S2P', 'P2'); c.R(1, 480, '40k', 'P2', 'GND'); c.op(2, 448, 'IO35', 'P2', 'N2');
            },
            codigo: CAB('Shunts de 50 A (IO34) e 100 A (IO35) com ganho 40') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
const float GANHO = 40.0;

float vAdc(int pino) {
  return analogRead(pino) * VREF / 4095.0;
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  float i1 = vAdc(34) / GANHO / (0.075 / 50);    // shunt 50 A / 75 mV
  float i2 = vAdc(35) / GANHO / (0.075 / 100);   // shunt 100 A / 75 mV
  Serial.print("Carga 1: "); Serial.print(i1);
  Serial.print(" A   Carga 2: "); Serial.print(i2);
  Serial.print(" A   Potência a 12 V: "); Serial.print(12.0 * (i1 + i2));
  Serial.println(" W");
  delay(500);
}
`
        },
        {
            id: 'esp32-celula-carga', nome: 'ESP32 + célula de carga (ponte de 2 mV/V) com amplificador diferencial de ganho 400',
            dica: 'A célula de carga dá poucos milivolts (2 mV/V: 6,6 mV a plena carga com 3,3 V). O amp-op diferencial (100k/40M) multiplica por 400. Na prática se usa o HX711 (24 bits); aqui o ganho é analógico para ver o condicionamento.',
            montar(c) {
                c.esp('D34', 'IO34');
                c.sensor(32, 'CELULA', ['3V3', 'GND', 'CSP', 'CSN'], { x: '20', xmin: '0', xmax: '50' });
                c.R(0, 0, '100k', 'CSN', 'CN'); c.R(0, 64, '40meg', 'CN', 'IO34'); c.R(1, 0, '100k', 'CSP', 'CP'); c.R(1, 64, '40meg', 'CP', 'GND'); c.op(2, 32, 'IO34', 'CP', 'CN');
            },
            codigo: CAB('Célula de carga de 50 kg e 2 mV/V (IO34), ganho 400') + `void setup() {
  Serial.begin(115200);
}

void loop() {
  // tudo proporcional à alimentação da ponte: Vs/Vexc = 0,002 · m / 50
  float fracao = analogRead(34) / 4095.0;          // Vsaída / Vexc
  float massa = fracao / 400.0 / 0.002 * 50.0;
  Serial.print("Massa: "); Serial.print(massa);
  Serial.println(" kg");
  delay(500);
}
`
        },
        {
            id: 'esp32-extensometros', nome: 'ESP32 + extensômetros de 350 Ω e 120 Ω em ¼ de ponte com amplificador de ganho 500',
            dica: 'Cada extensômetro completa uma ponte com três resistores do mesmo valor; a diferença de tensão (GF·ε/4 da alimentação) passa por um amp-op diferencial de ganho 500. Só deformação de tração (positiva) cabe na alimentação simples.',
            montar(c) {
                c.esp('D35', 'IO35'); c.esp('D32', 'IO32');
                c.txt(0, -40, '¼ de ponte com 350 Ω, G = 500');
                c.R(0, 0, '350', '3V3', 'EA'); c.R(0, 64, '350', '3V3', 'EB'); c.R(0, 128, '350', 'EB', 'GND');
                c.R(1, 0, '100k', 'EB', 'EN'); c.R(1, 64, '50meg', 'EN', 'IO35'); c.R(1, 128, '100k', 'EA', 'EP'); c.R(1, 192, '50meg', 'EP', 'GND'); c.op(2, 64, 'IO35', 'EP', 'EN');
                c.sensor(32, 'EXT-350', ['EA', 'GND'], { x: '800' });
                c.txt(0, 280, '¼ de ponte com 120 Ω, G = 500');
                c.R(0, 320, '120', '3V3', 'FA'); c.R(0, 384, '120', '3V3', 'FB'); c.R(0, 448, '120', 'FB', 'GND');
                c.R(1, 320, '100k', 'FB', 'FN'); c.R(1, 384, '50meg', 'FN', 'IO32'); c.R(1, 448, '100k', 'FA', 'FP'); c.R(1, 512, '50meg', 'FP', 'GND'); c.op(2, 384, 'IO32', 'FP', 'FN');
                c.sensor(352, 'EXT-120', ['FA', 'GND'], { x: '1500' });
            },
            codigo: CAB('Extensômetros de 350 (IO35) e 120 ohms (IO32) em 1/4 de ponte, ganho 500') + `const float GF = 2.0;   // fator do extensômetro

// ¼ de ponte: Vs/Vexc ≈ GF·ε/4 (proporcional à alimentação: usa a leitura direto)
float deformacao(int pino) {
  float fracao = analogRead(pino) / 4095.0 / 500.0;
  return fracao * 4.0 / GF * 1e6;   // em microdeformação (µε)
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  Serial.print("350 ohms: "); Serial.print(deformacao(35));
  Serial.print(" ue   120 ohms: "); Serial.print(deformacao(32));
  Serial.println(" ue");
  delay(500);
}
`
        },
        {
            id: 'esp32-posicao', nome: 'ESP32 + posição: potenciométrico, LVDT e RVDT com excitação de 1 kHz e demodulação síncrona no firmware',
            dica: 'O LVDT e o RVDT precisam de excitação CA: um sinal de 1 kHz sobre 1,65 V. O firmware amostra a excitação (IO34) e as saídas (IO35, IO32) e faz a demodulação síncrona: o sinal do resultado dá o lado do deslocamento.',
            passo: 10e-6, velocidade: '0.02',
            montar(c) {
                ['D34', 'D35', 'D32', 'D33'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.sensor(32, 'POT-LIN', ['3V3', 'IO33', 'GND'], { x: '35' });
                c.fonte(0, 192, 'EXC', { forma: 'seno', amplitude: '1', freq: '1k', offset: '1.65', V: '1' });
                c.fonte(0, 256, 'MEIO', { V: '1.65' });
                c.R(1, 192, '0', 'EXC', 'IO34');
                c.sensor(256, 'LVDT', ['EXC', 'MEIO', 'IO35', 'MEIO'], { x: '4' });
                c.sensor(480, 'RVDT', ['EXC', 'MEIO', 'IO32', 'MEIO'], { x: '-15' });
            },
            codigo: CAB('Potenciômetro linear (IO33), LVDT (IO35) e RVDT (IO32), excitação lida no IO34') + `const int N = 100;   // 100 amostras a cada 50 µs = 5 ciclos de 1 kHz

// demodulação síncrona: (sinal · referência) / (referência · referência)
float demodular(int pinoSinal) {
  float sr = 0, rr = 0, ms = 0, mr = 0;
  float s[N];
  float r[N];
  for (int i = 0; i < N; i++) {
    r[i] = analogRead(34);
    s[i] = analogRead(pinoSinal);
    mr = mr + r[i];
    ms = ms + s[i];
    delayMicroseconds(50);
  }
  mr = mr / N; ms = ms / N;
  for (int i = 0; i < N; i++) {
    sr = sr + (s[i] - ms) * (r[i] - mr);
    rr = rr + (r[i] - mr) * (r[i] - mr);
  }
  return sr / rr;     // Vsaída / Vexcitação, com sinal
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  float pos = (1 - analogRead(33) / 4095.0) * 100;   // régua de 100 mm
  float x = demodular(35) / 0.1;                     // LVDT: 0,1 V/V por mm
  float ang = demodular(32) / 0.01;                  // RVDT: 0,01 V/V por grau
  Serial.print("Régua: "); Serial.print(pos);
  Serial.print(" mm   LVDT: "); Serial.print(x);
  Serial.print(" mm   RVDT: "); Serial.print(ang);
  Serial.println(" graus");
  delay(100);
}
`
        },
        {
            id: 'esp32-magnetico', nome: 'ESP32 + campo magnético: Hall linear SS49E, Hall digital e reed switch (pull-ups) com LED',
            dica: 'SS49E em 5 V com divisor para o ADC. O Hall digital (coletor aberto) e o reed fecham para o GND: precisam de pull-up. O LED do IO2 acende com o ímã perto do reed.',
            montar(c) {
                ['D34', 'D4', 'D5', 'D2'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.R(0, 32, '10k', 'SS', 'IO34'); c.R(1, 32, '20k', 'IO34', 'GND'); c.sensor(32, 'SS49E', ['5V', 'SS', 'GND'], { x: '300' });
                c.R(0, 224, '10k', '3V3', 'IO4'); c.sensor(224, 'HALL-DIG', ['IO4', 'GND'], { x: '400' });
                c.R(0, 384, '10k', '3V3', 'IO5'); c.sensor(416, 'REED', ['IO5', 'GND'], { x: '5' });
                c.R(1, 576, '330', 'IO2', 'LEDA'); c.led(2, 576, 'LEDA', 'GND');
            },
            codigo: CAB('SS49E (IO34), Hall digital (IO4), reed (IO5) e LED (IO2)') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
void setup() {
  Serial.begin(115200);
  pinMode(4, INPUT);      // os pull-ups são externos (10 kΩ)
  pinMode(5, INPUT);
  pinMode(2, OUTPUT);
}

void loop() {
  float v = analogRead(34) * VREF / 4095.0 * 1.5;   // tensão do SS49E
  float gauss = (v - 2.5) / 0.0014;                // 1,4 mV/G a 5 V
  int ima = digitalRead(4) == LOW;                 // coletor aberto: LOW = campo
  int reed = digitalRead(5) == LOW;                // reed fechado: LOW
  digitalWrite(2, reed);

  Serial.print("SS49E: "); Serial.print(gauss);
  Serial.print(" G   Hall: "); Serial.print(ima ? "ímã" : "nada");
  Serial.print("   Reed: "); Serial.println(reed ? "fechado" : "aberto");
  delay(300);
}
`
        },
        {
            id: 'esp32-infravermelho', nome: 'ESP32 + infravermelho: distância Sharp GP2Y0A21, TCRT5000, PIR HC-SR501 e receptor TSOP38238',
            dica: 'O Sharp (5 V) tem saída de até ~2,5 V, mas passa pelo divisor para não passar de 3,3 V se a alimentação subir. O PIR já sai em 3,3 V. TCRT5000 e TSOP ficam em 3,3 V com saídas ativas em nível baixo.',
            montar(c) {
                ['D34', 'D4', 'D5', 'D18'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.R(0, 32, '10k', 'SH', 'IO34'); c.R(1, 32, '20k', 'IO34', 'GND'); c.sensor(32, 'GP2Y0A21', ['5V', 'SH', 'GND'], { x: '35' });
                c.sensor(224, 'TCRT5000', ['3V3', 'IO4', 'GND'], { x: '5' });
                c.sensor(416, 'HC-SR501', ['5V', 'IO5', 'GND'], { x: '3' });
                c.sensor(608, 'TSOP38238', ['3V3', 'IO18', 'GND'], { x: '10' });
            },
            codigo: CAB('Sharp (IO34), TCRT5000 (IO4), PIR (IO5) e TSOP38238 (IO18)') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
#include <math.h>

void setup() {
  Serial.begin(115200);
  pinMode(4, INPUT);
  pinMode(5, INPUT);
  pinMode(18, INPUT);
}

void loop() {
  float v = analogRead(34) * VREF / 4095.0 * 1.5;   // saída do Sharp
  float cm = 27.86 * pow(v, -1.15);                // regressão d = 27,86 V^-1,15
  int linha = digitalRead(4) == LOW;               // TCRT5000: LOW = objeto perto
  int pessoa = digitalRead(5) == HIGH;             // PIR: HIGH = presença
  int controle = digitalRead(18) == LOW;           // TSOP: LOW = recebendo 38 kHz

  Serial.print("Sharp: "); Serial.print(cm);
  Serial.print(" cm  TCRT: "); Serial.print(linha);
  Serial.print("  PIR: "); Serial.print(pessoa);
  Serial.print("  IR: "); Serial.println(controle);
  delay(300);
}
`
        },
        {
            id: 'esp32-industrial', nome: 'ESP32 + instrumentação industrial em 24 V: 4–20 mA, 0–10 V, indutivo e capacitivo NPN',
            dica: 'Laço de 4–20 mA com resistor de 150 Ω (3,0 V a 20 mA). Transmissor 0–10 V com divisor 22k/10k. Os sensores de proximidade NPN (coletor aberto) ganham pull-up para o 3,3 V: a ESP32 nunca vê os 24 V.',
            montar(c) {
                ['D34', 'D35', 'D4', 'D5'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
                c.fonte(0, -64, '24V', { V: '24' });
                c.R(0, 32, '150', 'IO34', 'GND'); c.sensor(32, 'TX-4-20', ['24V', 'IO34'], { x: '60' });
                c.R(0, 224, '22k', 'V10', 'IO35'); c.R(1, 224, '10k', 'IO35', 'GND'); c.sensor(224, 'TX-0-10V', ['24V', 'V10', 'GND'], { x: '35' });
                c.R(0, 416, '10k', '3V3', 'IO4'); c.sensor(416, 'IND-NPN', ['24V', 'IO4', 'GND'], { x: '2' });
                c.R(0, 608, '10k', '3V3', 'IO5'); c.sensor(608, 'CAP-PROX', ['24V', 'IO5', 'GND'], { x: '15' });
            },
            codigo: CAB('4-20 mA (IO34), 0-10 V (IO35), indutivo (IO4) e capacitivo (IO5)') + `const float VREF = 3.28;   // referência do ADC: meça o pino 3V3 da placa (aqui ~3,28 V)
float vAdc(int pino) {
  return analogRead(pino) * VREF / 4095.0;
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  float mA = vAdc(34) / 150.0 * 1000.0;
  float pct420 = (mA - 4.0) / 16.0 * 100.0;      // 4 mA = 0 %, 20 mA = 100 %
  float v010 = vAdc(35) * (22.0 + 10.0) / 10.0;  // desfaz o divisor
  float pct010 = v010 / 10.0 * 100.0;
  int metal = digitalRead(4) == LOW;             // NPN: conduz para o GND
  int objeto = digitalRead(5) == LOW;

  Serial.print("4-20 mA: "); Serial.print(mA); Serial.print(" mA = "); Serial.print(pct420);
  Serial.print(" %   0-10 V: "); Serial.print(v010); Serial.print(" V = "); Serial.print(pct010);
  Serial.print(" %   indutivo: "); Serial.print(metal);
  Serial.print("  capacitivo: "); Serial.println(objeto);
  delay(500);
}
`
        }
    ];

    DEFS.push({
        id: 'esp32-motores', grupo: 'Atuadores com ESP32', velocidade: '1', passo: 50e-6,
        nome: 'ESP32 + atuadores: servo SG90, motor de passo 28BYJ-48 com ULN2003 e motor CC ligado por relé',
        dica: 'Tempo real (1×): o servo varre de 0° a 180°, o motor de passo gira em meio passo pelo ULN2003 e o relé (transistor + diodo de roda livre) liga e desliga o motor CC a cada 1 s. Veja o pico de corrente na partida do motor.',
        montar(c) {
            ['D13', 'D25', 'D26', 'D27', 'D14', 'D2'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
            c.txt(0, -40, 'Servo: sinal direto do IO13 (pulso de 3,3 V basta)');
            c.peca('servo', SX + 64, 32, { modelo: 'SG90' }, ['GND', '5V', 'IO13']);
            c.txt(0, 160, 'Motor de passo: ULN2003 (IN1–IN4 nos IO25, 26, 27 e 14)');
            c.peca('caixa', COL(1), 320, { modelo: 'ULN2003', simbolo: 'caixa' }, ['IO25', 'IO26', 'IO27', 'IO14', null, null, null, 'GND', '5V', null, null, null, 'B4', 'B3', 'B2', 'B1'], true);
            c.peca('passo', SX + 64, 320, {}, ['5V', 'B1', 'B2', 'B3', 'B4']);
            c.txt(0, 520, 'Relé: NPN com 1 kΩ na base e diodo de roda livre na bobina; o contato NA liga o motor');
            c.R(0, 600, '1k', 'IO2', 'BASE');
            c.peca('npn', COL(1) + 64, 640, {}, ['BOB', 'BASE', 'GND']);
            c.bip('diodo', 2, 560, 'BOB', '5V', {});
            c.peca('rele', COL(2) + 96, 720, { modelo: 'SRD-05VDC-SL-C' }, ['5V', 'BOB', '5V', 'MOT', null]);
            c.bip('motorcc', 3, 720, 'MOT', 'GND', { modelo: 'DC-130' }, 160);
        },
        codigo: CAB('Servo (IO13), motor de passo pelo ULN2003 (IO25, 26, 27, 14) e relé do motor CC (IO2)').replace('// ESP32: ADC de 12 bits (0 a 4095 para 0 a 3,3 V). Monitor serial em 115200.', '// ESP32. Monitor serial em 115200.') + `#include <Servo.h>

Servo servo;
const int BOBINAS[4] = {25, 26, 27, 14};
// meio passo: A, AB, B, BC, C, CD, D, DA
const int SEQ[8][4] = {{1,0,0,0}, {1,1,0,0}, {0,1,0,0}, {0,1,1,0}, {0,0,1,0}, {0,0,1,1}, {0,0,0,1}, {1,0,0,1}};
int passo = 0;
int angulo = 0;
int sentido = 1;
long ultimoServo = 0;
long ultimoRele = 0;
int rele = 0;

void setup() {
  Serial.begin(115200);
  servo.attach(13);
  for (int k = 0; k < 4; k++) pinMode(BOBINAS[k], OUTPUT);
  pinMode(2, OUTPUT);
}

void loop() {
  // motor de passo: um meio passo a cada 2 ms (500 meios passos por segundo)
  for (int k = 0; k < 4; k++) digitalWrite(BOBINAS[k], SEQ[passo % 8][k]);
  passo++;

  // servo: 10 graus a cada 50 ms, vai e volta
  if (millis() - ultimoServo >= 50) {
    ultimoServo = millis();
    angulo = angulo + 10 * sentido;
    if (angulo >= 180 || angulo <= 0) sentido = -sentido;
    servo.write(angulo);
  }

  // relé do motor CC: troca a cada 1 s
  if (millis() - ultimoRele >= 1000) {
    ultimoRele = millis();
    rele = !rele;
    digitalWrite(2, rele);
    Serial.print("Relé: "); Serial.print(rele ? "ligado" : "desligado");
    Serial.print("   servo: "); Serial.print(angulo);
    Serial.print(" graus   passos: "); Serial.println(passo);
  }
  delay(2);
}
`
    });

    DEFS.push({
        id: 'esp32-motor-pwm', grupo: 'Atuadores com ESP32', velocidade: '1', passo: 20e-6,
        nome: 'ESP32 + motor CC com PWM: velocidade pela razão cíclica (MOSFET de nível lógico e diodo de roda livre)',
        dica: 'A ESP32 muda a razão cíclica do PWM a cada 0,4 s (0 a 100 %). O motor integra o PWM (indutância e inércia). Com MOSFET e diodo de roda livre, em vazio a corrente zera a cada ciclo (La/Ra = 45 µs) e o terminal fica na força contraeletromotriz: a rotação sobe mais que D·V. Ponha carga, aumente La ou use analogWriteFrequency() e compare. Ra, La, Ke, Kt, Jm, Bm, saturação e zona morta ficam nas propriedades do motor.',
        montar(c) {
            c.esp('D25', 'IO25');
            c.fonte(0, -64, 'BAT', { V: '6' });
            c.txt(0, 16, 'Driver low-side: 100 Ω na porta, 10 kΩ de pull-down, diodo de roda livre no motor');
            c.R(0, 64, '100', 'IO25', 'PORTA'); c.R(0, 128, '10k', 'PORTA', 'GND');
            c.peca('nmos', COL(1) + 64, 128, { modelo: 'MOSFET_N_GENERICO', ajustes: 'VTO=1.2 KP=5' }, ['MOTN', 'PORTA', 'GND']);
            c.bip('motorcc', 2, 96, 'BAT', 'MOTN', { modelo: 'DC-130' }, 192);
            c.bip('diodo', 2, 224, 'MOTN', 'BAT', {}, 192);
        },
        codigo: CAB('Motor CC por PWM no IO25 (490 Hz)').replace('// ESP32: ADC de 12 bits (0 a 4095 para 0 a 3,3 V). Monitor serial em 115200.', '// ESP32. Monitor serial em 115200.') + `const int PWM = 25;
int degrau = 0;
// analogWriteFrequency(PWM, 5000);  // experimente outra frequência no setup()

void setup() {
  Serial.begin(115200);
  pinMode(PWM, OUTPUT);
}

void loop() {
  int duty = degrau * 64;             // 0, 64, 128, 192, 255 (0 a 100 %)
  if (duty > 255) duty = 255;
  analogWrite(PWM, duty);
  Serial.print("Razão cíclica: ");
  Serial.print(duty * 100 / 255);
  Serial.println(" %");
  degrau = (degrau + 1) % 5;
  delay(400);
}
`
    });

    DEFS.push({
        id: 'esp32-solenoide', grupo: 'Atuadores com ESP32', velocidade: '1', passo: 20e-6,
        nome: 'ESP32 + solenoide 12 V: acionamento "pico e retenção" por PWM (MOSFET e diodo de roda livre)',
        dica: 'A ESP32 liga o solenoide com 100 % por 40 ms (pico: vence a mola com o gap aberto) e depois mantém com PWM de 30 % (retenção: com o gap fechado basta pouca corrente), desliga e repete. Veja a corrente cair na retenção sem o êmbolo soltar. Nas propriedades do solenoide: mola, carga (contrária ou a favor), NA/NF, zona morta, saturação e o botão "Projeto e PDF" com fio, espiras, carretel, ferro e gap.',
        montar(c) {
            c.esp('D25', 'IO25');
            c.fonte(0, -64, 'BAT', { V: '12' });
            c.txt(0, 16, 'Driver low-side: 100 Ω na porta, 10 kΩ de pull-down, diodo de roda livre na bobina');
            c.R(0, 64, '100', 'IO25', 'PORTA'); c.R(0, 128, '10k', 'PORTA', 'GND');
            c.peca('nmos', COL(1) + 64, 128, { modelo: 'MOSFET_N_GENERICO', ajustes: 'VTO=1.2 KP=5' }, ['SOLN', 'PORTA', 'GND']);
            c.bip('solenoide', 2, 96, 'BAT', 'SOLN', {}, 192);
            c.bip('diodo', 2, 224, 'SOLN', 'BAT', {}, 192);
        },
        codigo: CAB('Solenoide por PWM no IO25: pico e retenção').replace('// ESP32: ADC de 12 bits (0 a 4095 para 0 a 3,3 V). Monitor serial em 115200.', '// ESP32. Monitor serial em 115200.') + `const int SOL = 25;
const int PICO_MS = 40;       // 100 % até o êmbolo fechar
const int RETENCAO = 77;      // 30 % de 255: mantém fechado com menos corrente e calor

void setup() {
  Serial.begin(115200);
  pinMode(SOL, OUTPUT);
  analogWriteFrequency(SOL, 2000);
}

void loop() {
  Serial.println("Pico: 100 %");
  analogWrite(SOL, 255);
  delay(PICO_MS);
  Serial.println("Retenção: 30 %");
  analogWrite(SOL, RETENCAO);
  delay(300);
  Serial.println("Desligado");
  analogWrite(SOL, 0);
  delay(300);
}
`
    });

    DEFS.push({
        id: 'esp32-valvulas-12v', grupo: 'Atuadores com ESP32', velocidade: '1', passo: 50e-6, semFonte5V: true, placa: '10x15',
        nome: 'Placa de válvulas 12 V: bateria, conversor LM2596 (5 V), ESP32 e 3 relés (tanque, dreno, lavagem)',
        dica: 'Como a placa da foto (aqui na 10 × 15 com barramentos, porque o capacitor de desacoplamento da ESP32 não coube na 10 × 10): a bateria de 12 V alimenta as válvulas pelos contatos dos relés e o conversor LM2596 (ajustado em 5 V) alimenta a ESP32 e as bobinas dos relés. Cada canal: 1 kΩ na base, NPN, diodo de roda livre e relé SRD-05VDC. A ESP32 abre uma válvula por vez (IO25 tanque, IO32 dreno, IO33 lavagem). Veja no conversor a corrente de entrada menor que a de saída (rendimento).',
        montar(c) {
            ['D25', 'D32', 'D33'].forEach((p) => c.esp(p, 'IO' + p.slice(1)));
            c.fonte(0, -320, 'BAT12', { V: '12' });
            c.txt(0, -380, 'Bateria 12 V → LM2596 (5 V) → ESP32 e bobinas dos relés; as válvulas ficam nos 12 V');
            c.peca('dcdc', COL(2) + 64, -320, { modelo: 'LM2596', Vout: '5' }, ['BAT12', 'GND', '5V', 'GND']);
            [['IO25', 'TANQUE', 'Tanque'], ['IO32', 'DRENO', 'Dreno'], ['IO33', 'LAVAGEM', 'Lavagem']].forEach(([io, nome, rot], k) => {
                const y = k * 300;
                c.txt(0, y - 40, `Válvula ${rot} (${io}): NPN, diodo de roda livre e relé; contato NA liga os 12 V na válvula`);
                c.R(0, y + 40, '1k', io, 'B' + k);
                c.peca('npn', COL(1) + 64, y + 80, { modelo: 'BC548' }, ['BOB' + k, 'B' + k, 'GND']);
                c.bip('diodo', 2, y, 'BOB' + k, '5V', { modelo: '1N4007' });
                c.peca('rele', COL(2) + 96, y + 160, { modelo: 'SRD-05VDC-SL-C' }, ['5V', 'BOB' + k, 'BAT12', nome, null]);
                c.bip('solenoide', 3, y + 160, nome, 'GND', { Vn: '12', dEmb: '10', curso: '4', Fini: '5', ciclo: '100', tipo: 'NF' }, 192);
            });
        },
        codigo: CAB('Placa de válvulas: tanque (IO25), dreno (IO32) e lavagem (IO33) por relés').replace('// ESP32: ADC de 12 bits (0 a 4095 para 0 a 3,3 V). Monitor serial em 115200.', '// ESP32 alimentada pelo LM2596 (5 V no VIN). Monitor serial em 115200.') + `const int VALVULAS[3] = {25, 32, 33};
int atual = 0;

void nome(int k) {
  if (k == 0) Serial.println("tanque");
  else if (k == 1) Serial.println("dreno");
  else Serial.println("lavagem");
}

void setup() {
  Serial.begin(115200);
  for (int k = 0; k < 3; k++) {
    pinMode(VALVULAS[k], OUTPUT);
    digitalWrite(VALVULAS[k], LOW);
  }
}

void loop() {
  // abre uma válvula por vez, 400 ms cada, com 100 ms entre elas
  digitalWrite(VALVULAS[atual], HIGH);
  Serial.print("Abrindo: "); nome(atual);
  delay(400);
  digitalWrite(VALVULAS[atual], LOW);
  delay(100);
  atual = (atual + 1) % 3;
}
`
    });

    const lista = () => DEFS.map(montar);
    if (nodeJS) module.exports = lista; else raiz.ExemplosSensores = lista;
})(typeof window !== 'undefined' ? window : globalThis);
