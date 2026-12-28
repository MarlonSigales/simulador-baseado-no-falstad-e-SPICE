/* © 2026 Marlon Soares Sigales (ver LICENSE). O que a versão atualizada recolhe neste aplicativo. */
(() => {
  "use strict";
  VersaoNova.iniciar({
    id: "circuitos", padrao: true, chave: ".link-central", chaveAntes: true, semGuia: true,
    // componentes e botões menos usados; os atalhos de teclado continuam valendo para todos
    fixo: ["#xp-topo", ".sim-barra label:has(#passo)", ".sim-barra label:has(#queimar)", ".sim-barra label:has(#roda-zoom)", '.sim-barra .sim-grupo [data-acao="zoom-janela"]', '.sim-barra .sim-grupo [data-acao="zoom-100"]', '.sim-barra [data-acao="passo"]', '.sidebar [data-acao="exportar-spice"]', '.sidebar [data-acao="exportar-kicad"]', '.sidebar [data-acao="folhas-projeto"]', "#btn-pasta-projeto"],
    menu: { nav: "#sidebar-nav", links: ".sidebar-link", grupo: ".sidebar-grupo", rotulo: "Mais componentes", opcionais: [/^(rotuloNo|externo|porta|potenciometro|eletrolitico|chave2|transformador|rele|trilho|fonteI|borne|dcdc|sensor|motorcc|servo|passo|solenoide|zener|pnp|nmos|pmos|njfet|pjfet|porta_\w+|entradaLogica|saidaLogica|caixa|subcircuito|arduino|amperimetro)$/] }
  });
})();
