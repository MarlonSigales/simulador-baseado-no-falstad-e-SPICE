/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Jogo de missões (o mesmo da Central de Aplicativos): cada missão cumprida dá XP e uma medalha; o XP sobe o nível.
 * Conta só o que é feito neste navegador (localStorage); nada sai do computador. Funções puras para testar no Node.
 */

'use strict';

(function (raiz) {
    const CHAVE = 'simfs-progresso-v1';
    const NIVEIS = [
        { xp: 0, nome: 'Curioso(a)', icone: '🌱' }, { xp: 40, nome: 'Montador(a)', icone: '🔌' }, { xp: 100, nome: 'Projetista', icone: '🔧' },
        { xp: 180, nome: 'Engenheiro(a)', icone: '⚙️' }, { xp: 280, nome: 'Especialista', icone: '🔬' }, { xp: 400, nome: 'Mestre dos circuitos', icone: '🏆' }
    ];
    /** Missões na ordem em que são sugeridas: evento que cumpre, XP e medalha. */
    const MISSOES = [
        { id: 'exemplo', evento: 'exemplo', xp: 10, icone: '📂', nome: 'Primeiro circuito', texto: 'Abrir um circuito de exemplo.' },
        { id: 'rodar', evento: 'rodar', xp: 10, icone: '▶️', nome: 'Ligou!', texto: 'Rodar a simulação em tempo real.' },
        { id: 'desenhar', evento: 'desenhar', xp: 15, icone: '✏️', nome: 'Mão na massa', texto: 'Desenhar um componente na grade (tecla ou menu).' },
        { id: 'osc', evento: 'osc', xp: 15, icone: '📈', nome: 'Olho no sinal', texto: 'Pôr uma tensão ou corrente no osciloscópio.' },
        { id: 'parametros', evento: 'parametros', xp: 20, icone: '🎛️', nome: 'Dentro do modelo', texto: 'Dar duplo clique num componente e mudar um parâmetro do modelo SPICE.' },
        { id: 'bordodynov', evento: 'bordodynov', xp: 20, icone: '📚', nome: 'Biblioteca de peso', texto: 'Carregar as bibliotecas do Bordodynov na Biblioteca.' },
        { id: 'firmware', evento: 'firmware', xp: 25, icone: '💾', nome: 'Programador(a)', texto: 'Carregar um firmware em C num microcontrolador.' },
        { id: 'serial', evento: 'serial', xp: 15, icone: '⌨️', nome: 'Conversa serial', texto: 'Enviar um texto ao firmware pelo monitor serial.' },
        { id: 'altafreq', evento: 'altafreq', xp: 20, icone: '📡', nome: 'Radiofrequência', texto: 'Simular em 1 µs por segundo ou mais devagar (sinais de MHz).' },
        { id: 'analise', evento: 'analise', xp: 25, icone: '📊', nome: 'Análise SPICE', texto: 'Rodar uma análise no ngspice (ponto de operação, AC, transitório...).' },
        { id: 'falstad', evento: 'falstad', xp: 15, icone: '🔁', nome: 'Vindo do Falstad', texto: 'Importar um circuito do simulador do Prof. Falstad.' },
        { id: 'placa', evento: 'placa', xp: 25, icone: '🟫', nome: 'Da tela para a placa', texto: 'Montar o circuito na placa perfurada.' },
        { id: 'imprimir', evento: 'imprimir', xp: 20, icone: '🖨️', nome: 'Pronto para soldar', texto: 'Imprimir a placa em 1:1 ou baixar o Gerber.' },
        { id: 'salvar', evento: 'salvar', xp: 10, icone: '💽', nome: 'Guardado', texto: 'Salvar o circuito em arquivo (.json).' }
    ];
    const novoEstado = () => ({ xp: 0, feitas: {}, eventos: {} });
    const nivel = (xp) => {
        let i = 0;
        NIVEIS.forEach((n, k) => { if (xp >= n.xp) i = k; });
        const prox = NIVEIS[i + 1];
        return { indice: i, atual: NIVEIS[i], proximo: prox || null, fracao: prox ? (xp - NIVEIS[i].xp) / (prox.xp - NIVEIS[i].xp) : 1 };
    };
    /** Registra um evento; devolve { estado, ganhou: [missões], xp } sem mexer no estado recebido. */
    function registrar(estado, evento) {
        const e = JSON.parse(JSON.stringify(estado || novoEstado()));
        e.eventos[evento] = (e.eventos[evento] || 0) + 1;
        const ganhou = MISSOES.filter((m) => m.evento === evento && !e.feitas[m.id]);
        ganhou.forEach((m) => { e.feitas[m.id] = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10); e.xp += m.xp; });
        return { estado: e, ganhou, xp: ganhou.reduce((a, m) => a + m.xp, 0) };
    }
    const proxima = (e) => MISSOES.find((m) => !e.feitas[m.id]) || null;
    const carregar = () => { try { return Object.assign(novoEstado(), JSON.parse(localStorage.getItem(CHAVE)) || {}); } catch (x) { return novoEstado(); } };
    const salvar = (e) => { try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch (x) { /* sem armazenamento */ } };

    const API = { NIVEIS, MISSOES, novoEstado, nivel, registrar, proxima, carregar, salvar };

    // ------------------------------------------------------------ interface (só no navegador)
    if (typeof document !== 'undefined') {
        const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        API.ui = {
            estado: null,
            montar() {
                this.estado = carregar();
                const topo = document.querySelector('.topbar');
                const a = document.createElement('button');
                a.type = 'button'; a.className = 'xp-topo link-botao'; a.id = 'xp-topo'; a.title = 'Missões e medalhas';
                topo.insertBefore(a, topo.querySelector('.topbar-selo'));
                a.addEventListener('click', () => this.abrir());
                const d = document.createElement('dialog');
                d.id = 'dlg-jogo'; d.className = 'dlg-firmware';
                d.addEventListener('click', (ev) => { if (ev.target.closest('[data-jogo="fechar"]')) d.close(); if (ev.target.closest('[data-jogo="zerar"]') && confirm('Zerar o progresso das missões neste navegador?')) { this.estado = novoEstado(); salvar(this.estado); this.desenhar(); } });
                document.body.appendChild(d);
                this.atualizarTopo();
            },
            atualizarTopo() {
                const n = nivel(this.estado.xp);
                document.getElementById('xp-topo').innerHTML = `${n.atual.icone} <span class="xp-num">${this.estado.xp} XP</span><span class="barra-xp mini"><i style="width:${Math.round(n.fracao * 100)}%"></i></span>`;
            },
            registrar(evento) {
                const r = registrar(this.estado, evento);
                this.estado = r.estado; salvar(this.estado);
                if (!r.ganhou.length) return;
                this.atualizarTopo();
                const v = document.createElement('div'); v.className = 'xp-voa'; v.textContent = `+${r.xp} XP`; document.body.appendChild(v); setTimeout(() => v.remove(), 1500);
                const m = r.ganhou[0], p = document.createElement('div');
                p.className = 'medalha-pop'; p.innerHTML = `<span style="font-size:2rem">${m.icone}</span><div><b>Medalha: ${esc(m.nome)}</b><br><small>${esc(m.texto)}</small></div>`;
                document.body.appendChild(p); setTimeout(() => { p.style.opacity = 0; setTimeout(() => p.remove(), 600); }, 2600);
                if (document.getElementById('dlg-jogo').open) this.desenhar();
            },
            abrir() { this.desenhar(); document.getElementById('dlg-jogo').showModal(); },
            desenhar() {
                const e = this.estado, n = nivel(e.xp), pm = proxima(e);
                document.getElementById('dlg-jogo').innerHTML = `
                    <div class="fw-topo"><h2>🏅 Missões e medalhas</h2><button type="button" class="link-botao" data-jogo="fechar" aria-label="Fechar">✕</button></div>
                    <div class="painel-jogo"><div class="nivel"><span class="nivel-icone">${n.atual.icone}</span><div><small>Nível ${n.indice + 1}</small><b>${esc(n.atual.nome)}</b>
                        <span><b>${e.xp} XP</b>${n.proximo ? ` · faltam ${n.proximo.xp - e.xp} para ${esc(n.proximo.nome)}` : ' · nível máximo'}</span></div></div>
                        <span class="barra-xp grande"><i style="width:${Math.round(n.fracao * 100)}%"></i></span>
                        ${pm ? `<div class="proximo-passo"><div class="proximo-passo-texto"><span class="proximo-passo-rotulo">Próxima missão</span> <b>${pm.icone} ${esc(pm.nome)}</b> <small>${esc(pm.texto)} (+${pm.xp} XP)</small></div></div>` : '<p class="ok-txt">Todas as missões cumpridas! 🏆</p>'}
                        <h3>Medalhas (${Object.keys(e.feitas).length} de ${MISSOES.length})</h3>
                        <div class="medalhas">${MISSOES.map((m) => `<div class="medalha ${e.feitas[m.id] ? 'ganha' : ''}"><span>${m.icone}</span><b>${esc(m.nome)}</b><small>${esc(m.texto)}</small>${e.feitas[m.id] ? `<small><br>✔ ${e.feitas[m.id].split('-').reverse().join('/')}</small>` : `<small><br>+${m.xp} XP</small>`}</div>`).join('')}</div>
                        <details class="regras"><summary>Como funciona</summary><ul><li>Cada missão vale uma vez e dá a sua medalha.</li><li>O progresso fica só neste navegador.</li></ul>
                        <button type="button" class="btn btn-secondary btn-sm" data-jogo="zerar">Zerar progresso</button></details></div>`;
            }
        };
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
    else raiz.Jogo = API;
})(typeof window !== 'undefined' ? window : globalThis);
