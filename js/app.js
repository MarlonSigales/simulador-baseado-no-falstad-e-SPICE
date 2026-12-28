/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Liga tudo: menu de componentes, laço da simulação em tempo real, osciloscópio, propriedades, biblioteca SPICE e arquivos.
 */

'use strict';

(function () {
    const $ = (s, r = document) => r.querySelector(s);
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const C = window.Componentes, S = window.Spice, Circ = window.Circuito, Ex = window.Exemplos;
    const CHAVE_CIRCUITO = 'simfs-circuito-v1', CHAVE_BIB = 'simfs-biblioteca-v1';
    const CORES_OSC = ['#a8e156', '#ffd166', '#ff8a80', '#7cc4ff']; // claras, para o fundo escuro do osciloscópio
    const VELOCIDADES = [
        ['1', 'Tempo real (1×)'], ['0.1', 'Lenta (0,1×)'], ['0.01', 'Muito lenta (0,01×)'], ['0.001', 'Câmera lenta (0,001×)'],
        ['0.0001', 'Ultra lenta (0,0001×)'], ['1e-5', '10 µs por segundo (sinais de ~100 kHz)'], ['1e-6', '1 µs por segundo (sinais de ~1 MHz)'],
        ['1e-7', '100 ns por segundo (sinais de ~10 MHz)'], ['1e-8', '10 ns por segundo (sinais de ~100 MHz)'], ['1e-9', '1 ns por segundo (bordas de ns)'], ['max', 'Máxima (o quanto der)']
    ];
    const INO_PADRAO = `// Sketch do Arduino Uno: compilado aqui pelo avr-gcc do Arduino e rodado no ATmega328P emulado
void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.println("Ola do Uno!");
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(250);
  digitalWrite(LED_BUILTIN, LOW);
  delay(250);
}
`;
    const salvarLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
    const lerLS = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
    /** Texto de um arquivo de modelos: UTF-16 (alguns do LTspice), UTF-8 ou, se não for UTF-8 válido, Latin-1. */
    function decodificar(buf) {
        const b = new Uint8Array(buf);
        if ((b[0] === 0xFF && b[1] === 0xFE) || (b.length > 3 && b[1] === 0 && b[3] === 0)) return new TextDecoder('utf-16le').decode(b);
        try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('latin1').decode(b); }
    }


    const App = {
        lib: new window.Biblioteca(),
        gerente: new window.MCU.Gerente(),
        motor: null, net: null,
        rodando: true,
        dt: 10e-6,
        velocidade: '0.01',
        fatorCorrente: 4000,
        mostrarCorrente: true,
        escalaV: 5,
        osc: [], oscN: 5, oscCont: 0, _ppa: 5, oscTdiv: 'auto', oscTrig: 'livre', oscNivel: '', oscCongelado: false,
        desfazer: [], refazer: [],
        avisos: [], erro: '',
        tReal: 0, tSimJanela: 0, razao: 0,

        iniciar() {
            this.carregarBiblioteca();
            this.ed = new window.Editor($('#tela'), this);
            this.montarMenu();
            this.montarControles();
            this.montarBiblioteca();
            if (window.AnalisesUI) window.AnalisesUI.montar(this);
            if (window.PerfuradaUI) window.PerfuradaUI.montar(this);
            if (window.Jogo && window.Jogo.ui) window.Jogo.ui.montar();
            $('#dlg-prop').addEventListener('close', () => { const el = this.ed.el(this.dlgPropEl); this.dlgPropEl = null; this.mostrarPropriedades(el && this.ed.sel === el.id ? el : this.ed.selecionado()); });
            const salvo = lerLS(CHAVE_CIRCUITO);
            if (salvo && Array.isArray(salvo.els) && salvo.els.length) this.abrirDados(salvo, true);
            else this.abrirExemplo('rc');
            this.ligarTeclas();
            this.reabrirPasta(false);
            this.reabrirPastaProjeto();
            // link no estilo do Falstad: ...index.html?ctz=... ou ?cct=... abre o circuito direto
            if (/[?&](ctz|cct)=/.test(location.search)) setTimeout(() => this.importarFalstad(location.href), 50);
            this.ligarMenuMovel();
            this.ligarAbas();
            // aba só da placa (botão "Abrir em nova aba" da placa perfurada): abre a janela da placa ocupando a tela
            if (/[?&]placa=1/.test(location.search) && window.PerfuradaUI) {
                document.body.classList.add('so-placa');
                document.title = 'Placa perfurada — Simulador de Circuitos';
                setTimeout(() => window.PerfuradaUI.abrir(), 50);
            }
            let ant = performance.now();
            const quadro = (agora) => {
                const dtReal = Math.min(0.1, (agora - ant) / 1000); ant = agora;
                this.passoQuadro(dtReal);
                this.ed.animarCorrente(this.rodando ? dtReal : 0);
                this.ed.desenhar();
                this.desenharOsc();
                requestAnimationFrame(quadro);
            };
            requestAnimationFrame(quadro);
        },

        // ------------------------------------------------------------ biblioteca
        queimados: {}, avisosQueima: [],
        carregarBiblioteca() {
            Object.entries(window.MODELOS_EMBUTIDOS || {}).forEach(([k, t]) => this.lib.adicionar(k, t, 'embutido'));
            const salva = lerLS(CHAVE_BIB);
            if (salva) this.lib.importar(salva);
            // na web (GitHub Pages), lê também a pasta modelos/ do repositório pelo índice
            if (/^https?:/.test(location.protocol)) {
                fetch('modelos/indice.json', { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).then((ind) => {
                    if (!ind || !Array.isArray(ind.arquivos)) return;
                    this.pastasRepo = ind.pastas || {};
                    this.mostrarPastasRepo();
                    return Promise.all(ind.arquivos.map((f) => fetch('modelos/' + encodeURIComponent(f)).then((r) => r.ok ? r.text() : null)
                        .then((t) => { if (t) this.lib.adicionar(f, t, 'repositório'); })));
                }).then(() => { this.listarBiblioteca(); this.reconstruir(); }).catch(() => {});
            }
        },
        /** Bibliotecas grandes guardadas em subpastas de modelos/ (ex.: Bordodynov): um botão para carregar cada uma. */
        mostrarPastasRepo() {
            const box = $('#bib-repo');
            if (!box) return;
            const ROT = { 'bordodynov/lib/cmp': 'Bordodynov: componentes (~11 mil modelos, 3 MB)', 'bordodynov/lib/sub': 'Bordodynov: subcircuitos (960 arquivos, 32 MB)' };
            box.innerHTML = Object.entries(this.pastasRepo || {}).map(([k, l]) => `<button type="button" class="btn btn-secondary btn-sm" data-acao="bib-repo" data-pasta="${esc(k)}">⤓ ${esc(ROT[k] || `Carregar ${k} (${l.length} arquivos)`)}</button>`).join('')
                + (Object.keys(this.pastasRepo || {}).some((k) => k.startsWith('bordodynov')) ? '<p class="muted bib-credito">Bibliotecas de <b>Alexander Bordodynov</b> para o LTspice, publicadas no <a href="http://ltwiki.org/index.php?title=Components_Library_and_Circuits" target="_blank" rel="noopener">LTwiki</a>. Cite o autor ao usar.</p>' : '');
        },
        async carregarPastaRepo(nome, botao) {
            const lista = (this.pastasRepo || {})[nome] || [];
            let feitos = 0, i = 0;
            if (botao) botao.disabled = true;
            const um = async () => {
                while (i < lista.length) {
                    const f = lista[i++];
                    try { const r = await fetch('modelos/' + f.split('/').map(encodeURIComponent).join('/')); if (r.ok) this.lib.adicionar(f, decodificar(await r.arrayBuffer()), 'repositório'); } catch (e) { /* segue */ }
                    feitos++;
                    if (botao && feitos % 25 === 0) botao.textContent = `Carregando ${nome}: ${feitos}/${lista.length}`;
                }
            };
            await Promise.all([um(), um(), um(), um(), um(), um()]); // 6 downloads ao mesmo tempo
            if (botao) { botao.textContent = `✔ ${nome} carregada (${lista.length} arquivos)`; }
            this.listarBiblioteca(); this.reconstruir();
            this.aviso(`Biblioteca ${nome} carregada: use a busca da Biblioteca.`);
            if (/bordodynov/i.test(nome)) this.jogo('bordodynov');
        },
        guardarBiblioteca() {
            const o = this.lib.exportar();
            Object.keys(o).forEach((k) => { if (o[k].origem !== 'pasta' && o[k].origem !== 'colado') delete o[k]; });
            if (!salvarLS(CHAVE_BIB, o)) this.aviso('A biblioteca ficou grande demais para guardar no navegador: ela vale só nesta sessão.');
        },

        // ------------------------------------------------------------ circuito
        novoId(tipo) {
            const letra = { fio: 'W', resistor: 'R', capacitor: 'C', indutor: 'L', chave: 'S', fonteV: 'V', trilho: 'V', fonteI: 'I', terra: 'GND', diodo: 'D', zener: 'DZ', led: 'LED', mcu: 'MCU', arduino: 'UNO', potenciometro: 'P', eletrolitico: 'C', chave2: 'S', transformador: 'T', lampada: 'LP', rele: 'K', amperimetro: 'AM', entradaLogica: 'IN', saidaLogica: 'OUT', rotuloNo: 'LBL', texto: 'TXT', porta_not: 'U', porta_and: 'U', porta_nand: 'U', porta_or: 'U', porta_nor: 'U', porta_xor: 'U', porta_xnor: 'U', npn: 'Q', pnp: 'Q', nmos: 'M', pmos: 'M', njfet: 'J', pjfet: 'J', ampop: 'U', caixa: 'X', voltimetro: 'VM', borne: 'CN', subcircuito: 'SC', porta: 'P', motorcc: 'MOT', servo: 'SV', passo: 'MP', solenoide: 'SOL', dcdc: 'CV' }[tipo] || 'E';
            let n = 1;
            const usados = new Set(this.ed.els.map((e) => e.id));
            while (usados.has(letra + n)) n++;
            return letra + n;
        },
        novo(tipo, geo) {
            const d = C.DEFS[tipo];
            const el = Object.assign({ id: this.novoId(tipo), tipo, props: JSON.parse(JSON.stringify(d.props || {})) }, geo);
            if (tipo === 'subcircuito' && !el.interno) el.interno = window.Subcircuitos.vazio();
            this.ed.els.push(el);
            return el;
        },
        // ------------------------------------------------------------ subcircuitos (caixa com esquemático dentro)
        /** Circuito plano (subcircuitos abertos em componentes), que é o que se simula, vai para a placa e para o SPICE. */
        plano() { return window.Subcircuitos ? window.Subcircuitos.achatar(this.ed.raiz, this.lib) : this.ed.raiz; },
        entrarSub(el) {
            if (!el.interno) el.interno = window.Subcircuitos.vazio();
            this.ed.caminho.push(el.id);
            this.ed.selecionarSo(null); this.selecionou(null);
            this.mostrarCaminho(); this.enquadrar();
            this.aviso(`Editando por dentro de ${el.id} (${el.props.nome}). As portas viram os pinos da caixa. Esc ou a barra no alto voltam.`);
        },
        /** Volta para o nível n do caminho (0 = circuito de cima). */
        sairSub(n) {
            if (!this.ed.caminho.length) return;
            const dentro = this.ed.caminho[n] || null;
            this.ed.caminho = this.ed.caminho.slice(0, Math.max(0, n));
            this.ed.selecionarSo(null);
            const el = dentro && this.ed.el(dentro);
            if (el) { this.ed.selecionarSo(el); this.selecionou(el); } else this.selecionou(null);
            this.mostrarCaminho(); this.enquadrar();
        },
        /**
         * Desloca o grupo recém-posto (ainda não ligado a nada) até um lugar vazio do esquema, para não empilhar caixas
         * umas sobre as outras: procura em anéis crescentes à direita/abaixo do ponto pedido.
         */
        lugarLivre(grupo) {
            const ids = new Set(grupo.map((e) => e.id)), outros = this.ed.els.filter((e) => !ids.has(e.id) && e.tipo !== 'fio');
            const cx = (e) => { try { return this.ed.caixa(e); } catch (err) { return null; } };
            const caixas = outros.map(cx).filter(Boolean);
            const bbox = () => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; grupo.forEach((e) => { const c = cx(e); if (!c) return; x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0] + c[2]); y1 = Math.max(y1, c[1] + c[3]); }); return [x0, y0, x1, y1]; };
            const [gx0, gy0, gx1, gy1] = bbox(); if (!isFinite(gx0)) return;
            const folga = 16, bate = (dx, dy) => caixas.some((c) => gx0 + dx < c[0] + c[2] + folga && gx1 + dx > c[0] - folga && gy0 + dy < c[1] + c[3] + folga && gy1 + dy > c[1] - folga);
            if (!bate(0, 0)) return;
            const G = C.GRADE * 4; // passos de 64 px
            for (let r = 1; r < 40; r++) for (let i = 0; i <= r; i++) for (const [dx, dy] of [[r, i], [i, r], [-i, r], [r, -i]]) {
                if (!bate(dx * G, dy * G)) { this.ed.deslocar(grupo, dx * G, dy * G); return; }
            }
        },
        /** "Colar" quando há algo copiado (funciona em qualquer nível: copie fora e cole dentro de um subcircuito, ou o contrário). */
        botaoColar() { return this.area && this.area.els.length ? `<div class="prop-botoes"><button type="button" class="btn btn-secondary btn-sm" data-acao="colar" title="Ctrl+V">📋 Colar (${this.area.els.length} copiado${this.area.els.length > 1 ? 's' : ''})</button></div>` : ''; },
        /** "Pôr dentro de…" com os subcircuitos deste nível (menos os escolhidos). */
        botoesPorDentro(sel) {
            const ids = new Set(sel.map((e) => e.id)), subs = this.ed.els.filter((e) => e.tipo === 'subcircuito' && !ids.has(e.id));
            if (!subs.length || !sel.some((e) => e.tipo !== 'porta')) return '';
            return `<div class="prop-botoes por-dentro"><label class="campo"><span>Pôr dentro do subcircuito</span><select data-por-dentro>${subs.map((e) => `<option value="${esc(e.id)}">${esc(e.id)} · ${esc(e.props.nome || '')}</option>`).join('')}</select></label><button type="button" class="btn btn-secondary btn-sm" data-acao="por-dentro">⇲ Pôr dentro</button></div>`;
        },
        /** Só o nome no fim da barra (sem refazer os botões enquanto se digita). */
        mostrarCaminhoNome() { const sub = this.ed.subAberto(), b = $('#sub-caminho b'); if (sub && b) b.textContent = `${sub.id} · ${sub.props.nome || ''}`; },
        mostrarCaminho() {
            const b = $('#sub-caminho');
            if (!b) return;
            const cam = this.ed.caminho;
            b.hidden = !cam.length;
            if (!cam.length) { b.innerHTML = ''; return; }
            let lista = this.ed.raiz;
            const partes = ['<button type="button" data-nivel="0" title="Voltar ao circuito de cima (Esc)">⮤ Voltar ao circuito</button>'];
            cam.forEach((id, i) => {
                const el = lista.find((e) => e.id === id);
                lista = el && el.interno ? el.interno.els : [];
                partes.push(`<span>›</span>` + (i === cam.length - 1 ? `<b>${esc(id)} · ${esc(el ? el.props.nome : '')}</b>` : `<button type="button" data-nivel="${i + 1}">${esc(id)}</button>`));
            });
            partes.push('<button type="button" data-sub="porta-entrada" title="Nova porta de entrada (pino à esquerda da caixa)">✚ Entrada</button><button type="button" data-sub="porta-saida" title="Nova porta de saída (pino à direita da caixa)">✚ Saída</button><button type="button" data-sub="salvar-atual" title="Guardar este subcircuito em Meus subcircuitos">⊕ Salvar nos meus</button>');
            b.innerHTML = partes.join(' ');
        },
        /** Menu do botão direito no esquema: subcircuitos prontos (aulas) e os do usuário; sobre uma caixa, as ações dela. */
        menuSub(ev, pos) {
            const SC = window.Subcircuitos, m = $('#menu-sub');
            if (!SC || !m) return;
            const h = this.ed.acertar(this.ed.mundo(ev));
            const alvo = h && h.el.tipo === 'subcircuito' ? h.el : null;
            const grupos = {};
            SC.prontos().forEach((s, i) => { (grupos[s.grupo] = grupos[s.grupo] || []).push(`<button type="button" data-pronto="${i}" title="${esc(s.desc)}">⊞ ${esc(s.nome)}</button>`); });
            const meus = SC.meus();
            const sel = this.ed.selecionados().filter((e) => e.tipo !== 'porta');
            let html = '';
            const paraDentro = alvo ? sel.filter((e) => e.id !== alvo.id) : [];
            if (alvo) html += `<div class="ms-tit">${esc(alvo.id)} · ${esc(alvo.props.nome)}</div>${paraDentro.length ? `<button type="button" data-sub="por-dentro">⇲ Pôr os ${paraDentro.length} selecionados dentro desta caixa</button>` : ''}<button type="button" data-sub="entrar">✎ Editar por dentro (duplo clique)</button><button type="button" data-sub="copiar-caixa">⧉ Copiar este subcircuito</button><button type="button" data-sub="salvar">⊕ Salvar em Meus subcircuitos</button><button type="button" data-sub="desfazer-caixa">⇄ Desagrupar (pôr o conteúdo no esquema)</button><hr>`;
            if (this.ed.caminho.length && !alvo) html += `<div class="ms-tit">Neste subcircuito</div><button type="button" data-sub="porta-entrada">✚ Porta de entrada aqui</button><button type="button" data-sub="porta-saida">✚ Porta de saída aqui</button><button type="button" data-sub="salvar-atual">⊕ Salvar em Meus subcircuitos</button><button type="button" data-nivel-sair="1">⮤ Voltar ao circuito</button><hr>`;
            if (this.area && this.area.els.length) html += `<button type="button" data-sub="colar">📋 Colar aqui (${this.area.els.length} copiado${this.area.els.length > 1 ? 's' : ''})</button>`;
            html += `<button type="button" data-sub="vazio">✚ Subcircuito vazio (com portas IN, OUT e GND)</button>`;
            if (sel.length > 1 && !alvo) html += `<button type="button" data-sub="agrupar">⊞ Agrupar os ${sel.length} selecionados num subcircuito</button>`;
            Object.entries(grupos).forEach(([g, bs]) => { html += `<div class="ms-tit">Das aulas · ${esc(g)}</div>${bs.join('')}`; });
            // CIs e relés das aulas (caixa SPICE com o modelo / relé com bobina e pegada da folha de dados)
            const cis = [['LM358', 'amp-op duplo'], ['LM324', 'amp-op quádruplo'], ['LM555', 'temporizador 555'], ['CD4066', '4 chaves analógicas'], ['ULN2003', '7 drivers Darlington'], ['ULN2803', '8 drivers Darlington']].filter(([m]) => this.lib.subckt(m));
            if (cis.length) html += `<div class="ms-tit">CIs e relés</div>` + cis.map(([m, d]) => `<button type="button" data-ci="${m}" title="Caixa SPICE com o modelo ${m} e pegada DIP">▦ ${m} — ${esc(d)}</button>`).join('')
                + ['SRD-05VDC-SL-C', 'SRD-12VDC-SL-C', 'SLA-12VDC-SL-C'].map((m) => `<button type="button" data-rele="${m}" title="Outras tensões nas propriedades do relé">▦ Relé ${m}</button>`).join('');
            html += `<div class="ms-tit">Meus subcircuitos</div>`;
            html += meus.length ? meus.map((s, i) => `<div class="ms-meu"><button type="button" data-meu="${i}" title="${esc(s.desc || '')}">⊞ ${esc(s.nome)}</button><button type="button" class="ms-x" data-meu-x="${i}" title="Excluir dos meus">🗑</button></div>`).join('') : '<div class="ms-vazio">Nenhum ainda: clique com o direito numa caixa e escolha “Salvar em Meus subcircuitos”.</div>';
            html += `<div class="ms-rod"><button type="button" data-sub="exportar">⤓ Exportar os meus (.json)</button><button type="button" data-sub="importar">⤒ Importar</button></div>`;
            m.innerHTML = html;
            m.hidden = false;
            const W = window.innerWidth, H = window.innerHeight, r = m.getBoundingClientRect();
            m.style.left = Math.max(4, Math.min(ev.clientX, W - r.width - 8)) + 'px';
            m.style.top = Math.max(4, Math.min(ev.clientY, H - r.height - 8)) + 'px';
            const fechar = () => { m.hidden = true; document.removeEventListener('pointerdown', fora, true); document.removeEventListener('keydown', esc1, true); };
            const fora = (e) => { if (!m.contains(e.target)) fechar(); };
            const esc1 = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } };
            setTimeout(() => { document.addEventListener('pointerdown', fora, true); document.addEventListener('keydown', esc1, true); }, 0);
            // aberto por toque longo: o "click" que o navegador gera ao soltar o dedo cai no menu; só vale clique que começou nele
            m._pronto = false; m.onpointerdown = () => { m._pronto = true; };
            m.onclick = (e) => {
                if (!m._pronto) return;
                const b = e.target.closest('button');
                if (!b) return;
                const colocar = (item) => {
                    this.antes();
                    const el = SC.instanciar(item, pos, this.novoId('subcircuito'));
                    this.lugarLivre([el]);
                    this.ed.els.push(el); this.ed.selecionarSo(el); this.selecionou(el); this.mudouTopologia();
                };
                const comp = (tipo, props) => { this.antes(); const el = this.novo(tipo, { pos, rot: 0 }); Object.assign(el.props, props); this.lugarLivre([el]); this.ed.selecionarSo(el); this.selecionou(el); this.mudouTopologia(); };
                if (b.dataset.nivelSair) this.sairSub(this.ed.caminho.length - 1);
                else if (b.dataset.ci) comp('caixa', { modelo: b.dataset.ci, simbolo: 'caixa' });
                else if (b.dataset.rele) comp('rele', { modelo: b.dataset.rele });
                else if (b.dataset.pronto !== undefined) colocar(SC.prontos()[+b.dataset.pronto]);
                else if (b.dataset.meu !== undefined) colocar(meus[+b.dataset.meu]);
                else if (b.dataset.meuX !== undefined) { const s = meus[+b.dataset.meuX]; this.pedir(`Excluir “${s.nome}” dos seus subcircuitos?`, null, 'Excluir').then((ok) => { if (ok) { SC.excluirMeu(s.nome); this.aviso('Excluído dos seus subcircuitos.'); } }); }
                else this.acaoSub(b.dataset.sub, alvo, pos, sel);
                fechar();
            };
        },
        acaoSub(acao, alvo, pos, sel) {
            const SC = window.Subcircuitos;
            if (acao === 'entrar' && alvo) this.entrarSub(alvo);
            else if (acao === 'por-dentro' && alvo) this.porDentro(sel, alvo);
            else if (acao === 'copiar-caixa' && alvo) { this.ed.selecionarSo(alvo); this.selecionou(alvo); this.copiar(); this.mostrarPropriedades(alvo); }
            else if (acao === 'salvar' && alvo) this.salvarMeuSub(alvo);
            else if (acao === 'salvar-atual') { const el = this.ed.subAberto(); if (el) this.salvarMeuSub(el); }
            else if (acao === 'colar') this.colar(pos);
            else if (acao === 'porta-entrada' || acao === 'porta-saida') this.novaPorta(acao === 'porta-saida' ? 'saida' : 'entrada', pos);
            else if (acao === 'vazio') { this.antes(); const el = SC.instanciar({ nome: 'Subcircuito', interno: SC.vazio() }, pos, this.novoId('subcircuito')); this.lugarLivre([el]); this.ed.els.push(el); this.ed.selecionarSo(el); this.selecionou(el); this.mudouTopologia(); }
            else if (acao === 'agrupar') {
                this.antes();
                const ids = new Set(sel.map((e) => e.id));
                const cx = Math.round(sel.reduce((a, e) => a + (e.pos ? e.pos[0] : (e.p[0][0] + e.p[1][0]) / 2), 0) / sel.length / 16) * 16;
                const cy = Math.round(sel.reduce((a, e) => a + (e.pos ? e.pos[1] : (e.p[0][1] + e.p[1][1]) / 2), 0) / sel.length / 16) * 16;
                const el = { id: this.novoId('subcircuito'), tipo: 'subcircuito', pos: [cx, cy], rot: 0, props: { nome: 'Subcircuito', desc: '' }, interno: { els: sel.map((e) => JSON.parse(JSON.stringify(e))) } };
                this.ed.els = this.ed.els.filter((e) => !ids.has(e.id));
                this.ed.els.push(el);
                this.ed.selecionarSo(el); this.selecionou(el); this.mudouTopologia();
                this.aviso(`${sel.length} componentes foram para dentro de ${el.id}. Abra (duplo clique) e ponha portas onde ele se liga ao resto; depois religue a caixa aqui fora.`);
            } else if (acao === 'desfazer-caixa' && alvo) {
                this.antes();
                const usados = new Set(this.ed.els.map((e) => e.id));
                const dx = alvo.pos[0] - 256, dy = alvo.pos[1] - 192;
                const novos = (alvo.interno.els || []).filter((e) => e.tipo !== 'porta').map((e) => {
                    const c = JSON.parse(JSON.stringify(e));
                    let id = c.id, n = 1; while (usados.has(id)) id = c.id.replace(/\d+$/, '') + (n++);
                    usados.add(id); c.id = id;
                    if (c.pos) c.pos = [c.pos[0] + dx, c.pos[1] + dy]; if (c.p) c.p = c.p.map(([x, y]) => [x + dx, y + dy]);
                    return c;
                });
                this.ed.els = this.ed.els.filter((e) => e.id !== alvo.id).concat(novos);
                this.ed.sels = new Set(novos.map((e) => e.id)); this.ed.sel = null; this.selecionou(null); this.mudouTopologia();
                this.aviso('Conteúdo posto no esquema (as portas saíram): ligue os pontos que eram pinos da caixa.');
            } else if (acao === 'exportar') this.baixar('meus-subcircuitos.json', JSON.stringify({ formato: 'simulador-subcircuitos', versao: 1, subcircuitos: SC.meus() }, null, 1), 'application/json');
            else if (acao === 'importar') {
                const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
                inp.onchange = () => { const f = inp.files[0]; if (!f) return; f.text().then((t) => { try { const d = JSON.parse(t); const l = SC.importarMeus(d.subcircuitos || d); this.aviso(`Importados: agora você tem ${l.length} subcircuito(s).`); } catch (e) { this.aviso('Arquivo de subcircuitos inválido.'); } }); };
                inp.click();
            }
        },
        /**
         * Projeto do KiCad (.zip): esquemático (folha hierárquica por subcircuito), placa (a da janela da placa perfurada,
         * ou montada com as posições guardadas) e o .kicad_pro. Símbolos e pegadas vão dentro dos arquivos.
         */
        exportarKicad(placa) {
            if (!window.KiCad) return;
            const nome = (this.nomeProjeto || 'circuito').replace(/[^\w.-]+/g, '_');
            try {
                const UI = window.PerfuradaUI;
                if (!placa && window.Perfurada) placa = window.Perfurada.montar(this.plano(), this.lib, { chanfro: !UI || UI.chanfro !== false, esforcos: this.esforcos, fs: (UI && UI.fs) || 1.25, tamanho: (UI && UI.op.tamanho) || '10x10', pers: UI && UI.op.pers, tipo: (UI && UI.op.tipo) || 'ilhas', livre: !!this.perfLivre, manuais: (this.perfLivre ? this.perfLivres : this.perfTrilhas) || {}, desacoplar: !UI || UI.desacoplar !== false });
                const arq = window.KiCad.exportar(this.ed.raiz, this.lib, { nome, placa, titulo: nome });
                const pasta = {};
                Object.entries(arq).forEach(([k, v]) => { pasta[`${nome}/${k}`] = v; });
                this.baixar(`${nome}-kicad.zip`, window.Perfurada.zip(pasta), 'application/zip');
                const folhas = Object.keys(arq).filter((k) => k.endsWith('.kicad_sch')).length - 1;
                this.aviso(`Projeto do KiCad gerado (abre no KiCad 7, 8 e 9): esquemático${folhas ? ` com ${folhas} folha(s) de subcircuito` : ''}${placa ? ' e a placa perfurada' : ''}. Abra o ${nome}.kicad_pro.`);
            } catch (e) { this.aviso('Não deu para exportar para o KiCad: ' + e.message); }
        },
        /**
         * Pergunta na própria página (prompt() e confirm() são bloqueados em alguns navegadores e janelas embutidas).
         * campos: [{ k, r, v, area }]; sem campos vira uma confirmação. Devolve os valores (ou true) ou null se cancelar.
         */
        pedir(titulo, campos, textoOk = 'OK', ajuda = '') {
            return new Promise((resolve) => {
                let d = document.getElementById('dlg-pedir');
                if (!d) { d = document.createElement('dialog'); d.id = 'dlg-pedir'; d.className = 'dlg-firmware dlg-pedir'; document.body.appendChild(d); }
                const e = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
                d.innerHTML = `<form method="dialog"><div class="fw-topo"><h2>${e(titulo)}</h2></div><div class="dlg-prop-corpo">${ajuda ? `<p class="muted">${e(ajuda)}</p>` : ''}`
                    + (campos || []).map((c) => `<label class="campo pedir-campo"><span>${e(c.r)}</span>${c.area ? `<textarea name="${c.k}" rows="3">${e(c.v)}</textarea>` : `<input type="text" name="${c.k}" value="${e(c.v)}">`}</label>`).join('')
                    + `</div><div class="fw-botoes"><button type="button" class="btn btn-secondary btn-sm" value="nao">Cancelar</button><button type="submit" class="btn btn-primary btn-sm" value="ok">${e(textoOk)}</button></div></form>`;
                const f = d.querySelector('form');
                let feito = false;
                const fim = (v) => { if (feito) return; feito = true; if (d.open) d.close(); resolve(v); };
                d.querySelector('button[value="nao"]').onclick = () => fim(null);
                f.onsubmit = (ev) => { ev.preventDefault(); const o = {}; (campos || []).forEach((c) => { o[c.k] = f.elements[c.k].value; }); fim(campos && campos.length ? o : true); };
                d.oncancel = () => fim(null); d.onclose = () => fim(null);
                d.showModal();
                const i = d.querySelector('input, textarea'); if (i) { i.focus(); if (i.select) i.select(); }
            });
        },
        async salvarMeuSub(el) {
            const r = await this.pedir('Salvar em Meus subcircuitos', [{ k: 'nome', r: 'Nome (aparece no menu do botão direito)', v: el.props.nome || 'Meu subcircuito' }, { k: 'desc', r: 'Descrição (opcional)', v: el.props.desc || '', area: true }], 'Salvar',
                'Fica guardado neste navegador; use "Exportar os meus (.json)" no menu do botão direito para levar a outro computador.');
            const nome = r && r.nome.trim();
            if (!nome) return;
            try {
                if (window.Subcircuitos.meus().some((s) => s.nome === nome) && !(await this.pedir(`Já existe “${nome}”. Substituir?`, null, 'Substituir'))) return;
                el.props.nome = nome; el.props.desc = r.desc;
                window.Subcircuitos.salvarMeu(nome, el.interno, r.desc);
                this.mostrarCaminho(); this.guardar();
                this.aviso(`“${nome}” salvo em Meus subcircuitos (neste navegador; exporte o .json para levar a outro computador).`);
            } catch (e) { this.aviso(e.message); }
        },
        async oferecerPorDentro(grupo, alvo) {
            const n = grupo.filter((e) => e.tipo !== 'porta').length;
            const ok = await this.pedir(`Pôr ${n} componente(s) dentro de ${alvo.id} (${alvo.props.nome || 'subcircuito'})?`, null, 'Pôr dentro',
                'As ligações com o resto do circuito viram portas (pinos novos da caixa) e fios até elas; rótulos de nó e terra continuam valendo lá dentro. Ctrl+Z desfaz.');
            if (ok) this.porDentro(grupo, alvo, true);
        },
        /**
         * Põe os elementos (do nível aberto) dentro do subcircuito alvo, do mesmo nível. Cada ligação que atravessa a
         * fronteira vira uma porta nova (pino da caixa) ligada por fio, dentro, ao ponto de onde saía e, fora, ao resto do
         * circuito; redes com nome (rótulo de nó, terra) continuam pelo nome. Os pinos que já existiam e mudaram de lugar
         * (a caixa cresce) são religados com fio.
         */
        porDentro(grupo, alvo, jaGuardado) {
            const lib = this.lib, nivel = this.ed.els, chave = (p) => p[0] + ',' + p[1];
            let sel = grupo.filter((e) => e.id !== alvo.id && e.tipo !== 'porta' && nivel.includes(e));
            if (!sel.length) return;
            this.antes(); void jaGuardado;
            const pinosDe = (el) => { try { return C.pinos(el, lib) || []; } catch (e) { return []; } };
            // redes do nível: fios juntam as pontas; rótulos e terra juntam pelo nome
            const pai = new Map(), f = (k) => { if (!pai.has(k)) pai.set(k, k); let r = k; while (pai.get(r) !== r) r = pai.get(r); pai.set(k, r); return r; }, u = (a, b) => pai.set(f(a), f(b));
            nivel.forEach((el) => {
                const ps = pinosDe(el); ps.forEach((p) => f(chave(p)));
                if (el.tipo === 'fio' && ps.length === 2) u(chave(ps[0]), chave(ps[1]));
                const d = C.DEFS[el.tipo];
            });
            // nome de cada rede física (rótulo de nó ou terra ligado a ela): vale também lá dentro, pelo nome
            const nomeEl = (el) => { if (el.tipo === 'terra') return 'GND'; const d = C.DEFS[el.tipo]; if (d && d.rotuloNo) { const nm = d.rotuloNo(el); return nm === '0' ? 'GND' : nm || null; } return null; };
            const nomeDaRede = new Map();
            nivel.forEach((el) => { const nm = nomeEl(el), ps = pinosDe(el); if (nm && ps.length) { const r = f(chave(ps[0])); if (!nomeDaRede.has(r) || nm === 'GND') nomeDaRede.set(r, nm); } });
            // fio escolhido que toca em algo de fora fica fora (é ele que vai até a caixa)
            let ids = new Set(sel.map((e) => e.id));
            const foraPts = () => { const s2 = new Set(); nivel.forEach((el) => { if (!ids.has(el.id)) pinosDe(el).forEach((p) => s2.add(chave(p))); }); return s2; };
            let fora = foraPts();
            sel = sel.filter((e) => !(e.tipo === 'fio' && pinosDe(e).some((p) => fora.has(chave(p)))));
            if (!sel.some((e) => e.tipo !== 'fio')) { this.aviso('Nada para pôr dentro (só fios ligados ao resto).'); return; }
            ids = new Set(sel.map((e) => e.id)); fora = foraPts();
            const redes = new Map(); // raiz → { dentro: [pts], fora: [pts] }
            const R = (k) => { const r = f(k); if (!redes.has(r)) redes.set(r, { dentro: [], fora: [] }); return redes.get(r); };
            nivel.forEach((el) => { const lado = ids.has(el.id) ? 'dentro' : 'fora'; pinosDe(el).forEach((p) => R(chave(p))[lado].push(p)); });
            // portas e pinos atuais da caixa (para religar o que mudar de lugar)
            const portasAntes = window.Subcircuitos.portas(alvo), pinosAntes = new Map(portasAntes.map((pt, i) => [pt.id, pinosDe(alvo)[i]]));
            // o que está ligado em cada pino atual da caixa (pontas de fio e pinos encostados), para religar se o pino andar
            const ligados = new Map();
            pinosAntes.forEach((pp, idp) => {
                const k = chave(pp), fios = [], outros = [];
                nivel.forEach((el) => { if (el === alvo || ids.has(el.id)) return; if (el.tipo === 'fio') el.p.forEach((q, j) => { if (chave(q) === k) fios.push([el, j]); }); else if (pinosDe(el).some((q) => chave(q) === k)) outros.push(el); });
                ligados.set(idp, { fios, outros });
            });
            // posição dentro: à direita do que já existe lá
            const interno = alvo.interno || (alvo.interno = window.Subcircuitos.vazio());
            const caixaDe = (els) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; els.forEach((e) => { const [x, y, w, h] = this.ed.caixa(e); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); }); return { x0, y0, x1, y1 }; };
            const cxSel = caixaDe(sel), cxIn = interno.els.length ? caixaDe(interno.els) : { x0: 0, y0: 0, x1: 0, y1: 0 };
            const G = C.GRADE, dx = Math.round(((interno.els.length ? cxIn.x1 + 160 : 192) - cxSel.x0) / G) * G, dy = Math.round(((interno.els.length ? cxIn.y0 : 96) - cxSel.y0) / G) * G;
            const usados = new Set(interno.els.map((e) => e.id));
            const novoIdDentro = (tipo, idOrig) => { let id = idOrig; const base = String(idOrig || tipo).replace(/\d+$/, '') || 'E'; let k = 1; while (!id || usados.has(id)) id = base + (k++); usados.add(id); return id; };
            const movidos = sel.map((e) => { const c = JSON.parse(JSON.stringify(e)); c.id = novoIdDentro(c.tipo, c.id); return c; });
            this.ed.deslocar(movidos, dx, dy);
            const extrasDentro = [], fiosFora = [], novasPortas = [];
            const nomesPortas = new Set(portasAntes.map((p) => String(p.props.nome)));
            let nRede = 0;
            const meioX = (cxSel.x0 + cxSel.x1) / 2;
            redes.forEach((r, raiz) => {
                if (!r.dentro.length || !r.fora.length) return;
                // ponto de dentro mais perto do que ficou fora, e o ponto de fora mais perto dele
                let melhor = null;
                r.dentro.forEach((p) => r.fora.forEach((q) => { const d2 = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (!melhor || d2 < melhor.d2) melhor = { p, q, d2 }; }));
                const P = [melhor.p[0] + dx, melhor.p[1] + dy], esq = melhor.q[0] <= meioX;
                const ponta = [P[0] + (esq ? -64 : 64), P[1]];
                if (nomeDaRede.has(raiz)) { // rede com nome: um rótulo (ou terra) dentro basta
                    const nm = nomeDaRede.get(raiz), temDentro = sel.some((e) => nomeEl(e) && f(chave(pinosDe(e)[0])) === raiz);
                    if (temDentro) return;
                    extrasDentro.push(nm === 'GND' ? { id: novoIdDentro('terra', 'GND1'), tipo: 'terra', pos: ponta, rot: 0, props: {} } : { id: novoIdDentro('rotuloNo', 'LBL1'), tipo: 'rotuloNo', pos: ponta, rot: 0, props: { nome: nm } });
                    extrasDentro.push({ id: novoIdDentro('fio', 'W1'), tipo: 'fio', p: [ponta, P], props: {} });
                    return;
                }
                let nome; do { nome = 'N' + (++nRede); } while (nomesPortas.has(nome)); nomesPortas.add(nome);
                const porta = { id: novoIdDentro('porta', 'P1'), tipo: 'porta', pos: ponta, rot: 0, props: { nome, direcao: esq ? 'entrada' : 'saida' } };
                extrasDentro.push(porta, { id: novoIdDentro('fio', 'W1'), tipo: 'fio', p: [ponta, P], props: {} });
                novasPortas.push({ porta, q: melhor.q });
            });
            interno.els.push(...movidos, ...extrasDentro);
            this.ed.els = nivel.filter((e) => !ids.has(e.id));
            // a caixa mudou de tamanho: mantém o 1º pino antigo no lugar e religa os outros que andaram
            const portasDepois = window.Subcircuitos.portas(alvo);
            let pinosDepois = pinosDe(alvo);
            const ref = portasDepois.findIndex((pt) => pinosAntes.has(pt.id));
            if (ref >= 0) { const a0 = pinosAntes.get(portasDepois[ref].id), b0 = pinosDepois[ref]; alvo.pos = [alvo.pos[0] + a0[0] - b0[0], alvo.pos[1] + a0[1] - b0[1]]; pinosDepois = pinosDe(alvo); }
            portasDepois.forEach((pt, i) => {
                const antes = pinosAntes.get(pt.id), agora = pinosDepois[i];
                if (antes && (antes[0] !== agora[0] || antes[1] !== agora[1])) { // pino antigo andou: as pontas de fio vão junto
                    const lg = ligados.get(pt.id);
                    lg.fios.forEach(([fio, j]) => { fio.p[j] = agora.slice(); });
                    if (lg.outros.length) fiosFora.push([antes, agora]);
                }
                const nova = novasPortas.find((x) => x.porta === pt);
                if (nova) fiosFora.push([agora, nova.q]);
            });
            fiosFora.forEach(([a, b]) => { if (a[0] !== b[0] || a[1] !== b[1]) this.novo('fio', { p: [a.slice(), b.slice()] }); });
            this.ed.selecionarSo(alvo); this.selecionou(alvo); this.mudouTopologia();
            this.aviso(`${movidos.filter((e) => e.tipo !== 'fio').length} componente(s) foram para dentro de ${alvo.id}${novasPortas.length ? `, com ${novasPortas.length} porta(s) nova(s) (${novasPortas.map((x) => x.porta.props.nome).join(', ')})` : ''}. Os fios novos podem ser ajeitados; duplo clique abre a caixa.`);
        },
        /** Porta nova dentro do subcircuito aberto: entradas embaixo das entradas, saídas embaixo das saídas. */
        novaPorta(direcao, pos) {
            if (!this.ed.caminho.length) return;
            const portas = this.ed.els.filter((e) => e.tipo === 'porta'), mesmas = portas.filter((p) => (p.props.direcao === 'saida') === (direcao === 'saida'));
            const nomes = new Set(portas.map((p) => String(p.props.nome)));
            const base = direcao === 'saida' ? 'OUT' : 'IN'; let k = 1, nome = base; while (nomes.has(nome)) nome = base + (++k);
            let p = pos;
            if (!p) {
                const xs = mesmas.map((q) => q.pos[0]), ys = portas.map((q) => q.pos[1]);
                const outros = this.ed.els.filter((e) => e.tipo !== 'porta');
                const x = xs.length ? xs[0] : direcao === 'saida' ? 416 : 96;
                const y = (ys.length ? Math.max(...ys) : 96) + 64;
                p = [Math.round(x / 16) * 16, Math.round(y / 16) * 16]; void outros;
            }
            this.antes();
            const el = this.novo('porta', { pos: p, rot: 0 }); el.props.nome = nome; el.props.direcao = direcao;
            this.ed.selecionarSo(el); this.selecionou(el); this.mudouTopologia();
            this.aviso(`Porta ${nome} criada (${direcao === 'saida' ? 'saída, à direita da caixa' : 'entrada, à esquerda da caixa'}). Ligue-a ao circuito e mude o nome nas propriedades.`);
        },

        excluir(id) {
            this.ed.els = this.ed.els.filter((e) => e.id !== id);
            this.osc = this.osc.filter((o) => o.el !== id);
            this.ed.sels.delete(id);
            if (this.ed.sel === id) { this.ed.sel = null; this.selecionou(null); }
            this.mudouTopologia();
        },
        /**
         * Guarda o estado para o Ctrl+Z. Em sistemas grandes (centenas de componentes, firmwares longos) o limite é por
         * tamanho (40 MB no total) além do número de passos (200); estados repetidos não são guardados.
         */
        /** Estado guardado pelo Ctrl+Z: componentes e as trilhas arrastadas da placa perfurada. */
        estadoDesfazer() { return this.perfTrilhas || this.perfLivres || this.perfLivre ? JSON.stringify({ e: this.ed.raiz, t: this.perfTrilhas, l: this.perfLivres, lv: !!this.perfLivre }) : JSON.stringify(this.ed.raiz); },
        antes(snapshot) {
            const s = snapshot || this.estadoDesfazer();
            if (this.desfazer.length && this.desfazer[this.desfazer.length - 1] === s) return;
            this.desfazer.push(s);
            this.tamDesfazer = (this.tamDesfazer || 0) + s.length;
            while (this.desfazer.length > 200 || (this.tamDesfazer > 40e6 && this.desfazer.length > 5)) this.tamDesfazer -= this.desfazer.shift().length;
            this.refazer = [];
        },
        voltar(lista, outra) {
            if (!lista.length) { this.aviso(lista === this.desfazer ? 'Nada para desfazer.' : 'Nada para refazer.'); return; }
            const atual = this.estadoDesfazer();
            let alvo = lista.pop();
            while (alvo === atual && lista.length) alvo = lista.pop(); // pula estados iguais ao atual
            if (lista === this.desfazer) this.tamDesfazer = Math.max(0, (this.tamDesfazer || 0) - alvo.length);
            outra.push(atual);
            const selAntes = [...this.ed.sels];
            const est = JSON.parse(alvo);
            if (Array.isArray(est)) { this.ed.raiz = est; this.perfTrilhas = null; this.perfLivres = null; this.perfLivre = false; } else { this.ed.raiz = est.e; this.perfTrilhas = est.t || null; this.perfLivres = est.l || null; this.perfLivre = !!est.lv; }
            // mantém a seleção dos que ainda existem (útil ao desfazer em sistemas grandes)
            this.ed.selecionarSo(null);
            selAntes.forEach((id) => { if (this.ed.el(id)) this.ed.sels.add(id); });
            this.ed.sel = this.ed.sels.size ? [...this.ed.sels].pop() : null;
            this.selecionou(this.ed.selecionado());
            this.mudouTopologia();
            this.atualizarDesfazer();
            if (window.PerfuradaUI && document.getElementById('dlg-perfurada') && document.getElementById('dlg-perfurada').open) window.PerfuradaUI.refazer();
        },
        atualizarDesfazer() {
            document.querySelectorAll('[data-acao="desfazer"], [data-pf="desfazer"]').forEach((b) => { b.disabled = !this.desfazer.length; b.title = `Desfazer (Ctrl+Z) · ${this.desfazer.length} passo(s)`; });
            document.querySelectorAll('[data-acao="refazer"], [data-pf="refazer"]').forEach((b) => { b.disabled = !this.refazer.length; b.title = `Refazer (Ctrl+Y) · ${this.refazer.length} passo(s)`; });
        },
        marcarZoomJanela(on) { document.querySelectorAll('[data-acao="zoom-janela"]').forEach((b) => b.classList.toggle('ativo', on)); this.ed.cv.style.cursor = on ? 'zoom-in' : ''; },
        /**
         * Gira 90° em torno do centro do componente (não em torno do pino/âncora), mantendo-o na grade.
         * Dois terminais: as pontas giram em volta do meio. Demais: o centro da caixa fica no lugar.
         */
        girarNoCentro(el) {
            const d = C.DEFS[el.tipo], G = C.GRADE, g = (v) => Math.round(v / G) * G;
            if (d.bipolo) {
                const [a, b] = el.p, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
                const r = ([x, y]) => [mx - (y - my), my + (x - mx)]; // 90° horário (y para baixo)
                // meio fora da grade (comprimento ímpar): arredonda a 1ª ponta e mantém o vetor (a peça não muda de tamanho)
                const ra = r(a), rb = r(b), na = [g(ra[0]), g(ra[1])];
                el.p = [na, [na[0] + (rb[0] - ra[0]), na[1] + (rb[1] - ra[1])]];
                return;
            }
            const [cx0, cy0] = this.centroGuardado(el);
            el.rot = ((el.rot || 0) + 1) % 4;
            this.recentrar(el, cx0, cy0);
        },
        /**
         * Centro "verdadeiro" do componente: o do giro/espelho anterior, se ele não foi mexido desde então (o arredondamento
         * para a grade não acumula: 4 giros voltam ao mesmo lugar); senão, o centro da caixa.
         */
        centroGuardado(el) {
            const m = this._centros && this._centros[el.id];
            if (m && m.pos[0] === el.pos[0] && m.pos[1] === el.pos[1] && m.rot === (el.rot || 0) && m.esp === !!el.esp) return m.c;
            const [x, y, w, h] = this.ed.caixa(el);
            return [x + w / 2, y + h / 2];
        },
        recentrar(el, cx, cy) {
            const G = C.GRADE, [x1, y1, w1, h1] = this.ed.caixa(el);
            el.pos = [el.pos[0] + Math.round((cx - (x1 + w1 / 2)) / G) * G, el.pos[1] + Math.round((cy - (y1 + h1 / 2)) / G) * G];
            (this._centros = this._centros || {})[el.id] = { c: [cx, cy], pos: el.pos.slice(), rot: el.rot || 0, esp: !!el.esp };
        },
        /**
         * Espelha em volta do centro: X troca esquerda/direita, Y troca cima/baixo. Dois terminais: as pontas refletem
         * em volta do meio. Demais: el.esp (espelho no desenho e nos pinos); o Y é o X mais meia volta.
         */
        espelhar(el, vertical) {
            const d = C.DEFS[el.tipo];
            if (d.bipolo) {
                const [a, b] = el.p, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
                el.p = el.p.map(([x, y]) => (vertical ? [x, 2 * my - y] : [2 * mx - x, y]));
                return;
            }
            const [cx0, cy0] = this.centroGuardado(el);
            el.esp = !el.esp;
            if (vertical) el.rot = ((el.rot || 0) + 2) % 4;
            if (!el.esp) delete el.esp;
            this.recentrar(el, cx0, cy0);
        },
        mudouTopologia() { this.versaoTopo = (this.versaoTopo || 0) + 1; this.opOverlay = null; this.reconstruir(); this.guardar(); this.atualizarDesfazer(); },
        mudouValor(el) { if (el) { const id = this.ed.prefixo + el.id; Object.keys(this.queimados).forEach((k) => { if (k === id || k.startsWith(id + '.')) delete this.queimados[k]; }); this.avisosQueima = []; } this.opOverlay = null; this.reconstruir(); this.guardar(); if (el && el.id === this.ed.sel) this.mostrarPropriedades(el); },

        /**
         * Passo automático: 1/50 do período do sinal mais rápido das fontes (1/100 na quadrada, por causa das bordas), entre
         * 1 ps e 100 µs. É o que permite simular de áudio a 100 MHz sem mexer no passo à mão.
         */
        passoSugerido() {
            let fmax = 0, borda = Infinity;
            this.plano().forEach((e) => {
                const p = e.props || {};
                if (p.forma === 'seno') fmax = Math.max(fmax, S.valor(p.freq) || 0);
                if (p.forma === 'quadrada') fmax = Math.max(fmax, 2 * (S.valor(p.freq) || 0));
                if (p.forma === 'pwl') { const ts = String(p.pontos || '').split(',').map((x) => S.valor(x.trim().split(/\s+/)[0])).filter((x) => isFinite(x)); for (let i = 1; i < ts.length; i++) if (ts[i] > ts[i - 1]) borda = Math.min(borda, ts[i] - ts[i - 1]); }
                if (e.tipo === 'mcu' || e.tipo === 'arduino') borda = Math.min(borda, 2e-6);
            });
            let dt = 10e-6;
            if (fmax > 0) dt = Math.min(dt, 1 / (fmax * 50));
            if (isFinite(borda)) dt = Math.min(dt, borda / 10);
            return Math.max(1e-12, Math.min(1e-4, dt));
        },
        ajustarPassoAuto() { if (this.dtAuto) this.dt = this.passoSugerido(); },
        mostrarPasso() { const dt = $('#passo'); if (dt) dt.value = (this.dtAuto ? 'auto ' : '') + S.formatar(this.dt, 's').replace(/ /g, ''); },
        reconstruir() {
            if (this.dtAuto) { const v = this.passoSugerido(); if (v !== this.dt) { this.dt = v; this.mostrarPasso(); } }
            const estados = this.motor ? this.motor.estados() : null;
            const t = this.motor ? this.motor.t : 0;
            this.erro = '';
            try {
                this.elsPlano = this.plano();
                this.net = Circ.construir(this.elsPlano.filter((e) => !this.queimados[e.id] || this.queimados[e.id].manter), this.lib);
                this.motor = new window.MotorSim.Motor(this.net, estados);
                this.motor.t = t;
                // microcontroladores: o firmware anda junto com o tempo simulado, depois de cada passo do motor
                this.gerente.sincronizar(this.elsPlano);
                this.prepararEsforcos();
                this.motor.aoPasso = (m) => { this.gerente.passo(m, this.net, m.dtUlt); this.medirEsforcos(m); };
                this.avisos = this.net.avisos;
            } catch (e) {
                this.motor = null; this.erro = e.message;
            }
            this.mostrarAvisos();
        },
        reiniciar() {
            this.motor = null;
            this.queimados = {}; this.avisosQueima = []; this.pendQueima = []; this.pendAviso = [];
            this.gerente.reiniciar();
            this.limparOsc();
            this.reconstruir();
        },

        /**
         * Esforços de cada componente durante a simulação (para a legenda da placa): maior tensão entre pinos,
         * maior corrente, potência de pico e média (energia / tempo). Zeram quando o circuito muda.
         */
        prepararEsforcos() {
            this.esforcos = {};
            this.esfLista = [];
            this.esfPassos = 0;
            if (!this.net) return;
            (this.elsPlano || this.ed.els).forEach((el) => {
                const d = C.DEFS[el.tipo], nos = this.net.pinos[el.id];
                if (!d || !nos || !nos.length || ['fio', 'terra', 'rotuloNo', 'texto', 'voltimetro', 'amperimetro', 'osciloscopio'].includes(el.tipo)) return;
                const soma = this.net.correnteDe && this.net.correnteDe[el.id], pn = this.net.primDe[el.id];
                const prims = soma ? soma.slice() : pn ? [pn] : [];
                const e = { vmax: 0, vrev: 0, imax: 0, i2: 0, iabs: 0, ppico: 0, energia: 0, t: 0, picos: 0, t1: 0, tn: 0, swing: 0, est: 0, ext: undefined, topo: 0, bipolo: !!d.bipolo };
                this.esforcos[el.id] = e;
                const pp = this.net.papeis && this.net.papeis[el.id];
                const pot = !d.bipolo && pp ? Object.values(pp).filter((nm) => { const q = this.motor && this.motor.prim(nm); return q && q.tipo === 'R'; }) : null;
                const lim = window.Danos && this.queimar !== false && !this.queimados[el.id] ? window.Danos.limites(el, this.lib) : null;
                const internos = lim && (lim.saidas || lim.pkg) ? this.net.prims.filter((q) => q.dono === el.id).map((q) => this.motor.prim(q.nome) || q) : null;
                this.esfLista.push({ e, el, lim, internos, nos, prims, inv: !!d.tensaoInvertida, pot: pot && pot.length ? pot : null, tr: /^(npn|pnp|nmos|pmos|njfet|pjfet)$/.test(el.tipo) });
            });
        },
        medirEsforcos(m) {
            const dt = m.dtUlt || 0;
            if (!this.esfLista || !(dt > 0)) return;
            // os primeiros passos depois de montar o circuito ainda estão acomodando (diodos partindo do zero): não contam
            if ((this.esfPassos = (this.esfPassos || 0) + 1) <= 20) return;
            for (const x of this.esfLista) {
                const e = x.e;
                let lo = Infinity, hi = -Infinity;
                if (x.nos.length === 1) { lo = 0; hi = m.v(x.nos[0]); if (hi < lo) [lo, hi] = [hi, lo]; } // trilho: em relação ao terra
                for (const n of x.nos) { const v = m.v(n); if (v < lo) lo = v; if (v > hi) hi = v; }
                if (hi - lo > e.vmax) e.vmax = hi - lo;
                e.t += dt;
                // tensão "principal": entre os 2 primeiros pinos (C–E / D–S nos transistores); frequência pelos ciclos em volta da média
                const v = x.nos.length === 1 ? m.v(x.nos[0]) : x.tr ? m.v(x.nos[0]) - m.v(x.nos[2]) : m.v(x.nos[0]) - m.v(x.nos[1]);
                if (-v > e.vrev) e.vrev = -v;
                // frequência: picos (máximos locais) com histerese de 30 % da última oscilação; f = (picos − 1) / (t_último − t_primeiro)
                const h = Math.max(2e-4, 0.3 * e.swing);
                if (e.est >= 0) {
                    if (v > e.ext || e.est === 0 && e.picos === 0 && e.ext === undefined) { e.ext = v; e.est = 1; }
                    else if (e.ext - v > h) { e.picos++; if (e.picos === 1) e.t1 = e.t; else e.tn = e.t; e.topo = e.ext; e.ext = v; e.est = -1; }
                } else if (v < e.ext) e.ext = v;
                else if (v - e.ext > h) { e.swing = e.topo - e.ext; e.ext = v; e.est = 1; }
                if (!x.prims.length || !(e.bipolo || x.nos.length === 1 || x.tr)) { if (x.pot) this.potenciaPot(m, x, dt); if (x.lim) this.verDano(x, m, dt, v, 0, x.pot ? e.ppAtual || 0 : 0); continue; }
                let i = 0;
                for (const nm of x.prims) { const q = m.prim(nm); if (q) i += q.i || 0; }
                const p = x.tr ? Math.abs(v * i) : (x.inv ? -v : v) * i;
                if (Math.abs(i) > e.imax) e.imax = Math.abs(i);
                if (Math.abs(p) > e.ppico) e.ppico = Math.abs(p);
                e.energia += Math.abs(p) * dt; e.i2 += i * i * dt; e.iabs += Math.abs(i) * dt;
                if (x.lim) this.verDano(x, m, dt, v, i, p);
            }
        },
        // ------------------------------------------------------------ componentes que queimam (js/danos.js)
        verDano(x, m, dt, v, i, p) {
            const r = window.Danos.passo(x, m, dt, v, i, p);
            if (!r) return;
            if (r.queima) { x.lim = null; (this.pendQueima = this.pendQueima || []).push({ id: x.el.id, motivo: r.queima }); }
            else if (r.aviso) (this.pendAviso = this.pendAviso || []).push(`${this.nomeQueimado(x.el.id)}: ${r.aviso}`);
        },
        /** "R1" ou "SC1 (Acionamento de relé) → Q1" para os avisos. */
        nomeQueimado(id) {
            const partes = String(id).split('.');
            if (partes.length === 1) return id;
            const caixa = (this.ed.raiz || []).find((e) => e.id === partes[0]);
            return `${partes[0]}${caixa ? ` (${caixa.props.nome})` : ''} → ${partes.slice(1).join(' → ')}`;
        },
        /** Depois dos passos do quadro: registra o que queimou, avisa e tira do circuito (fica aberto). */
        tratarQueimas() {
            // microcontrolador queimado pela alimentação (mcu.js): explode também, mas continua no circuito (pinos em aberto lá dentro)
            (this.elsPlano || []).forEach((el) => {
                if (this.queimados[el.id] || !C.DEFS[el.tipo] || !C.DEFS[el.tipo].criarExecucao) return;
                const st = this.gerente.estado(el.id);
                if (st && st.alim && st.alim.queimou) (this.pendQueima = this.pendQueima || []).push({ id: el.id, motivo: st.alim.queimou, manter: true });
            });
            if (this.pendAviso && this.pendAviso.length) { this.aviso('Atenção — ' + this.pendAviso.join(' · ')); this.pendAviso = []; }
            if (!this.pendQueima || !this.pendQueima.length) return;
            const lista = this.pendQueima; this.pendQueima = [];
            const agora = performance.now();
            lista.forEach((q) => {
                if (this.queimados[q.id]) return;
                this.queimados[q.id] = { motivo: q.motivo, t: agora, manter: !!q.manter };
                const dentro = q.id.includes('.');
                this.avisosQueima.push(`${this.nomeQueimado(q.id)} ${dentro ? 'queimou (o subcircuito explodiu)' : 'queimou'}: ${q.motivo}.${q.manter ? '' : ' Ficou aberto.'}`);
            });
            this.aviso('Explodiu! ' + this.avisosQueima[this.avisosQueima.length - 1] + ' Reinicie a simulação ou mude um valor do componente para trocá-lo.');
            if (lista.some((q) => !q.manter)) this.reconstruir();
            this.mostrarAvisos();
            const sel = this.ed.selecionado(); if (sel) this.mostrarPropriedades(sel);
        },
        /** Potenciômetro: soma da potência nas duas metades (prims R do papel). */
        potenciaPot(m, x, dt) {
            let p = 0, i = 0;
            x.pot.forEach((nm) => { const q = m.prim(nm); if (q && q.nos) { const v = m.v(q.nos[0]) - m.v(q.nos[1]); p += Math.abs(v * (q.i || 0)); i = Math.max(i, Math.abs(q.i || 0)); } });
            const e = x.e;
            e.ppAtual = p;
            if (p > e.ppico) e.ppico = p;
            if (i > e.imax) e.imax = i;
            e.energia += p * dt; e.i2 += i * i * dt; e.iabs += i * dt;
        },
        /** Tensões nos pinos e corrente do elemento, para desenhar. */
        info(el, idPlano) {
            const vazio = { v: [0, 0, 0, 0, 0, 0, 0, 0], i: 0, cor: (v) => this.cor(v) };
            if (!this.motor || !this.net) return vazio;
            const id = idPlano || this.ed.prefixo + el.id; // dentro de subcircuito: id no circuito achatado
            const nos = this.net.pinos[id] || [];
            const v = nos.map((n) => this.motor.v(n));
            let i = 0;
            const nome = this.net.primDe[id];
            const p = nome && this.motor.prim(nome);
            const soma = this.net.correnteDe && this.net.correnteDe[id];
            if (soma) soma.forEach((nm) => { const q = this.motor.prim(nm); if (q) i += q.i; }); // série + paralelos = corrente no terminal
            else if (p) i = p.i;
            else if (C.DEFS[el.tipo] && C.DEFS[el.tipo].correnteSub) { const [nm, sinal] = C.DEFS[el.tipo].correnteSub, q = this.motor.prim(`X${id}.${nm}`); if (q) i = sinal * q.i; } // ex.: motor CC (fonte de 0 V em série)
            const pp = this.net.papeis && this.net.papeis[id];
            const prims = {};
            if (pp) Object.entries(pp).forEach(([k, nm]) => { prims[k] = this.motor.prim(nm); });
            return { v, i, cor: vazio.cor, prim: p, prims, sub: (nm) => this.motor.prim(`X${id}.${nm}`), mcu: C.DEFS[el.tipo].criarExecucao ? this.gerente.estado(id) : null };
        },
        /**
         * Tensão de um bipolo como no Falstad: v(p0) − v(p1), de modo que V·I > 0 = potência consumida.
         * Fontes e voltímetro: v(p1) − v(p0) (o + fica em p1), e V·I > 0 = potência fornecida.
         */
        /**
         * Tensão mostrada para o elemento. Fio: a tensão do nó em relação ao GND (a queda no próprio fio é ~0 V e não
         * diz nada); nos outros bipolos, a tensão entre as pontas.
         */
        tensaoEl(el, inf) {
            if (el.tipo === 'fio') return inf.v[0];
            const v = inf.v[0] - inf.v[1];
            return C.DEFS[el.tipo].tensaoInvertida ? -v : v;
        },
        /** Potência dissipada no bipolo (no fio, a da queda entre as pontas, não a tensão ao GND). */
        potEl(el, inf) { return Math.abs((inf.v[0] - inf.v[1]) * inf.i); },
        cor(v) {
            const f = Math.max(-1, Math.min(1, v / (this.escalaV || 5)));
            const cinza = [122, 138, 136];
            const alvo = f >= 0 ? [22, 160, 70] : [205, 40, 40];
            const a = Math.abs(f);
            const c = cinza.map((x, k) => Math.round(x + (alvo[k] - x) * a));
            return `rgb(${c[0]},${c[1]},${c[2]})`;
        },

        // ------------------------------------------------------------ laço da simulação
        passoQuadro(dtReal) {
            if (!this.rodando || !this.motor || this.erro) { this.mostrarTempo(); return; }
            const inicio = performance.now();
            let passos;
            if (this.velocidade === 'max') passos = 1e9;
            else { this.acumulado = (this.acumulado || 0) + dtReal * parseFloat(this.velocidade) / this.dt; passos = Math.floor(this.acumulado); this.acumulado -= passos; }
            let feitos = 0;
            try {
                for (; feitos < passos; feitos++) {
                    this.motor.passo(this.dt);
                    this.amostrarOsc();
                    // a conta do tempo acompanha o custo do passo: circuito pesado (ou celular) confere a cada passo, leve a cada 16
                    if ((feitos & (this.passoLeve ? 15 : 0)) === 0 && performance.now() - inicio > 11) { feitos++; break; }
                }
            } catch (e) {
                this.erro = e.message; this.rodando = false; this.atualizarBotaoRodar(); this.mostrarAvisos();
            }
            if (feitos) this.passoLeve = (performance.now() - inicio) / feitos < 0.1;
            if (feitos < passos && this.velocidade !== 'max') this.acumulado = 0; // não acumula atraso
            this.tratarQueimas();
            this.tSimJanela += feitos * this.dt; this.tReal += dtReal;
            if (this.tReal > 0.5) { this.razao = this.tSimJanela / this.tReal; this.tReal = 0; this.tSimJanela = 0; }
            // escala de cores segue a maior tensão do circuito (suavizada)
            let max = 1;
            for (let k = 1; k < this.net.nNos; k++) max = Math.max(max, Math.abs(this.motor.v(k)));
            this.escalaV += (max - this.escalaV) * 0.05;
            this.mostrarTempo();
        },
        mostrarTempo() {
            const t = this.motor ? this.motor.t : 0;
            $('#tempo-sim').textContent = S.formatar(t, 's');
            $('#razao').textContent = this.rodando && this.razao ? '×' + (this.razao >= 0.01 ? this.razao.toFixed(this.razao >= 1 ? 2 : 3) : this.razao.toExponential(1)).replace('.', ',') : '—';
        },

        // ------------------------------------------------------------ osciloscópio
        // Grade de 10 × 8 divisões. Cada traço tem grandeza (V, I, P), escala por divisão (auto ou fixa) e posição.
        // Todos os traços guardam as amostras juntos (mesmo índice = mesmo instante), alinhados pela direita.
        adicionarOsc(el, g, conf) {
            if (!conf) this.jogo('osc');
            const id = conf && conf.idPlano ? conf.idPlano : this.ed.prefixo + el.id; // dentro de subcircuito: "SC1.R2"
            if (this.osc.some((o) => o.el === id && o.g === g)) return;
            if (this.osc.length >= 4) this.osc.shift();
            const usadas = this.osc.map((o) => o.cor);
            const len = this.osc.length ? this.osc[0].dados.length : 0;
            this.osc.push(Object.assign({ el: id, g, cor: CORES_OSC.find((c) => !usadas.includes(c)) || CORES_OSC[0], escala: 'auto', pos: 0 }, conf || {}, { idPlano: undefined, dados: new Array(len).fill(NaN) }));
            this.listarOsc();
        },
        valorOsc(o) {
            const el = (this.elsPlano || this.ed.raiz).find((e) => e.id === o.el);
            if (!el) return NaN;
            const inf = this.info(el, o.el);
            const v = C.DEFS[el.tipo].bipolo ? this.tensaoEl(el, inf) : inf.v[0];
            if (o.g === 'I') return inf.i;
            if (o.g === 'P') return C.DEFS[el.tipo].bipolo ? this.potEl(el, inf) : Math.abs(v * inf.i);
            return v;
        },
        /** Passos por amostra: com tempo/div fixo, sai da largura da tela (1 amostra por pixel). */
        passosPorAmostra() {
            if (this.oscTdiv === 'auto' || !this.oscTdiv) return this.oscN || 5;
            const w = Math.max(100, Math.floor(($('#osc').parentElement.clientWidth) || 600));
            return Math.max(1, Math.floor(parseFloat(this.oscTdiv) * 10 / (w * this.dt)));
        },
        /** Amostras na tela: com tempo/div fixo, as que cabem em exatamente 10 divisões. */
        amostrasNaTela(w) {
            if (this.oscTdiv === 'auto' || !this.oscTdiv) return Math.max(2, Math.floor(w));
            return Math.max(2, Math.round(parseFloat(this.oscTdiv) * 10 / (this._ppa * this.dt)));
        },
        amostrarOsc() {
            if (!this.osc.length || this.oscCongelado) return;
            if (++this.oscCont < this._ppa) return;
            this.oscCont = 0;
            this.osc.forEach((o) => { o.dados.push(this.valorOsc(o)); if (o.dados.length > 20000) o.dados.splice(0, o.dados.length - 20000); });
        },
        limparOsc() { this.osc.forEach((o) => { o.dados = []; }); this.oscCont = 0; },
        unidade: (g) => (g === 'I' ? 'A' : g === 'P' ? 'W' : 'V'),
        listarOsc() {
            const box = $('#osc-traços');
            if (!this.osc.length) { box.innerHTML = '<p class="muted">Selecione um componente e clique em “No osciloscópio” (V, I ou P).</p>'; return; }
            const escalas = (u) => ['auto', ...[1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]]
                .map((v) => `<option value="${v}">${v === 'auto' ? 'automática' : S.formatar(v, u) + '/div'}</option>`).join('');
            box.innerHTML = `<table class="osc-tabela"><thead><tr><th></th><th>Componente</th><th>Grandeza</th><th>Escala</th><th>Posição (div)</th><th>Medidas na tela</th><th></th></tr></thead><tbody>
                ${this.osc.map((o, i) => `<tr data-traco="${i}">
                    <td><span class="osc-cor" style="background:${o.cor}"></span></td>
                    <td><b>${esc(o.el)}</b></td>
                    <td><select data-osc="g"><option value="V" ${o.g === 'V' ? 'selected' : ''}>Tensão</option><option value="I" ${o.g === 'I' ? 'selected' : ''}>Corrente</option><option value="P" ${o.g === 'P' ? 'selected' : ''}>Potência</option></select></td>
                    <td><select data-osc="escala">${escalas(this.unidade(o.g))}</select></td>
                    <td><input type="number" data-osc="pos" value="${o.pos}" step="0.5" min="-4" max="4"></td>
                    <td class="osc-medidas" data-medidas="${i}">—</td>
                    <td><button type="button" class="link-botao" data-tirar-osc="${i}" title="Tirar do osciloscópio">✕</button></td></tr>`).join('')}
                </tbody></table>`;
            box.querySelectorAll('tr[data-traco]').forEach((tr) => {
                const o = this.osc[+tr.dataset.traco];
                tr.querySelector('[data-osc="escala"]').value = String(o.escala);
                tr.querySelectorAll('[data-osc]').forEach((inp) => inp.addEventListener('change', () => {
                    const k = inp.dataset.osc;
                    if (k === 'g') { o.g = inp.value; o.dados = o.dados.map(() => NaN); o.escala = 'auto'; this.listarOsc(); }
                    else if (k === 'escala') o.escala = inp.value === 'auto' ? 'auto' : parseFloat(inp.value);
                    else o.pos = Math.max(-4, Math.min(4, parseFloat(inp.value) || 0));
                    this.guardar();
                }));
            });
        },
        /** Índice inicial da janela: com disparo, a última borda que ainda deixa a tela cheia. */
        inicioJanela(d, n) {
            let ini = Math.max(0, d.length - n);
            if (this.oscTrig === 'livre' || !this.osc.length) return ini;
            const fin = d.filter(isFinite);
            if (fin.length < 4) return ini;
            const nivel = this.oscNivel === '' || this.oscNivel === undefined || isNaN(S.valor(this.oscNivel))
                ? (Math.max(...fin) + Math.min(...fin)) / 2 : S.valor(this.oscNivel);
            const sobe = this.oscTrig === 'subida';
            for (let i = d.length - n; i > Math.max(1, d.length - 3 * n); i--) {
                if (sobe ? (d[i - 1] < nivel && d[i] >= nivel) : (d[i - 1] > nivel && d[i] <= nivel)) return i;
            }
            return ini;
        },
        medidas(d) {
            const f = d.filter(isFinite);
            if (!f.length) return null;
            const max = Math.max(...f), min = Math.min(...f);
            const media = f.reduce((a, b) => a + b, 0) / f.length;
            const rms = Math.sqrt(f.reduce((a, b) => a + b * b, 0) / f.length);
            // frequência: cruzamentos da média subindo (com histerese de 10 % do pico a pico)
            const h = (max - min) * 0.1, idx = [];
            let baixo = false;
            f.forEach((x, i) => { if (x < media - h) baixo = true; else if (baixo && x > media + h) { idx.push(i); baixo = false; } });
            const amostraT = this._ppa * this.dt;
            const freq = idx.length >= 2 && max - min > 1e-12 ? (idx.length - 1) / ((idx[idx.length - 1] - idx[0]) * amostraT) : NaN;
            return { max, min, pp: max - min, media, rms, freq };
        },
        escalaAuto(lim) {
            // menor 1-2-5 que põe o pico dentro de ±4 divisões
            const alvo = Math.max(lim, 1e-12) / 4;
            const p = Math.pow(10, Math.floor(Math.log10(alvo)));
            for (const m of [1, 2, 5, 10]) if (m * p >= alvo) return m * p;
            return 10 * p;
        },
        desenharOsc() {
            const cv = $('#osc'), wrap = cv.parentElement;
            const dpr = window.devicePixelRatio || 1, w = wrap.clientWidth, h = wrap.clientHeight;
            if (!w || !h) return;
            if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); } // tamanho na tela só pelo CSS
            this._ppa = this.passosPorAmostra();
            const g = cv.getContext('2d');
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.fillStyle = '#0d2b2c'; g.fillRect(0, 0, w, h);
            const DX = 10, DY = 8;
            g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1;
            for (let i = 1; i < DX; i++) { g.beginPath(); g.moveTo(i * w / DX, 0); g.lineTo(i * w / DX, h); g.stroke(); }
            for (let i = 1; i < DY; i++) { g.beginPath(); g.moveTo(0, i * h / DY); g.lineTo(w, i * h / DY); g.stroke(); }
            g.strokeStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
            const n = this.amostrasNaTela(w);
            const ref = this.osc[0] ? this.osc[0].dados : [];
            const ini = this.inicioJanela(ref, n);
            g.font = '11px Segoe UI, Roboto, Arial'; g.textBaseline = 'top';
            this.osc.forEach((o, k) => {
                const d = o.dados.slice(ini, ini + n);
                const fin = d.filter(isFinite);
                if (!fin.length) return;
                const lim = Math.max(...fin.map(Math.abs));
                const div = o.escala === 'auto' ? this.escalaAuto(lim) : o.escala;
                const y = (x) => h / 2 - (x / div + o.pos) * (h / DY);
                g.strokeStyle = o.cor; g.lineWidth = 1.6; g.beginPath();
                let caneta = false;
                d.forEach((x, i) => { if (!isFinite(x)) { caneta = false; return; } const px = i * w / n, py = y(x); caneta ? g.lineTo(px, py) : g.moveTo(px, py); caneta = true; });
                g.stroke();
                // marcador do zero do traço
                g.fillStyle = o.cor; g.beginPath(); g.moveTo(0, y(0) - 4); g.lineTo(6, y(0)); g.lineTo(0, y(0) + 4); g.fill();
                const u = this.unidade(o.g);
                g.fillText(`${o.el} ${o.g}: ${S.formatar(d[d.length - 1], u)}   ${S.formatar(div, u)}/div${o.escala === 'auto' ? ' (auto)' : ''}`, 10, 4 + k * 14);
                const m = this.medidas(d), cel = document.querySelector(`[data-medidas="${k}"]`);
                if (cel && m && (this._medT || 0) < performance.now() - 300) {
                    cel.textContent = `pp ${S.formatar(m.pp, u)} · méd ${S.formatar(m.media, u)} · RMS ${S.formatar(m.rms, u)}${isFinite(m.freq) ? ' · ' + S.formatar(m.freq, 'Hz') : ''}`;
                }
            });
            if ((this._medT || 0) < performance.now() - 300) this._medT = performance.now();
            g.fillStyle = 'rgba(255,255,255,.6)'; g.textBaseline = 'bottom'; g.textAlign = 'right';
            const tdiv = n * this._ppa * this.dt / DX;
            g.fillText(`${S.formatar(tdiv, 's')}/div${this.oscTdiv === 'auto' ? ' (auto)' : ''}${this.oscTrig !== 'livre' ? ' · disparo ' + this.oscTrig : ''}${this.oscCongelado ? ' · CONGELADO' : ''}`, w - 6, h - 4);
            g.textAlign = 'left';
        },

        // ------------------------------------------------------------ painéis
        montarMenu() {
            const nav = $('#sidebar-nav');
            const html = [`<span class="sidebar-grupo">Modo</span>
                <button type="button" class="sidebar-link ferramenta" data-ferramenta="selecionar-area" title="Arrastar no fundo faz um retângulo de seleção; tocar num componente põe/tira da seleção (a tela anda com dois dedos)"><span class="sidebar-num">⬚</span>Selecionar vários <kbd>Shift</kbd></button>
                <button type="button" class="sidebar-link ferramenta" data-ferramenta="selecionar"><span class="sidebar-num">↖</span>Selecionar e mover <kbd>Esc</kbd></button>`];
            C.GRUPOS.forEach((gr) => {
                const itens = Object.entries(C.DEFS).filter(([, d]) => d.grupo === gr.id);
                if (!itens.length) return;
                html.push(`<span class="sidebar-grupo">${esc(gr.nome)}</span>`);
                if (gr.id === 'ferramentas') html.push(`<button type="button" class="sidebar-link" data-menu-sub="1" title="Subcircuitos prontos e os seus, CIs e relés (no computador também pelo botão direito; no celular, toque longo no esquema)"><span class="sidebar-num">⊞</span>Subcircuitos, CIs e relés…</button>`);
                itens.forEach(([k, d]) => html.push(`<button type="button" class="sidebar-link ferramenta" data-ferramenta="${k}">
                    <span class="sidebar-num">${esc(d.icone || (d.curto || d.nome)[0])}</span>${esc(d.curto || d.nome)}${d.tecla ? ` <kbd>${d.tecla}</kbd>` : ''}</button>`));
            });
            nav.innerHTML = html.join('');
            nav.addEventListener('click', (ev) => {
                if (ev.target.closest('[data-menu-sub]')) { // abre o menu de subcircuitos no meio da tela
                    document.body.classList.remove('sidebar-aberta');
                    const r = this.ed.cv.getBoundingClientRect(), e2 = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 3 };
                    setTimeout(() => this.menuSub(e2, this.ed.grade(this.ed.mundo(e2))), 50);
                    return;
                }
                const b = ev.target.closest('[data-ferramenta]');
                if (b) { this.escolherFerramenta(b.dataset.ferramenta); document.body.classList.remove('sidebar-aberta'); }
            });
            this.escolherFerramenta('selecionar');
            const sel = $('#exemplos');
            const opc = (e) => `<option value="${e.id}">${esc(e.nome)}</option>`, grupos = [...new Set(Ex.EXEMPLOS.filter((e) => e.grupo).map((e) => e.grupo))];
            sel.innerHTML = '<option value="">Abrir exemplo…</option>' + Ex.EXEMPLOS.filter((e) => !e.grupo).map(opc).join('')
                + grupos.map((g) => `<optgroup label="${esc(g)}">${Ex.EXEMPLOS.filter((e) => e.grupo === g).map(opc).join('')}</optgroup>`).join('');
            sel.addEventListener('change', () => { if (sel.value) { this.abrirExemplo(sel.value); this.jogo('exemplo'); sel.value = ''; document.body.classList.remove('sidebar-aberta'); } });
        },
        escolherFerramenta(f) {
            const area = f === 'selecionar-area';
            if (area) f = 'selecionar';
            this.ed.ferramenta = f; this.ed.modoArea = area;
            document.querySelectorAll('.ferramenta').forEach((b) => b.classList.toggle('ativa', b.dataset.ferramenta === (area ? 'selecionar-area' : f)));
            document.querySelectorAll('[data-acao="modo-area"]').forEach((b) => b.classList.toggle('ativo', area));
            $('#modo').textContent = area ? 'Selecionar vários: arraste no fundo para fazer um retângulo; toque/clique num componente para pôr ou tirar; arraste um selecionado para mover o grupo. A tela anda com dois dedos (ou a roda do mouse).'
                : f === 'selecionar' ? 'Selecionar: arraste componentes, pontas e o fundo; clique na chave para abrir/fechar.'
                : `${C.DEFS[f].nome}: ${C.DEFS[f].bipolo ? 'arraste na grade de uma ponta à outra.' : 'clique onde quer pôr.'} Esc volta a selecionar.`;
        },

        montarControles() {
            const chq = $('#queimar');
            if (chq) { try { this.queimar = localStorage.getItem('simfs-queimar') !== '0'; } catch (e) { this.queimar = true; } chq.checked = this.queimar; chq.addEventListener('change', () => { this.queimar = chq.checked; try { localStorage.setItem('simfs-queimar', chq.checked ? '1' : '0'); } catch (e) { /* sem armazenamento */ } this.reiniciar(); }); }
            const crz = $('#roda-zoom');
            if (crz) { try { this.rodaZoom = localStorage.getItem('simfs-roda-zoom') === '1'; } catch (e) { this.rodaZoom = false; } crz.checked = this.rodaZoom; crz.addEventListener('change', () => { this.rodaZoom = crz.checked; try { localStorage.setItem('simfs-roda-zoom', crz.checked ? '1' : '0'); } catch (e) { /* sem armazenamento */ } }); }
            $('#sub-caminho').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.nivel !== undefined) this.sairSub(+b.dataset.nivel); else if (b.dataset.sub) this.acaoSub(b.dataset.sub); });
            const vel = $('#velocidade');
            vel.innerHTML = VELOCIDADES.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
            vel.value = this.velocidade;
            vel.addEventListener('change', () => { this.velocidade = vel.value; this.acumulado = 0; this.guardar(); if (vel.value !== 'max' && parseFloat(vel.value) <= 1e-6) this.jogo('altafreq'); });
            const dt = $('#passo');
            dt.addEventListener('change', () => {
                if (/^a/i.test(dt.value.trim())) { this.dtAuto = true; this.ajustarPassoAuto(); this.guardar(); this.mostrarPasso(); return; }
                const v = S.valor(dt.value);
                if (v > 0 && v < 1) { this.dt = v; this.dtAuto = false; this.guardar(); } else this.aviso('Passo de tempo inválido (ex.: 10u, 1m, 0.1n ou auto).');
                this.mostrarPasso();
            });
            const cor = $('#vel-corrente');
            cor.addEventListener('input', () => { this.fatorCorrente = Math.pow(10, parseFloat(cor.value)); });
            $('#mostrar-corrente').addEventListener('change', (ev) => { this.mostrarCorrente = ev.target.checked; });
            const td = $('#osc-tdiv');
            td.innerHTML = '<option value="auto">automático</option>' + [1e-9, 2e-9, 5e-9, 1e-8, 2e-8, 5e-8, 1e-7, 2e-7, 5e-7, 1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5]
                .map((v) => `<option value="${v}">${S.formatar(v, 's')}/div</option>`).join('');
            td.addEventListener('change', () => { this.oscTdiv = td.value; this.limparOsc(); this.guardar(); });
            $('#osc-trig').addEventListener('change', (ev) => { this.oscTrig = ev.target.value; this.guardar(); });
            $('#osc-nivel').addEventListener('change', (ev) => { this.oscNivel = ev.target.value.trim(); this.guardar(); });
            document.addEventListener('click', (ev) => {
                const a = ev.target.closest('[data-acao]');
                if (a) this.acao(a.dataset.acao, a);
                const t = ev.target.closest('[data-tirar-osc]');
                if (t) { this.osc.splice(+t.dataset.tirarOsc, 1); this.listarOsc(); }
            });
            $('#abrir-json').addEventListener('change', (ev) => this.abrirArquivoCircuito(ev.target));
            $('#fal-arquivo').addEventListener('change', (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) f.text().then((t) => { $('#fal-texto').value = t; this.importarFalstad(t); }); });
            $('#abrir-hex').addEventListener('change', (ev) => {
                const f = ev.target.files[0], el = this.ed.selecionado(); ev.target.value = '';
                if (!f || !el) return;
                f.text().then((t) => { this.antes(); el.props.hex = t; el.props.nomeHex = f.name; this.mudouValor(el); const st = this.gerente.estado(this.ed.prefixo + el.id); this.aviso(st && st.erro ? 'Erro no .hex: ' + st.erro : `${f.name} carregado no ${el.id}.`); });
            });
            $('#fw-arquivo').addEventListener('change', (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) f.text().then((t) => { $('#fw-codigo').value = t; $('#fw-msg').textContent = `${f.name} aberto: clique em Carregar.`; }); });
            if (window.RealceC) window.RealceC.ligar($('#fw-codigo'));
            $('#fw-codigo').addEventListener('keydown', (ev) => {
                if (ev.key === 'Tab') { ev.preventDefault(); const t = ev.target, i = t.selectionStart; t.value = t.value.slice(0, i) + '  ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = i + 2; }
                if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); this.carregarFirmware(); }
            });
            this.listarOsc();
        },
        atualizarBotaoRodar() {
            const b = $('[data-acao="rodar"]');
            b.textContent = this.rodando ? '⏸ Pausar' : '▶ Executar';
            b.classList.toggle('btn-primary', !this.rodando);
        },
        acao(a, alvo) {
            const sel = this.ed.selecionado();
            switch (a) {
                case 'rodar': this.rodando = !this.rodando; if (this.rodando) this.jogo('rodar'); if (this.rodando && this.erro) this.reconstruir(); this.atualizarBotaoRodar(); break;
                case 'passo': if (this.motor && !this.erro) { try { this.motor.passo(this.dt); this.amostrarOsc(); } catch (e) { this.erro = e.message; this.mostrarAvisos(); } } break;
                case 'reiniciar': this.reiniciar(); break;
                case 'trocar-queimado': { const el = this.ed.selecionado(); if (el) this.mudouValor(el); break; }
                case 'zoom-mais': this.ed.zoom(1.25); break;
                case 'modo-area': this.escolherFerramenta(this.ed.modoArea ? 'selecionar' : 'selecionar-area'); break;
                case 'zoom-janela': this.ed.zoomJanela = !this.ed.zoomJanela; this.marcarZoomJanela(this.ed.zoomJanela); if (this.ed.zoomJanela) this.aviso('Arraste um retângulo no circuito: ele vira a vista (Esc cancela).'); break;
                case 'zoom-100': { const r = this.ed.vista, cx = this.ed.w / 2, cy = this.ed.h / 2; r.ox = cx - (cx - r.ox) / r.z; r.oy = cy - (cy - r.oy) / r.z; r.z = 1; break; }
                case 'zoom-menos': this.ed.zoom(0.8); break;
                case 'centralizar': this.enquadrar(); break;
                case 'firmware-abrir-ino': $('#fw-arquivo').click(); break;
                case 'pasta-projeto':
                    // pasta já escolhida mas sem permissão (depois de reabrir o navegador): só pede a permissão de novo
                    if (this.pastaProjeto && this.pastaProjeto.queryPermission) this.pastaProjeto.queryPermission({ mode: 'readwrite' }).then((p) => (p === 'granted' ? this.escolherPastaProjeto() : this.salvarNaPasta(true).then(() => this.marcarPastaProjeto())));
                    else this.escolherPastaProjeto();
                    break;
                case 'editar-ino': { const el = this.ed.selecionado(); if (el) this.abrirFirmware(el, true); break; }
                case 'serial-enviar': {
                    const el = this.ed.selecionado(), inp = $('#serial-txt');
                    if (el && inp && inp.value !== '') { if (!this.gerente.enviar(el.id, inp.value + '\n')) this.aviso('O firmware não está rodando.'); else this.jogo('serial'); inp.value = ''; }
                    break;
                }
                case 'pm-aplicar': this.aplicarParametros(false); break;
                case 'pm-limpar': this.aplicarParametros(true); break;
                case 'pm-novo': this.aplicarParametros(false, true); break;
                case 'prop-fechar': $('#dlg-prop').close(); break;
                case 'perfurada': if (window.PerfuradaUI) window.PerfuradaUI.abrir(); break;
                case 'importar-falstad': $('#fal-msg').textContent = ''; $('#dlg-falstad').showModal(); document.body.classList.remove('sidebar-aberta'); break;
                case 'falstad-fechar': $('#dlg-falstad').close(); break;
                case 'falstad-arquivo': $('#fal-arquivo').click(); break;
                case 'falstad-importar': this.importarFalstad($('#fal-texto').value); break;
                case 'analises': if (window.AnalisesUI) window.AnalisesUI.abrir(); break;
                case 'editar-firmware': if (sel) this.abrirFirmware(sel); break;
                case 'copiar': this.copiar(); this.mostrarPropriedades(this.ed.selecionado()); break;
                case 'colar': this.colar(); break;
                case 'agrupar': { const sl = this.ed.selecionados().filter((e) => e.tipo !== 'porta'); if (sl.length) this.acaoSub('agrupar', null, null, sl); break; }
                case 'por-dentro': { const sv = document.querySelector('[data-por-dentro]'), alvo = sv && this.ed.el(sv.value); if (alvo) this.porDentro(this.ed.selecionados(), alvo); break; }
                case 'sub-entrar': if (sel && sel.tipo === 'subcircuito') this.entrarSub(sel); break;
                case 'sub-salvar-sel': if (sel && sel.tipo === 'subcircuito') this.salvarMeuSub(sel); break;
                case 'sub-voltar': this.sairSub(this.ed.caminho.length - 1); break;
                case 'sub-salvar': { const el = this.ed.subAberto(); if (el) this.salvarMeuSub(el); break; }
                case 'sub-porta-entrada': this.novaPorta('entrada'); break;
                case 'sub-porta-saida': this.novaPorta('saida'); break;
                case 'projeto-solenoide': if (sel && window.Solenoide) window.Solenoide.abrirProjeto(sel, this); break;
                case 'firmware-carregar': this.carregarFirmware(); break;
                case 'firmware-fechar': $('#dlg-firmware').close(); break;
                case 'carregar-hex': $('#abrir-hex').click(); break;
                case 'hex-exemplo': if (sel) { this.antes(); sel.props.hex = window.MCU.HEX_PISCA; sel.props.nomeHex = 'pisca-d13.hex (exemplo)'; this.mudouValor(sel); } break;
                case 'area-grande': document.body.classList.toggle('area-grande'); setTimeout(() => this.enquadrar(), 50); break;
                case 'tela-cheia': {
                    const c = $('.sim-tela-card');
                    if (document.fullscreenElement) document.exitFullscreen(); else if (c.requestFullscreen) c.requestFullscreen().then(() => setTimeout(() => this.enquadrar(), 100)).catch(() => this.aviso('O navegador não deixou abrir em tela cheia.'));
                    break;
                }
                case 'desfazer': this.voltar(this.desfazer, this.refazer); break;
                case 'refazer': this.voltar(this.refazer, this.desfazer); break;
                case 'novo': this.pedir('Começar um circuito novo?', null, 'Começar', 'O atual será apagado (salve antes se quiser; Ctrl+Z desfaz).').then((ok) => { if (ok) { this.antes(); this.ed.caminho = []; this.ed.raiz = []; this.projetoFolhas = null; this.mostrarCaminho(); this.osc = []; this.listarOsc(); this.reiniciar(); this.guardar(); } }); break;
                case 'salvar': this.jogo('salvar'); this.baixar(`circuito-${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.json`, JSON.stringify(this.dados(), null, 1), 'application/json'); break;
                case 'abrir': $('#abrir-json').click(); break;
                case 'exportar-kicad': this.exportarKicad(); break;
                case 'folhas-projeto': if (window.Folhas) window.Folhas.abrir(this); break;
                case 'exportar-spice': this.baixar('circuito.cir', Circ.exportarSpice(this.plano(), this.lib, { passo: String(this.dt), tempo: String(Math.max(this.dt * 2000, 0.02)) }), 'text/plain'); break;
                case 'girar': { const g = this.ed.selecionados(); if (g.length) { this.antes(); g.forEach((e) => this.girarNoCentro(e)); this.mudouTopologia(); } break; }
                case 'espelhar-x': case 'espelhar-y': { const g = this.ed.selecionados(); if (g.length) { this.antes(); g.forEach((e) => this.espelhar(e, a === 'espelhar-y')); this.mudouTopologia(); } break; }
                case 'inverter': if (sel && C.DEFS[sel.tipo].bipolo) { this.antes(); sel.p.reverse(); this.mudouTopologia(); } break;
                case 'excluir': this.excluirSelecao(); break;
                case 'copiar': this.copiar(); break;
                case 'recortar': if (this.copiar()) this.excluirSelecao(); break;
                case 'colar': this.colar(); break;
                case 'duplicar': if (this.copiar()) this.colar(); break;
                case 'tudo': this.ed.sels = new Set(this.ed.els.map((e) => e.id)); this.ed.sel = null; this.selecionou(null); break;
                case 'osc-v': if (sel) this.adicionarOsc(sel, 'V'); break;
                case 'osc-i': if (sel) this.adicionarOsc(sel, 'I'); break;
                case 'osc-limpar': this.osc = []; this.listarOsc(); break;
                case 'osc-apagar': this.limparOsc(); break;
                case 'osc-congelar': this.oscCongelado = !this.oscCongelado; alvo.textContent = this.oscCongelado ? '▶ Continuar' : '❄ Congelar'; break;
                case 'osc-p': if (sel) this.adicionarOsc(sel, 'P'); break;
                case 'bib-pasta': if (window.showDirectoryPicker) this.escolherPasta(); else $('#bib-pasta').click(); break;
                case 'bib-reabrir': this.reabrirPasta(true); break;
                case 'bib-repo': this.carregarPastaRepo(alvo.dataset.pasta, alvo); break;
                case 'bib-arquivos': $('#bib-arquivos').click(); break;
                case 'bib-colar': this.colarModelo(); break;
                case 'bib-usar': this.usarDaBiblioteca(alvo.dataset.classe, alvo.dataset.nome); break;
                case 'bib-tirar': this.lib.remover(alvo.dataset.arquivo); this.guardarBiblioteca(); this.listarBiblioteca(); this.reconstruir(); break;
                case 'buscar-modelo': $('#bib-busca').value = alvo.dataset.busca || ''; this.listarBiblioteca(); $('#painel-biblioteca').scrollIntoView({ block: 'nearest' }); $('#bib-busca').focus(); break;
            }
        },

        /** Tabela dos parâmetros do modelo SPICE do componente: valor do .model e o ajuste deste componente. */
        secaoModelo(el, box) {
            const d = C.DEFS[el.tipo];
            const campoModelo = (d.campos || []).find((c) => c.tipo === 'modelo');
            if (el.tipo === 'caixa' && el.props.modelo) {
                const s = this.lib.subckt(el.props.modelo);
                if (s) box.insertAdjacentHTML('beforeend', `<details class="nao-ideal" open><summary>Subcircuito ${esc(s.nome)} (${esc(s.arquivo)})</summary><pre class="an-netlist">${esc(s.texto)}</pre></details>`);
                return;
            }
            if (!campoModelo) return;
            const PAD = { diodo: C.MODELOS_PADRAO.D, zener: C.MODELOS_PADRAO.ZENER, npn: C.MODELOS_PADRAO.NPN, pnp: C.MODELOS_PADRAO.PNP, nmos: C.MODELOS_PADRAO.NMOS, pmos: C.MODELOS_PADRAO.PMOS, njfet: C.MODELOS_PADRAO.NJF, pjfet: C.MODELOS_PADRAO.PJF, led: C.LED_COR[el.props.cor] || C.LED_COR.vermelho };
            const base = (el.props.modelo && this.lib.modelo(el.props.modelo)) || PAD[el.tipo];
            const aj = C.lerAjustes(el.props.ajustes);
            const CONHECIDOS = {
                D: [['IS', 'corrente de saturação', 'A'], ['N', 'coeficiente de emissão', ''], ['RS', 'resistência série', 'Ω'], ['BV', 'tensão de ruptura', 'V'], ['IBV', 'corrente na ruptura', 'A'], ['CJO', 'capacitância da junção', 'F']],
                NPN: [['IS', 'corrente de saturação', 'A'], ['BF', 'β direto', ''], ['BR', 'β reverso', ''], ['NF', 'emissão direta', ''], ['NR', 'emissão reversa', ''], ['VAF', 'tensão Early', 'V'], ['RB', 'resistência de base', 'Ω'], ['RC', 'resistência de coletor', 'Ω'], ['RE', 'resistência de emissor', 'Ω'], ['CJE', 'capacitância B-E', 'F'], ['CJC', 'capacitância B-C', 'F']],
                NJF: [['VTO', 'tensão de estrangulamento (pinch-off)', 'V'], ['BETA', 'transcondutância', 'A/V²'], ['LAMBDA', 'modulação do canal', '1/V'], ['IS', 'corrente de saturação da porta', 'A'], ['RD', 'resistência de dreno', 'Ω'], ['RS', 'resistência de fonte', 'Ω'], ['CGS', 'capacitância G-S', 'F'], ['CGD', 'capacitância G-D', 'F']],
                NMOS: [['VTO', 'tensão de limiar', 'V'], ['KP', 'transcondutância', 'A/V²'], ['LAMBDA', 'modulação do canal', '1/V'], ['RD', 'resistência de dreno', 'Ω'], ['RS', 'resistência de fonte', 'Ω'], ['CGS', 'capacitância G-S', 'F'], ['CGD', 'capacitância G-D', 'F'], ['W', 'largura do canal', 'm'], ['L', 'comprimento do canal', 'm']]
            };
            const lista = (CONHECIDOS[base.tipo === 'PNP' ? 'NPN' : base.tipo === 'PMOS' ? 'NMOS' : base.tipo === 'PJF' ? 'NJF' : base.tipo] || []).slice();
            Object.keys(base.params).concat(Object.keys(aj)).forEach((k) => { if (!lista.some((x) => x[0] === k)) lista.push([k, '', '']); });
            box.insertAdjacentHTML('beforeend', `<details class="nao-ideal" open><summary>Parâmetros do modelo ${esc(base.nome)} <small>(${esc(base.tipo)}${base.arquivo ? ' · ' + esc(base.arquivo) : ' · padrão do simulador'})</small></summary>
                <p class="muted">A coluna "Modelo" vem do .model; o que você escrever em "Neste componente" vale só para ele (fica nos ajustes). Vazio = usa o do modelo (ou o padrão do SPICE).</p>
                <table class="osc-tabela pm-tabela"><thead><tr><th>Parâmetro</th><th>Modelo</th><th>Neste componente</th></tr></thead><tbody>
                ${lista.map(([k, desc, u]) => `<tr><td title="${esc(desc)}"><b>${esc(k)}</b> <small>${esc(desc)}${u ? ` (${esc(u)})` : ''}</small></td><td>${base.params[k] !== undefined ? S.formatar(base.params[k], u.length <= 2 ? u : '') : '—'}</td>
                    <td><input type="text" data-pm="${esc(k)}" value="${aj[k] !== undefined ? esc(String(aj[k])) : ''}" spellcheck="false" placeholder="${base.params[k] !== undefined ? esc(String(base.params[k])) : ''}"></td></tr>`).join('')}
                </tbody></table>
                <div class="prop-botoes"><button type="button" class="btn btn-primary btn-sm" data-acao="pm-aplicar">Aplicar parâmetros</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-acao="pm-limpar">Voltar ao modelo</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-acao="pm-novo" title="Salva estes parâmetros como um .model novo na biblioteca">Salvar como modelo novo</button></div></details>`);
        },
        async aplicarParametros(limpar, novo) {
            const el = this.ed.el(this.dlgPropEl);
            if (!el) return;
            const linhas = [...document.querySelectorAll('#dlg-prop-corpo [data-pm]')];
            const aj = [];
            if (!limpar) for (const i of linhas) { const v = i.value.trim(); if (!v) continue; if (isNaN(C.num(v))) { this.aviso(`Valor inválido em ${i.dataset.pm}.`); return; } aj.push(`${i.dataset.pm}=${v}`); }
            this.antes();
            if (novo) {
                const PAD = { diodo: 'D', zener: 'D', led: 'D', npn: 'NPN', pnp: 'PNP', nmos: 'NMOS', pmos: 'PMOS', njfet: 'NJF', pjfet: 'PJF' };
                const base = el.props.modelo && this.lib.modelo(el.props.modelo);
                const rn = await this.pedir('Novo modelo', [{ k: 'n', r: 'Nome do novo modelo', v: ((el.props.modelo || el.tipo) + '_MEU').toUpperCase() }], 'Criar');
                const nome = ((rn && rn.n) || '').trim().toUpperCase();
                if (!nome) return;
                const params = Object.assign({}, base ? base.params : {}, C.lerAjustes(aj.join(' ')));
                const txt = `.model ${nome} ${base ? base.tipo : PAD[el.tipo]}(${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(' ')})`;
                this.lib.adicionar(`meus-modelos-${nome}.lib`, txt, 'colado'); this.guardarBiblioteca(); this.listarBiblioteca();
                el.props.modelo = nome; el.props.ajustes = '';
                this.aviso(`Modelo ${nome} salvo na biblioteca e usado em ${el.id}.`);
            } else el.props.ajustes = aj.join(' ');
            this.mudouValor(el);
            this.jogo('parametros');
        },

        excluirSelecao() {
            const ids = [...this.ed.sels];
            if (!ids.length) return;
            this.antes();
            this.ed.els = this.ed.els.filter((e) => !this.ed.sels.has(e.id));
            this.osc = this.osc.filter((o) => !this.ed.sels.has(o.el)); this.listarOsc();
            this.ed.selecionarSo(null); this.selecionou(null);
            this.mudouTopologia();
        },
        copiar() {
            const els = this.ed.selecionados();
            if (!els.length) return false;
            this.area = { els: JSON.parse(JSON.stringify(els)), vezes: 0 };
            try { navigator.clipboard && navigator.clipboard.writeText(JSON.stringify({ formato: 'simulador-falstad-spice', els: this.area.els })).catch(() => {}); } catch (e) { /* sem área de transferência */ }
            this.aviso(`${els.length} componente(s) copiado(s).`);
            return true;
        },
        colar(pos) {
            if (!this.area || !this.area.els.length) return;
            this.antes();
            this.area.vezes++;
            const d = 2 * C.GRADE * this.area.vezes;
            const novos = this.area.els.map((e) => {
                const c = JSON.parse(JSON.stringify(e));
                c.id = this.novoId(c.tipo);
                this.ed.els.push(c); // já entra na lista para o próximo id não repetir
                return c;
            });
            if (pos) { // no ponto escolhido (menu do botão direito / toque longo): o canto de cima do que foi copiado vai lá
                let x0 = Infinity, y0 = Infinity; novos.forEach((e) => { const [x, y] = this.ed.caixa(e); x0 = Math.min(x0, x); y0 = Math.min(y0, y); });
                const G = C.GRADE; this.ed.deslocar(novos, Math.round((pos[0] - x0) / G) * G, Math.round((pos[1] - y0) / G) * G);
            } else this.ed.deslocar(novos, d, d);
            this.lugarLivre(novos);
            this.ed.sels = new Set(novos.map((e) => e.id)); this.ed.sel = novos.length === 1 ? novos[0].id : null;
            this.selecionou(this.ed.selecionado());
            this.mudouTopologia();
        },
        moverSelecao(dx, dy) {
            const els = this.ed.selecionados();
            if (!els.length) return;
            this.antes(); this.ed.deslocar(els, dx, dy); this.mudouTopologia();
        },

        /** Evento do jogo de missões (medalhas e XP). */
        jogo(evento) { if (window.Jogo && window.Jogo.ui && window.Jogo.ui.estado) window.Jogo.ui.registrar(evento); },
        selecionou(el, focar) {
            this.mostrarPropriedades(el);
            if (window.Movel && window.Movel.ativo) { if (el && (focar || this.ed.ferramenta === 'selecionar')) window.Movel.selecionou(el); }
            else if (focar && el) $('#painel-prop').scrollIntoView({ block: 'nearest' });
        },
        /** Duplo clique: janela com todas as propriedades e os parâmetros do modelo SPICE (carregados da biblioteca, editáveis). */
        abrirPropriedades(el) {
            this.dlgPropEl = el.id;
            const d = $('#dlg-prop');
            $('#dlg-prop-titulo').textContent = `${el.id} — ${C.DEFS[el.tipo].nome}`;
            d.showModal();
            this.mostrarPropriedades(el);
            $('#prop').innerHTML = '<p class="muted">Editando na janela de propriedades.</p>';
        },
        mostrarPropriedades(el) {
            const naJanela = el && $('#dlg-prop') && $('#dlg-prop').open && this.dlgPropEl === el.id;
            const box = naJanela ? $('#dlg-prop-corpo') : $('#prop');
            const n = this.ed ? this.ed.sels.size : 0;
            if (n > 1) {
                box.innerHTML = `<p><b>${n} componentes selecionados</b></p><p class="muted">Arraste um deles para mover todos; setas movem na grade. Ctrl+C copia, Ctrl+D duplica, Delete apaga.</p>
                    <div class="prop-botoes"><button type="button" class="btn btn-secondary btn-sm" data-acao="duplicar">⧉ Duplicar</button><button type="button" class="btn btn-secondary btn-sm" data-acao="copiar">⧉ Copiar</button><button type="button" class="btn btn-secondary btn-sm" data-acao="agrupar">⊞ Agrupar num subcircuito novo</button><button type="button" class="btn btn-secondary btn-sm btn-perigo" data-acao="excluir">🗑 Excluir</button></div>${this.botoesPorDentro(this.ed.selecionados())}`;
                return;
            }
            if (!el && this.ed && this.ed.caminho.length) { // dentro de um subcircuito: nome, portas, salvar e voltar
                const sub = this.ed.subAberto(), portas = this.ed.els.filter((e) => e.tipo === 'porta');
                const e = (t) => esc(String(t ?? ''));
                box.innerHTML = `<p><b>Dentro de ${e(sub.id)}</b> <span class="muted">(subcircuito)</span></p>
                    <label class="campo"><span>Nome do subcircuito</span><input type="text" data-subprop="nome" value="${e(sub.props.nome)}"></label>
                    <label class="campo"><span>Descrição</span><textarea data-subprop="desc" rows="2">${e(sub.props.desc)}</textarea></label>
                    <p class="muted">Portas (viram os pinos da caixa): ${portas.length ? portas.map((p) => `<b>${e(p.props.nome)}</b> ${p.props.direcao === 'saida' ? '→' : '←'}`).join(', ') : 'nenhuma'}</p>
                    <div class="prop-botoes"><button type="button" class="btn btn-secondary btn-sm" data-acao="sub-porta-entrada">✚ Porta de entrada</button><button type="button" class="btn btn-secondary btn-sm" data-acao="sub-porta-saida">✚ Porta de saída</button></div>
                    <div class="prop-botoes"><button type="button" class="btn btn-primary btn-sm" data-acao="sub-salvar">⊕ Salvar em Meus subcircuitos</button><button type="button" class="btn btn-secondary btn-sm" data-acao="sub-voltar">⮤ Voltar ao circuito</button></div>
                    ${this.botaoColar()}
                    <p class="muted">Também: ferramenta "Porta" na barra lateral, botão direito no esquema ou Esc para voltar. As alterações já ficam no circuito (Salvar grava o arquivo).</p>`;
                box.querySelectorAll('[data-subprop]').forEach((i) => i.addEventListener('input', () => { sub.props[i.dataset.subprop] = i.value; this.mostrarCaminhoNome(); this.guardar(); }));
                return;
            }
            if (!el) { box.innerHTML = '<p class="muted">Clique num componente para ver e editar os valores. Duplo clique também abre aqui.</p>' + this.botaoColar(); return; }
            const d = C.DEFS[el.tipo];
            Object.keys(d.props || {}).forEach((k) => { if (el.props[k] === undefined) el.props[k] = d.props[k]; }); // arquivos antigos: completa com o ideal
            if (d.preencher) d.preencher(el.props, false); // motor CC: parâmetros vazios aparecem com os valores do modelo
            const campos = (d.campos || []).filter((c) => !c.se || c.se(el.props));
            const html = (c) => {
                const id = `campo-${c.k}`;
                const v = el.props[c.k];
                if (c.tipo === 'botao') return `<div class="campo"><span>${esc(c.r)}</span><button type="button" class="btn btn-primary btn-sm" data-acao="${esc(c.acao)}">${esc(c.texto)}</button></div>`;
                if (c.tipo === 'firmware') return `<div class="campo"><span>${esc(c.r)}</span><button type="button" class="btn btn-primary btn-sm" data-acao="editar-firmware">✎ Editar o firmware</button></div>`;
                if (c.tipo === 'hex') return `<div class="campo"><span>${esc(c.r)}: <b>${esc(el.props.nomeHex || (v ? 'carregado' : 'nenhum'))}</b></span>
                    <span class="prop-botoes"><button type="button" class="btn btn-primary btn-sm" data-acao="editar-ino" title="Escreva o sketch e compile aqui mesmo (avr-gcc do Arduino no navegador)">✎ Sketch .ino (compilar)</button><button type="button" class="btn btn-secondary btn-sm" data-acao="carregar-hex">📂 Abrir .hex</button><button type="button" class="btn btn-secondary btn-sm" data-acao="hex-exemplo">Exemplo: pisca D13</button></span>
                    <small class="dica-campo">No Arduino IDE: Sketch → Exportar binário compilado (use o .hex sem "with_bootloader").</small></div>`;
                if (c.tipo === 'faixa') return `<label class="campo"><span>${esc(c.r)}: <b data-faixa-txt="${c.k}">${Math.round((parseFloat(v) || 0) * 100)} %</b></span><input type="range" min="0" max="1" step="0.01" id="${id}" data-faixa="${c.k}" value="${esc(v)}"></label>`;
                if (c.tipo === 'escala') {
                    const m = d.modelo(el), [a, b] = d.faixa(el), x = d.valorX(el);
                    if (m.semSlider) return `<p class="muted">${esc(m.eq)} <small>(${esc(m.fonte)})</small></p>`;
                    const pos = m.log ? Math.log10(Math.max(x, 0.1) / 0.1) / Math.log10(Math.max(b, 1) / 0.1) : (x - a) / ((b - a) || 1);
                    return `<label class="campo"><span>${esc(m.grandeza)}: <b data-escala-txt>${esc(String(x).replace('.', ','))} ${esc(m.un)}</b> → <b data-escala-el>${esc(d.leitura(el))}</b></span>
                        <input type="range" min="0" max="1000" step="1" id="${id}" data-escala value="${Math.round(pos * 1000)}">
                        <input type="text" data-campo="x" value="${esc(v)}" spellcheck="false" title="Digite o valor (${a} a ${b} ${esc(m.un)})"></label>
                        <p class="muted">${esc(m.eq)}<br><small>Fonte: ${esc(m.fonte)}</small></p>`;
                }
                if (c.tipo === 'bool') return `<label class="campo campo-bool"><input type="checkbox" id="${id}" data-campo="${c.k}" ${v ? 'checked' : ''}> ${esc(c.r)}</label>`;
                if (c.tipo === 'sel') return `<label class="campo"><span>${esc(c.r)}</span><select id="${id}" data-campo="${c.k}">${(typeof c.op === 'function' ? c.op(el.props) : c.op).map(([o, t]) => `<option value="${esc(o)}" ${o === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
                if (c.tipo === 'modelo') {
                    const ms = this.lib.modelosDoTipo(c.tipos);
                    if (ms.length > 300) { // bibliotecas grandes (ex.: Bordodynov, milhares de modelos): campo com sugestões em vez de lista
                        return `<label class="campo"><span>${esc(c.r)} <small>(${ms.length} na biblioteca: digite para filtrar; vazio = padrão)</small></span>
                            <input type="text" id="${id}" data-campo="${c.k}" list="${id}-lista" value="${esc(v)}" spellcheck="false" autocomplete="off">
                            <datalist id="${id}-lista">${ms.map((m) => `<option value="${esc(m.nome)}">${esc(m.arquivo)}</option>`).join('')}</datalist>
                            <button type="button" class="link-botao" data-acao="buscar-modelo" data-busca="${esc(c.tipos[0])}">🔎 buscar na biblioteca</button></label>`;
                    }
                    return `<label class="campo"><span>${esc(c.r)}</span><select id="${id}" data-campo="${c.k}"><option value="">(padrão do simulador)</option>
                        ${ms.map((m) => `<option value="${esc(m.nome)}" ${m.nome === String(v).toUpperCase() ? 'selected' : ''}>${esc(m.nome)} — ${esc(m.arquivo)}</option>`).join('')}
                        ${v && !ms.some((m) => m.nome === String(v).toUpperCase()) ? `<option value="${esc(v)}" selected>${esc(v)} (não encontrado)</option>` : ''}</select>
                        <button type="button" class="link-botao" data-acao="buscar-modelo" data-busca="${esc(c.tipos[0])}">🔎 buscar na biblioteca</button></label>`;
                }
                if (c.tipo === 'subckt') {
                    const ss = this.lib.subckts();
                    const s = v && this.lib.subckt(v);
                    return `<label class="campo"><span>${esc(c.r)}</span><select id="${id}" data-campo="${c.k}"><option value="">(sem modelo: caixa com pinos)</option>
                        ${ss.map((x) => `<option value="${esc(x.nome)}" ${x.nome === String(v).toUpperCase() ? 'selected' : ''}>${esc(x.nome)} (${x.nos.length} pinos)</option>`).join('')}</select>
                        <button type="button" class="link-botao" data-acao="buscar-modelo" data-busca="subckt">🔎 buscar na biblioteca</button></label>
                        ${s ? `<p class="muted">Pinos: ${s.pinos.map(esc).join(', ')} · arquivo ${esc(s.arquivo)}</p>${s.suporte.ok ? '<p class="ok-txt">✔ roda no tempo real</p>' : `<p class="aviso-txt">⚠ no tempo real faltam: ${esc(s.suporte.falta.join(', '))}</p>`}` : ''}`;
                }
                return `<label class="campo"><span>${esc(c.r)}${c.u ? ` <small>(${esc(c.u)})</small>` : ''}</span><input type="text" id="${id}" data-campo="${c.k}" value="${esc(v)}" spellcheck="false"${c.dica ? ` placeholder="${esc(c.dica)}" title="${esc(c.dica)}"` : ''}></label>${c.dica && c.ni ? `<small class="dica-campo">${esc(c.dica)}</small>` : ''}`;
            };
            // não idealidades ficam num bloco à parte; abre sozinho quando alguma estiver em uso
            const ideal = (c) => { const v = String(el.props[c.k] ?? '').trim(); if (c.ideal !== undefined) return C.num(v) === C.num(c.ideal); return c.texto ? !v : (v === '' || v === '0' || C.num(v) === 0 || C.num(v) === Infinity); };
            const ni = campos.filter((c) => c.ni), emUso = ni.filter((c) => !ideal(c)).length, lims = campos.filter((c) => c.lim);
            const linhas = campos.filter((c) => !c.ni && !c.lim).map(html).join('') + (lims.length ? `<details class="nao-ideal"><summary>Limites (queima) <small>(${esc(lims.map((c) => `${el.props[c.k]} ${c.u}`).join(', '))})</small></summary>${lims.map(html).join('')}</details>` : '') + (ni.length ? `<details class="nao-ideal"${emUso ? ' open' : ''}>
                <summary>Não idealidades ${emUso ? `<span class="etiqueta">${emUso} em uso</span>` : '<small>(todas ideais)</small>'}</summary>
                <p class="muted">Padrão = ideal (0 em série, ∞ em paralelo). Aceita sufixo SPICE e ∞.</p>${ni.map(html).join('')}</details>` : '');
            const inf = this.info(el);
            const vv = d.bipolo ? this.tensaoEl(el, inf) : null;
            const leitura = d.bipolo
                ? `<dl class="leitura"><dt>${el.tipo === 'fio' ? 'Tensão (ao GND)' : 'Tensão'}</dt><dd id="lei-v">${S.formatar(vv, 'V')}</dd><dt>Corrente</dt><dd id="lei-i">${S.formatar(inf.i, 'A')}</dd><dt>Potência</dt><dd id="lei-p">${S.formatar(this.potEl(el, inf), 'W')}</dd></dl>`
                : `<dl class="leitura">${(d.nomesPinos || (d.nomesPinosDe ? d.nomesPinosDe(el, this.lib) : ['pino'])).map((n, i) => `<dt>${esc(n)}</dt><dd>${S.formatar(inf.v[i], 'V')}</dd>`).join('')}</dl>`;
            const serial = d.criarExecucao ? `<div class="campo"><span>Monitor serial (printf / Serial)</span><pre class="serial" id="serial-mon"></pre>
                <div class="serial-envio"><input type="text" id="serial-txt" placeholder="enviar ao firmware (Serial.read / parseInt)" spellcheck="false"><button type="button" class="btn btn-secondary btn-sm" data-acao="serial-enviar">Enviar</button></div>
                <pre class="lcd-visor" id="mcu-lcd" hidden></pre><p class="aviso-txt" id="mcu-erro"></p></div>` : '';
            const idq = this.ed.prefixo + el.id, qd = this.queimados[idq] || (el.tipo === 'subcircuito' && Object.entries(this.queimados).find(([k]) => k.startsWith(idq + '.')));
            const avisoQ = qd ? `<div class="queimado-box">🔥 <b>Queimado</b>: ${esc(Array.isArray(qd) ? `${qd[0].slice(idq.length + 1)} — ${qd[1].motivo}` : qd.motivo)}. <button type="button" class="link-botao" data-acao="trocar-queimado">Trocar o componente</button></div>` : '';
            box.innerHTML = `<div class="prop-topo"><b>${esc(el.id)}</b> <span>${esc(d.nome)}</span></div>
                ${avisoQ}${linhas}${serial}
                ${leitura}
                <div class="prop-botoes">
                    <button type="button" class="btn btn-secondary btn-sm" data-acao="osc-v">📈 No osciloscópio (V)</button>
                    ${d.bipolo ? '<button type="button" class="btn btn-secondary btn-sm" data-acao="osc-i">📈 (I)</button><button type="button" class="btn btn-secondary btn-sm" data-acao="osc-p">📈 (P)</button>' : ''}
                    <button type="button" class="btn btn-secondary btn-sm" data-acao="girar" title="R ou Tab (com o componente selecionado): gira 90° em volta do centro">⟳ Girar</button><button type="button" class="btn btn-secondary btn-sm" data-acao="espelhar-x" title="X: espelha (esquerda ↔ direita)">⇋ Espelhar X</button><button type="button" class="btn btn-secondary btn-sm" data-acao="espelhar-y" title="Y: espelha (cima ↔ baixo)">⇵ Espelhar Y</button>${d.bipolo ? '<button type="button" class="btn btn-secondary btn-sm" data-acao="inverter" title="Troca as pontas (polaridade)">⇄ Inverter</button>' : ''}
                    <button type="button" class="btn btn-secondary btn-sm" data-acao="duplicar" title="Ctrl+D">⧉ Duplicar</button><button type="button" class="btn btn-secondary btn-sm" data-acao="copiar" title="Ctrl+C (cola com Ctrl+V ou o botão Colar, aqui ou dentro de outro subcircuito)">⧉ Copiar</button>
                    <button type="button" class="btn btn-secondary btn-sm btn-perigo" data-acao="excluir" title="Delete">🗑 Excluir</button>
                </div>${el.tipo === 'subcircuito' ? `<div class="prop-botoes"><button type="button" class="btn btn-primary btn-sm" data-acao="sub-entrar">✎ Editar por dentro</button><button type="button" class="btn btn-secondary btn-sm" data-acao="sub-salvar-sel">⊕ Salvar em Meus subcircuitos</button></div>` : ''}${this.botoesPorDentro([el])}`;
            if (naJanela) this.secaoModelo(el, box);
            box.querySelectorAll('[data-faixa]').forEach((inp) => {
                let marcado = false;
                inp.addEventListener('input', () => {
                    if (!marcado) { this.antes(); marcado = true; }
                    el.props[inp.dataset.faixa] = inp.value;
                    box.querySelector(`[data-faixa-txt="${inp.dataset.faixa}"]`).textContent = Math.round(inp.value * 100) + ' %';
                    this.reconstruir(); this.guardar();
                });
                inp.addEventListener('change', () => { marcado = false; });
            });
            box.querySelectorAll('[data-escala]').forEach((inp) => {
                let marcado = false;
                inp.addEventListener('input', () => {
                    if (!marcado) { this.antes(); marcado = true; }
                    const m = d.modelo(el), [a, b] = d.faixa(el), fr = inp.value / 1000;
                    let v = m.log ? 0.1 * Math.pow(Math.max(b, 1) / 0.1, fr) : a + fr * (b - a);
                    v = Number(Math.min(b, Math.max(a, m.log ? Number(v.toPrecision(2)) : a + Math.round((v - a) / ((b - a) / 200)) * ((b - a) / 200))).toPrecision(6));
                    el.props.x = String(v);
                    box.querySelector('[data-escala-txt]').textContent = `${String(v).replace('.', ',')} ${m.un}`;
                    box.querySelector('[data-escala-el]').textContent = d.leitura(el);
                    const tx = box.querySelector('input[data-campo="x"]'); if (tx) tx.value = String(v);
                    this.reconstruir(); this.guardar();
                });
                inp.addEventListener('change', () => { marcado = false; });
            });
            box.querySelectorAll('[data-campo]').forEach((inp) => {
                inp.addEventListener('change', () => {
                    this.antes();
                    const k = inp.dataset.campo;
                    const c = campos.find((x) => x.k === k);
                    let val = inp.type === 'checkbox' ? inp.checked : inp.value.trim();
                    if (c && c.tipo === 'modelo') val = val.toUpperCase();
                    else if (inp.type === 'text' && !['pinos', 'titulo', 'pontos'].includes(k) && !(c && c.texto) && isNaN(c && c.ni ? C.num(val) : S.valor(val))) { this.aviso(`Valor inválido em ${c.r}: use número com sufixo SPICE (ex.: 4.7k, 10u, 1meg)${c.ni ? ' ou ∞' : ''}.`); inp.value = el.props[k]; return; }
                    el.props[k] = val;
                    if (el.tipo === 'motorcc' && k === 'modelo' && d.preencher) d.preencher(el.props, true); // o modelo novo preenche Ra, La, Ke, Kt, Jm, Bm
                    if (el.tipo === 'sensor' && k === 'modelo') { const m = d.MODELOS[val]; if (m) { el.props.x = String(m.x0 ?? m.min ?? 0); if (m.faixa) { el.props.xmin = String(m.min); el.props.xmax = String(m.max); } el.props.limiar = ''; if (m.enderecos) el.props.endereco = m.enderecos[0]; } }
                    this.mudouValor(el);
                });
            });
        },
        atualizarLeitura() {
            const el = this.ed.selecionado();
            const mon = $('#serial-mon');
            if (el && mon) {
                const st = this.gerente.estado(this.ed.prefixo + el.id);
                const txt = st ? st.serial : '';
                if (mon.textContent !== txt) { mon.textContent = txt; mon.scrollTop = mon.scrollHeight; }
                const lcd = $('#mcu-lcd');
                if (lcd) { const t = st && st.lcd ? st.lcd.join('\n') : ''; lcd.hidden = !t; if (lcd.textContent !== t) lcd.textContent = t; }
                $('#mcu-erro').textContent = st && st.erro ? '⚠ ' + st.erro : (C.DEFS[el.tipo].tipo === 'arduino' && !el.props.hex ? '' : '');
            }
            if (!el || !C.DEFS[el.tipo].bipolo) return;
            const inf = this.info(el), vv = this.tensaoEl(el, inf);
            const a = $('#lei-v'); if (!a) return;
            a.textContent = S.formatar(vv, 'V'); $('#lei-i').textContent = S.formatar(inf.i, 'A'); $('#lei-p').textContent = S.formatar(this.potEl(el, inf), 'W');
        },
        infoHover(el, pt) {
            const box = $('#hover');
            if (!el) { box.hidden = true; return; }
            const d = C.DEFS[el.tipo], inf = this.info(el);
            let txt = `<b>${esc(el.id)}</b> ${esc(d.curto || d.nome)}`;
            if (d.texto && d.texto(el)) txt += ` · ${esc(d.texto(el))}`;
            if (d.bipolo) { const vv = this.tensaoEl(el, inf); txt += el.tipo === 'fio' ? `<br>V (ao GND) = ${S.formatar(vv, 'V')} · I = ${S.formatar(inf.i, 'A')}` : `<br>V = ${S.formatar(vv, 'V')} · I = ${S.formatar(inf.i, 'A')} · P = ${S.formatar(this.potEl(el, inf), 'W')}`; }
            else txt += '<br>' + (d.nomesPinos || (d.nomesPinosDe ? d.nomesPinosDe(el, this.lib) : ['pino'])).map((n, i) => `${esc(n)}: ${S.formatar(inf.v[i], 'V')}`).join(' · ');
            box.innerHTML = txt; box.hidden = false;
            void pt;
        },
        mostrarAvisos() {
            const box = $('#avisos');
            const itens = [];
            if (this.erro) itens.push(`<li class="erro">⛔ ${esc(this.erro)}</li>`);
            (this.avisosQueima || []).forEach((a) => itens.push(`<li class="erro">🔥 ${esc(a)}</li>`));
            (this.avisos || []).forEach((a) => itens.push(`<li>⚠ ${esc(a)}</li>`));
            box.innerHTML = itens.join('');
            box.hidden = !itens.length;
        },
        aviso(t) {
            const a = $('#aviso'); a.textContent = t; a.classList.add('visivel');
            clearTimeout(this._av); this._av = setTimeout(() => a.classList.remove('visivel'), 4200);
        },

        // ------------------------------------------------------------ biblioteca (painel)
        montarBiblioteca() {
            const lerArquivos = (lista) => {
                const fs = [...lista].filter((f) => this.lib.aceitaArquivo(f.name));
                if (!fs.length) { this.aviso('Nenhum arquivo de modelo (.lib, .mod, .sub, .cir, .txt...) na seleção.'); return; }
                let m = 0, s = 0;
                Promise.all(fs.map((f) => f.arrayBuffer().then(decodificar).then((t) => { const r = this.lib.adicionar(f.webkitRelativePath || f.name, t, 'pasta'); m += r.modelos; s += r.subckts; }))).then(() => {
                    this.guardarBiblioteca(); this.listarBiblioteca(); this.reconstruir();
                    this.aviso(`${fs.length} arquivo(s): ${m} modelos e ${s} subcircuitos.`);
                    const el = this.ed.selecionado(); if (el) this.mostrarPropriedades(el);
                });
            };
            $('#bib-pasta').addEventListener('change', (ev) => { lerArquivos(ev.target.files); ev.target.value = ''; });
            $('#bib-arquivos').addEventListener('change', (ev) => { lerArquivos(ev.target.files); ev.target.value = ''; });
            $('#bib-busca').addEventListener('input', () => this.listarBiblioteca());
            this.listarBiblioteca();
        },
        // pasta de modelos lembrada entre as sessões (File System Access API: Chrome e Edge); nos outros, a seleção comum
        idb(modo, f) {
            return new Promise((ok, falha) => {
                const r = indexedDB.open('simfs', 1);
                r.onupgradeneeded = () => r.result.createObjectStore('kv');
                r.onerror = () => falha(r.error);
                r.onsuccess = () => { const tx = r.result.transaction('kv', modo); const q = f(tx.objectStore('kv')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => falha(tx.error); };
            });
        },
        async escolherPasta() {
            try {
                const h = await window.showDirectoryPicker({ id: 'modelos-spice', mode: 'read' });
                await this.idb('readwrite', (s) => s.put(h, 'pasta'));
                await this.lerPasta(h);
            } catch (e) { if (e.name !== 'AbortError') this.aviso('Não consegui abrir a pasta: ' + e.message); }
        },
        // ------------------------------------------------------------ pasta do projeto (como nos outros apps da Central)
        /** Escolhe a pasta do projeto (Chrome/Edge): o circuito e os arquivos ligados a ele passam a ser salvos nela a cada mudança. */
        async escolherPastaProjeto() {
            if (!window.showDirectoryPicker) { this.aviso('Este navegador não deixa salvar direto numa pasta: use 💾 Salvar (baixa o .json). Chrome e Edge permitem.'); return; }
            try {
                const h = await window.showDirectoryPicker({ id: 'projeto-simulador', mode: 'readwrite' });
                const rn = await this.pedir('Nome do projeto', [{ k: 'n', r: 'Nome dos arquivos na pasta', v: this.nomeProjeto || 'circuito' }]);
                const nome = ((rn && rn.n) || 'circuito').trim().replace(/[\\/:*?"<>|]/g, '_') || 'circuito';
                this.pastaProjeto = h; this.nomeProjeto = nome;
                await this.idb('readwrite', (s) => s.put({ h, nome }, 'projeto'));
                await this.salvarNaPasta(true);
                this.marcarPastaProjeto();
            } catch (e) { if (e.name !== 'AbortError') this.aviso('Não consegui usar a pasta: ' + e.message); }
        },
        async reabrirPastaProjeto() {
            try {
                const r = await this.idb('readonly', (s) => s.get('projeto'));
                if (!r || !r.h) return;
                this.pastaProjeto = r.h; this.nomeProjeto = r.nome || 'circuito';
                this.marcarPastaProjeto();
            } catch (e) { /* sem suporte */ }
        },
        marcarPastaProjeto() {
            const b = $('#btn-pasta-projeto');
            if (b && this.pastaProjeto) { b.textContent = `📁 ${this.pastaProjeto.name}/${this.nomeProjeto}.json`; b.title = 'Salvando nesta pasta a cada mudança. Clique para trocar de pasta.'; }
        },
        /** Grava circuito .json, firmwares (.c, .ino, .hex) e a placa perfurada (SVG componentes e solda) na pasta do projeto. */
        async salvarNaPasta(avisar) {
            const h = this.pastaProjeto;
            if (!h) return;
            try {
                let p = await h.queryPermission({ mode: 'readwrite' });
                if (p !== 'granted' && avisar) p = await h.requestPermission({ mode: 'readwrite' });
                if (p !== 'granted') { const b = $('#btn-pasta-projeto'); if (b) b.textContent = `📁 Reabrir a pasta ${h.name} (permissão)`; return; }
                const gravar = async (nome, conteudo) => { const f = await h.getFileHandle(nome, { create: true }); const w = await f.createWritable(); await w.write(conteudo); await w.close(); };
                await gravar(`${this.nomeProjeto}.json`, JSON.stringify(this.dados(), null, 1));
                for (const el of this.plano()) {
                    if (el.tipo === 'mcu' && el.props.firmware) await gravar(`${this.nomeProjeto}-${el.id}.c`, el.props.firmware);
                    if (el.tipo === 'arduino') { if (el.props.ino) await gravar(`${this.nomeProjeto}-${el.id}.ino`, el.props.ino); if (el.props.hex) await gravar(`${this.nomeProjeto}-${el.id}.hex`, el.props.hex); }
                }
                if (window.PerfuradaUI && window.PerfuradaUI.placa && this.plano().some((e) => e.perf)) {
                    const PF = window.Perfurada, pl = window.PerfuradaUI.placa;
                    await gravar(`${this.nomeProjeto}-placa-componentes.svg`, PF.svg(pl, { lado: 'componentes', titulo: this.nomeProjeto }));
                    await gravar(`${this.nomeProjeto}-placa-solda.svg`, PF.svg(pl, { lado: 'solda', titulo: this.nomeProjeto }));
                }
                this.ultimaGravacao = new Date();
                if (avisar) this.aviso(`Projeto salvo em ${h.name}/${this.nomeProjeto}.json (e salva sozinho a cada mudança).`);
            } catch (e) { if (avisar) this.aviso('Não consegui salvar na pasta: ' + e.message); }
        },
        async reabrirPasta(pedir) {
            try {
                const h = await this.idb('readonly', (s) => s.get('pasta'));
                if (!h) return;
                let p = await h.queryPermission({ mode: 'read' });
                if (p !== 'granted' && pedir) p = await h.requestPermission({ mode: 'read' });
                if (p === 'granted') { $('#bib-reabrir').hidden = true; await this.lerPasta(h); }
                else { const b = $('#bib-reabrir'); b.hidden = false; b.textContent = `↻ Reabrir a pasta “${h.name}”`; }
            } catch (e) { /* sem suporte ou sem pasta guardada */ }
        },
        async lerPasta(h) {
            const arqs = [];
            const andar = async (d, cam) => { for await (const [nome, x] of d.entries()) { if (x.kind === 'directory') await andar(x, cam + nome + '/'); else if (this.lib.aceitaArquivo(nome)) arqs.push([cam + nome, x]); } };
            await andar(h, h.name + '/');
            let m = 0, s = 0;
            for (const [cam, x] of arqs) { const r = this.lib.adicionar(cam, decodificar(await (await x.getFile()).arrayBuffer()), 'pasta'); m += r.modelos; s += r.subckts; }
            this.listarBiblioteca(); this.reconstruir();
            this.aviso(`Pasta “${h.name}”: ${arqs.length} arquivo(s), ${m} modelos e ${s} subcircuitos.`);
        },

        listarBiblioteca() {
            const tt = this.lib.totais();
            $('#bib-totais').textContent = `${tt.modelos} modelos · ${tt.subckts} subcircuitos · ${tt.arquivos} arquivo(s)`;
            const r = this.lib.buscar($('#bib-busca').value, 80);
            $('#bib-lista').innerHTML = r.length ? r.map((x) => `<li>
                <div><b>${esc(x.nome)}</b> <span class="etiqueta">${esc(x.tipo)}</span>
                ${x.classe === 'subckt' ? `<small>${x.item.nos.length} pinos: ${esc(x.item.pinos.join(' '))}</small>${x.item.suporte.ok ? '' : ' <small class="aviso-txt" title="' + esc(x.item.suporte.falta.join(', ')) + '">⚠ parcial</small>'}` : ''}
                <small class="bib-arq">${esc(x.arquivo)}</small></div>
                <button type="button" class="btn btn-secondary btn-sm" data-acao="bib-usar" data-classe="${x.classe}" data-nome="${esc(x.nome)}">Usar</button></li>`).join('')
                : '<li class="muted">Nada encontrado.</li>';
            const arqs = Object.entries(this.lib.arquivos);
            $('#bib-arquivos-lista').innerHTML = arqs.map(([k, a]) => `<li><span title="${esc(a.origem)}">${a.origem === 'embutido' ? '📦' : a.origem === 'repositório' ? '🌐' : '📁'} ${esc(k)}</span>
                ${a.origem === 'pasta' || a.origem === 'colado' ? `<button type="button" class="link-botao" data-acao="bib-tirar" data-arquivo="${esc(k)}" title="Tirar da biblioteca">✕</button>` : ''}</li>`).join('');
        },
        colarModelo() {
            const t = $('#bib-texto').value;
            if (!t.trim()) { this.aviso('Cole o texto do .model ou do .subckt na caixa.'); return; }
            const nome = 'colado-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.lib';
            const r = this.lib.adicionar(nome, t, 'colado');
            if (!r.modelos && !r.subckts) { this.lib.remover(nome); this.aviso('Não achei .model nem .subckt no texto colado.'); return; }
            $('#bib-texto').value = '';
            this.guardarBiblioteca(); this.listarBiblioteca(); this.reconstruir();
            this.aviso(`Adicionado: ${r.modelos} modelos e ${r.subckts} subcircuitos.`);
        },
        usarDaBiblioteca(classe, nome) {
            const sel = this.ed.selecionado();
            this.antes();
            if (classe === 'subckt') {
                if (sel && sel.tipo === 'caixa') { sel.props.modelo = nome; this.mudouValor(sel); return; }
                const el = this.novo('caixa', { pos: this.ed.centro(), rot: 0 });
                el.props.modelo = nome;
                this.ed.selecionarSo(el); this.selecionou(el); this.mudouTopologia();
                this.aviso(`Caixa ${el.id} criada com ${nome}: arraste para o lugar e ligue os pinos.`);
                return;
            }
            const m = this.lib.modelo(nome);
            const tipoEl = { D: ['diodo', 'led', 'zener'], NPN: ['npn'], PNP: ['pnp'], NMOS: ['nmos'], PMOS: ['pmos'], NJF: ['njfet'], PJF: ['pjfet'] }[m.tipo];
            if (!tipoEl) { this.aviso(`O modelo ${nome} (${m.tipo}) ainda não tem componente no tempo real.`); return; }
            if (sel && tipoEl.includes(sel.tipo)) { sel.props.modelo = nome; this.mudouValor(sel); return; }
            const c = this.ed.centro();
            const el = C.DEFS[tipoEl[0]].bipolo ? this.novo(tipoEl[0], { p: [c, [c[0] + 64, c[1]]] }) : this.novo(tipoEl[0], { pos: c, rot: 0 });
            el.props.modelo = nome;
            this.ed.selecionarSo(el); this.selecionou(el); this.mudouTopologia();
        },

        importarFalstad(txt) {
            const msg = $('#fal-msg');
            try {
                if (!txt.trim()) throw new Error('Cole o texto ou o link do circuito.');
                const r = window.ImportarFalstad.importar(txt);
                if (!r.els.length) throw new Error('Não achei componentes no texto (ele começa com "$ "?).');
                this.antes();
                this.abrirDados({ els: r.els, dt: r.dt || this.dt, velocidade: this.velocidade, osc: [] });
                $('#dlg-falstad').close(); this.jogo('falstad');
                this.aviso(`${r.els.length} elementos importados.` + (r.avisos.length ? ' ' + r.avisos.join(' · ') : ''));
            } catch (e) { msg.textContent = '⚠ ' + e.message; msg.className = 'fw-msg erro'; if (!$('#dlg-falstad').open) this.aviso('Link do Falstad: ' + e.message); }
        },

        // ------------------------------------------------------------ microcontrolador
        abrirFirmware(el, ino) {
            this.firmwareEl = el.id;
            this.firmwareIno = !!ino;
            $('#fw-titulo').textContent = ino ? `Sketch .ino de ${el.id} (compilado pelo avr-gcc do Arduino)` : `Firmware de ${el.id}`;
            $('#fw-codigo').value = ino ? (el.props.ino || INO_PADRAO) : (el.props.firmware || '');
            document.querySelector('[data-acao="firmware-carregar"]').textContent = ino ? '⚙ Compilar e carregar no Uno' : '▶ Carregar no microcontrolador';
            $('#fw-msg').textContent = ''; $('#fw-msg').className = 'fw-msg';
            $('#dlg-firmware').showModal();
        },
        async compilarIno(el) {
            const msg = $('#fw-msg'), cod = $('#fw-codigo').value;
            if (!window.CompiladorIno) { msg.textContent = '⚠ Compilador não carregou.'; msg.className = 'fw-msg erro'; return; }
            msg.textContent = '⏳ Compilando… (na 1ª vez o compilador, ~25 MB, é baixado e fica no cache)'; msg.className = 'fw-msg';
            try {
                const r = await window.CompiladorIno.compilar(cod);
                if (!r.ok) { msg.textContent = '⚠ ' + r.log.split('\n').filter((l) => /error|erro/i.test(l)).slice(0, 4).join(' | ').replace(/sketch\.ino:/g, 'linha ') || r.log.slice(0, 400); msg.className = 'fw-msg erro'; return; }
                this.antes();
                el.props.ino = cod; el.props.hex = r.hex; el.props.nomeHex = `sketch.ino compilado (${r.tamanho} bytes)`;
                this.mudouValor(el);
                msg.textContent = '✔ ' + r.log.split('\n')[0]; msg.className = 'fw-msg ok';
                this.jogo('firmware');
            } catch (e) { msg.textContent = '⚠ Não consegui compilar: ' + e.message; msg.className = 'fw-msg erro'; }
        },
        carregarFirmware() {
            const el = this.ed.el(this.firmwareEl);
            if (!el) return;
            if (this.firmwareIno) { this.compilarIno(el); return; }
            this.antes();
            el.props.firmware = $('#fw-codigo').value;
            this.mudouValor(el);
            const st = this.gerente.estado(this.ed.prefixo + el.id), msg = $('#fw-msg');
            if (st && st.erro) { msg.textContent = '⚠ ' + st.erro; msg.className = 'fw-msg erro'; }
            else { msg.textContent = '✔ Firmware carregado: rodando junto com a simulação.'; msg.className = 'fw-msg ok'; this.jogo('firmware'); }
        },

        // ------------------------------------------------------------ arquivos
        dados() { return { formato: 'simulador-falstad-spice', versao: 1, els: this.ed.raiz.map((e) => { const c = Object.assign({}, e); delete c._fase; return c; }), dt: this.dt, dtAuto: !!this.dtAuto, perfTrilhas: this.perfTrilhas || undefined, perfLivres: this.perfLivres || undefined, perfLivre: this.perfLivre || undefined, velocidade: this.velocidade, osc: this.osc.map((o) => ({ el: o.el, g: o.g, escala: o.escala, pos: o.pos })), oscN: this.oscN, oscTdiv: this.oscTdiv, oscTrig: this.oscTrig, oscNivel: this.oscNivel, projeto: this.projetoFolhas || undefined }; },
        /** Grava já (sem esperar) e avisa as outras abas abertas (placa em nova aba). */
        salvarAgora() { clearTimeout(this._g); salvarLS(CHAVE_CIRCUITO, this.dados()); this.avisarAbas(); },
        /** Sincroniza o circuito entre abas (ex.: a placa aberta numa aba nova): quem muda manda, as outras aplicam. */
        ligarAbas() {
            if (typeof BroadcastChannel === 'undefined') return;
            this.idAba = Math.random().toString(36).slice(2);
            this.canal = new BroadcastChannel('simfs-circuito');
            this.canal.onmessage = (ev) => {
                const m = ev.data;
                if (!m || m.de === this.idAba || !m.dados) return;
                const atual = JSON.stringify(this.dados().els), novo = JSON.stringify(m.dados.els);
                if (atual === novo && JSON.stringify(this.perfLivres || null) === JSON.stringify(m.dados.perfLivres || null) && JSON.stringify(this.perfTrilhas || null) === JSON.stringify(m.dados.perfTrilhas || null) && !!this.perfLivre === !!m.dados.perfLivre) return;
                this.deOutraAba = true;
                try {
                    this.ed.raiz = m.dados.els.filter((e) => C.DEFS[e.tipo]);
                    this.perfTrilhas = m.dados.perfTrilhas || null; this.perfLivres = m.dados.perfLivres || null; this.perfLivre = !!m.dados.perfLivre;
                    this.mudouTopologia();
                    const dl = document.getElementById('dlg-perfurada');
                    if (window.PerfuradaUI && dl && dl.open) window.PerfuradaUI.refazer();
                } finally { this.deOutraAba = false; }
            };
        },
        avisarAbas() { if (this.canal && !this.deOutraAba) { try { this.canal.postMessage({ de: this.idAba, dados: this.dados() }); } catch (e) { /* dados grandes demais */ } } },
        guardar() {
            clearTimeout(this._g); this._g = setTimeout(() => { salvarLS(CHAVE_CIRCUITO, this.dados()); this.avisarAbas(); }, 300);
            if (this.pastaProjeto) { clearTimeout(this._gp); this._gp = setTimeout(() => this.salvarNaPasta(false), 2000); } // pasta do projeto: 2 s depois da última mudança
        },
        abrirDados(d, silencioso) {
            if (!d || !Array.isArray(d.els)) { this.aviso('Arquivo de circuito inválido.'); return; }
            this.ed.caminho = [];
            this.ed.raiz = d.els.filter((e) => C.DEFS[e.tipo]);
            this.mostrarCaminho();
            // arquivos de antes da alimentação obrigatória: o microcontrolador continua com a fonte interna ideal
            this.ed.raiz.forEach((e) => { if ((e.tipo === 'mcu' || e.tipo === 'arduino') && e.props && e.props.alim === undefined) e.props.alim = 'ideal'; });
            this.dt = d.dt > 0 ? d.dt : 10e-6;
            this.dtAuto = !!d.dtAuto;
            this.perfTrilhas = d.perfTrilhas || null;
            this.perfLivres = d.perfLivres || null; this.perfLivre = !!d.perfLivre;
            this.projetoFolhas = d.projeto || null;
            this.velocidade = VELOCIDADES.some(([v]) => v === d.velocidade) ? d.velocidade : '0.01';
            this.oscN = d.oscN || 5;
            if (this.dtAuto) this.dt = this.passoSugerido();
            this.mostrarPasso();
            $('#velocidade').value = this.velocidade;
            this.oscTdiv = d.oscTdiv || 'auto'; this.oscTrig = d.oscTrig || 'livre'; this.oscNivel = d.oscNivel || '';
            $('#osc-tdiv').value = this.oscTdiv; $('#osc-trig').value = this.oscTrig; $('#osc-nivel').value = this.oscNivel;
            this.ed.selecionarSo(null); this.selecionou(null);
            this.reiniciar();
            this.osc = [];
            (d.osc || []).forEach((o) => { const el = this.plano().find((e) => e.id === o.el); if (el) this.adicionarOsc(el, o.g, { idPlano: o.el, escala: o.escala || 'auto', pos: o.pos || 0 }); });
            this.listarOsc();
            this.enquadrar();
            if (!silencioso) this.guardar();
        },
        abrirExemplo(id) {
            const ex = Ex.EXEMPLOS.find((e) => e.id === id);
            if (!ex) return;
            this.antes();
            const els = Ex.comIds(ex.els, ex.ligar);
            if (ex.placa && window.PerfuradaUI && window.Perfurada && window.Perfurada.TAMANHOS[ex.placa]) { window.PerfuradaUI.op.tamanho = ex.placa; const st = document.getElementById('pf-tamanho'); if (st) st.value = ex.placa; } // placa perfurada indicada pelo exemplo
            this.abrirDados({ els, dt: ex.passo, dtAuto: !!ex.passoAuto, oscTdiv: ex.oscTdiv, velocidade: ex.velocidade || '0.01', osc: (ex.osc || []).map((o) => ({ el: els[o.el].id, g: o.g })), oscN: 5, projeto: { titulo: ex.nome.split(':')[0].trim(), subtitulo: ex.nome.includes(':') ? ex.nome.slice(ex.nome.indexOf(':') + 1).trim() : undefined } });
            this.rodando = true; this.atualizarBotaoRodar();
            this.aviso(ex.dica);
        },
        abrirArquivoCircuito(inp) {
            const f = inp.files[0]; inp.value = '';
            if (!f) return;
            f.text().then((t) => { try { this.antes(); this.abrirDados(JSON.parse(t)); this.aviso(`Aberto: ${f.name}`); } catch (e) { this.aviso('Não consegui ler o arquivo (JSON inválido).'); } });
        },
        baixar(nome, texto, tipo) {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
            a.download = nome; document.body.appendChild(a); a.click();
            setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        },
        enquadrar() {
            const els = this.ed.els;
            if (!els.length) return;
            // "zoom total": todos os elementos (caixas, placas de MCU, textos) cabem na tela; em circuito pequeno não passa de 150 %
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            els.forEach((e) => { const [x, y, w, h] = this.ed.caixa(e); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); });
            const W = this.ed.w, H = this.ed.h, m = 40;
            const zAuto = Math.min((W - 2 * m) / (x1 - x0 || 1), (H - 2 * m) / (y1 - y0 || 1));
            if (zAuto > 1.5) { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (W - 2 * m) / 3, hh = (H - 2 * m) / 3; this.ed.enquadrarRet(cx - hw, cy - hh, cx + hw, cy + hh); }
            else this.ed.enquadrarRet(x0, y0, x1, y1);
        },

        // ------------------------------------------------------------ teclado e menu no celular
        /** Atalhos do teclado no padrão do simulador do Prof. Falstad (ver README). */
        ligarTeclas() {
            document.addEventListener('keydown', (ev) => {
                if (ev.target.id === 'serial-txt' && ev.key === 'Enter') { ev.preventDefault(); this.acao('serial-enviar'); return; }
                if (ev.target.closest('input, select, textarea')) return;
                if (document.querySelector('dialog[open]')) return; // janela aberta (placa, propriedades...) tem os atalhos dela
                const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey, kl = k.toLowerCase();
                if (ctrl) {
                    const mapa = { z: ev.shiftKey ? 'refazer' : 'desfazer', y: 'refazer', c: 'copiar', x: 'recortar', v: 'colar', d: 'duplicar', a: 'tudo', s: 'salvar', o: 'abrir' };
                    if (mapa[kl]) { ev.preventDefault(); this.acao(mapa[kl]); }
                    return;
                }
                if (ev.altKey) return;
                if (k === 'Escape' && this.ed.caminho.length && this.ed.ferramenta === 'selecionar' && !this.ed.zoomJanela) {
                    ev.preventDefault();
                    if (this.ed.sels.size) { this.ed.selecionarSo(null); this.selecionou(null); return; } // 1º Esc tira a seleção, o 2º volta
                    this.sairSub(this.ed.caminho.length - 1); return;
                }
                if (k === 'Escape' || k === ' ') { ev.preventDefault(); if (this.ed.zoomJanela) { this.ed.zoomJanela = false; this.marcarZoomJanela(false); } this.escolherFerramenta('selecionar'); return; }
                if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); this.excluirSelecao(); return; }
                const setas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
                if (setas[k]) { ev.preventDefault(); this.moverSelecao(setas[k][0] * C.GRADE, setas[k][1] * C.GRADE); return; }
                if (k === '+' || k === '=') { this.ed.zoom(1.25); return; }
                if (k === '-') { this.ed.zoom(0.8); return; }
                if (k === '0') { this.ed.zoom(1 / this.ed.vista.z); return; }
                if (k === '/') { ev.preventDefault(); $('#bib-busca').focus(); return; }
                if (k === '?' || k === 'F1') { ev.preventDefault(); if (window.Atalhos) window.Atalhos.abrir('esquema'); return; }
                if (k === '2') { ev.preventDefault(); this.acao('perfurada'); return; } // 2 = placa perfurada (na placa, 1 volta)
                if (k === 'f') { this.enquadrar(); return; }
                if (k === 'Z' && ev.shiftKey) { this.acao('zoom-janela'); return; }
                // com componente selecionado: R ou Tab gira, X e Y espelham (sem seleção as letras continuam escolhendo ferramentas)
                if (this.ed.selecionados().length && !ev.altKey) {
                    if (k === 'r' || k === 'R' || k === 'Tab') { ev.preventDefault(); this.acao('girar'); return; }
                    if (k === 'x' || k === 'X') { ev.preventDefault(); this.acao('espelhar-x'); return; }
                    if (k === 'y' || k === 'Y') { ev.preventDefault(); this.acao('espelhar-y'); return; }
                }
                const t = Object.entries(C.DEFS).find(([, d]) => d.tecla === k); // diferencia maiúscula: l = LED, L = indutor
                if (t) this.escolherFerramenta(t[0]);
            });
            setInterval(() => this.atualizarLeitura(), 250);
        },
        ligarMenuMovel() {
            const b = $('.sidebar-toggle');
            b.addEventListener('click', () => { const ab = document.body.classList.toggle('sidebar-aberta'); b.setAttribute('aria-expanded', ab); });
            $('.sidebar-fundo').addEventListener('click', () => document.body.classList.remove('sidebar-aberta'));
        }
    };

    window.AppSimulador = App;
    document.addEventListener('DOMContentLoaded', () => App.iniciar());
})();
