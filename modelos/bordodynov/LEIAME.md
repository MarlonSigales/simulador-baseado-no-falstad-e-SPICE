# Bibliotecas do Alexander Bordodynov para o LTspice

Esta pasta traz a biblioteca de modelos de componentes reunida e mantida por **Alexander Bordodynov**, autor de milhares de
modelos e adaptações para o LTspice, distribuída gratuitamente à comunidade.

- Página da biblioteca no LTwiki ("LTspice Components Library and Circuits"):
  <http://ltwiki.org/index.php?title=Components_Library_and_Circuits>
- LTwiki (wiki do LTspice, onde ele publica as bibliotecas e os exemplos): <http://ltwiki.org/>

Todo o mérito destes modelos é dele e dos fabricantes de origem. Cite-o ao usar.

## O que tem aqui

| Pasta | Conteúdo | No simulador |
|---|---|---|
| `lib/cmp/` | `standard.bjt`, `.dio`, `.mos`, `.jft`, `.res`, `.cap`, `.ind`, `.bead` e `cci_all.ind` (~11 mil modelos: diodos, MOSFET, BJT, JFET, passivos) | botão **⤓ Carregar bordodynov/lib/cmp** na Biblioteca |
| `lib/sub/` | ~960 arquivos de subcircuitos (amp-ops, reguladores, CIs, optoacopladores...) | botão **⤓ Carregar bordodynov/lib/sub** |
| `pacotes/bordodynov-lib.zip` | pacote completo enviado pelo autor do simulador (inclui `lib/sym`, os símbolos `.asy` do LTspice) | para baixar e usar no LTspice |
| `pacotes/bordodynov-examples.zip` | circuitos de exemplo (`.asc`) do LTspice | para baixar e abrir no LTspice |

As pastas `lib/cmp/Original` e `lib/cmp/Standard` do pacote (as bibliotecas que vêm com o próprio LTspice) e os arquivos
`.bak` ficaram só dentro do .zip. O `cmp_borbodynov.zip` enviado depois era igual à pasta `lib/cmp` (mesmos arquivos).

## Direitos

Os arquivos trazem os avisos de direitos de cada origem (por exemplo, da Analog Devices em partes do `standard.bjt` e
dos fabricantes nos subcircuitos). A licença MIT do simulador vale para o código do app; ela não muda os direitos sobre
estes modelos, que seguem os termos de cada autor e fabricante.
