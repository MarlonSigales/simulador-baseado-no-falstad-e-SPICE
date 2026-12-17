/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Blocos sensores: um controle deslizante na escala física (temperatura, umidade, luz, corrente, massa...) e a equação
 * (regressão da folha de dados) que converte para a grandeza elétrica: resistência, tensão (precisa de alimentação: fora
 * da faixa a saída vai a 0), corrente (laço 4–20 mA, transformador de corrente) ou chave (reed, Hall digital).
 * Por dentro é um subcircuito SPICE montado na hora (fontes B), então roda no tempo real e no ngspice.
 * Na placa perfurada o sensor vira um borne (ele fica fora da placa, ligado por fios).
 */

'use strict';

(function (raiz) {
    const nodeJS = typeof module !== 'undefined' && module.exports;
    const C = nodeJS ? require('./componentes.js') : raiz.Componentes;
    const S = nodeJS ? require('./spice.js') : raiz.Spice;
    const Bib = () => (nodeJS ? require('./biblioteca.js').Biblioteca : raiz.Biblioteca);
    const { DEFS } = C;
    if (!C.GRUPOS.some((g) => g.id === 'sensores')) C.GRUPOS.splice(C.GRUPOS.findIndex((g) => g.id === 'fontes') + 1, 0, { id: 'sensores', nome: 'Sensores' });
    const num = (v, p) => { const x = S.valor(String(v ?? '')); return isFinite(x) ? x : p; };
    const n6 = (v) => Number(v).toPrecision(8);

    // Callendar–Van Dusen (IEC 60751, α = 0,00385): R = R0[1 + A t + B t² + C (t − 100) t³], C só abaixo de 0 °C
    const CVD = { A: 3.9083e-3, B: -5.775e-7, C: -4.183e-12 };
    const rtd = (R0) => (t) => R0 * (1 + CVD.A * t + CVD.B * t * t + (t < 0 ? CVD.C * (t - 100) * t * t * t : 0));

    /*
     * Modelos. saida: 'R' (2 fios), 'V' (alimentação, saída, terra), 'I' (laço de 2 fios), 'ponte' (célula de carga),
     * 'chave' (2 fios), 'kelvin' (shunt de 4 terminais), 'fem' (termopar, 2 fios).
     *  f(x, p) dá o valor elétrico; eq é o texto da equação mostrado nas propriedades; fonte = de onde vêm os números.
     */
    const MODELOS = {
        PT100: { nome: 'PT100 (RTD de platina)', grandeza: 'Temperatura', un: '°C', min: -200, max: 850, x0: 25, saida: 'R', pinos: ['1', '2'], f: rtd(100),
            eq: 'R = 100·(1 + 3,9083·10⁻³·t − 5,775·10⁻⁷·t² [− 4,183·10⁻¹²·(t − 100)·t³ abaixo de 0 °C])', fonte: 'IEC 60751 (Callendar–Van Dusen)' },
        PT1000: { nome: 'PT1000 (RTD de platina)', grandeza: 'Temperatura', un: '°C', min: -200, max: 850, x0: 25, saida: 'R', pinos: ['1', '2'], f: rtd(1000),
            eq: 'R = 1000·(1 + 3,9083·10⁻³·t − 5,775·10⁻⁷·t² …)', fonte: 'IEC 60751 (Callendar–Van Dusen)' },
        NTC10K: { nome: 'NTC 10 kΩ (β = 3950)', grandeza: 'Temperatura', un: '°C', min: -40, max: 125, x0: 25, saida: 'R', pinos: ['1', '2'],
            f: (t) => 10000 * Math.exp(3950 * (1 / (t + 273.15) - 1 / 298.15)), eq: 'R = 10 kΩ·exp[3950·(1/T − 1/298,15 K)]', fonte: 'modelo β típico dos NTC de 10 kΩ (confira o β do seu)' },
        NTC100K: { nome: 'NTC 100 kΩ (β = 3950)', grandeza: 'Temperatura', un: '°C', min: -40, max: 300, x0: 25, saida: 'R', pinos: ['1', '2'],
            f: (t) => 100000 * Math.exp(3950 * (1 / (t + 273.15) - 1 / 298.15)), eq: 'R = 100 kΩ·exp[3950·(1/T − 1/298,15 K)]', fonte: 'NTC 100k 3950 (impressoras 3D, estufas): modelo β' },
        'KTY81-210': { nome: 'PTC de silício KTY81-210 (2 kΩ)', grandeza: 'Temperatura', un: '°C', min: -55, max: 150, x0: 25, saida: 'R', pinos: ['1', '2'],
            f: (t) => { const d = t - 25; return 2000 * (1 + 7.874e-3 * d + 1.874e-5 * d * d - (t > 100 ? 1.096e-6 * Math.pow(t - 100, 3) : 0)); },
            eq: 'R = 2 kΩ·[1 + A(T−25) + B(T−25)² − C(T−100)³ acima de 100 °C], A = 7,874·10⁻³, B = 1,874·10⁻⁵, C = 1,096·10⁻⁶', fonte: 'NXP KTY81-2 (R100/R25 = 1,696)' },
        'PTC-80C': { nome: 'PTC cerâmico (chaveamento, Tc = 80 °C)', grandeza: 'Temperatura', un: '°C', min: -20, max: 140, x0: 25, saida: 'R', pinos: ['1', '2'],
            f: (t) => Math.min(1e6, 100 * (t <= 80 ? 1 : Math.pow(10, (t - 80) / 10))), eq: 'R ≈ 100 Ω até Tc; acima, ×10 a cada 10 °C (até 1 MΩ)', fonte: 'modelo típico de PTC de proteção/termostato (confira a curva do seu)' },
        LDR: { nome: 'LDR GL5528', grandeza: 'Iluminância', un: 'lux', min: 0, max: 10000, x0: 100, log: true, saida: 'R', pinos: ['1', '2'],
            f: (lux) => Math.min(1e6, 15000 * Math.pow(Math.max(lux, 0.01) / 10, -0.7)), eq: 'R = 15 kΩ·(E/10 lux)^−0,7, no máximo 1 MΩ (escuro)', fonte: 'GL5528: 8–20 kΩ a 10 lux, γ = 0,7, ≥ 1 MΩ no escuro, 100 mW, 150 V', pmax: 0.1, vmax: 150 },
        'HIH-4000': { nome: 'HIH-4000 (umidade relativa)', grandeza: 'Umidade relativa', un: '%UR', min: 0, max: 100, x0: 50, saida: 'V', pinos: ['+VS', 'OUT', 'GND'],
            a: (rh) => 0.0062 * rh + 0.16, b: () => 0, vmin: 4, vmax: 5.8, iq: 200e-6, eq: 'Vout = VS·(0,0062·UR + 0,16) — 4 a 5,8 V, 200 µA', fonte: 'Honeywell HIH-4000 (ajuste de 1ª ordem, 25 °C)' },
        LM35: { nome: 'LM35 (temperatura)', grandeza: 'Temperatura', un: '°C', min: 2, max: 150, x0: 25, saida: 'V', pinos: ['+VS', 'VOUT', 'GND'],
            a: () => 0, b: (t) => 0.01 * t, vmin: 4, vmax: 30, vabs: 35, iq: 60e-6, eq: 'Vout = 10 mV/°C · t — 4 a 30 V, 60 µA (alimentação simples: 2 a 150 °C)', fonte: 'TI LM35' },
        'ACS712-05B': { nome: 'ACS712-05B (Hall, ±5 A)', grandeza: 'Corrente medida', un: 'A', min: -5, max: 5, x0: 0, saida: 'V', pinos: ['VCC', 'VIOUT', 'GND'],
            a: (i) => 0.5 + 0.185 * i / 5, b: () => 0, vmin: 4.5, vmax: 5.5, iq: 10e-3, vabs: 8, eq: 'Vout = VCC/2 + 185 mV/A · I (proporcional a VCC) — 4,5 a 5,5 V, 10 mA', fonte: 'Allegro ACS712' },
        'ACS712-20A': { nome: 'ACS712-20A (Hall, ±20 A)', grandeza: 'Corrente medida', un: 'A', min: -20, max: 20, x0: 0, saida: 'V', pinos: ['VCC', 'VIOUT', 'GND'],
            a: (i) => 0.5 + 0.1 * i / 5, b: () => 0, vmin: 4.5, vmax: 5.5, iq: 10e-3, vabs: 8, eq: 'Vout = VCC/2 + 100 mV/A · I', fonte: 'Allegro ACS712' },
        'ACS712-30A': { nome: 'ACS712-30A (Hall, ±30 A)', grandeza: 'Corrente medida', un: 'A', min: -30, max: 30, x0: 0, saida: 'V', pinos: ['VCC', 'VIOUT', 'GND'],
            a: (i) => 0.5 + 0.066 * i / 5, b: () => 0, vmin: 4.5, vmax: 5.5, iq: 10e-3, vabs: 8, eq: 'Vout = VCC/2 + 66 mV/A · I', fonte: 'Allegro ACS712' },
        SS49E: { nome: 'SS49E (Hall linear)', grandeza: 'Campo magnético', un: 'G', min: -1000, max: 1000, x0: 0, saida: 'V', pinos: ['VCC', 'OUT', 'GND'],
            a: (g) => Math.min(0.842, Math.max(0.172, 0.5 + 0.0014 * g / 5)), b: () => 0, vmin: 2.7, vmax: 6.5, iq: 6e-3, eq: 'Vout = VCC/2 + 1,4 mV/G · B (a 5 V), satura em ~0,86 e ~4,2 V', fonte: 'Honeywell SS49E (valores típicos: confira)' },
        'HALL-DIG': { nome: 'Hall digital (chave, coletor aberto)', grandeza: 'Campo magnético', un: 'G', min: 0, max: 1000, x0: 0, saida: 'chave', pinos: ['OUT', 'GND'],
            liga: (g, p) => g >= num(p.limiar, 250), eq: 'saída liga ao GND (≈ 25 Ω) com B ≥ limiar', fonte: 'tipo A3144 (limiar de operação varia de 70 a 350 G: ajuste o limiar)' },
        REED: { nome: 'Reed switch (ímã)', grandeza: 'Distância do ímã', un: 'mm', min: 0, max: 40, x0: 30, saida: 'chave', pinos: ['1', '2'],
            liga: (d, p) => d <= num(p.limiar, 10), eq: 'fecha (0,1 Ω) com o ímã a menos do limiar', fonte: 'reed NA genérico (a distância depende do ímã: ajuste o limiar)' },
        DS18B20: { nome: 'DS18B20 (digital 1-Wire)', grandeza: 'Temperatura', un: '°C', min: -55, max: 125, x0: 25, saida: 'dig', pinos: ['VDD', 'DQ', 'GND'],
            vmin: 3.0, vmax: 5.5, vabs: 6, iq: 1e-3, dig: 'ds18b20', eq: 'leitura digital de 12 bits (0,0625 °C), conversão de 750 ms; DQ precisa de pull-up (4,7 kΩ)', fonte: 'Maxim/ADI DS18B20 (3,0–5,5 V, −55 a 125 °C)' },
        DHT22: { nome: 'DHT22 / AM2302 (temperatura e umidade)', grandeza: 'Temperatura', un: '°C', min: -40, max: 80, x0: 25, saida: 'dig', pinos: ['VCC', 'DATA', 'GND'],
            vmin: 3.3, vmax: 6, iq: 1.5e-3, dig: 'dht', umid: true, eq: 'leitura digital: 0,1 °C e 0,1 %UR; DATA com pull-up', fonte: 'DHT22/AM2302 (3,3–6 V, −40 a 80 °C, 0–100 %UR)' },
        DHT11: { nome: 'DHT11 (temperatura e umidade)', grandeza: 'Temperatura', un: '°C', min: 0, max: 50, x0: 25, saida: 'dig', pinos: ['VCC', 'DATA', 'GND'],
            vmin: 3, vmax: 5.5, iq: 1e-3, dig: 'dht', umid: true, eq: 'leitura digital: 1 °C e 1 %UR (20–90 %UR); DATA com pull-up', fonte: 'DHT11 (3–5,5 V, 0 a 50 °C)' },
        BME280: { nome: 'BME280 (módulo I²C: temperatura, umidade e pressão)', grandeza: 'Temperatura', un: '°C', min: -40, max: 85, x0: 25, saida: 'i2c', pinos: ['VIN', 'GND', 'SCL', 'SDA'],
            vmin: 3.0, vmax: 5.5, vabs: 6, iq: 1e-3, dig: 'bme280', umid: true, pressao: true, enderecos: ['0x76', '0x77'], eq: 'leitura digital pela I²C (endereço 0x76 ou 0x77); pull-ups de 10 kΩ no módulo', fonte: 'Bosch BME280 (−40 a 85 °C, 0–100 %UR, 300–1100 hPa) em módulo com regulador de 3,3 V' },
        BMP280: { nome: 'BMP280 (módulo I²C: temperatura e pressão)', grandeza: 'Temperatura', un: '°C', min: -40, max: 85, x0: 25, saida: 'i2c', pinos: ['VIN', 'GND', 'SCL', 'SDA'],
            vmin: 3.0, vmax: 5.5, vabs: 6, iq: 1e-3, dig: 'bmp280', pressao: true, enderecos: ['0x76', '0x77'], eq: 'leitura digital pela I²C (endereço 0x76 ou 0x77)', fonte: 'Bosch BMP280 (−40 a 85 °C, 300–1100 hPa) em módulo com regulador de 3,3 V' },
        SHT45: { nome: 'SHT45 (módulo I²C: temperatura e umidade, ±0,1 °C)', grandeza: 'Temperatura', un: '°C', min: -40, max: 125, x0: 25, saida: 'i2c', pinos: ['VIN', 'GND', 'SCL', 'SDA'],
            vmin: 3.0, vmax: 5.5, vabs: 6, iq: 1e-3, dig: 'sht4x', umid: true, enderecos: ['0x44'], eq: 'leitura digital pela I²C (0x44), 16 bits; pull-ups no módulo', fonte: 'Sensirion SHT45-AD1B (chip 1,08–3,6 V, −40 a 125 °C, 0–100 %UR) em módulo de 3,3–5 V' },
        GP2Y0A21: { nome: 'Sharp GP2Y0A21YK0F (distância IR, 10–80 cm)', grandeza: 'Distância', un: 'cm', min: 10, max: 80, x0: 30, saida: 'V', pinos: ['VCC', 'VO', 'GND'],
            a: () => 0, b: (d) => Math.pow(27.86 / d, 1 / 1.15), vmin: 4.5, vmax: 5.5, vabs: 7, iq: 30e-3, eq: 'Vo = (27,86/d)^(1/1,15) — regressão de d = 27,86·Vo^−1,15 (0,4 V a 80 cm)', fonte: 'Sharp GP2Y0A21YK0F (4,5–5,5 V, 30 mA, 0,4 V a 80 cm)' },
        TCRT5000: { nome: 'TCRT5000 (módulo IR refletivo, saída DO)', grandeza: 'Distância do objeto', un: 'mm', min: 0, max: 30, x0: 20, saida: 'chaveAlim', pinos: ['VCC', 'DO', 'GND'],
            liga: (d, p) => d <= num(p.limiar, 10), vmin: 3.0, vmax: 5.5, iq: 20e-3, pullup: 10000, eq: 'DO vai a 0 com objeto (branco) a menos do limiar (trimpot do LM393)', fonte: 'módulo TCRT5000 + LM393 (alcance útil de 1 a 25 mm)' },
        'HC-SR501': { nome: 'PIR HC-SR501 (presença)', grandeza: 'Distância da pessoa', un: 'm', min: 0, max: 10, x0: 9, saida: 'V', pinos: ['VCC', 'OUT', 'GND'],
            a: () => 0, b: (d, p) => (d <= num(p.limiar, 7) ? 3.3 : 0), vmin: 4.5, vmax: 20, iq: 50e-6, eq: 'OUT = 3,3 V com alguém a menos de 7 m (alcance ajustável)', fonte: 'HC-SR501 (4,5–20 V, saída 3,3 V/0 V, até 7 m)' },
        TSOP38238: { nome: 'Receptor IR 38 kHz TSOP38238 (controle remoto)', grandeza: 'Distância do controle', un: 'm', min: 0, max: 50, x0: 40, saida: 'chaveAlim', pinos: ['VS', 'OUT', 'GND'],
            liga: (d, p) => d <= num(p.limiar, 25), vmin: 2.5, vmax: 5.5, iq: 0.45e-3, pullup: 33000, eq: 'OUT vai a 0 enquanto recebe o sinal de 38 kHz (pull-up interno)', fonte: 'Vishay TSOP382 (tipicamente até ~25 m; nível contínuo aqui, sem os pulsos do código)' },
        BPW34: { nome: 'Fotodiodo BPW34', grandeza: 'Iluminância', un: 'lux', min: 0, max: 10000, x0: 1000, log: true, saida: 'pd', pinos: ['K', 'A'],
            ganho: 75e-9, eq: 'I(reversa) = 75 nA/lux·E (75 µA a 1 klx, VR = 5 V); em curto, ~70 µA a 1 klx', fonte: 'Vishay BPW34' },
        'TX-4-20': { nome: 'Transmissor 4–20 mA (2 fios)', grandeza: 'Variável (faixa ajustável)', un: '', min: 0, max: 100, x0: 50, faixa: true, saida: 'I', pinos: ['+', '−'],
            eq: 'I = 4 mA + 16 mA·(x − mín)/(máx − mín); o laço precisa de ≥ 10 V no transmissor', fonte: 'padrão 4–20 mA (laço alimentado)', vmin: 10, vabs: 36 },
        'TX-0-10V': { nome: 'Transmissor 0–10 V (3 fios)', grandeza: 'Variável (faixa ajustável)', un: '', min: 0, max: 100, x0: 50, faixa: true, saida: 'V', pinos: ['+24V', 'OUT', 'GND'],
            a: () => 0, b: (x, p) => 10 * (x - num(p.xmin, 0)) / ((num(p.xmax, 100) - num(p.xmin, 0)) || 1), vmin: 12, vmax: 30, iq: 10e-3, eq: 'Vout = 10 V·(x − mín)/(máx − mín) — 12 a 30 V', fonte: 'padrão 0–10 V' },
        'SCT-013-000': { nome: 'Trafo de corrente SCT-013-000 (100 A : 50 mA)', grandeza: 'Corrente no primário (RMS, 60 Hz)', un: 'A', min: 0, max: 100, x0: 10, saida: 'Iac', pinos: ['S1', 'S2'],
            ganho: 1 / 2000, eq: 'i = I(RMS)·√2/2000·sen(2π·60·t) — saída em corrente: use um resistor de carga (burden)', fonte: 'YHDC SCT-013-000 (relação 2000:1)' },
        'SCT-013-030': { nome: 'Trafo de corrente SCT-013-030 (30 A → 1 V)', grandeza: 'Corrente no primário (RMS, 60 Hz)', un: 'A', min: 0, max: 30, x0: 10, saida: 'Vac', pinos: ['S1', 'S2'],
            ganho: 1 / 30, eq: 'v = (I/30)·√2·sen(2π·60·t) V — resistor de carga interno', fonte: 'YHDC SCT-013-030 (1 V RMS a 30 A)' },
        CELULA: { nome: 'Célula de carga (ponte, 2 mV/V)', grandeza: 'Massa', un: 'kg', min: 0, max: 50, x0: 10, faixa: true, saida: 'ponte', pinos: ['E+', 'E−', 'S+', 'S−'],
            eq: 'Vs = Vexc·S·m/capacidade (ponte de 350 Ω, S em mV/V)', fonte: 'célula de carga típica (2 mV/V, 350 Ω)' },
        TERMOPAR_K: { nome: 'Termopar tipo K', grandeza: 'Temperatura (junção quente)', un: '°C', min: -50, max: 1250, x0: 100, saida: 'fem', pinos: ['+', '−'],
            seebeck: 41.276e-6, eq: 'V ≈ 41,3 µV/°C·(t − t junção fria) (regressão linear de 0 a 1000 °C)', fonte: 'tipo K: 41,276 mV a 1000 °C (ITS-90)' },
        TERMOPAR_J: { nome: 'Termopar tipo J', grandeza: 'Temperatura (junção quente)', un: '°C', min: -50, max: 750, x0: 100, saida: 'fem', pinos: ['+', '−'],
            seebeck: 54.79e-6, eq: 'V ≈ 54,8 µV/°C·(t − t junção fria) (regressão linear de 0 a 500 °C)', fonte: 'tipo J: 27,393 mV a 500 °C (ITS-90)' },
        'SHUNT-50A': { nome: 'Shunt 50 A / 75 mV (4 terminais)', grandeza: '— (mede a corrente do circuito)', un: '', semSlider: true, saida: 'kelvin', pinos: ['I+', 'I−', 'S+', 'S−'], R: 0.075 / 50, eq: 'R = 75 mV / 50 A = 1,5 mΩ', fonte: 'shunt de painel 75 mV' },
        'SHUNT-100A': { nome: 'Shunt 100 A / 75 mV (4 terminais)', grandeza: '— (mede a corrente do circuito)', un: '', semSlider: true, saida: 'kelvin', pinos: ['I+', 'I−', 'S+', 'S−'], R: 0.075 / 100, eq: 'R = 75 mV / 100 A = 0,75 mΩ', fonte: 'shunt de painel 75 mV' },
        'EXT-120': { nome: 'Extensômetro 120 Ω (GF = 2,0)', grandeza: 'Deformação', un: 'µε', min: -3000, max: 3000, x0: 0, saida: 'R', pinos: ['1', '2'],
            f: (e) => 120 * (1 + 2.0 * e * 1e-6), eq: 'R = 120 Ω·(1 + GF·ε), GF = 2,0', fonte: 'extensômetro metálico (strain gauge) típico' },
        'EXT-350': { nome: 'Extensômetro 350 Ω (GF = 2,0)', grandeza: 'Deformação', un: 'µε', min: -3000, max: 3000, x0: 0, saida: 'R', pinos: ['1', '2'],
            f: (e) => 350 * (1 + 2.0 * e * 1e-6), eq: 'R = 350 Ω·(1 + GF·ε), GF = 2,0', fonte: 'extensômetro metálico (strain gauge) típico' },
        'POT-LIN': { nome: 'Sensor de posição potenciométrico 10 kΩ', grandeza: 'Posição', un: 'mm', min: 0, max: 100, x0: 50, faixa: true, saida: 'pot', pinos: ['A', 'CURSOR', 'B'],
            R: 10000, eq: 'R(A–cursor) = 10 kΩ·(x − mín)/(máx − mín)', fonte: 'régua potenciométrica linear' },
        'SENS-TENSAO-25V': { nome: 'Módulo sensor de tensão 0–25 V (divisor 30k/7,5k)', grandeza: '— (mede a tensão do circuito)', un: '', semSlider: true, saida: 'divisor', pinos: ['VCC', 'S', 'GND'],
            eq: 'S = VCC·7,5k/(30k + 7,5k) = VCC/5', fonte: 'módulo "voltage sensor" 0–25 V' },
        'CAP-PLACAS': { nome: 'Capacitivo (placas paralelas, 10 cm², ar)', grandeza: 'Distância entre placas', un: 'mm', min: 0.1, max: 10, x0: 1, saida: 'C', pinos: ['1', '2'],
            f: (d) => 8.854e-12 * 1 * 10e-4 / (d * 1e-3), eq: 'C = ε0·εr·A/d (A = 10 cm², εr = 1)', fonte: 'capacitor de placas paralelas' },
        'CAP-UMIDADE': { nome: 'Capacitivo de umidade do solo (eletrodo, 5 cm²)', grandeza: 'Umidade volumétrica do solo', un: '%', min: 0, max: 50, x0: 20, saida: 'C', pinos: ['1', '2'],
            f: (u) => 8.854e-12 * (3 + 0.6 * u) * 5e-4 / 1e-3, eq: 'C = ε0·εr·A/d, εr ≈ 3 + 0,6·θ (regressão linear aproximada)', fonte: 'aproximação linear de εr × umidade (calibre para o seu solo)' },
        'IND-NPN': { nome: 'Proximidade indutivo NPN NA (LJ12A3-4-Z/BX)', grandeza: 'Distância do metal', un: 'mm', min: 0, max: 15, x0: 10, saida: 'chaveAlim', pinos: ['+V', 'OUT', 'GND'],
            liga: (d, p) => d <= num(p.limiar, 4), vmin: 6, vmax: 36, iq: 10e-3, eq: 'OUT vai ao GND com o metal a menos de Sn (4 mm) — 6 a 36 V', fonte: 'LJ12A3-4-Z/BX (Sn = 4 mm, NPN NA)' },
        'CAP-PROX': { nome: 'Proximidade capacitivo NPN NA (LJC18A3-H-Z/BX)', grandeza: 'Distância do objeto', un: 'mm', min: 0, max: 20, x0: 15, saida: 'chaveAlim', pinos: ['+V', 'OUT', 'GND'],
            liga: (d, p) => d <= num(p.limiar, 10), vmin: 6, vmax: 36, iq: 10e-3, eq: 'OUT vai ao GND com o objeto a menos de Sn (1–10 mm, ajustável)', fonte: 'LJC18A3-H-Z/BX' },
        LVDT: { nome: 'LVDT (±10 mm, 100 mV/V/mm)', grandeza: 'Deslocamento do núcleo', un: 'mm', min: -10, max: 10, x0: 0, saida: 'vdt', pinos: ['P1', 'P2', 'S+', 'S−'],
            k: 0.1, rp: 100, eq: 'Vs = 0,1·x·Vexc (excitação CA no primário; fase inverte com o sinal de x)', fonte: 'LVDT típico (sensibilidade de 100 mV/V a cada mm: confira o seu)' },
        RVDT: { nome: 'RVDT (±40°, 10 mV/V/°)', grandeza: 'Ângulo', un: '°', min: -40, max: 40, x0: 0, saida: 'vdt', pinos: ['P1', 'P2', 'S+', 'S−'],
            k: 0.01, rp: 100, eq: 'Vs = 0,01·θ·Vexc (excitação CA no primário)', fonte: 'RVDT típico (confira a sensibilidade do seu)' },
        PERSONALIZADO: { nome: 'Personalizado (sua equação)', grandeza: 'x', un: '', min: 0, max: 100, x0: 50, faixa: true, saida: 'custom', pinos: ['+VS', 'OUT', 'GND'],
            eq: 'escreva a equação em x (sintaxe SPICE): saída em tensão usa VS = alimentação', fonte: 'sua regressão' }
    };
    const modelo = (el) => MODELOS[el.props.modelo] || MODELOS.PT100;
    const faixa = (el) => { const m = modelo(el); return m.faixa ? [num(el.props.xmin, m.min), num(el.props.xmax, m.max)] : [m.min, m.max]; };
    const valorX = (el) => { const [a, b] = faixa(el); const x = num(el.props.x, modelo(el).x0); return Math.min(b, Math.max(a, x)); };

    /** Texto SPICE do subcircuito do sensor no valor atual (nós na ordem dos pinos). */
    function subcircuito(el) {
        const m = modelo(el), p = el.props, x = valorX(el), [xmin, xmax] = faixa(el);
        const L = [];
        switch (m.saida) {
            case 'R': L.push(`R1 P1 P2 ${n6(m.f(x, p))}`); break;
            case 'V': {
                const a = m.a(x, p), b = m.b(x, p);
                L.push(`RQ P1 P3 ${n6(((m.vmin + m.vmax) / 2) / m.iq)}`);
                L.push(`B1 N1 P3 V=(V(P1,P3)>=${m.vmin})?min(V(P1,P3),max(0,${n6(a)}*V(P1,P3)+${n6(b)})):0`); // sem alimentação mínima, saída em 0
                L.push('RO N1 P2 10');
                break;
            }
            case 'I': { const i = 0.004 + 0.016 * (x - xmin) / ((xmax - xmin) || 1); L.push(`B1 P1 P2 I=${n6(i)}*min(1,max(0,V(P1,P2))/${m.vmin})`); L.push('RF P1 P2 10MEG'); break; }
            case 'Iac': L.push(`B1 P2 P1 I=${n6(x * Math.SQRT2 * m.ganho)}*sin(2*pi*60*time)`); L.push('RF P1 P2 1MEG'); break;
            case 'Vac': L.push(`B1 N1 P2 V=${n6(x * Math.SQRT2 * m.ganho)}*sin(2*pi*60*time)`); L.push('RO N1 P1 10'); break;
            case 'C': L.push(`C1 P1 P2 ${n6(m.f(x, p))}`, 'RF P1 P2 1T'); break; // fuga de 1 TΩ (o tempo de carga com R de centenas de MΩ não muda)
            case 'pot': { const fr = Math.min(0.999, Math.max(0.001, (x - xmin) / ((xmax - xmin) || 1))); L.push(`R1 P1 P2 ${n6(m.R * fr)}`, `R2 P2 P3 ${n6(m.R * (1 - fr))}`); break; }
            case 'divisor': L.push('R1 P1 P2 30k', 'R2 P2 P3 7.5k'); break;
            case 'chaveAlim': if (m.pullup) L.push(`RU P1 P2 ${m.pullup}`); L.push(`RQ P1 P3 ${n6(((m.vmin + m.vmax) / 2) / m.iq)}`, `B1 P2 P3 I=V(P2,P3)/(${m.liga(x, p) ? 25 : 1e9})*(V(P1,P3)>=${m.vmin}?1:1e-8)`, 'RF P2 P3 1G'); break;
            case 'vdt': L.push(`RP P1 P2 ${m.rp}`, `B1 N1 P4 V=${n6(m.k * x)}*V(P1,P2)`, 'RO N1 P3 100'); break;
            case 'dig': L.push(`RQ P1 P3 ${n6(((m.vmin + m.vmax) / 2) / m.iq)}`, 'RD P2 P3 1G'); break; // DQ/DATA: dreno aberto (o valor vai direto ao firmware)
            case 'i2c': L.push(`RQ P1 P2 ${n6(4 / m.iq)}`, 'B3 N3 P2 V=max(0,min(V(P1,P2)-0.2,3.3))', 'RS1 N3 P3 10k', 'RS2 N3 P4 10k', 'RL3 N3 P2 100k'); break; // regulador de 3,3 V e pull-ups do módulo
            case 'pd': L.push(`B1 P1 P2 I=${n6(m.ganho * x)}`, 'D1 P2 P1 DFOTO', '.model DFOTO D(IS=1n N=1.8)'); break;
            case 'chave': L.push(`R1 P1 P2 ${m.liga(x, p) ? (m.pinos[0] === 'OUT' ? '25' : '0.1') : '1G'}`); break;
            case 'ponte': { const e = num(p.mvv, 2) * 1e-3 * (x - xmin) / ((xmax - xmin) || 1), R = 350; // E+ E− S+ S−
                L.push(`R1 P1 P3 ${n6(R * (1 - e))}`, `R2 P3 P2 ${n6(R * (1 + e))}`, `R3 P1 P4 ${n6(R * (1 + e))}`, `R4 P4 P2 ${n6(R * (1 - e))}`); break; }
            case 'fem': L.push(`V1 P1 P2 ${n6(m.seebeck * (x - num(p.tfria, 25)))}`); break; // + − (fonte ideal, pequena)
            case 'kelvin': L.push(`R1 P1 P2 ${n6(m.R)}`, 'R2 P1 P3 1m', 'R3 P2 P4 1m'); break;
            case 'custom': {
                const ex = String(p.equacao || '0.01*x').replace(/\bx\b/g, `(${n6(x)})`).replace(/\bVS\b/g, 'V(P1,P3)');
                if (p.tipoSaida === 'R') L.push(`B1 P1 P2 I=V(P1,P2)/max(1e-3,${ex})`);
                else L.push(`RQ P1 P3 100k`, `B1 N1 P3 V=(V(P1,P3)>=${num(p.vminCustom, 3)})?(${ex}):0`, 'RO N1 P2 10');
                break;
            }
            default: break;
        }
        const nos = m.saida === 'custom' && p.tipoSaida === 'R' ? ['P1', 'P2'] : m.pinos.map((_, i) => 'P' + (i + 1));
        return `.subckt SENSOR ${nos.join(' ')}\n${L.join('\n')}\n.ends SENSOR\n`;
    }
    const cache = new Map();
    function subParsed(el) {
        const t = subcircuito(el);
        if (cache.has(t)) return cache.get(t);
        const B = Bib(), b = new B(); b.adicionar('sensor.lib', t, 'sensor');
        const s = b.subckt('SENSOR');
        if (cache.size > 200) cache.clear();
        cache.set(t, s);
        return s;
    }
    /** Grandeza elétrica atual, para mostrar no bloco. */
    function leitura(el) {
        const m = modelo(el), x = valorX(el), p = el.props, [a, b] = faixa(el);
        const F = (v, u) => S.formatar(v, u);
        switch (m.saida) {
            case 'R': return F(m.f(x, p), 'Ω');
            case 'V': { const vn = m.vmin <= 5 && m.vmax >= 5 ? 5 : m.vmin; return `${F(m.a(x, p) * vn + m.b(x, p), 'V')} (VS = ${vn} V)`; }
            case 'I': return F(0.004 + 0.016 * (x - a) / ((b - a) || 1), 'A');
            case 'Iac': return F(x * m.ganho, 'A') + ' RMS';
            case 'Vac': return F(x * m.ganho, 'V') + ' RMS';
            case 'C': return F(m.f(x, p), 'F');
            case 'pot': return F(m.R * (x - a) / ((b - a) || 1), 'Ω') + ' (A–cursor)';
            case 'divisor': return 'S = VCC/5';
            case 'chaveAlim': return m.liga(x, p) ? 'OUT ligado ao GND' : 'OUT aberto';
            case 'vdt': return `${(m.k * x * 1000).toFixed(0)} mV/V × Vexc`;
            case 'dig': return m.umid ? `${valorX(el)} °C · ${num(p.x2, 50)} %UR (pelo firmware)` : `${valorX(el)} °C (pelo firmware)`;
            case 'i2c': return `${valorX(el)} °C${m.umid ? ` · ${num(p.x2, 50)} %UR` : ''} · ${num(p.x3, 1013.25)} hPa (pelo firmware)`;
            case 'pd': return F(m.ganho * x, 'A');
            case 'chave': return m.liga(x, p) ? 'fechado' : 'aberto';
            case 'ponte': return F(num(p.mvv, 2) * 1e-3 * (x - a) / ((b - a) || 1), 'V') + '/V';
            case 'fem': return F(m.seebeck * (x - num(p.tfria, 25)), 'V');
            case 'kelvin': return F(m.R, 'Ω');
            default: return '';
        }
    }

    const nPinos = (el) => { const m = modelo(el); return m.saida === 'custom' && el.props.tipoSaida === 'R' ? 2 : m.pinos.length; };
    const geo = (el) => { const n = nPinos(el); return { w: 144, h: n > 3 ? 128 : 96, offs: Array.from({ length: n }, (_, i) => [-88, -32 + i * 32 - (n > 3 ? 16 : 0)]) }; };
    const fmtX = (el) => { const m = modelo(el), x = valorX(el); return `${Math.abs(x) >= 100 || Number.isInteger(x) ? x.toFixed(0) : x.toFixed(1)} ${m.un}`.replace('.', ','); };
    /** Retângulo do controle deslizante (coordenadas do componente, sem giro). */
    const trilho = () => ({ x0: -30, x1: 60, y: 32 });

    DEFS.sensor = {
        icone: '🌡', nome: 'Sensor (bloco com escala: RTD, NTC, PTC, DS18B20, DHT, BME280, SHT45, LM35, LDR, HIH, infravermelhos, ACS712, Hall, reed, 4–20 mA, termopar, célula de carga, extensômetro, TC, shunt, capacitivo, indutivo, LVDT, RVDT)', curto: 'Sensor', grupo: 'sensores', bipolo: false,
        props: { modelo: 'PT100', x: '25', x2: '50', x3: '1013.25', endereco: '0x76', xmin: '0', xmax: '100', limiar: '', mvv: '2', tfria: '25', equacao: '0.01*x', tipoSaida: 'V', vminCustom: '3' },
        MODELOS,
        campos: [
            { k: 'modelo', r: 'Sensor', tipo: 'sel', op: Object.entries(MODELOS).map(([k, m]) => [k, m.nome]) },
            { k: 'x', r: 'Valor medido (arraste o controle no bloco)', tipo: 'escala' },
            { k: 'xmin', r: 'Início da faixa', se: (p) => (MODELOS[p.modelo] || {}).faixa },
            { k: 'xmax', r: 'Fim da faixa (capacidade)', se: (p) => (MODELOS[p.modelo] || {}).faixa },
            { k: 'limiar', r: 'Limiar de acionamento (G ou mm)', se: (p) => /^chave/.test((MODELOS[p.modelo] || {}).saida), dica: 'Hall: 250 G; reed: 10 mm; indutivo: 4 mm; PIR: 7 m; TCRT5000: 10 mm; TSOP: 25 m' },
            { k: 'mvv', r: 'Sensibilidade da célula', u: 'mV/V', se: (p) => (MODELOS[p.modelo] || {}).saida === 'ponte' },
            { k: 'x2', r: 'Umidade relativa', u: '%UR', se: (p) => (MODELOS[p.modelo] || {}).umid },
            { k: 'x3', r: 'Pressão', u: 'hPa', se: (p) => (MODELOS[p.modelo] || {}).pressao },
            { k: 'endereco', r: 'Endereço I²C', tipo: 'sel', op: (p) => ((MODELOS[p.modelo] || {}).enderecos || ['0x76']).map((e) => [e, { '0x76': '0x76 (SDO no GND, o comum dos módulos)', '0x77': '0x77 (SDO no VCC)', '0x44': '0x44 (fixo no SHT45-AD1B)' }[e] || e]), se: (p) => (MODELOS[p.modelo] || {}).saida === 'i2c' },
            { k: 'tfria', r: 'Temperatura da junção fria', u: '°C', se: (p) => (MODELOS[p.modelo] || {}).saida === 'fem' },
            { k: 'tipoSaida', r: 'Saída', tipo: 'sel', op: [['V', 'Tensão (3 fios: VS, OUT, GND)'], ['R', 'Resistência (2 fios)']], se: (p) => p.modelo === 'PERSONALIZADO' },
            { k: 'equacao', r: 'Equação em x (sintaxe SPICE; VS = alimentação)', texto: true, se: (p) => p.modelo === 'PERSONALIZADO' },
            { k: 'vminCustom', r: 'Alimentação mínima', u: 'V', se: (p) => p.modelo === 'PERSONALIZADO' && p.tipoSaida !== 'R' }
        ],
        dica: 'Escolha o sensor e arraste o controle do bloco: a equação da folha de dados converte para a saída elétrica.',
        texto: (el) => modelo(el).nome,
        modelo, faixa, valorX, leitura, subcircuito, trilho,
        nomesPinosDe: (el) => (modelo(el).saida === 'custom' && el.props.tipoSaida === 'R' ? ['1', '2'] : modelo(el).pinos),
        pinos(el) { return C.pinosPorOffsets(el, geo(el).offs); },
        caixa(el) { const g = geo(el); return C.caixaGirada(el, -88, -g.h / 2 - 4, g.w + 32 + 8, g.h + 8); },
        desenhar(g, el, info) {
            const m = modelo(el), gm = geo(el), nomes = DEFS.sensor.nomesPinosDe(el);
            C.comGiro(g, el, () => {
                gm.offs.forEach((o, i) => { g.strokeStyle = info.cor(info.v[i]); g.lineWidth = 3; g.beginPath(); g.moveTo(o[0], o[1]); g.lineTo(-72, o[1]); g.stroke(); });
                g.fillStyle = '#f3faf7'; g.strokeStyle = '#085357'; g.lineWidth = 2;
                g.beginPath(); g.roundRect ? g.roundRect(-72, -gm.h / 2, gm.w, gm.h, 8) : g.rect(-72, -gm.h / 2, gm.w, gm.h); g.fill(); g.stroke();
                g.save(); g.rotate(C.desGiro(el));
                g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillStyle = '#085357'; g.font = 'bold 11px Segoe UI, Roboto, Arial'; g.fillText(el.props.modelo || 'PT100', 15, -34);
                g.font = '10px Segoe UI, Roboto, Arial'; g.fillStyle = '#409580'; g.fillText(m.grandeza.replace(/ \(.*\)$/, ''), 15, -20);
                if (!m.semSlider) {
                    g.font = 'bold 13px Segoe UI, Roboto, Arial'; g.fillStyle = '#1d2b2b'; g.fillText(fmtX(el), 15, -3);
                    g.font = '10px Segoe UI, Roboto, Arial'; g.fillStyle = '#5d6f6c'; g.fillText(m.dig ? '→ lido pelo firmware' : '→ ' + leitura(el).replace(/ \(VS = .*\)$/, ''), 15, 13);
                    const t = trilho(), [a, b] = faixa(el), x = valorX(el);
                    const fr = m.log ? Math.log10(Math.max(x, 0.1) / 0.1) / Math.log10(Math.max(b, 1) / 0.1) : (x - a) / ((b - a) || 1);
                    const kx = t.x0 + (t.x1 - t.x0) * Math.min(1, Math.max(0, fr));
                    g.strokeStyle = '#cfdcd8'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(t.x0, t.y); g.lineTo(t.x1, t.y); g.stroke();
                    g.strokeStyle = '#409580'; g.beginPath(); g.moveTo(t.x0, t.y); g.lineTo(kx, t.y); g.stroke();
                    g.fillStyle = '#085357'; g.beginPath(); g.arc(kx, t.y, 6, 0, 7); g.fill();
                } else { g.font = '10px Segoe UI, Roboto, Arial'; g.fillStyle = '#5d6f6c'; g.fillText(leitura(el), 15, 4); }
                g.restore();
                g.font = '9px Segoe UI, Roboto, Arial'; g.fillStyle = '#085357'; g.textAlign = 'left'; g.textBaseline = 'middle';
                gm.offs.forEach((o, i) => g.fillText(nomes[i] || '', -69, o[1]));
            });
        },
        /** O ponto (no mundo) está no controle deslizante? Devolve o valor correspondente ou null. */
        valorNoPonto(el, [px, py], livre) {
            const m = modelo(el);
            if (m.semSlider) return null;
            let [dx, dy] = [px - el.pos[0], py - el.pos[1]];
            for (let i = 0; i < (((el.rot || 0) % 4) + 4) % 4; i++) [dx, dy] = [dy, -dx];
            if (el.esp) dx = -dx;
            const t = trilho();
            if (!livre && (Math.abs(dy - t.y) > 10 || dx < t.x0 - 8 || dx > t.x1 + 8)) return null;
            const fr = Math.min(1, Math.max(0, (dx - t.x0) / (t.x1 - t.x0))), [a, b] = faixa(el);
            const v = m.log ? 0.1 * Math.pow(Math.max(b, 1) / 0.1, fr) : a + fr * (b - a);
            const passo = (b - a) / 200, arred = m.log ? Number(v.toPrecision(2)) : a + Math.round((v - a) / passo) * passo;
            return Number(Math.min(b, Math.max(a, arred)).toPrecision(6));
        },
        prims(el, n, ctx) {
            const s = subParsed(el);
            if (!s || s.nos.length !== n.length) { ctx.aviso(`${el.id}: sensor sem modelo`); return; }
            ctx.expandir(s, n);
            const m = modelo(el);
            if (m.dig && ctx.digital) ctx.digital({ tipo: m.dig, vdd: 0, dq: 1, gnd: 2, ...(m.saida === 'i2c' ? { gnd: 1, scl: 2, sda: 3, dq: 3, endereco: parseInt((m.enderecos || []).includes(el.props.endereco) ? el.props.endereco : (m.enderecos || ['0x76'])[0], 16), pressao: num(el.props.x3, 1013.25) * 100 } : {}), vmin: m.vmin, modelo: el.props.modelo, faixa: [m.min, m.max], temp: valorX(el), umid: Math.min(100, Math.max(0, num(el.props.x2, 50))) });
        },
        spice(el, n, ctx) {
            const nome = `SENSOR_${el.id.replace(/\W/g, '_')}`;
            if (ctx.subcktTexto) ctx.subcktTexto(subcircuito(el).replace(/SENSOR\b/g, nome));
            return `X${el.id} ${n.join(' ')} ${nome}`;
        }
    };

    const API = { MODELOS, subcircuito, leitura, valorX, faixa };
    if (nodeJS) module.exports = API; else raiz.Sensores = API;
})(typeof window !== 'undefined' ? window : globalThis);
