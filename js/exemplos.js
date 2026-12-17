/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Circuitos de exemplo. b() = bipolo (de p0 para p1), u() = componente com posição e giro (0–3).
 */

'use strict';

(function (raiz) {
    const b = (tipo, x1, y1, x2, y2, props = {}) => ({ tipo, p: [[x1, y1], [x2, y2]], props });
    const u = (tipo, x, y, rot = 0, props = {}) => ({ tipo, pos: [x, y], rot, props });

    const EXEMPLOS = [
        {
            id: 'rc', nome: 'Carga de capacitor (RC) com chave',
            dica: 'Clique na chave para fechar e veja o capacitor carregar com τ = RC = 10 ms.',
            passo: 20e-6, osc: [{ el: 5, g: 'V' }],
            els: [
                b('fonteV', 96, 256, 96, 128, { forma: 'dc', V: '5' }),
                b('fio', 96, 128, 192, 128),
                b('chave', 192, 128, 288, 128, { ligada: false }),
                b('resistor', 288, 128, 384, 128, { R: '1k' }),
                b('capacitor', 384, 128, 384, 256, { C: '10u' }),
                b('voltimetro', 496, 256, 496, 128),
                b('fio', 384, 128, 496, 128),
                b('fio', 384, 256, 496, 256),
                b('fio', 384, 256, 96, 256),
                u('terra', 96, 256)
            ]
        },
        {
            id: 'retificador', nome: 'Retificador de meia onda com filtro (1N4007)',
            dica: 'Fonte senoidal de 10 V/60 Hz; o capacitor segura a tensão entre os picos (ondulação).',
            passo: 20e-6, osc: [{ el: 0, g: 'V' }, { el: 3, g: 'V' }],
            els: [
                b('fonteV', 96, 256, 96, 128, { forma: 'seno', V: '5', amplitude: '10', freq: '60', offset: '0', fase: '0', duty: '0.5' }),
                b('diodo', 96, 128, 224, 128, { modelo: '1N4007' }),
                b('fio', 224, 128, 320, 128),
                b('capacitor', 320, 128, 320, 256, { C: '100u' }),
                b('fio', 320, 128, 416, 128),
                b('resistor', 416, 128, 416, 256, { R: '1k' }),
                b('fio', 320, 256, 416, 256),
                b('fio', 320, 256, 96, 256),
                u('terra', 96, 256)
            ]
        },
        {
            id: 'led', nome: 'LED com resistor e chave',
            dica: 'Feche a chave: o LED acende com cerca de 10 mA. Troque o modelo para LED_AZUL e compare a tensão.',
            passo: 20e-6, osc: [{ el: 3, g: 'I' }],
            els: [
                u('trilho', 80, 128, 0, { forma: 'dc', V: '5' }),
                b('chave', 80, 128, 160, 128, { ligada: true }),
                b('resistor', 160, 128, 256, 128, { R: '330' }),
                b('led', 256, 128, 256, 240, { modelo: 'LED_VERMELHO', cor: 'vermelho' }),
                u('terra', 256, 240)
            ]
        },
        {
            id: 'rf-100mhz', nome: 'Alta frequência: filtro LC passa-baixas em 100 MHz',
            dica: 'Senoide de 100 MHz numa linha de 50 Ω com filtro LC (ressonância em 100 MHz): a saída cai de 0,5 V (em baixa frequência) para ~0,45 V. Passo automático (0,2 ns) e velocidade de 10 ns por segundo: cada ciclo leva 1 s na tela. Mude a frequência da fonte para 30meg ou 300meg e compare a saída.',
            passo: 0.2e-9, passoAuto: true, velocidade: '1e-8', oscTdiv: '5e-9', osc: [{ el: 0, g: 'V' }, { el: 4, g: 'V' }],
            els: [
                b('fonteV', 64, 224, 64, 96, { forma: 'seno', amplitude: '1', freq: '100meg', offset: '0', fase: '0' }),
                b('resistor', 64, 96, 192, 96, { R: '50' }),
                b('indutor', 192, 96, 320, 96, { L: '79.6n' }),
                b('capacitor', 320, 96, 320, 224, { C: '31.8p' }),
                b('resistor', 448, 96, 448, 224, { R: '50' }),
                b('fio', 320, 96, 448, 96),
                b('fio', 64, 224, 448, 224),
                u('terra', 64, 224)
            ]
        },
        {
            id: 'emissor-comum', nome: 'Amplificador emissor comum (2N3904)',
            dica: 'Entrada de 20 mV a 1 kHz; compare a entrada e a saída no osciloscópio (ganho ≈ RC/RE).',
            passo: 5e-6, osc: [{ el: 9, g: 'V' }, { el: 14, g: 'V' }],
            els: [
                u('trilho', 320, 64, 0, { forma: 'dc', V: '12' }),
                b('resistor', 320, 64, 320, 160, { R: '2.2k' }),
                u('npn', 304, 192, 0, { modelo: '2N3904' }),
                b('resistor', 320, 224, 320, 320, { R: '470' }),
                u('terra', 320, 320),
                u('trilho', 176, 64, 0, { forma: 'dc', V: '12' }),
                b('resistor', 176, 64, 176, 192, { R: '47k' }),
                b('resistor', 176, 192, 176, 320, { R: '10k' }),
                u('terra', 176, 320),
                b('fonteV', 64, 320, 64, 192, { forma: 'seno', V: '0', amplitude: '0.02', freq: '1k', offset: '0', fase: '0', duty: '0.5' }),
                b('capacitor', 64, 192, 176, 192, { C: '10u' }),
                b('fio', 176, 192, 272, 192),
                u('terra', 64, 320),
                b('capacitor', 320, 160, 432, 160, { C: '10u' }),
                b('resistor', 432, 160, 432, 320, { R: '10k' }),
                u('terra', 432, 320)
            ]
        },
        {
            id: 'ampop-inversor', nome: 'Amp-op inversor com modelo SPICE (subcircuito)',
            dica: 'O amp-op usa o .subckt AMPOP_GENERICO da biblioteca (desenhado com o triângulo). Ganho = −Rf/Rin = −10.',
            passo: 2e-6, osc: [{ el: 11, g: 'V' }, { el: 12, g: 'V' }],
            els: [
                u('caixa', 320, 192, 0, { modelo: 'AMPOP_GENERICO', pinos: '', titulo: '', simbolo: 'auto' }),
                u('trilho', 320, 144, 0, { forma: 'dc', V: '15' }),
                u('trilho', 320, 240, 2, { forma: 'dc', V: '-15' }),
                b('fio', 272, 208, 240, 208),
                u('terra', 240, 208),
                b('resistor', 112, 176, 208, 176, { R: '1k' }),
                b('fio', 208, 176, 272, 176),
                b('fio', 208, 176, 208, 64),
                b('resistor', 208, 64, 432, 64, { R: '10k' }),
                b('fio', 432, 64, 432, 192),
                b('fio', 384, 192, 432, 192),
                b('fonteV', 112, 272, 112, 176, { forma: 'seno', V: '0', amplitude: '1', freq: '1k', offset: '0', fase: '0', duty: '0.5' }),
                b('resistor', 432, 192, 432, 288, { R: '10k' }),
                u('terra', 112, 272),
                u('terra', 432, 288)
            ]
        }
        ,
        {
            id: 'mcu-pisca', nome: 'Arduino Nano (firmware em C): pisca LED e lê potenciômetro',
            dica: 'O Nano é alimentado por 9 V no VIN (faixa recomendada 7–12 V). Duplo clique no Nano abre as propriedades; "Editar o firmware" mostra o C. Gire o potenciômetro (roda do mouse em cima dele) e o LED pisca mais devagar.',
            passo: 50e-6, velocidade: '0.1', osc: [{ el: 1, g: 'V' }],
            els: [
                u('mcu', 320, 240, 0, { placa: 'nano' }),
                b('resistor', 208, 128, 112, 128, { R: '330' }),
                b('led', 112, 128, 112, 224, { modelo: '', cor: 'vermelho', ajustes: '' }),
                u('terra', 112, 224),
                b('fio', 160, 176, 160, 256),
                u('potenciometro', 160, 288, 0, { R: '10k', pos: '0.3' }),
                u('terra', 112, 288),
                u('trilho', 208, 288, 0, { forma: 'dc', V: '5' }),
                u('trilho', 192, 352, 0, { forma: 'dc', V: '9' }),
                u('terra', 416, 304)
            ],
            ligar: [[0, 'D13', [208, 128]], [0, 'A0', [160, 176]], [0, 'VIN', [192, 352]], [0, 'GND', [416, 304], 1]]
        },
        {
            id: 'mcu-pwm', nome: 'Arduino Nano (firmware em C): PWM com filtro RC',
            dica: 'analogWrite() gera PWM de 490 Hz no D9; o filtro RC tira a média. Veja no osciloscópio o PWM e a tensão no capacitor.',
            passo: 20e-6, velocidade: '0.1', osc: [{ el: 1, g: 'V' }, { el: 2, g: 'V' }],
            els: [
                u('mcu', 320, 240, 0, { placa: 'nano', firmware: `// Rampa de PWM no pino 9 (analogWrite = PWM de 490 Hz, 0 a 255)
int ciclo = 0;

void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  analogWrite(9, ciclo);
  ciclo = ciclo + 16;
  if (ciclo > 255) ciclo = 0;
  delay(40);
}
` }),
                b('resistor', 448, 176, 544, 176, { R: '1k' }),
                b('capacitor', 544, 176, 544, 256, { C: '10u' }),
                u('terra', 544, 256),
                u('trilho', 192, 352, 0, { forma: 'dc', V: '9' }),
                u('terra', 416, 304)
            ],
            ligar: [[0, 'D9', [448, 176]], [0, 'VIN', [192, 352]], [0, 'GND', [416, 304], 1]]
        },
        {
            id: 'mcu-servo-lcd', nome: 'Arduino Nano: servo e LCD pelo monitor serial (bibliotecas Servo e LiquidCrystal)',
            dica: 'Selecione o Nano, digite um ângulo (1 a 180) no campo do monitor serial e tecle Enter: o pulso no D9 muda (veja no osciloscópio) e o LCD mostra o ângulo.',
            passo: 20e-6, velocidade: '0.1', osc: [{ el: 1, g: 'V' }],
            els: [
                u('mcu', 320, 240, 0, { placa: 'nano', firmware: `#include <Servo.h>
#include <LiquidCrystal.h>

Servo motor;
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
int angulo = 90;

void setup() {
  Serial.begin(9600);
  motor.attach(9);
  motor.write(angulo);
  lcd.begin(16, 2);
  lcd.print("Servo pronto");
  Serial.println("Digite um angulo de 0 a 180");
}

void loop() {
  if (Serial.available() > 0) {
    int n = Serial.parseInt();
    if (n > 0 && n <= 180) {           // o "Enter" que sobra depois do número dá parseInt() = 0: ignora
      angulo = n;
      motor.write(angulo);
      lcd.clear();
      lcd.print("Angulo: ");
      lcd.print(angulo);
      Serial.print("Servo em ");
      Serial.println(angulo);
    }
  }
  delay(10);
}
` }),
                b('resistor', 448, 176, 448, 288, { R: '10k' }),
                u('terra', 448, 288),
                u('trilho', 192, 352, 0, { forma: 'dc', V: '9' }),
                u('terra', 416, 304)
            ],
            ligar: [[0, 'D9', [448, 176]], [0, 'VIN', [192, 352]], [0, 'GND', [416, 304], 1]]
        },
        {
            id: 'arduino-hex', nome: 'Arduino Uno emulado (ATmega328P) rodando um .hex',
            dica: 'O Uno roda o .hex instrução por instrução (16 MHz). Selecione-o e use "Abrir .hex" para carregar o seu, exportado pelo Arduino IDE.',
            passo: 20e-6, velocidade: '0.1', osc: [],
            els: [
                u('arduino', 320, 224, 0, { hexExemplo: true }),
                b('resistor', 384, 200, 512, 200, { R: '330' }),
                b('led', 512, 200, 512, 288, { modelo: '', cor: 'verde', ajustes: '' }),
                u('terra', 512, 288),
                u('trilho', 336, 96, 0, { forma: 'dc', V: '5' }),
                u('terra', 336, 384)
            ],
            ligar: [[0, 'VCC', [336, 96]], [0, 'GND', [336, 384]]]
        }
    ];

    /**
     * Dá ids no estilo do SPICE (R1, C1, ...) a uma lista de elementos sem id.
     * ligar: [[índice do elemento, nome do pino, [x, y]], ...] acrescenta fios do pino (pelo nome) até o ponto.
     */
    function comIds(els, ligar) {
        const cont = {};
        const letra = { sensor: 'S', fio: 'W', resistor: 'R', capacitor: 'C', indutor: 'L', chave: 'S', fonteV: 'V', trilho: 'V', fonteI: 'I', terra: 'GND', diodo: 'D', zener: 'DZ', led: 'LED', mcu: 'MCU', arduino: 'UNO', potenciometro: 'P', eletrolitico: 'C', chave2: 'S', transformador: 'T', lampada: 'LP', rele: 'K', amperimetro: 'AM', entradaLogica: 'IN', saidaLogica: 'OUT', rotuloNo: 'LBL', texto: 'TXT', porta_not: 'U', porta_and: 'U', porta_nand: 'U', porta_or: 'U', porta_nor: 'U', porta_xor: 'U', porta_xnor: 'U', npn: 'Q', pnp: 'Q', nmos: 'M', pmos: 'M', njfet: 'J', pjfet: 'J', ampop: 'U', caixa: 'X', voltimetro: 'VM', borne: 'CN', motorcc: 'MOT', servo: 'SV', passo: 'MP', solenoide: 'SOL', dcdc: 'CV' };
        const C = (typeof module !== 'undefined' && module.exports) ? require('./componentes.js') : raiz.Componentes;
        const M = (typeof module !== 'undefined' && module.exports) ? require('./mcu.js') : raiz.MCU;
        const lista = els.map((e0) => {
            const e = Object.assign({}, e0, { props: Object.assign({}, (C && C.DEFS[e0.tipo] && C.DEFS[e0.tipo].props) || {}, e0.props || {}) });
            if (e.props.hexExemplo && M) { e.props.hex = M.HEX_PISCA; e.props.nomeHex = 'pisca-d13.hex (exemplo)'; delete e.props.hexExemplo; }
            const l = letra[e.tipo] || 'E';
            cont[l] = (cont[l] || 0) + 1;
            return Object.assign(JSON.parse(JSON.stringify(e)), { id: e.id || l + cont[l] });
        });
        (ligar || []).forEach(([k, nome, alvo, ocorrencia], n) => {
            const el = lista[k], d = C && C.DEFS[el.tipo];
            const nomes = d.nomesPinosDe ? d.nomesPinosDe(el) : d.nomesPinos;
            const iguais = nomes.map((x, j) => (x.split('/').some((y) => y.toUpperCase() === nome.toUpperCase()) ? j : -1)).filter((j) => j >= 0);
            const i = iguais.length ? iguais[Math.min(ocorrencia || 0, iguais.length - 1)] : -1;
            if (i < 0) throw new Error(`exemplo: pino ${nome} não existe em ${el.id}`);
            lista.push({ id: 'WL' + (n + 1), tipo: 'fio', p: [C.pinos(el)[i].slice(), alvo.slice()], props: {} });
        });
        return lista;
    }

    // exemplos de sensores com ESP32 (exemplos-sensores.js)
    const sens = (typeof module !== 'undefined' && module.exports) ? require('./exemplos-sensores.js') : raiz.ExemplosSensores;
    if (sens) EXEMPLOS.push(...sens());

    const API = { EXEMPLOS, comIds };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    else raiz.Exemplos = API;
})(typeof window !== 'undefined' ? window : globalThis);
