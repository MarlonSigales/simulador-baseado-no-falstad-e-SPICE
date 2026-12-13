/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Placas e chips (pinagem física): usados pelo bloco Microcontrolador (caixa de programação em C com os pinos do original)
 * e pela placa perfurada (encapsulamento/módulo na grade de 2,54 mm).
 * Unidade das coordenadas: 0,1" (2,54 mm), a partir do canto de baixo-esquerda da placa, vista de cima.
 * As pinagens seguem as folhas de dados e os desenhos de pinagem mais comuns de cada placa; distâncias de módulos variam entre
 * fabricantes (marcadas com "conferir": meça a sua placa antes de furar).
 */

'use strict';

(function (raiz) {
    // ------------------------------------------------------------ numeração dos pinos para o firmware
    const porta8 = (r) => { const m = r.match(/^P?R?([A-E])(\d)$/i) || r.match(/^R([A-E])(\d)$/i); return m ? 'ABCDE'.indexOf(m[1].toUpperCase()) * 8 + +m[2] : null; };
    const FAMILIAS = {
        // Arduino (Uno, Nano, Pro Mini): D0–D13 = 0–13, A0–A7 = 14–21
        arduino: (r) => { let m = r.match(/^D(\d+)$/i); if (m) return +m[1]; m = r.match(/^A(\d+)$/i); if (m) return 14 + +m[1]; if (/^(TX|TXO|TX1)$/i.test(r)) return 1; if (/^(RX|RXI|RX0)$/i.test(r)) return 0; m = r.match(/^(\d+)$/); return m ? +m[1] : null; },
        mega: (r) => { let m = r.match(/^D(\d+)$/i); if (m) return +m[1]; m = r.match(/^A(\d+)$/i); if (m) return 54 + +m[1]; return null; },
        // ATmega328P com a numeração do Arduino: PD0–7 = 0–7, PB0–5 = 8–13, PC0–5 = 14–19, PB6/PB7 = 20/21
        atmega328: (r) => { const m = r.match(/^P([BCD])(\d)$/i); if (!m) return null; const b = +m[2], p = m[1].toUpperCase(); return p === 'D' ? b : p === 'B' ? (b < 6 ? 8 + b : 14 + b) : (b < 6 ? 14 + b : null); },
        porta8, // PA0 = 0 … PA7 = 7, PB0 = 8 …, PE = 32… (AVR e PIC com portas de 8 bits)
        gp: (r) => { const m = r.match(/^GP(\d)$/i); return m ? +m[1] : null; },
        stm32: (r) => { const m = r.match(/^P?([ABC])(\d{1,2})$/i); return m ? 'ABC'.indexOf(m[1].toUpperCase()) * 16 + +m[2] : null; },
        esp32: (r) => { let m = r.match(/^(?:D|IO|GPIO)(\d+)$/i); if (m) return +m[1]; const e = { VP: 36, VN: 39, TX: 1, TX0: 1, RX: 3, RX0: 3, TX2: 17, RX2: 16 }[r.toUpperCase()]; return e ?? null; },
        esp8266: (r) => { const e = { D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, RX: 3, TX: 1, A0: 17, SD2: 9, SD3: 10 }[r.toUpperCase()]; return e ?? null; }
    };
    const ALIM = /^(GND|G|VSS|VCC|VDD|5V|3V3|3\.3|3V|VIN|RAW|AVCC|AREF|REF|IOREF|VB|VBAT|VU|VUSB|NC|RSV|RST|RESET|EN|MCLR|OSC\d|XTAL\d|CMD|CLK|SD0|SD1|SK|SC|S0|S1|S2|S3|R)$/i;
    /** Tipo do pino: 'gnd', 'v33', 'v5', 'alim' (entrada de alimentação), 'nc' ou 'io'. */
    function tipoPino(rotulo, placa) {
        const r = rotulo.split('/')[0];
        if (/^(GND|G|VSS)$/i.test(r)) return 'gnd';
        if (placa.modulo && /^(3V3|3\.3|3V)$/i.test(r)) return 'v33';
        if (placa.modulo && /^5V$/i.test(r)) return 'v5';
        if (/^(VCC|VDD|VIN|RAW|AVCC|AREF|REF|IOREF|VB|VBAT|VU|VUSB|3V3|3\.3|3V|5V)$/i.test(r)) return 'alim';
        return placa.id === 'generico' || idPino(rotulo, placa) !== null ? 'io' : 'nc';
    }
    /** Número do pino para o firmware (ou null). Usa o 1º nome que a família reconhece entre os separados por "/". */
    function idPino(rotulo, placa) {
        const f = FAMILIAS[placa.familia];
        for (const r of rotulo.split('/')) {
            if (placa.familia === 'esp32' && /^(SD\d|CMD|CLK)$/i.test(r)) return null; // ligados à flash
            const v = f ? f(r.trim()) : null;
            if (v !== null && v !== undefined) return v;
        }
        return null;
    }
    const temADC = (rotulo, placa, id) => {
        if (placa.adc === 'todos') return true;
        if (typeof placa.adc === 'function') return placa.adc(rotulo, id);
        return /(^|\/)(A\d+|AN\d+|ADC\d*)($|\/)/i.test(rotulo);
    };

    // ------------------------------------------------------------ catálogo
    const dip = (n, largura, pinos) => ({ dip: true, n, largura, pinos });
    const fileiras = (larg, alt, esq, dir, x0 = 0) => ({ // dois cabeçalhos verticais (pinos de cima para baixo)
        modulo: true, w: larg + 2 * x0, h: alt,
        headers: [
            { x: x0, y: alt - 1, dx: 0, dy: -1, lado: 'esq', pinos: esq },
            { x: x0 + larg, y: alt - 1, dx: 0, dy: -1, lado: 'dir', pinos: dir }
        ]
    });
    const D = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => 'D' + (a + i));
    const UNO_DIG = ['D0/RX', 'D1/TX', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

    const PLACAS = {
        generico: { nome: 'Genérico (pinos escolhidos)', familia: 'arduino', vdd: 5, adcBits: 10, generico: true },
        uno: {
            nome: 'Arduino Uno R3', familia: 'arduino', vdd: 5, adcBits: 10, led: 13, conferir: 'a barra D8–D13 do Uno fica 1,5 mm fora da grade de 2,54 mm',
            modulo: true, w: 27, h: 21,
            headers: [
                { x: 10, y: 1, dx: 1, dy: 0, lado: 'esq', pinos: ['NC', 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'] },
                { x: 20, y: 1, dx: 1, dy: 0, lado: 'esq', pinos: ['A0', 'A1', 'A2', 'A3', 'A4/SDA', 'A5/SCL'] },
                { x: 25, y: 20, dx: -1, dy: 0, lado: 'dir', pinos: UNO_DIG },
                { x: 16, y: 20, dx: -1, dy: 0, lado: 'dir', pinos: ['D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'GND', 'AREF', 'SDA', 'SCL'] }
            ]
        },
        nano: Object.assign({ nome: 'Arduino Nano', familia: 'arduino', vdd: 5, adcBits: 10, led: 13 },
            fileiras(6, 15, ['D13', '3V3', 'AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST', 'GND', 'VIN'],
                ['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RST', 'D0/RX', 'D1/TX'])),
        promini: Object.assign({ nome: 'Arduino Pro Mini', familia: 'arduino', vdd: 5, adcBits: 10, led: 13 },
            fileiras(6, 12, ['TXO/D1', 'RXI/D0', 'RST', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9'],
                ['RAW', 'GND', 'RST', 'VCC', 'A3', 'A2', 'A1', 'A0', 'D13', 'D12', 'D11', 'D10'])),
        mega: {
            nome: 'Arduino Mega 2560', familia: 'mega', vdd: 5, adcBits: 10, led: 13, conferir: 'a Mega (101,6 mm) não cabe numa placa de 10 × 10 cm',
            modulo: true, w: 40, h: 21,
            headers: [
                { x: 10, y: 1, dx: 1, dy: 0, lado: 'esq', pinos: ['NC', 'IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'] },
                { x: 20, y: 1, dx: 1, dy: 0, lado: 'esq', pinos: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'] },
                { x: 29, y: 1, dx: 1, dy: 0, lado: 'esq', pinos: ['A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'A14', 'A15'] },
                { x: 25, y: 20, dx: -1, dy: 0, lado: 'dir', pinos: UNO_DIG },
                { x: 16, y: 20, dx: -1, dy: 0, lado: 'dir', pinos: ['D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'GND', 'AREF', 'D20/SDA', 'D21/SCL'] },
                { x: 27, y: 20, dx: 1, dy: 0, lado: 'dir', pinos: ['D14', 'D15', 'D16', 'D17', 'D18', 'D19'] },
                { x: 37, y: 19, dx: 0, dy: -1, lado: 'dir', pinos: ['5V'].concat(D(22, 52).filter((_, i) => i % 2 === 0), ['GND']) },
                { x: 38, y: 19, dx: 0, dy: -1, lado: 'dir', pinos: ['5V'].concat(D(23, 53).filter((_, i) => i % 2 === 0), ['GND']) }
            ]
        },
        esp32_30: Object.assign({ nome: 'ESP32 DevKit V1 (DOIT, 30 pinos)', familia: 'esp32', vdd: 3.3, adcBits: 12, led: 2, larguras: [9, 10], conferir: 'a distância entre as fileiras varia entre fabricantes (0,9" ou 1,0"): escolha a da sua placa',
            adc: (r, id) => [32, 33, 34, 35, 36, 39, 0, 2, 4, 12, 13, 14, 15, 25, 26, 27].includes(id) },
        fileiras(9, 15, ['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND', 'VIN'],
            ['D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'TX2', 'RX2', 'D4', 'D2', 'D15', 'GND', '3V3'])),
        esp32_38: Object.assign({ nome: 'ESP32 DevKitC (38 pinos)', familia: 'esp32', vdd: 3.3, adcBits: 12, led: 2, larguras: [9, 10], conferir: 'a distância entre as fileiras varia entre fabricantes: escolha a da sua placa',
            adc: (r, id) => [32, 33, 34, 35, 36, 39, 0, 2, 4, 12, 13, 14, 15, 25, 26, 27].includes(id) },
        fileiras(10, 19, ['3V3', 'EN', 'VP', 'VN', 'IO34', 'IO35', 'IO32', 'IO33', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12', 'GND', 'IO13', 'SD2', 'SD3', 'CMD', '5V'],
            ['GND', 'IO23', 'IO22', 'TX', 'RX', 'IO21', 'GND', 'IO19', 'IO18', 'IO5', 'IO17', 'IO16', 'IO4', 'IO0', 'IO2', 'IO15', 'SD1', 'SD0', 'CLK'])),
        nodemcu_v2: Object.assign({ nome: 'NodeMCU ESP8266 v2 (Amica)', familia: 'esp8266', vdd: 3.3, adcBits: 10, led: 2, larguras: [9, 10, 11], adc: (r) => /^A0$/i.test(r) },
            fileiras(9, 15, ['A0', 'RSV', 'RSV', 'SD3', 'SD2', 'SD1', 'CMD', 'SD0', 'CLK', 'GND', '3V3', 'EN', 'RST', 'GND', 'VIN'],
                ['D0', 'D1', 'D2', 'D3', 'D4', '3V3', 'GND', 'D5', 'D6', 'D7', 'D8', 'RX', 'TX', 'GND', '3V3'])),
        nodemcu_v3: Object.assign({ nome: 'NodeMCU ESP8266 v3 (LoLin)', familia: 'esp8266', vdd: 3.3, adcBits: 10, led: 2, adc: (r) => /^A0$/i.test(r), larguras: [9, 10, 11], conferir: 'a LoLin costuma ter as fileiras a 1,1", mas há versões mais estreitas: escolha a da sua placa' },
            fileiras(11, 15, ['A0', 'GND', 'VU', 'SD3', 'SD2', 'SD1', 'CMD', 'SD0', 'CLK', 'GND', '3V3', 'EN', 'RST', 'GND', 'VIN'],
                ['D0', 'D1', 'D2', 'D3', 'D4', '3V3', 'GND', 'D5', 'D6', 'D7', 'D8', 'RX', 'TX', 'GND', '3V3'])),
        wemos_d1mini: Object.assign({ nome: 'Wemos D1 mini (ESP8266)', familia: 'esp8266', vdd: 3.3, adcBits: 10, led: 2, adc: (r) => /^A0$/i.test(r) },
            fileiras(9, 8, ['RST', 'A0', 'D0', 'D5', 'D6', 'D7', 'D8', '3V3'], ['TX', 'RX', 'D1', 'D2', 'D3', 'D4', 'GND', '5V'])),
        bluepill: Object.assign({ nome: 'STM32F103C8 "Blue Pill"', familia: 'stm32', vdd: 3.3, adcBits: 12, led: 45, larguras: [6, 7], conferir: 'distância entre as fileiras: 0,6" ou 0,7" conforme o fabricante: escolha a da sua placa',
            adc: (r, id) => (id >= 0 && id <= 7) || id === 16 || id === 17 },
        fileiras(6, 20, ['B12', 'B13', 'B14', 'B15', 'A8', 'A9', 'A10', 'A11', 'A12', 'A15', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', '5V', 'GND', '3V3'],
            ['VB', 'C13', 'C14', 'C15', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'B0', 'B1', 'B10', 'B11', 'R', '3V3', 'GND', 'GND'])),
        atmega328p: Object.assign({ nome: 'ATmega328P (DIP-28)', familia: 'atmega328', vdd: 5, adcBits: 10, adc: (r, id) => id >= 14 && id <= 19 },
            dip(28, 3, ['PC6/RESET', 'PD0/RXD', 'PD1/TXD', 'PD2', 'PD3', 'PD4', 'VCC', 'GND', 'PB6/XTAL1', 'PB7/XTAL2', 'PD5', 'PD6', 'PD7', 'PB0',
                'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'AVCC', 'AREF', 'GND', 'PC0/ADC0', 'PC1/ADC1', 'PC2/ADC2', 'PC3/ADC3', 'PC4/ADC4', 'PC5/ADC5'])),
        attiny85: Object.assign({ nome: 'ATtiny85 (DIP-8)', familia: 'porta8', vdd: 5, adcBits: 10, adc: (r, id) => [10, 11, 12, 13].includes(id), analogicos: [13, 10, 12, 11] },
            dip(8, 3, ['PB5/RESET', 'PB3/ADC3', 'PB4/ADC2', 'GND', 'PB0', 'PB1', 'PB2/ADC1', 'VCC'])),
        atmega32: Object.assign({ nome: 'ATmega32A / ATmega16 (DIP-40)', familia: 'porta8', vdd: 5, adcBits: 10, adc: (r, id) => id >= 0 && id <= 7 },
            dip(40, 6, ['PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'RESET', 'VCC', 'GND', 'XTAL2', 'XTAL1', 'PD0', 'PD1', 'PD2', 'PD3', 'PD4', 'PD5', 'PD6',
                'PD7', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PC7', 'AVCC', 'GND', 'AREF', 'PA7/ADC7', 'PA6/ADC6', 'PA5/ADC5', 'PA4/ADC4', 'PA3/ADC3', 'PA2/ADC2', 'PA1/ADC1', 'PA0/ADC0'])),
        pic16f877a: Object.assign({ nome: 'PIC16F877A (DIP-40)', familia: 'porta8', vdd: 5, adcBits: 10 },
            dip(40, 6, ['MCLR', 'RA0/AN0', 'RA1/AN1', 'RA2/AN2', 'RA3/AN3', 'RA4', 'RA5/AN4', 'RE0/AN5', 'RE1/AN6', 'RE2/AN7', 'VDD', 'VSS', 'OSC1', 'OSC2',
                'RC0', 'RC1', 'RC2', 'RC3', 'RD0', 'RD1', 'RD2', 'RD3', 'RC4', 'RC5', 'RC6/TX', 'RC7/RX', 'RD4', 'RD5', 'RD6', 'RD7', 'VSS', 'VDD',
                'RB0', 'RB1', 'RB2', 'RB3', 'RB4', 'RB5', 'RB6', 'RB7'])),
        pic18f4550: Object.assign({ nome: 'PIC18F4550 (DIP-40)', familia: 'porta8', vdd: 5, adcBits: 10 },
            dip(40, 6, ['MCLR/RE3', 'RA0/AN0', 'RA1/AN1', 'RA2/AN2', 'RA3/AN3', 'RA4', 'RA5/AN4', 'RE0/AN5', 'RE1/AN6', 'RE2/AN7', 'VDD', 'VSS', 'OSC1', 'OSC2/RA6',
                'RC0', 'RC1', 'RC2', 'VUSB', 'RD0', 'RD1', 'RD2', 'RD3', 'RC4/D-', 'RC5/D+', 'RC6/TX', 'RC7/RX', 'RD4', 'RD5', 'RD6', 'RD7', 'VSS', 'VDD',
                'RB0/AN12', 'RB1/AN10', 'RB2/AN8', 'RB3/AN9', 'RB4/AN11', 'RB5', 'RB6', 'RB7'])),
        pic16f628a: Object.assign({ nome: 'PIC16F628A (DIP-18)', familia: 'porta8', vdd: 5, adcBits: 0 },
            dip(18, 3, ['RA2', 'RA3', 'RA4', 'RA5/MCLR', 'VSS', 'RB0', 'RB1', 'RB2', 'RB3', 'RB4', 'RB5', 'RB6', 'RB7', 'VDD', 'RA6/OSC2', 'RA7/OSC1', 'RA0', 'RA1'])),
        pic12f675: Object.assign({ nome: 'PIC12F675 (DIP-8)', familia: 'gp', vdd: 5, adcBits: 10, adc: (r, id) => [0, 1, 2, 4].includes(id), analogicos: [0, 1, 2, 4] },
            dip(8, 3, ['VDD', 'GP5', 'GP4/AN3', 'GP3/MCLR', 'GP2/AN2', 'GP1/AN1', 'GP0/AN0', 'VSS']))
    };
    Object.entries(PLACAS).forEach(([k, p]) => { p.id = k; });

    // ------------------------------------------------------------ alimentação
    // Placas de desenvolvimento: entrada (VIN/RAW/5V) → regulador(es) → trilho do microcontrolador.
    //   faixa = recomendada pelo fabricante; lim = abaixo de lim[0] o regulador não segura a saída, acima de lim[1] queima.
    //   queda = tensão mínima entrada−saída do regulador (dropout); i = consumo típico da placa parada (A).
    // Chips: faixa de funcionamento (folha de dados), rec = recomendada para o clock usual, max = máximo absoluto.
    const AVR_BOARD = { faixa: [7, 12], lim: [6, 20], mcuFaixa: [2.7, 5.5], mcuMax: 6, nota: 'regulador NCP1117/LM1117 de 5 V; abaixo de 7 V no VIN o 5 V cai' };
    const AMS1117_33 = { faixa: [4.5, 9], lim: [4.3, 12], regs: (de) => [{ de, para: '3V3', v: 3.3, queda: 1.1 }], nota: 'regulador AMS1117-3.3 (queda ≈ 1,1 V); 5 V é o usual — conferir a sua placa' };
    const LDO_33_6V = { faixa: [4, 5.5], lim: [3.6, 6], regs: (de) => [{ de, para: '3V3', v: 3.3, queda: 0.25 }], nota: 'regulador LDO pequeno (máx. 6 V na entrada) — conferir a sua placa' };
    const ALIMENTACAO = {
        uno: Object.assign({ entrada: 'VIN', regs: [{ de: 'VIN', para: '5V', v: 5, queda: 1.1 }, { de: '5V', para: '3V3', v: 3.3, queda: 0.3 }], mcu: '5V', usb: '5V', i: 0.045, extra: { IOREF: '5V' } }, AVR_BOARD),
        nano: Object.assign({ entrada: 'VIN', regs: [{ de: 'VIN', para: '5V', v: 5, queda: 1.1 }, { de: '5V', para: '3V3', v: 3.3, queda: 0.3 }], mcu: '5V', usb: '5V', i: 0.02 }, AVR_BOARD),
        mega: Object.assign({ entrada: 'VIN', regs: [{ de: 'VIN', para: '5V', v: 5, queda: 1.1 }, { de: '5V', para: '3V3', v: 3.3, queda: 0.3 }], mcu: '5V', usb: '5V', i: 0.07, extra: { IOREF: '5V' } }, AVR_BOARD),
        promini: { entrada: 'RAW', faixa: [5.3, 12], lim: [5.3, 16], regs: [{ de: 'RAW', para: 'VCC', v: 5, queda: 0.3 }], mcu: 'VCC', usb: null, i: 0.015, mcuFaixa: [2.7, 5.5], mcuMax: 6, nota: 'regulador MIC5205 de 5 V (versão 5 V/16 MHz); sem USB na placa' },
        esp32_30: Object.assign({ entrada: 'VIN', mcu: '3V3', usb: 'VIN', i: 0.06, mcuFaixa: [3.0, 3.6], mcuMax: 3.6 }, AMS1117_33, { regs: AMS1117_33.regs('VIN') }),
        esp32_38: Object.assign({ entrada: '5V', mcu: '3V3', usb: '5V', i: 0.06, mcuFaixa: [3.0, 3.6], mcuMax: 3.6 }, AMS1117_33, { regs: AMS1117_33.regs('5V') }),
        nodemcu_v2: Object.assign({ entrada: 'VIN', mcu: '3V3', usb: 'VIN', i: 0.07, mcuFaixa: [2.5, 3.6], mcuMax: 3.6 }, AMS1117_33, { regs: AMS1117_33.regs('VIN') }),
        nodemcu_v3: Object.assign({ entrada: 'VIN', mcu: '3V3', usb: 'VIN', i: 0.07, mcuFaixa: [2.5, 3.6], mcuMax: 3.6, extra: { VU: 'VIN' } }, AMS1117_33, { regs: AMS1117_33.regs('VIN') }),
        wemos_d1mini: Object.assign({ entrada: '5V', mcu: '3V3', usb: '5V', i: 0.07, mcuFaixa: [2.5, 3.6], mcuMax: 3.6 }, LDO_33_6V, { regs: LDO_33_6V.regs('5V') }),
        bluepill: Object.assign({ entrada: '5V', mcu: '3V3', usb: '5V', i: 0.03, mcuFaixa: [2.0, 3.6], mcuMax: 4.0 }, LDO_33_6V, { regs: LDO_33_6V.regs('5V') }),
        atmega328p: { chip: true, vcc: 'VCC', faixa: [1.8, 5.5], rec: [4.5, 5.5], max: 6, i: 0.01, nota: '16 MHz pede 4,5–5,5 V' },
        attiny85: { chip: true, vcc: 'VCC', faixa: [2.7, 5.5], rec: [4.5, 5.5], max: 6, i: 0.008 },
        atmega32: { chip: true, vcc: 'VCC', faixa: [2.7, 5.5], rec: [4.5, 5.5], max: 6, i: 0.012, nota: 'ATmega32A: 2,7–5,5 V; ATmega16 antigo: 4,5–5,5 V' },
        pic16f877a: { chip: true, vcc: 'VDD', faixa: [4.0, 5.5], rec: [4.5, 5.5], max: 7.5, i: 0.003 },
        pic18f4550: { chip: true, vcc: 'VDD', faixa: [4.2, 5.5], rec: [4.5, 5.5], max: 7.5, i: 0.005 },
        pic16f628a: { chip: true, vcc: 'VDD', faixa: [3.0, 5.5], rec: [4.5, 5.5], max: 6.5, i: 0.002 },
        pic12f675: { chip: true, vcc: 'VDD', faixa: [2.0, 5.5], rec: [4.5, 5.5], max: 6.5, i: 0.001 }
    };
    /** Alimentação da placa/chip. Genérico: faixa em torno do VDD escolhido. */
    function alimentacao(p, vddGenerico) {
        if (p && ALIMENTACAO[p.id]) return ALIMENTACAO[p.id];
        const v = vddGenerico || (p && p.vdd) || 5;
        return { chip: true, vcc: 'VCC', faixa: [+(0.6 * v).toFixed(2), +(1.1 * v).toFixed(2)], rec: [+(0.9 * v).toFixed(2), +(1.1 * v).toFixed(2)], max: +(1.2 * v).toFixed(2), i: 0.01 };
    }
    const fmtV = (x) => String(+x.toFixed(2)).replace('.', ',');
    /** Texto curto da faixa: "VIN 7–12 V (máx. 20 V)" ou "VCC 1,8–5,5 V (máx. 6 V)". */
    function textoAlim(a) {
        return a.chip ? `${a.vcc} ${fmtV(a.faixa[0])}–${fmtV(a.faixa[1])} V (máx. ${fmtV(a.max)} V)`
            : `${a.entrada} ${fmtV(a.faixa[0])}–${fmtV(a.faixa[1])} V (máx. ${fmtV(a.lim[1])} V)`;
    }

    /** Pinos em ordem física, com posição na grade (0,1") e lado no desenho da caixa. */
    function pinosFisicos(p) {
        if (p.dip) {
            const meia = p.n / 2;
            return p.pinos.map((r, i) => (i < meia ? { rotulo: r, num: i + 1, x: 0, y: meia - 1 - i, lado: 'esq' } : { rotulo: r, num: i + 1, x: p.largura, y: i - meia, lado: 'dir' }));
        }
        if (p.modulo) {
            const out = [];
            let num = 1;
            p.headers.forEach((h) => h.pinos.forEach((r, i) => out.push({ rotulo: r, num: num++, x: h.x + h.dx * i, y: h.y + h.dy * i, lado: h.lado })));
            return out;
        }
        return [];
    }
    /** Tamanho do contorno (0,1") */
    /** Mesma placa com outra distância entre as fileiras (em furos de 0,1"), para módulos que mudam de um fabricante para outro. */
    function comLargura(p, larg) {
        if (!p || !p.modulo || !p.larguras || !larg || !p.larguras.includes(+larg) || p.headers.length !== 2) return p;
        const larg0 = p.headers[1].x - p.headers[0].x, d = +larg - larg0;
        if (!d) return p;
        return Object.assign({}, p, { w: p.w + d, headers: [p.headers[0], Object.assign({}, p.headers[1], { x: p.headers[1].x + d })] });
    }
    const largura = (p) => (p && p.modulo && p.headers.length === 2 ? p.headers[1].x - p.headers[0].x : null);
    function contorno(p) { return p.dip ? { w: p.largura, h: p.n / 2 - 1, dip: true } : { w: p.w, h: p.h }; }

    /** Macros para o firmware (#define NOME número) a partir dos rótulos. */
    function macros(p) {
        const m = {};
        pinosFisicos(p).forEach((q) => {
            const id = idPino(q.rotulo, p);
            if (id === null) return;
            q.rotulo.split('/').forEach((nome) => { if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(nome) && !/^(TX|RX|SDA|SCL)$/i.test(nome)) m[nome.toUpperCase()] = id; });
            if (p.familia === 'stm32') { const s = q.rotulo.match(/^([ABC])(\d+)$/); if (s) m['P' + s[1] + s[2]] = id; }
            if (p.familia === 'esp32') m['GPIO' + id] = id;
        });
        if (p.led !== undefined) m.LED_BUILTIN = p.led;
        if (p.familia === 'arduino') ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].forEach((a, i) => { m[a] = 14 + i; });
        if (p.familia === 'mega') for (let i = 0; i < 16; i++) m['A' + i] = 54 + i;
        // A0, A1… como no núcleo Arduino de cada família (o firmware de exemplo usa A0 e LED_BUILTIN em qualquer placa)
        const ana = p.analogicos || (p.familia === 'esp32' ? [36, 999, 999, 39, 32, 33, 34, 35, 999, 999, 4, 0, 2, 15, 13, 12, 14, 27, 25, 26]
            : p.familia === 'stm32' ? [0, 1, 2, 3, 4, 5, 6, 7, 16, 17] : null);
        if (ana) ana.forEach((id, i) => { if (id !== 999 && m['A' + i] === undefined) m['A' + i] = id; });
        pinosFisicos(p).forEach((q) => q.rotulo.split('/').forEach((nome) => { const a = nome.match(/^AN(\d+)$/i), id = idPino(q.rotulo, p); if (a && id !== null && m['A' + a[1]] === undefined) m['A' + a[1]] = id; }));
        if (p.familia === 'porta8' && p.adc && !p.analogicos) for (let i = 0; i < 8; i++) if (m['A' + i] === undefined && p.adc('', i)) m['A' + i] = i; // ATmega32: ADC0–7 = PA0–7
        if (m.A0 === undefined) { const q = pinosFisicos(p).find((x) => tipoPino(x.rotulo, p) === 'io'); if (q) m.A0 = idPino(q.rotulo, p); }
        if (m.LED_BUILTIN === undefined) { const io = pinosFisicos(p).filter((x) => tipoPino(x.rotulo, p) === 'io'); if (io.length) m.LED_BUILTIN = idPino(io[io.length - 1].rotulo, p); }
        return m;
    }

    const API = { PLACAS, FAMILIAS, ALIMENTACAO, alimentacao, textoAlim, fmtV, pinosFisicos, contorno, comLargura, largura, idPino, tipoPino, temADC, macros };
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    else raiz.Placas = API;
})(typeof window !== 'undefined' ? window : globalThis);
