# Simulador de Circuitos (Falstad + SPICE)

Simulador de circuitos que roda no navegador, em tempo real, com a usabilidade do
[simulador do Prof. Paul Falstad](https://www.falstad.com/circuit/) e modelos SPICE (`.model` e `.subckt`) nos componentes.
O código é próprio (escrito do zero), no mesmo padrão dos outros apps de Marlon Soares Sigales (Engenharia Agrícola, CEng/UFPel).

**Usar:** https://marlonsigales.github.io/simulador-baseado-no-falstad-e-SPICE/ (GitHub Pages) ou abra `index.html` direto do disco.
HTML, CSS e JavaScript puros, sem servidor e sem bibliotecas externas.

## O que tem (v0.1)

- **Editor no estilo do Falstad:** arraste na grade para pôr componentes; cores pela tensão; pontos andando com a corrente;
  clique na chave para abrir/fechar; passe o mouse para ver tensão, corrente e potência; desfazer/refazer; zoom e arrastar a vista.
- **Atalhos do teclado do Falstad:** `w` fio, `r` resistor, `c` capacitor, `L` indutor, `s` chave, `v` fonte, `V` fonte de
  1 terminal, `g` terra, `d` diodo, `z` zener, `l` LED, `a` amp-op, `n`/`p` NPN/PNP, `N`/`P` MOSFET, `Esc`/`Espaço`
  selecionar, `Delete`, setas, `Ctrl+Z/Y/C/X/V/D/A/S/O`, `+`/`−`/`0` zoom, `/` busca; seleção por área, `Shift`+clique,
  `Alt`/botão direito para mover a vista, `Ctrl`+arrastar para esticar a ponta. Extras do app: `x` Caixa SPICE, `m` voltímetro, `Shift+R` girar.
- **Não idealidades ajustáveis** (padrão = ideal): resistências série/paralelo, ESR/ESL, fuga, DCR, Ron/Roff, resistência interna
  das fontes, Rin/Rout/GBW/slew rate/offset/polarização do amp-op e ajustes dos modelos SPICE dos semicondutores.
- **Simulação ativa em tempo real**, com velocidades programadas (tempo real, 0,1×, 0,01×, 0,001×, 0,0001×, máxima), passo de
  tempo ajustável, pausar, avançar um passo e reiniciar.
- **Osciloscópio** com até 4 traços (tensão, corrente ou potência), tempo/div, disparo, escala e posição por traço, congelar e medidas (pp, média, RMS, frequência).
- **Componentes:** fio, resistor, capacitor, indutor, chave, fonte de tensão (contínua, senoidal, quadrada), trilho +V, fonte de
  corrente, terra, diodo, zener, LED (acende com a corrente), potenciômetro, eletrolítico, chave de 2 posições, transformador,
  lâmpada, relé, amperímetro, portas lógicas, entrada/saída lógica, rótulo de nó, texto, fonte PWL, NPN, PNP, MOSFET N e P, amp-op ideal, Caixa SPICE (amp-op com o triângulo da bibliografia) e voltímetro.
- **Modelos SPICE de verdade no tempo real:** diodo (IS, N, RS, BV, IBV), BJT (IS, BF, BR, NF, NR, VAF), MOSFET nível 1
  (VTO, KP, LAMBDA) e subcircuitos com R, C, L, V, I, E, G, F, H, D, Q, M e X.
- **Biblioteca SPICE pesquisável:** abra uma pasta de modelos (lê as subpastas), arquivos soltos ou cole o texto; busca por nome,
  tipo, arquivo ou pino; botão "Usar" aplica o modelo no componente selecionado ou cria um novo.
- **Caixa SPICE:** componente sem modelo vira uma caixa com pinos nomeados; ao escolher o `.subckt`, os pinos passam a ser os do modelo.
- **Netlist SPICE (.cir)** para rodar no ngspice ou LTspice, com os modelos e subcircuitos usados.
- **Importar do Falstad:** cole o texto (File → Export As Text) ou o link do circuito; abrir este app com `?ctz=...` também importa.
- Salvar e abrir circuitos (.json); o circuito e a biblioteca ficam guardados no navegador; a pasta de modelos é lembrada (Chrome/Edge).

- **Microcontrolador** (tecla `u`): caixa de programação em C com **os pinos da placa ou do chip original** — Arduino Uno, Nano,
  Pro Mini e Mega; ESP32 DevKit 30 e 38 pinos; NodeMCU v2 e v3; Wemos D1 mini; STM32 Blue Pill; ATmega328P, ATtiny85,
  ATmega32 e PICs 16F877A, 18F4550, 16F628A e 12F675 em DIP — ou um bloco genérico com os pinos que você escrever.
  O firmware (setup/loop, digitalWrite, analogRead, PWM, delay, `Serial.print/println`, printf) usa os nomes da placa
  (`D13`, `A0`, `GPIO2`, `PC13`, `RB0`, `LED_BUILTIN`...), com ADC de 10 ou 12 bits e a tensão da placa (5 V ou 3,3 V).
  E o **Arduino Uno emulado** (ATmega328P) roda o .hex do Arduino IDE.
  **Precisa de alimentação:** placas pelo VIN (faixa no bloco, ex.: Uno/Nano 7–12 V, máx. 20 V; ESP32 4,5–9 V), com regulador e
  saídas 5V/3V3 reais; chips pelos pinos VCC/GND com a faixa da folha de dados. Sem tensão não liga, acima do máximo queima;
  também dá para alimentar pelo USB ou usar alimentação ideal.
- **🟫 Placa perfurada 10 × 10 cm:** monta o esquema numa placa de 34 × 34 furos (1.156) de ~1 mm a 2,54 mm, com os 4 barramentos das bordas
  (fontes contínuas num borne de canto de 5,08 mm, faixas rotuladas +5V/GND), as pegadas dos
  componentes, dos CIs (DIP, TO-92, TO-220, optoacopladores) e das placas de microcontrolador (ESP32, NodeMCU e Blue Pill
  com a distância entre as fileiras escolhida por clique); arraste e gire as peças (R),
  as ligações são refeitas sozinhas (o que não tiver caminho vira jumper). Bornes com passo e número de vias à escolha
  (KRE/KF301 de 5,08 mm, 2,54, 7,62...), que encaixam nos cantos ou ficam sobre os barramentos laterais; fontes de mesma tensão
  num borne só; nomes que se reorganizam sozinhos e podem ser arrastados; trilhas que podem ser arrastadas e que nunca encostam em outra
  ligação (sem caminho com folga, a ligação vira fio por cima, em laranja); trilha pode passar por baixo de uma peça, que fica em cinza claro. O nome fica dentro da peça (com +/− e o sinal de cada borne)
  e a lista de materiais vem dimensionada pela simulação (tensão, corrente, potência e frequência), com o valor comercial para
  comprar pelo menos 25 % acima (R, C e L na série E24). Cada alimentação, regulador, CI e microcontrolador ganha um par de
  desacoplamento (10 µF eletrolítico + 10 nF cerâmico). A caixa **Fora da placa** (⬚) marca no esquema o que é saída ligada
  de fora (motor, lâmpada, sensor): essas peças não vão para a placa e só os fios que cruzam a borda viram um borne.
  **Roteamento livre** (✎): tira as trilhas automáticas e mostra as ligações que faltam em linhas finas amarelas (ratsnest,
  menor distância entre as ilhas); clique num pino e vá clicando até a próxima ilha (botão direito apaga a trilha). Cada clique fixa um ponto (reto, em qualquer direção);
  duplo clique ou botão direito para; **J** ou a roda do mouse troca de face (laranja = por cima). Clique num trecho seleciona e
  Delete apaga só ele. Peças podem ir para a **face de baixo** (F; ficam azuis, pegada espelhada). Ferramentas da placa: **↖ Selecionar (S/M/V, Esc volta)**, **✏ Trilha (T)** e **✂ Cortar (Backspace/C)** (o cursor mostra
  qual está ativa). Botão **⌨ Atalhos** (ou tecla ?) lista todas as teclas.
  No esquema, com o componente selecionado: **R/Tab** gira, **X** e **Y** espelham. A placa é **verificada sempre** (curtos e ligações abertas), com o resultado no topo dos avisos.
  A janela da placa ocupa a tela, tem **tela cheia** e **abre em nova aba** (as mudanças passam de uma aba para a outra).
  Bandeja **Fora da placa** embaixo da placa: peças de fora agrupadas por subcircuito e por tipo; toque na peça e
  depois num furo para colocar; "Tirar todas" para montar à mão, "Pôr as de fora sozinhas" para o automático.
  Trilhas: toque numa trilha (automática ou desenhada) para "Cortar aqui" (só o vão entre dois furos), apagar o
  trecho reto ou a trilha inteira; ligar o roteamento livre mantém as trilhas que já estavam na placa.
  Shift + clique/retângulo monta um grupo (peças e trilhas desenhadas) que anda junto; na ferramenta Trilha os pinos da
  mesma ligação ficam roxos; trilha que passa num furo de outra ligação fica vermelha. Esc não fecha a placa: volte pelo
  botão **Esquemático** ou pela tecla **1** (a tecla **2** abre a placa).
- **Osciloscópio:** cursores de tempo e amplitude (Δt, 1/Δt, ΔV), sinais matemáticos (A ± B, A × B, A ÷ B), sonda
  do mouse (tensão do ponto embaixo do mouse), altura ajustável e janelas extras de osciloscópio.
- **Esquema:** a roda do mouse rola a página e o zoom é Ctrl + roda (marque "Roda = zoom" para o jeito do Falstad);
  as propriedades abrem com duplo clique rápido; no fio, a tensão mostrada é a do nó em relação ao GND.
- **Modo escuro** (🌙 no topo), guardado no navegador. Imprime em 1:1 o lado dos componentes (top),
  o lado da solda espelhado e a lista de materiais; baixa os dois lados em SVG. As posições ficam salvas no circuito.
- **Alta frequência (até 100 MHz):** passo de tempo `auto` (1/50 do período do sinal mais rápido), velocidades de 10 µs a 1 ns
  simulados por segundo, osciloscópio a partir de 1 ns/div e matriz fatorada uma vez só nos circuitos lineares. Exemplo:
  filtro LC em 100 MHz. Junções com capacitância não linear e tempo de trânsito (TT, TF, TR) como no SPICE.
- **Fontes comportamentais** `B` (I=/V=) e `E`/`G` com `VALUE={…}` no tempo real (V(), I(), time, funções e condições).
- **Bibliotecas do Arduino no firmware C:** `Serial.read/available/parseInt` (campo de envio no monitor serial), `Servo` e
  `LiquidCrystal` (o visor aparece no bloco); botão para abrir um `.ino` no editor.
- **Sistemas grandes:** zoom de 2 % a 800 %, zoom por janela (🔍▭ ou Shift+Z), zoom total (⤢ ou f) e 1:1 (0); Ctrl+Z/Ctrl+Y
  com até 200 passos (também na placa perfurada, que tem o seu próprio zoom).
- **SPICE no tempo real:** `.param`, `PARAMS:`, `{expressões}`, `.func`, POLY, TABLE, chaves S/W, JFET (com componentes JFET N/P),
  acoplamento K e as portas/flip-flops `A` do LTspice — 97,9 % dos subcircuitos do Bordodynov.
- **Compilar .ino no navegador:** no Arduino Uno, "✎ Sketch .ino (compilar)" usa o avr-gcc do próprio Arduino em WebAssembly
  (vendor/avr-gcc) e roda o .hex no ATmega328P emulado; o compilador (~25 MB) é baixado na primeira vez.
- **Pasta do projeto:** "📁 Pasta do projeto" salva o circuito, os firmwares (.c, .ino, .hex) e a placa (SVG) numa pasta sua,
  a cada mudança (Chrome e Edge).
- **Celular:** o circuito em cima e uma gaveta embaixo com Osciloscópio, Propriedades, Biblioteca e Ajuda (arraste a alça);
  botão "+" para pôr componentes. Primeiros passos na primeira visita.
- **Missões e medalhas** (o mesmo jogo da Central de Aplicativos), no topo da página.
- **Duplo clique** num componente abre a janela de propriedades com a tabela de parâmetros do modelo SPICE (valor do `.model`
  e o ajuste só deste componente), "Voltar ao modelo" e "Salvar como modelo novo"; na Caixa SPICE mostra o subcircuito.
- **Optoacopladores** (`modelos/optoacopladores.lib`): PC817, TLP521, 4N25, 4N35, CNY17-3, 4N33 (Darlington), 6N137
  (digital rápido) e os lineares para sinal analógico IL300, HCNR200, HCNR201 e um genérico; H11F1 e VTL5C3 só no ngspice.

- **📊 Análises SPICE (ngspice no navegador):** ponto de operação (com as tensões no desenho), AC/Bode, varredura DC, transitório,
  ruído, Fourier/THD e as variações paramétrica, temperatura e Monte Carlo. O ngspice (20 MB) é baixado só na primeira análise.

## Subcircuitos

- Uma caixa com entradas (à esquerda) e saídas (à direita); por dentro é um esquemático comum. Cada **Porta** (ferramenta
  "Porta") vira um pino da caixa, na ordem de cima para baixo.
- **Duplo clique** na caixa abre o esquemático de dentro (a barra no alto mostra o caminho; `Esc` volta). A simulação continua:
  as tensões e correntes de dentro aparecem ao vivo.
- **Botão direito** no esquema (sem arrastar): subcircuitos prontos das aulas de Eletrônica Embarcada para Agricultura
  (condicionamento de sinais, proteção, acionamento de cargas, interface e alimentação) e os seus. Sobre uma caixa: editar,
  salvar em "Meus subcircuitos" ou desagrupar. Com vários componentes selecionados: agrupar num subcircuito.
- "Meus subcircuitos" ficam no navegador; exporte/importe o .json para levar a outro computador.
- Rótulos de nó e terra dentro da caixa são globais (como no KiCad).

## Tamanho das pegadas e placa personalizada

- Na janela da placa, com uma peça selecionada, "Encapsulamento" troca o tamanho: resistor de 1/8 a 10 W (automático pela
  potência nominal), capacitor cerâmico/poliéster, eletrolítico de Ø5 a Ø35 mm (automático pelo C × V), LED de 3 a 10 mm,
  diodo DO-35/DO-41/DO-201 e transistor TO-92/TO-126/TO-220 (pelo modelo).
- Sem escolha manual, depois de simular a pegada já é a da peça dimensionada na lista de materiais.
- Trilhas com cantos a 45° (botão "Cantos a 45°"); à mão, reto, 45° ou 45° + reto (Shift inverte a ordem).
- Tamanho "Personalizada": digite a medida da placa em cm (os furos são estimados) e corrija a quantidade de furos X × Y.

## Componentes que queimam

Com **Queimar** marcado (barra de cima), um componente fora da faixa de operação explode no desenho, sai do circuito
(fica aberto) e o motivo aparece no topo e nas propriedades: potência acima de 2× a nominal (resistores, diodos,
transistores), corrente acima de 2× a máxima (LED, diodos, transistores), tensão acima de 1,5× a nominal (capacitores),
eletrolítico invertido, VGS acima do máximo, bobina de relé muito acima da nominal e alimentação de CI acima do máximo.
CIs também queimam por sobrecarga (corrente das saídas e potência do encapsulamento) e o microcontrolador, por pino acima de
40 mA. Entre 1× e 2× só avisa. Dentro de um subcircuito, a caixa explode junto. Reiniciar ou mudar um valor troca o componente.

## CIs e relés das aulas

- `modelos/cis.lib`: LM358, LM324, LM555, CD4066, ULN2003 e ULN2803 (modelos comportamentais com os valores típicos das
  folhas de dados, pegada DIP na placa perfurada e no KiCad). Estão na Biblioteca e no menu do botão direito.
- Relés Songle: escolha o modelo nas propriedades do relé — SRD-03 a 48VDC-SL-C (10 A, 5 pinos) e SLA-05 a 48VDC-SL-C
  (30 A, 6 pinos). A bobina vem da folha de dados (liga com 75 % e solta com 10 % da tensão nominal) e a pegada é a real.

## Sensores

- Grupo **Sensores** no menu: um bloco com controle deslizante na escala física (°C, %UR, lux, A, G, mm, kg, µε...). Arraste
  o controle no próprio bloco ou nas propriedades; a equação da folha de dados (mostrada com a fonte) dá a saída elétrica.
- Padrão: PT100 (Callendar–Van Dusen, IEC 60751). Também: PT1000, NTC 10k e 100k, PTC KTY81-210 e cerâmico, LDR GL5528,
  Sharp GP2Y0A21, TCRT5000, PIR HC-SR501, TSOP38238, BPW34, HIH-4000, LM35, ACS712,
  SS49E, Hall digital, reed, indutivo/capacitivo NPN, 4–20 mA, 0–10 V, SCT-013, célula de carga, extensômetro, termopar K/J,
  shunt, sensor de tensão 0–25 V, capacitivos, potenciométrico, LVDT, RVDT e um personalizado com a sua equação.
- Digitais pelo firmware (sketch em C do microcontrolador): DS18B20 (OneWire + DallasTemperature), DHT11/DHT22 (DHT),
  BME280/BMP280 (Adafruit_BME280/BMP280) e SHT45 (Adafruit_SHT4x). O valor do bloco chega ao firmware sem simular os bits
  do protocolo, mas só com o sensor alimentado, ligado aos pinos certos e com pull-up; senão vem −127 ou nan, como no real.
  No Arduino Uno com .hex (avr8js) esses sensores digitais ainda não respondem.
- Exemplos: menu "Abrir exemplo…" → grupo **Sensores com ESP32** (16 circuitos com o condicionamento de cada sensor e o
  firmware que converte a leitura de volta para a grandeza física).
- O editor do firmware colore o código como as IDEs (comentário, diretiva, tipo, comando, função, variável, número, texto).
- Saída em tensão só funciona alimentada dentro da faixa da folha de dados; alimentação acima do máximo queima o sensor.
- Na placa perfurada e no KiCad o sensor vira um borne (o sensor fica fora da placa, ligado por fios).

## Atuadores

- Grupo **Atuadores (motores)**: motor CC (gira na tela com a rotação em rpm; Ra, La, Ke, Kt, Jm, Bm, carga, redução,
  saturação e zona morta da entrada editáveis; responde ao PWM pela tensão média; igual no tempo real e no ngspice), servo SG90/MG996R (lê o pulso
  de 0,5–2,4 ms do fio de sinal; use a biblioteca Servo) e motor de passo 28BYJ-48 (pelo ULN2003; meio passo).
- **Solenoide** de êmbolo de face plana (push/pull): a força cresce com a corrente (F = φ²/(2·µ0·A), com saturação do
  ferro) e o avanço é mais rápido com mais tensão; mola e carga contrárias ou a favor, com forças próprias; atrito,
  batentes, NA/NF, saturação e zona morta da entrada; responde ao PWM. O botão **Projeto e PDF** dimensiona fio, espiras,
  carretel, gap, êmbolo, polo fixo e carcaça (ou estrutura aberta) para a tensão, o diâmetro do êmbolo, o curso e a força
  escolhidos, e gera o PDF para fabricar. Valores de referência: H. C. Roters, *Electromagnetic Devices* (1941); aço de
  baixo carbono 1010/1018 (B_sat ≈ 1,6 T); fio esmaltado IEC 60317 grau 2. São estimativas: confirme em protótipo.
- Exemplo: "Abrir exemplo…" → **Atuadores com ESP32**. Use a velocidade "Tempo real (1×)" para ver relés e motores.

## Conversores CC-CC

Módulos das lojas de eletrônica: LM2596, XL4015 e MP1584 (abaixadores) e XL6009 e MT3608 (elevadores), com 4 pinos
(IN+, IN−, OUT+, OUT−). A saída é ajustada nas propriedades (o trimpot). Modelo médio (sem a ondulação de chaveamento):
regula, cai quando a entrada é baixa (abaixador: Vin − queda mínima; abaixo da entrada mínima desliga), limita a corrente
e puxa da entrada a potência da saída dividida pelo rendimento. Na placa perfurada vira um módulo de 4 furos nos cantos.
Exemplo: "Placa de válvulas 12 V" (bateria, LM2596, ESP32 e 3 relés), na placa 10 × 15 com barramentos (34 × 54 furos).

## Folhas de projeto (PDF A4)

"Folhas de projeto (PDF)" (na barra lateral e na janela da placa perfurada) gera a documentação do circuito em A4
paisagem, no padrão das folhas do QElectroTech (quadro com colunas 1–17 e linhas A–H, margens da NBR 10068):
capa, informações do projeto (placa de identificação, revisões, notas, ART) com **campos de assinatura digital**
(Projetou, Verificou, Aprovou e o responsável técnico, para assinar no Adobe, Foxit, Okular ou no assinador do gov.br),
índice com links, lista de materiais com a folha e a quadrícula de cada peça, legenda dos símbolos usados,
esquemático (uma folha por subcircuito), firmware, a placa perfurada em todas as camadas (componentes, solda
espelhada, ligações) em escala 1:1 e as listas da placa (materiais dimensionados, posições, fios, jumpers, cortes e
redes), e a folha de verificação de montagem. Os dados vêm pré-preenchidos (circuito, simulação e última exportação),
podem ser alterados e ficam salvos com o circuito.

## Exportar para o KiCad

Botão **Exportar para o KiCad** (lateral) ou **KiCad (.zip)** na janela da placa perfurada. O .zip tem o projeto
(`.kicad_pro`), o esquemático (uma folha hierárquica por subcircuito), a placa (`.kicad_pcb`, com as pegadas nas posições dos
furos, as trilhas e os fios por cima) e as bibliotecas do projeto `SimFS` (símbolos e pegadas). Formato do KiCad 7, que o
KiCad 8 e 9 também abrem. As referências e os números dos pinos são iguais no esquema e na placa.

## Pôr modelos na pasta do repositório

1. Copie o arquivo (`.lib`, `.mod`, `.sub`, `.cir` ou `.txt`) para `modelos/`.
2. Rode `node tests/gerar-embutidos.js` (atualiza `modelos/indice.json` e a cópia embutida).
3. Troque o `?v=` em `index.html` e publique.

Para modelos só seus, sem publicar: botão **📁 Abrir pasta de modelos** no próprio app (fica guardado no seu navegador).

### Bibliotecas do Bordodynov (LTspice)

Em `modelos/bordodynov/` estão as bibliotecas de **Alexander Bordodynov** para o LTspice, publicadas no LTwiki
(<http://ltwiki.org/index.php?title=Components_Library_and_Circuits>): `lib/cmp` (~11 mil modelos de diodos, MOSFET,
BJT, JFET e passivos) e `lib/sub` (~960 arquivos de subcircuitos), mais os pacotes completos (símbolos e exemplos do
LTspice) em `pacotes/`. No app, a Biblioteca tem um botão para carregar cada uma (sob demanda, para não pesar a página).
Créditos e direitos em `modelos/bordodynov/LEIAME.md`.

O leitor aceita os arquivos do LTspice (`standard.bjt`, `.dio`, `.mos`, `.jft`, `.res`, `.cap`, `.ind`, `.bead`, `.lib`,
`.sub`, em UTF-8, Latin-1 ou UTF-16), `ako:` (modelo que herda de outro) e `VDMOS` (vira MOSFET nível 1 com a CGD).
Com mais de 300 modelos de um tipo, o campo de modelo vira busca com sugestões. Outras bibliotecas grandes: crie uma
subpasta em `modelos/` e rode `node tests/gerar-embutidos.js`.

## Testes

`node tests/testes.js` (79 testes, inclusive placas, optoacopladores, placa perfurada, stripboard, Gerber, 100 MHz, fontes B e bibliotecas do Arduino;: motor contra a teoria, leitor SPICE, biblioteca, Caixa SPICE, exemplos e netlist).

## Arquivos

```
index.html               página
css/style.css            identidade visual comum (Central de Aplicativos, QFD, Gestão de Projetos...)
css/simulador.css        área do simulador
js/spice.js              valores SPICE, leitura de .model/.subckt, expansão de subcircuitos
js/motor.js              motor em tempo real (MNA, trapezoidal, Newton)
js/componentes.js        catálogo de componentes (desenho, pinos, primitivos, linha SPICE)
js/componentes-extra.js  mais componentes (potenciômetro, transformador, relé, lógica...)
js/circuito.js           desenho → nós → primitivos; exportação do netlist
js/biblioteca.js         biblioteca de modelos e busca
js/editor.js             editor no canvas
js/app.js                controles, osciloscópio, propriedades, biblioteca, arquivos
js/placas.js             pinagem física das placas e chips (Arduino, ESP32, NodeMCU, STM32, AVR, PIC)
js/perfurada.js          placa perfurada: pegadas, posições, ligações na grade e SVG 1:1
js/perfurada-ui.js       janela da placa perfurada (arrastar, girar, imprimir)
js/gamificacao.js        missões e medalhas (mesmo jogo da Central)
js/mcu.js                microcontrolador (firmware C e Arduino Uno emulado)
js/analises.js           análises no ngspice (netlist, resultados, Fourier, Monte Carlo, gráficos)
js/analises-ui.js        janela das análises
js/importar-falstad.js   importa circuitos do Falstad (texto ou link)
js/exemplos.js           circuitos de exemplo
js/subcircuitos.js       subcircuitos desenhados (caixa, portas, achatar, Meus subcircuitos)
js/subcircuitos-prontos.js subcircuitos das aulas de Eletrônica Embarcada para Agricultura
js/kicad.js              exportação para o KiCad (esquemático hierárquico, placa, bibliotecas)
js/pdf.js                gerador de PDF próprio (contexto 2D → PDF, SVG, assinaturas, compressão)
js/folhas.js             folhas de projeto em PDF A4 (capa, índice, listas, esquemático, placa, assinaturas)
js/conversores.js        conversores CC-CC em módulo (LM2596, XL4015, MP1584, XL6009, MT3608)
js/sensores.js           blocos sensores (escala física → equação da folha de dados → subcircuito SPICE)
js/exemplos-sensores.js  exemplos de sensores com ESP32 e condicionamento
js/realce-c.js           realce de sintaxe do C/Arduino no editor de firmware
js/atuadores.js          motor CC, servo e motor de passo
vendor/                  JSCPP, avr8js, avr-gcc (Arduino em WebAssembly), eecircuit-engine/ngspice e lz-string, com as licenças
js/modelos-embutidos.js  cópia de modelos/*.lib (para abrir do disco)
modelos/                 pasta de modelos SPICE (+ indice.json)
tests/                   testes e gerador dos modelos embutidos
todoQA.txt               diretrizes, o que foi feito e QA
ARQUITETURA.md           arquitetura e próximas etapas (ngspice e microcontrolador)
```

© 2026 Marlon Soares Sigales. Licença MIT: livre, citando o autor (ver LICENSE).

## Colaboradores

- Marlon Soares Sigales — autor e desenvolvedor (Engenharia Agrícola, CEng/UFPel)
- Alexandre Filgueira — colaborador
- Alan Junio da Silva Borela — colaborador

## Como citar

SIGALES, Marlon Soares; ARAÚJO, Ádamo de Sousa; *et al.* **Simulador de Circuitos (Falstad + SPICE)**. Pelotas: UFPel, 2026. Software. Disponível em: https://marlonsigales.github.io/simulador-baseado-no-falstad-e-SPICE/index.html. Código: https://github.com/MarlonSigales/simulador-baseado-no-falstad-e-SPICE. Acesso em: dia mês ano.

Lista completa dos autores: [AUTORES.md](AUTORES.md). O GitHub também gera a citação em BibTeX e APA no botão "Cite this repository" (arquivo `CITATION.cff`).
