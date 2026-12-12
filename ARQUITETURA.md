<!-- © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE). -->
# Arquitetura

Tudo roda no navegador: HTML, CSS e JavaScript puros, sem servidor e sem CDN. Quando entrarem bibliotecas de terceiros
(ngspice em WebAssembly, avr8js, compilador C), elas ficam copiadas em `vendor/` com a licença de cada uma.

```
 Editor (canvas, estilo Falstad)  ──►  circuito.js  ──►  motor.js (tempo real, MNA)  ──►  cores, pontos de corrente, osciloscópio
        ▲                              │  junta pinos em nós
        │                              │  gera primitivos e expande .subckt
 Biblioteca SPICE (pasta de modelos) ──┘  exporta netlist .cir  ──►  [futuro] ngspice WASM: .op, .ac, .dc, .noise, .four, .step, Monte Carlo
```

## 1. Motor em tempo real (`js/motor.js`) — feito
- Análise nodal modificada, passo fixo, integração trapezoidal, Newton-Raphson com limitação de junção (pnjlim do SPICE).
- Primitivos: R, C, L, V, I, E, G, F, H, chave, diodo (IS, N, RS, BV, IBV), BJT (Ebers-Moll com BF, BR, NF, NR, VAF),
  MOSFET nível 1 (VTO, KP, LAMBDA, W, L), amp-op ideal com saturação.
- Ainda sem: capacitâncias de junção (CJO, CJE, CJC, TT), temperatura, BSIM, fontes B, chaves S/W, XSPICE.

**Desempenho em alta frequência.** Circuito linear: a matriz só muda com o passo ou com uma chave, então a LU é guardada e cada
passo faz só a substituição (O(n²)). Passo automático = 1/50 do período da fonte mais rápida (1/100 na quadrada).
**Junções (`QJ`).** Carga Q(v) = depleção (CJ0, VJ, M, FC, linear acima de FC·VJ) + TT·I(v); trapézio sobre a carga, linearizado
a cada iteração de Newton (é o mesmo tratamento do SPICE). Diodo: CJO/TT; BJT: CJE/TF e CJC/TR.
**Fontes comportamentais (`B`).** A expressão é compilada uma vez (`compilarExpressao`, só símbolos conhecidos); no Newton,
as derivadas em relação a cada V()/I() são numéricas e entram como transcondutâncias (modo I) ou na linha do ramo (modo V).

**Parâmetros.** Cada expansão de subcircuito monta um ambiente (.param/.func do arquivo → padrões do .subckt → valores da
instância → .param do corpo); `{…}` nos valores e nos .model é trocado pelo número; nas fontes B a expressão é compilada com
o ambiente. POLY e TABLE viram fontes B; K junta dois indutores no par acoplado K2; A vira fonte B (portas) ou VD com estado
(flip-flops/Schmitt); S/W com SW/CSW é a chave SWH (estado muda no fim do passo), com VSWITCH/ISWITCH é fonte B suave; J vira
o MOSFET nível 1 com KP = 2·BETA, mais os diodos e capacitâncias da porta.
**Desfazer.** Pilha de estados JSON do circuito (200 passos ou 40 MB, sem repetidos); a eliminação de Gauss percorre só as
colunas não nulas da linha do pivô, o que deixa os circuitos grandes (centenas de nós) rápidos.

## 2. Biblioteca e Caixa SPICE (`js/spice.js`, `js/biblioteca.js`) — feito
- Fontes: pasta escolhida no navegador (lê subpastas), arquivos soltos, texto colado e a pasta `modelos/` do repositório
  (listada em `modelos/indice.json`, que `node tests/gerar-embutidos.js` atualiza).
- Indexa `.model` e `.subckt` (com linhas `+`, comentários e nomes de pinos por comentário `* pinos: ...`) e busca por nome,
  tipo, arquivo ou pino.
- Caixa SPICE: sem modelo, é uma caixa com os pinos digitados; ao escolher o `.subckt`, os pinos passam a ser os do modelo,
  e o subcircuito é expandido em primitivos (inclusive subcircuitos dentro de subcircuitos).
- O que o tempo real ainda não roda (PARAMS, `{expressões}`, B, VALUE/POLY) é marcado como "parcial".

## 3. Análises SPICE completas (`js/analises.js`, `js/analises-ui.js`) — feito
- ngspice compilado para WebAssembly (`vendor/eecircuit/eecircuit-engine.mjs`, MIT; ngspice BSD), importado sob demanda.
- Usa o netlist do exportador (`Circuito.exportarSpice`) com `analise`, `acFonte`, `temp` e `shunt` (1 TΩ ao terra em cada nó).
- Ponto de operação, AC/Bode, DC, transitório, ruído, Fourier/THD (calculado do transitório), paramétrica, temperatura e Monte Carlo.
- Subcircuitos com fontes B, PARAMS e expressões, que o tempo real não roda, funcionam aqui.
- Falta: transitório interativo pelo ngspice compartilhado (`bg_halt`/`alter`/`bg_resume`).

## 4. Bloco Microcontrolador (`js/mcu.js`) — feito
Os pinos viram primitivos `PINO` no motor: saída = fonte (ideal ou com Rout), entrada = corrente zero (com pull-up opcional).
Depois de cada passo do motor, o gerente lê as tensões dos pinos, avança o firmware pelo tempo `dt` e acerta os pinos para o passo seguinte.

**Modo A — firmware em C.** Interpretado pelo JSCPP (`vendor/jscpp`, MIT) como gerador: cada `next()` é um passo do
interpretador; o bloco anda "instruções por segundo" × dt passos por passo do motor, e `delay()` só espera o tempo simulado.
HAL estilo Arduino em `microcontrolador.h` (incluído sozinho): `pinMode`, `digitalWrite`, `digitalRead`, `analogRead`,
`analogWrite` (PWM 490 Hz), `delay`, `delayMicroseconds`, `millis`, `micros`, `map`, `constrain`, `random`, `printf`.
Escolhi o interpretador em vez do clang em WebAssembly (~30 MB): abre na hora e dá o erro com a linha do código.

**Modo B — Arduino Uno.** ATmega328P emulado pelo avr8js (`vendor/avr8js`, MIT): GPIO (PORTB/C/D), timers 0/1/2, USART
(monitor serial) e ADC, com o .hex do Arduino IDE. Roda ~8 milhões de ciclos por segundo real no Node (metade do tempo real a 16 MHz).

**Placas (`js/placas.js`).** Cada placa/chip tem a pinagem física (barras do módulo ou pinos do DIP), a tensão, os bits do ADC,
o LED da placa e a família, que dá o número de cada pino para o firmware (Arduino D/A, ESP32 GPIO, ESP8266 D→GPIO, STM32 PA/PB/PC,
AVR/PIC por porta de 8 bits). O bloco desenha os pinos na ordem física; GND vai ao terra, 3V3/5V de módulo são saídas do regulador,
os demais são `PINO`. `Serial.xxx(` é trocado por funções do HAL antes de compilar (sem mudar o número das linhas).

Próximo: RP2040 (rp2040js) e compilar .ino no navegador.

## 5. Placa perfurada (`js/perfurada.js`, `js/perfurada-ui.js`) — feito
Matriz de 34 × 34 furos de ~1 mm (2,54 mm; 1.156 furos, como as placas de 10 × 10 cm do mercado). Cada componente vira uma pegada (axial, radial, TO-92/TO-220 com a ordem
dos pinos pelo modelo, DIP com o mapa do `* encapsulamento:` do subcircuito, módulo pelas barras da placa). As redes saem do
mesmo `nos()` do simulador. Posições: maior peça primeiro, cada uma no lugar livre mais perto dos pinos já postos da mesma rede
(as posições arrastadas ficam em `el.perf`). Ligações: busca em largura na grade, rede a rede (GND por último); o que não achar
caminho vira jumper, e há até 4 novas tentativas priorizando as redes que falharam.
Barramentos (como a placa "10-10" comum): 4 faixas de cobre fora da matriz, com um furo em cada ponta; em cada canto, 2 furos
(um de cada faixa) a 5,08 mm recebem um borne. Até 2 fontes contínuas vão para os cantos superior esquerdo e inferior direito,
com o terra nas faixas da esquerda/de baixo (um fio no canto inferior esquerdo junta as duas). Rede numa faixa: a busca começa
nos furos livres da borda da matriz junto da faixa, e o furo de onde sai a ligação recebe um fio curto até a faixa.
Módulos com `larguras` (ESP32, NodeMCU, Blue Pill): `el.props.fileiras` escolhe a distância entre as barras. SVG em mm (impressão 1:1), lado da solda espelhado.
