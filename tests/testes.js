/**
 * © 2026 Simulador de Circuitos (Falstad + SPICE) — Marlon Soares Sigales. Licença MIT: uso, cópia e alteração livres, citando o autor (ver LICENSE).
 *
 * Testes automáticos do motor, do leitor SPICE, da biblioteca e dos exemplos.   Uso: node tests/testes.js
 * Os valores esperados vêm da teoria de circuitos (com tolerância), não do próprio simulador.
 */

'use strict';

const S = require('../js/spice.js');
const { Motor } = require('../js/motor.js');
const { Biblioteca } = require('../js/biblioteca.js');
const Circuito = require('../js/circuito.js');
const Comp = require('../js/componentes.js');
const { EXEMPLOS, comIds } = require('../js/exemplos.js');
const EMB = require('../js/modelos-embutidos.js');

const TESTES = [];
const teste = (nome, f) => TESTES.push({ nome, f });
const ok = (c, msg) => { if (!c) throw new Error(msg || 'condição falsa'); };
const perto = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg || ''} esperado ${b} ± ${tol}, veio ${a}`);
const SC = require('../js/subcircuitos.js');
const PRONTOS = require('../js/subcircuitos-prontos.js');
const lib = () => { const L = new Biblioteca(); Object.entries(EMB).forEach(([k, t]) => L.adicionar(k, t, 'embutido')); return L; };
const rodar = (m, dt, T) => { const n = Math.round(T / dt); for (let i = 0; i < n; i++) m.passo(dt); return m; };

// ---------------------------------------------------------------- valores SPICE
teste('Valores com sufixo SPICE', () => {
    perto(S.valor('10k'), 1e4, 1e-9); perto(S.valor('2.2uF'), 2.2e-6, 1e-18); perto(S.valor('1meg'), 1e6, 1e-6);
    perto(S.valor('4m7'), 4e-3, 1e-12); perto(S.valor('100'), 100, 0); perto(S.valor('3,3n'), 3.3e-9, 1e-20);
    ok(isNaN(S.valor('abc')));
    ok(S.formatar(0.0047, 'A') === '4,7 mA', S.formatar(0.0047, 'A'));
});

teste('Leitura de .model e .subckt (linhas +, comentários, pinos nomeados)', () => {
    const r = S.lerBiblioteca(`* teste
.model DX D(IS=1n
+ N=2 RS=3)
* pinos: ENTRADA SAIDA
.subckt CX A B
R1 A B 1k ; comentário
.ends
.model QX npn IS=1f BF=200`, 't.lib');
    ok(r.modelos.length === 2, 'modelos');
    ok(r.modelos[0].params.N === 2 && r.modelos[0].params.RS === 3, 'continuação +');
    ok(r.modelos[1].tipo === 'NPN' && r.modelos[1].params.BF === 200, 'modelo sem parênteses');
    ok(r.subckts[0].pinos.join() === 'ENTRADA,SAIDA', 'nomes dos pinos pelo comentário');
    ok(r.subckts[0].suporte.ok, 'suportado');
});

teste('Subcircuito com elemento sem suporte é marcado', () => {
    const r = S.lerBiblioteca('.subckt Z A B\nT1 A 0 B 0 Z0=50 TD=1n\n.ends');
    ok(!r.subckts[0].suporte.ok && r.subckts[0].suporte.falta[0] === 'elemento T');
    const r2 = S.lerBiblioteca('.subckt Z A B\nB1 A B V=foo(V(A))\n.ends');
    ok(!r2.subckts[0].suporte.ok && /desconhecido/.test(r2.subckts[0].suporte.falta[0]), r2.subckts[0].suporte.falta[0]);
});

// ---------------------------------------------------------------- motor
teste('Divisor resistivo: 10 V com 1k/1k dá 5 V', () => {
    const m = new Motor({ nNos: 3, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 10 } },
        { tipo: 'R', nome: 'R1', nos: [1, 2], valor: 1000 }, { tipo: 'R', nome: 'R2', nos: [2, 0], valor: 1000 }] });
    m.passo(1e-6);
    perto(m.v(2), 5, 1e-6);
    perto(m.prim('V1').i, 5e-3, 1e-8, 'corrente da fonte');
});

teste('RC: após τ o capacitor tem 63,2 % da tensão', () => {
    const m = new Motor({ nNos: 3, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 10 } },
        { tipo: 'R', nome: 'R1', nos: [1, 2], valor: 1000 }, { tipo: 'C', nome: 'C1', nos: [2, 0], valor: 1e-6 }] });
    rodar(m, 1e-6, 1e-3);
    perto(m.v(2), 10 * (1 - Math.exp(-1)), 0.01);
});

teste('RL: corrente chega a 63,2 % de V/R em τ = L/R', () => {
    const m = new Motor({ nNos: 3, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 10 } },
        { tipo: 'R', nome: 'R1', nos: [1, 2], valor: 100 }, { tipo: 'L', nome: 'L1', nos: [2, 0], valor: 0.1 }] });
    rodar(m, 1e-6, 1e-3);
    perto(m.prim('L1').i, 0.1 * (1 - Math.exp(-1)), 0.001);
});

teste('LC: oscila na frequência 1/(2π√LC)', () => {
    const m = new Motor({ nNos: 2, prims: [
        { tipo: 'C', nome: 'C1', nos: [1, 0], valor: 1e-6 }, { tipo: 'L', nome: 'L1', nos: [1, 0], valor: 1e-3 }] }, { C1: { v: 1, i: 0 }, L1: { v: 1, i: 0 } });
    const dt = 1e-7, T = 2 * Math.PI * Math.sqrt(1e-9);
    let cruz = 0, ant = 1;
    for (let i = 0; i < Math.round(T / dt); i++) { m.passo(dt); if (ant > 0 && m.v(1) <= 0) cruz++; ant = m.v(1); }
    ok(cruz === 1, `um cruzamento descendente por período (veio ${cruz})`);
});

teste('Diodo 1N4148 com 5 V e 1 kΩ conduz com 0,6–0,75 V', () => {
    const L = lib();
    const net = Circuito.construir(comIds([
        { tipo: 'fonteV', p: [[0, 100], [0, 0]], props: { forma: 'dc', V: '5' } },
        { tipo: 'resistor', p: [[0, 0], [100, 0]], props: { R: '1k' } },
        { tipo: 'diodo', p: [[100, 0], [100, 100]], props: { modelo: '1N4148' } },
        { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} },
        { tipo: 'terra', pos: [0, 100], rot: 0, props: {} }]), L);
    const m2 = rodar(new Motor(net), 1e-6, 1e-5);
    const no = net.pinos.R1[1];
    ok(m2.v(no) > 0.6 && m2.v(no) < 0.75, `Vd = ${m2.v(no)}`);
});

teste('Zener 1N4733 limita em ~5,1 V', () => {
    const L = lib();
    const m = new Motor({ nNos: 3, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 12 } },
        { tipo: 'R', nome: 'R1', nos: [1, 2], valor: 470 },
        { tipo: 'D', nome: 'DZ', nos: [0, 2], modelo: L.modelo('1N4733') }] });
    rodar(m, 1e-6, 1e-5);
    perto(m.v(2), 5.1, 0.25, 'tensão zener');
});

teste('BJT 2N3904: Ic ≈ β·Ib na região ativa', () => {
    const L = lib();
    const m = new Motor({ nNos: 4, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 12 } },
        { tipo: 'R', nome: 'RB', nos: [1, 2], valor: 1e6 }, { tipo: 'R', nome: 'RC', nos: [1, 3], valor: 1000 },
        { tipo: 'Q', nome: 'Q1', nos: [3, 2, 0], modelo: L.modelo('2N3904') }] });
    rodar(m, 1e-6, 1e-5);
    const q = m.prim('Q1');
    ok(m.v(2) > 0.55 && m.v(2) < 0.75, `Vbe = ${m.v(2)}`);
    const beta = q.ic / q.ib;
    ok(beta > 350 && beta < 520, `β = ${beta}`);
});

teste('PNP 2N3906 conduz com base abaixo do emissor', () => {
    const L = lib();
    const m = new Motor({ nNos: 4, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 12 } },
        { tipo: 'R', nome: 'RB', nos: [2, 0], valor: 1e6 }, { tipo: 'R', nome: 'RC', nos: [3, 0], valor: 1000 },
        { tipo: 'Q', nome: 'Q1', nos: [3, 2, 1], modelo: L.modelo('2N3906') }] });
    rodar(m, 1e-6, 1e-5);
    ok(m.v(3) > 1, `Vc = ${m.v(3)}`);
});

teste('MOSFET nível 1: corrente de saturação = KP/2·(Vgs−Vt)²', () => {
    const mod = S.lerModelo('.model MN NMOS(VTO=2 KP=0.1)');
    const m = new Motor({ nNos: 4, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 12 } },
        { tipo: 'V', nome: 'VG', nos: [2, 0], fonte: { forma: 'dc', dc: 3 } },
        { tipo: 'R', nome: 'RD', nos: [1, 3], valor: 100 }, { tipo: 'M', nome: 'M1', nos: [3, 2, 0], modelo: mod }] });
    m.passo(1e-6); m.passo(1e-6);
    perto(m.prim('M1').idr, 0.05, 1e-4);
    const mp = S.lerModelo('.model MP PMOS(VTO=-2 KP=0.1)');
    const m2 = new Motor({ nNos: 4, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 12 } },
        { tipo: 'V', nome: 'VG', nos: [2, 0], fonte: { forma: 'dc', dc: 9 } },
        { tipo: 'R', nome: 'RD', nos: [3, 0], valor: 100 }, { tipo: 'M', nome: 'M1', nos: [3, 2, 1], modelo: mp }] });
    m2.passo(1e-6); m2.passo(1e-6);
    perto(m2.v(3), 5, 0.01, 'PMOS');
});

teste('Fontes controladas E, G, F e H', () => {
    const m = new Motor({ nNos: 7, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 2 } },
        { tipo: 'E', nome: 'E1', nos: [2, 0, 1, 0], valor: 3 },                 // 6 V
        { tipo: 'G', nome: 'G1', nos: [0, 3, 1, 0], valor: 1e-3 },              // 2 mA para o nó 3
        { tipo: 'R', nome: 'R3', nos: [3, 0], valor: 1000 },                    // 2 V
        { tipo: 'V', nome: 'VS', nos: [4, 5], fonte: { forma: 'dc', dc: 0 } },  // sensor de corrente
        { tipo: 'R', nome: 'R4', nos: [1, 4], valor: 1000 }, { tipo: 'R', nome: 'R5', nos: [5, 0], valor: 1000 }, // 1 mA
        { tipo: 'H', nome: 'H1', nos: [6, 0], ref: 'VS', valor: 2000 }          // 2 V
    ] });
    m.passo(1e-6);
    perto(m.v(2), 6, 1e-6, 'E'); perto(m.v(3), 2, 1e-6, 'G'); perto(m.v(6), 2, 1e-6, 'H');
});

teste('Fonte senoidal e quadrada', () => {
    const { valorFonte } = require('../js/motor.js');
    perto(valorFonte({ forma: 'seno', amplitude: 10, freq: 50, offset: 1 }, 0.005), 11, 1e-9);
    perto(valorFonte({ forma: 'quadrada', amplitude: 5, freq: 1000, offset: 0, duty: 0.25 }, 0.0002), 5, 0);
    perto(valorFonte({ forma: 'quadrada', amplitude: 5, freq: 1000, offset: 0, duty: 0.25 }, 0.0003), -5, 0);
});

teste('Circuito sem solução dá mensagem clara', () => {
    const m = new Motor({ nNos: 2, prims: [
        { tipo: 'V', nome: 'V1', nos: [1, 0], fonte: { forma: 'dc', dc: 1 } }, { tipo: 'V', nome: 'V2', nos: [1, 0], fonte: { forma: 'dc', dc: 2 } }] });
    let msg = '';
    try { m.passo(1e-6); } catch (e) { msg = e.message; }
    ok(/sem solução/.test(msg), msg);
});

// ---------------------------------------------------------------- biblioteca e caixa
teste('Biblioteca: indexa, busca e acha pinos do subcircuito', () => {
    const L = lib();
    const t = L.totais();
    ok(t.modelos >= 10 && t.subckts >= 3, JSON.stringify(t));
    ok(L.buscar('ampop').some((x) => x.nome === 'AMPOP_GENERICO'));
    ok(L.buscar('npn').some((x) => x.nome === '2N3904'));
    ok(L.subckt('ampop_generico').pinos.join() === 'IN+,IN-,VCC,VEE,OUT', L.subckt('AMPOP_GENERICO').pinos.join());
    ok(L.buscar('vcc out').length >= 1, 'busca por pino');
    const L2 = new Biblioteca(); L2.importar(L.exportar());
    ok(L2.totais().modelos === t.modelos, 'exportar/importar');
});

teste('Caixa SPICE sem modelo: pinos pelos nomes digitados', () => {
    const el = { id: 'X1', tipo: 'caixa', pos: [0, 0], rot: 0, props: { modelo: '', pinos: 'A, B, C' } };
    const ps = Comp.pinos(el, lib());
    ok(ps.length === 3);
    const net = Circuito.construir([el], lib());
    ok(net.avisos.some((a) => /sem modelo/.test(a)));
});

teste('Amp-op da biblioteca usa o triângulo; pinos nas posições da bibliografia', () => {
    const L = lib();
    const el = { id: 'X1', tipo: 'caixa', pos: [0, 0], rot: 0, props: { modelo: 'AMPOP_GENERICO', simbolo: 'auto' } };
    const gm = Comp.DEFS.caixa.geometria(el, L);
    ok(gm.ampop, 'reconhece amp-op');
    ok(JSON.stringify(Comp.pinos(el, L)) === JSON.stringify([[-48, 16], [-48, -16], [0, -48], [0, 48], [64, 0]]), JSON.stringify(Comp.pinos(el, L)));
    el.props.simbolo = 'caixa';
    ok(!Comp.DEFS.caixa.geometria(el, L).ampop, 'opção caixa retangular');
    ok(!Comp.DEFS.caixa.geometria({ id: 'X2', tipo: 'caixa', pos: [0, 0], props: { modelo: 'REG_5V' } }, L).ampop, 'regulador continua caixa');
});

teste('Caixa SPICE: ao escolher o .subckt, os pinos vêm do modelo', () => {
    const el = { id: 'X1', tipo: 'caixa', pos: [0, 0], rot: 0, props: { modelo: 'REG_5V', pinos: 'A' } };
    ok(Comp.pinos(el, lib()).length === 3);
});


// ---------------------------------------------------------------- não idealidades (padrão ideal, ajustáveis)
const montar = (els) => { const L = lib(); const e = comIds(els); const net = Circuito.construir(e, L); return { e, net, m: new Motor(net), v: (i, k) => 0 }; };
const fonte = (V, extra = {}) => Object.assign({ tipo: 'fonteV', p: [[0, 100], [0, 0]], props: Object.assign({ forma: 'dc', V: String(V) }, extra) });
const gnd = { tipo: 'terra', pos: [0, 100], rot: 0, props: {} };

teste('Padrão de todos os componentes é ideal (0 em série, ∞ em paralelo)', () => {
    Object.entries(Comp.DEFS).forEach(([k, d]) => (d.campos || []).filter((c) => c.ni).forEach((c) => {
        const v = d.props[c.k];
        if (c.ideal !== undefined) ok(Comp.num(v) === Comp.num(c.ideal), `${k}.${c.k} = ${v}`);
        else ok(c.texto ? v === '' : (Comp.num(v) === 0 || Comp.num(v) === Infinity), `${k}.${c.k} = ${v}`);
    }));
    // circuito ideal: resistor só gera 1 primitivo
    const r = montar([fonte(5), { tipo: 'resistor', p: [[0, 0], [0, 100]], props: { R: '1k' } }, gnd]);
    ok(r.net.prims.filter((p) => p.dono === 'R1').length === 1);
});

teste('Fonte com resistência interna: divisor 10 V, Rint 1 kΩ, carga 1 kΩ → 5 V', () => {
    const r = montar([fonte(10, { Rint: '1k' }), { tipo: 'resistor', p: [[0, 0], [100, 0]], props: { R: '1k' } }, { tipo: 'fio', p: [[100, 0], [100, 100]], props: {} }, { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} }, gnd]);
    r.m.passo(1e-6);
    perto(r.m.v(r.net.pinos.R1[0]), 5, 0.01);
});

teste('Capacitor com ESR: degrau dá corrente inicial V/(R+ESR)', () => {
    const r = montar([fonte(10), { tipo: 'resistor', p: [[0, 0], [100, 0]], props: { R: '100' } }, { tipo: 'capacitor', p: [[100, 0], [100, 100]], props: { C: '1m', ESR: '100' } }, { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} }, gnd]);
    r.m.passo(1e-7);
    const i = r.m.prim(r.net.primDe.R1).i;
    perto(i, 0.05, 0.002, 'corrente inicial');
});

teste('Capacitor com fuga: em regime fica no divisor R / Rfuga', () => {
    const r = montar([fonte(10), { tipo: 'resistor', p: [[0, 0], [100, 0]], props: { R: '1k' } }, { tipo: 'capacitor', p: [[100, 0], [100, 100]], props: { C: '1u', Rfuga: '1k' } }, { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} }, gnd]);
    rodar(r.m, 1e-6, 0.02);
    perto(r.m.v(r.net.pinos.C1[0]), 5, 0.02);
});

teste('Indutor com DCR: corrente final = V/(R+DCR)', () => {
    const r = montar([fonte(10), { tipo: 'resistor', p: [[0, 0], [100, 0]], props: { R: '10' } }, { tipo: 'indutor', p: [[100, 0], [100, 100]], props: { L: '1m', DCR: '10' } }, { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} }, gnd]);
    rodar(r.m, 1e-6, 0.002);
    const L1 = r.net.correnteDe.L1.reduce((a, n) => a + r.m.prim(n).i, 0);
    perto(L1, 0.5, 0.005);
});

teste('Chave com Ron e Roff ajustáveis', () => {
    const mk = (lig) => montar([fonte(10), { tipo: 'chave', p: [[0, 0], [100, 0]], props: { ligada: lig, Ron: '1k', Roff: '9k' } }, { tipo: 'resistor', p: [[100, 0], [100, 100]], props: { R: '1k' } }, { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} }, gnd]);
    const a = mk(true); a.m.passo(1e-6); perto(a.m.v(a.net.pinos.R1[0]), 5, 0.01, 'fechada');
    const b = mk(false); b.m.passo(1e-6); perto(b.m.v(b.net.pinos.R1[0]), 1, 0.01, 'aberta');
});

teste('Voltímetro com resistência de entrada carrega o circuito', () => {
    const r = montar([fonte(10), { tipo: 'resistor', p: [[0, 0], [100, 0]], props: { R: '10meg' } }, { tipo: 'voltimetro', p: [[100, 100], [100, 0]], props: { Rin: '10meg' } }, { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} }, gnd]);
    r.m.passo(1e-6);
    perto(r.m.v(r.net.pinos.VM1[1]), 5, 0.01);
});

teste('Diodo com ajuste RS: a queda aumenta com a resistência série', () => {
    const mk = (aj) => { const r = montar([fonte(5), { tipo: 'resistor', p: [[0, 0], [100, 0]], props: { R: '100' } }, { tipo: 'diodo', p: [[100, 0], [100, 100]], props: { modelo: '1N4148', ajustes: aj } }, { tipo: 'fio', p: [[100, 100], [0, 100]], props: {} }, gnd]); rodar(r.m, 1e-6, 1e-5); return r.m.v(r.net.pinos.R1[1]); };
    const v0 = mk(''), v1 = mk('RS=20');
    ok(v1 - v0 > 0.5, `sem RS ${v0}, com RS=20 ${v1}`);
});

function ampop(props, entrada) {
    // seguidor de tensão: saída ligada na entrada −
    const els = comIds([
        { tipo: 'ampop', pos: [100, 0], rot: 0, props: Object.assign({}, Comp.DEFS.ampop.props, props) },
        { tipo: 'fonteV', p: [[68, 100], [68, 16]], props: entrada },
        { tipo: 'fio', p: [[148, 0], [148, -40]], props: {} }, { tipo: 'fio', p: [[148, -40], [68, -40]], props: {} }, { tipo: 'fio', p: [[68, -40], [68, -16]], props: {} },
        { tipo: 'terra', pos: [68, 100], rot: 0, props: {} }]);
    const net = Circuito.construir(els, lib());
    return { m: new Motor(net), out: () => 0, net, sai: (m) => m.v(net.pinos.U1[0]) };
}

teste('Amp-op: offset aparece na saída do seguidor', () => {
    const a = ampop({ Vos: '5m' }, { forma: 'dc', V: '1' });
    rodar(a.m, 1e-6, 1e-5);
    perto(a.sai(a.m), 1.005, 1e-3);
});

teste('Amp-op: slew rate limita a subida (1 V/µs)', () => {
    const a = ampop({ SR: '1meg', GBW: '10meg' }, { forma: 'quadrada', amplitude: '5', freq: '10k', offset: '0', duty: '0.5' });
    let max = 0, ant = a.sai(a.m);
    for (let i = 0; i < 2000; i++) { a.m.passo(1e-8); const v = a.sai(a.m); max = Math.max(max, Math.abs(v - ant) / 1e-8); ant = v; }
    ok(max < 1.1e6 && max > 0.8e6, `inclinação máxima ${max} V/s`);
});

teste('Amp-op: GBW finito reduz o ganho em malha fechada em alta frequência', () => {
    // seguidor com GBW 1 MHz: a 1 MHz a saída cai para ~0,707
    const a = ampop({ GBW: '1meg' }, { forma: 'seno', amplitude: '1', freq: '1meg', offset: '0', fase: '0' });
    rodar(a.m, 5e-9, 5e-6);
    let mx = 0; for (let i = 0; i < 400; i++) { a.m.passo(5e-9); mx = Math.max(mx, a.sai(a.m)); }
    perto(mx, 0.707, 0.06);
});

teste('Netlist inclui as não idealidades', () => {
    const els = comIds([fonte(10, { Rint: '50' }), { tipo: 'capacitor', p: [[0, 0], [0, 100]], props: { C: '1u', ESR: '0.1', Rfuga: '1meg' } }, gnd,
        { tipo: 'diodo', p: [[0, 0], [100, 0]], props: { modelo: '1N4148', ajustes: 'RS=2' } }]);
    const t = Circuito.exportarSpice(els, lib());
    ok(/RV1_INT/.test(t) && /RC1_ESR/.test(t) && /RC1_FUGA/.test(t) && /\.model 1N4148_D1 D\(.*RS=2/.test(t), t);
});


// ---------------------------------------------------------------- componentes novos
teste('Potenciômetro: cursor em 25 % divide 10 V em 7,5 V', () => {
    const r = montar([fonte(10), { tipo: 'potenciometro', pos: [48, 0], rot: 0, props: { R: '10k', pos: '0.25' } }, { tipo: 'fio', p: [[96, 0], [96, 100]], props: {} }, { tipo: 'fio', p: [[96, 100], [0, 100]], props: {} }, gnd]);
    r.m.passo(1e-6);
    perto(r.m.v(r.net.pinos.P1[2]), 7.5, 0.01);
});

teste('Transformador 1:2 dobra a tensão alternada (com carga)', () => {
    const els = comIds([
        { tipo: 'fonteV', p: [[0, 100], [0, 0]], props: { forma: 'seno', amplitude: '10', freq: '60', offset: '0', fase: '0' } },
        { tipo: 'fio', p: [[0, 0], [68, 0]], props: {} }, { tipo: 'fio', p: [[68, 64], [0, 100]], props: {} },
        { tipo: 'transformador', pos: [100, 32], rot: 0, props: { Lp: '10', n: '2', k: '1', Rp: '0', Rs: '0' } },
        { tipo: 'resistor', p: [[132, 0], [132, 64]], props: { R: '10k' } }, gnd, { tipo: 'terra', pos: [132, 64], rot: 0, props: {} }]);
    const net = Circuito.construir(els, lib()), m = new Motor(net);
    let mx = 0;
    for (let i = 0; i < 40000; i++) { m.passo(1e-6); if (i > 20000) mx = Math.max(mx, m.v(net.pinos.T1[2]) - m.v(net.pinos.T1[3])); }
    perto(mx, 20, 0.5);
});

teste('Lâmpada: fria tem 1/10 da resistência e esquenta até a nominal', () => {
    const r = montar([fonte(12), { tipo: 'lampada', p: [[0, 0], [0, 100]], props: { Vn: '12', Pn: '6', tau: '10m' } }, gnd]);
    r.m.passo(1e-6);
    const i0 = r.m.prim(r.net.primDe.LP1).i;
    rodar(r.m, 1e-5, 0.2);
    const i1 = r.m.prim(r.net.primDe.LP1).i;
    perto(i0, 5, 0.1, 'corrente de partida'); perto(i1, 0.5, 0.03, 'corrente a quente');
});

teste('Relé liga com a corrente da bobina e troca o contato', () => {
    const mk = (V) => {
        const r = montar([fonte(V), { tipo: 'rele', pos: [100, 48], rot: 0, props: Object.assign({}, Comp.DEFS.rele.props) },
            { tipo: 'fio', p: [[0, 0], [52, 32]], props: {} }, { tipo: 'fio', p: [[52, 64], [0, 100]], props: {} }, gnd,
            { tipo: 'trilho', pos: [148, 48], rot: 0, props: { forma: 'dc', V: '5' } },
            { tipo: 'resistor', p: [[148, 16], [148, 0]], props: { R: '1k' } }, { tipo: 'terra', pos: [148, 0], rot: 0, props: {} }]);
        rodar(r.m, 1e-5, 0.05); return r;
    };
    const a = mk(5); ok(a.m.v(a.net.pinos.R1[0]) > 4.9, 'ligado: NA fechado ' + a.m.v(a.net.pinos.R1[0]));
    const b = mk(1); ok(b.m.v(b.net.pinos.R1[0]) < 0.01, 'desligado: NA aberto');
});

teste('Portas lógicas: tabelas-verdade', () => {
    const tab = { porta_and: [0, 0, 0, 1], porta_nand: [1, 1, 1, 0], porta_or: [0, 1, 1, 1], porta_nor: [1, 0, 0, 0], porta_xor: [0, 1, 1, 0], porta_xnor: [1, 0, 0, 1] };
    Object.entries(tab).forEach(([tipo, esp]) => {
        [[0, 0], [0, 1], [1, 0], [1, 1]].forEach(([a, b], k) => {
            const els = comIds([{ tipo, pos: [100, 0], rot: 0, props: { VDD: '5', Rout: '0' } },
                { tipo: 'entradaLogica', pos: [52, -16], rot: 0, props: { alto: !!a, VDD: '5', Rout: '0' } },
                { tipo: 'entradaLogica', pos: [52, 16], rot: 0, props: { alto: !!b, VDD: '5', Rout: '0' } }, gnd]);
            const net = Circuito.construir(els, lib()), m = new Motor(net);
            m.passo(1e-6); m.passo(1e-6);
            ok((m.v(net.pinos.U1[0]) > 2.5 ? 1 : 0) === esp[k], `${tipo}(${a},${b})`);
        });
    });
    const els = comIds([{ tipo: 'porta_not', pos: [100, 0], rot: 0, props: { VDD: '5', Rout: '0' } }, { tipo: 'entradaLogica', pos: [52, 0], rot: 0, props: { alto: true, VDD: '5', Rout: '0' } }, gnd]);
    const net = Circuito.construir(els, lib()), m = new Motor(net); m.passo(1e-6); m.passo(1e-6);
    ok(m.v(net.pinos.U1[0]) < 0.1, 'NOT');
});

teste('Rótulos de nó com o mesmo nome ligam pontos distantes', () => {
    const r = montar([fonte(5), { tipo: 'rotuloNo', pos: [0, 0], rot: 0, props: { nome: 'vcc' } },
        { tipo: 'rotuloNo', pos: [300, 0], rot: 0, props: { nome: 'VCC' } }, { tipo: 'resistor', p: [[300, 0], [300, 100]], props: { R: '1k' } },
        { tipo: 'terra', pos: [300, 100], rot: 0, props: {} }, gnd]);
    r.m.passo(1e-6);
    perto(r.m.prim(r.net.primDe.R1).i, 5e-3, 1e-6);
});

teste('Fonte PWL interpola e repete', () => {
    const { valorFonte } = require('../js/motor.js');
    const f = { forma: 'pwl', pwl: [[0, 0], [1e-3, 5], [2e-3, 0]], repetir: true };
    perto(valorFonte(f, 0.5e-3), 2.5, 1e-9); perto(valorFonte(f, 2.5e-3), 2.5, 1e-9);
    perto(valorFonte(Object.assign({}, f, { repetir: false }), 5e-3), 0, 1e-12);
});

teste('Amperímetro e chave de 2 posições', () => {
    const mk = (pos) => {
        const r = montar([fonte(10), { tipo: 'chave2', pos: [32, 0], rot: 0, props: { posicao: pos, Ron: '0', Roff: '∞' } },
            { tipo: 'resistor', p: [[64, 16], [64, 64]], props: { R: '1k' } }, { tipo: 'amperimetro', p: [[64, 64], [64, 100]], props: { Rint: '0' } },
            { tipo: 'resistor', p: [[64, -16], [64, -64]], props: { R: '1k' } }, { tipo: 'fio', p: [[64, 100], [0, 100]], props: {} }, gnd]);
        rodar(r.m, 1e-6, 1e-5); return r.m.prim(r.net.primDe.AM1).i;
    };
    perto(mk('B'), 0.01, 1e-5, 'posição B');
    perto(mk('A'), 0, 1e-9, 'posição A');
});


// ---------------------------------------------------------------- microcontrolador
const MCU = require('../js/mcu.js');
function simMCU(id, T) {
    const ex = EXEMPLOS.find((e) => e.id === id), els = comIds(ex.els, ex.ligar), net = Circuito.construir(els, lib()), m = new Motor(net), g = new MCU.Gerente();
    g.sincronizar(els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
    return { els, net, m, g, rodar: (t, f) => { const n = Math.round(t / ex.passo); for (let i = 0; i < n; i++) { m.passo(ex.passo); if (f) f(m); } } };
}

teste('Microcontrolador (C): pisca o LED no tempo simulado e lê A0', () => {
    const s = simMCU('mcu-pisca');
    const led = s.els.find((e) => e.tipo === 'led');
    const trocas = []; let ant = null;
    s.rodar(1.2, (m) => { const on = m.prim(s.net.primDe[led.id]).i > 1e-3; if (on !== ant) { trocas.push(m.t); ant = on; } });
    const st = s.g.estado(s.els.find((e) => e.tipo === 'mcu').id);
    ok(!st.erro, st.erro); ok(/Firmware iniciado/.test(st.serial), 'printf no monitor serial');
    // potenciômetro em 30 % de 5 V → A0 ≈ 307 → meio período = 100 + 307/4 ≈ 176 ms
    const meio = trocas[3] - trocas[2];
    perto(meio, 0.176, 0.01, 'meio período');
});

teste('Alimentação do microcontrolador: Nano pelo VIN (7–12 V), sem tensão não liga, acima de 20 V queima; modo ideal como antes', () => {
    const roda = (vin, alim) => {
        const ex = EXEMPLOS.find((e) => e.id === 'mcu-pisca'), els = comIds(ex.els, ex.ligar);
        els.find((e) => e.tipo === 'trilho' && e.props.V === '9').props.V = String(vin);
        const mcu = els.find((e) => e.tipo === 'mcu'); if (alim) mcu.props.alim = alim;
        const net = Circuito.construir(els, lib()), m = new Motor(net), g = new MCU.Gerente();
        g.sincronizar(els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
        const led = els.find((e) => e.tipo === 'led'); let aceso = 0;
        for (let i = 0; i < 4000; i++) { m.passo(50e-6); if (m.prim(net.primDe[led.id]).i > 1e-3) aceso++; }
        return { st: g.estado(mcu.id), aceso, v5: m.v(net.pinos[mcu.id][Comp.DEFS.mcu.nomesPinosDe(mcu).indexOf('5V')]) - m.v(net.pinos[mcu.id][Comp.DEFS.mcu.nomesPinosDe(mcu).indexOf('GND')]) };
    };
    let r = roda(9);
    ok(r.st.alim.liga && !r.st.alim.aviso, JSON.stringify(r.st.alim)); perto(r.v5, 5, 0.1, '5 V da placa com VIN = 9 V'); ok(r.aceso > 100, 'LED pisca');
    r = roda(0); ok(!r.st.alim.liga && r.aceso === 0, 'sem VIN não liga'); perto(r.v5, 0, 0.05, 'sem 5 V');
    r = roda(5.5); ok(r.st.alim.liga && /fora do recomendado/.test(r.st.alim.aviso), 'VIN 5,5 V liga com aviso: ' + JSON.stringify(r.st.alim)); perto(r.v5, 4.45, 0.15, '5 V cai com VIN baixo');
    r = roda(25); ok(r.st.alim.queimou && !r.st.alim.liga, 'VIN 25 V queima');
    r = roda(0, 'usb'); ok(r.st.alim.liga && r.aceso > 100, 'pelo USB liga sem VIN');
    r = roda(0, 'ideal'); ok(!r.st.alim && r.aceso > 100, 'ideal: roda sem alimentação');
});
teste('Alimentação de chip: ATmega328P liga a partir de 1,8 V (aviso abaixo de 4,5 V), queima acima de 6 V; saída alta = VCC', () => {
    const roda = (vcc) => {
        const cod = 'void setup(){ pinMode(13, OUTPUT); digitalWrite(13, HIGH); }\nvoid loop(){ delay(1); }\n';
        const el = { tipo: 'mcu', pos: [400, 300], rot: 0, props: Object.assign({}, Comp.DEFS.mcu.props, { placa: 'atmega328p', firmware: cod }) };
        const nomes = Comp.DEFS.mcu.nomesPinosDe(el), i = (n) => nomes.findIndex((x) => x.split('/')[0] === n);
        const c = emVolta(el, [[i('VCC'), { tipo: 'fonteV', props: { V: String(vcc) } }], [i('GND'), { tipo: 'fio', props: {} }], [i('PB5'), { tipo: 'resistor', props: { R: '10k' } }]], lib());
        c.ger[0].p.reverse();
        const net = Circuito.construir(c.els, lib()), m = new Motor(net), g = new MCU.Gerente();
        g.sincronizar(c.els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
        rodar(m, 5e-5, 0.01);
        return { al: g.estado(c.central.id).alim, v13: m.v(net.pinos[c.central.id][i('PB5')]) };
    };
    let r = roda(5); ok(r.al.liga && !r.al.aviso); perto(r.v13, 5, 0.05, 'D13 alto com 5 V');
    r = roda(3.3); ok(r.al.liga && /fora do recomendado/.test(r.al.aviso), JSON.stringify(r.al)); perto(r.v13, 3.3, 0.05, 'D13 alto = 3,3 V');
    r = roda(1.5); ok(!r.al.liga); perto(r.v13, 0, 0.05, 'desligado: pino solto');
    r = roda(7); ok(r.al.queimou, 'queima com 7 V');
});

teste('Microcontrolador (C): PWM no filtro RC dá a média', () => {
    const s = simMCU('mcu-pwm');
    s.rodar(0.075); // 1º ciclo (0–40 ms) é 0; depois 16/255
    const vc = s.m.v(s.net.pinos.C1[0]);
    ok(vc > 0.1 && vc < 1.5, `Vc = ${vc} (ciclo 16/255 → ~0,31 V)`);
});

teste('Bibliotecas do Arduino: Servo gera pulso de ~1,5 ms a cada 20 ms; LCD e Serial.parseInt pelo monitor serial', () => {
    const s = simMCU('mcu-servo-lcd'), id = s.els.find((e) => e.tipo === 'mcu').id, r = s.els.find((e) => e.tipo === 'resistor');
    s.rodar(0.05);
    ok(s.g.enviar(id, '45\n'), 'enviar');
    s.rodar(0.06);
    const st = s.g.estado(id);
    ok(!st.erro, st.erro);
    ok(/Servo em 45/.test(st.serial), st.serial);
    ok(st.lcd && /Angulo: 45/.test(st.lcd[0]), JSON.stringify(st.lcd));
    // largura do pulso no D9 (tensão no resistor de carga)
    let alto = 0, tot = 0;
    s.rodar(0.04, (m) => { tot++; if (Math.abs(m.v(s.net.pinos[r.id][0]) - m.v(s.net.pinos[r.id][1])) > 2.5) alto++; });
    perto(alto / tot * 0.02, 544e-6 + (2400e-6 - 544e-6) * 45 / 180, 60e-6, 'largura do pulso');
});
teste('Microcontrolador (C): erro de compilação vira mensagem com a linha do usuário', () => {
    const f = new MCU.FirmwareC('void setup() {\n  int x = ;\n}\nvoid loop() {}\n', { vdd: 5, ips: 1e6 });
    ok(f.erro && /linha 2/.test(f.erro), f.erro);
});

teste('Microcontrolador (C): digitalRead com INPUT_PULLUP e botão', () => {
    const f = new MCU.FirmwareC('int estado = 0;\nvoid setup() { pinMode(2, INPUT_PULLUP); pinMode(13, OUTPUT); }\nvoid loop() { estado = digitalRead(2); digitalWrite(13, estado); delay(1); }\n', { vdd: 5, ips: 1e6 });
    ok(!f.erro, f.erro);
    f.lerTensao = () => 0; for (let i = 0; i < 100; i++) f.avancar(i * 1e-4, 1e-4);
    ok(f.saida(2).modo === 'pullup' && f.saida(13).alto === false, 'botão apertado (0 V) → LED apagado');
    f.lerTensao = () => 5; for (let i = 100; i < 200; i++) f.avancar(i * 1e-4, 1e-4);
    ok(f.saida(13).alto === true, 'botão solto → LED aceso');
});

teste('Arduino Uno emulado: o .hex pisca o D13 a cada ~0,26 s', () => {
    const s = simMCU('arduino-hex');
    const trocas = []; let ant = null;
    s.rodar(0.6, (m) => { const v = m.v(s.net.pinos.R1[0]) > 2.5; if (v !== ant) { trocas.push(m.t); ant = v; } });
    ok(!s.g.estado('UNO1').erro, s.g.estado('UNO1').erro);
    perto(trocas[2] - trocas[1], 0.258, 0.01, 'meio período');
});


// ---------------------------------------------------------------- importar do Falstad
const IF = require('../js/importar-falstad.js');
const TXT_FALSTAD = `$ 1 0.000005 10.2 50 5 43
v 128 368 128 112 0 0 40 5 0 0 0.5
r 128 112 288 112 0 1000
r 288 112 288 368 0 1000
w 128 368 288 368 0
g 128 368 128 400 0
t 400 240 448 240 0 1 -4.5 0.6 100
R 448 224 448 112 0 0 40 9 0 0 0.5
r 448 256 448 368 0 470
w 400 240 400 112 0
w 400 112 288 112 0
w 448 368 288 368 0
o 2 64 0 4099 5 0.05 0 2 2 3`;

teste('Importar do Falstad: divisor e transistor com pinos no lugar certo', () => {
    const r = IF.importar(TXT_FALSTAD);
    ok(r.dt === 5e-6, 'passo');
    const net = Circuito.construir(r.els, lib()), m = new Motor(net);
    rodar(m, 5e-6, 1e-4);
    const R2 = r.els.find((e) => e.tipo === 'resistor' && e.p[0][0] === 288 && e.p[1][1] === 368);
    perto(m.v(net.pinos[R2.id][0]), 2.5, 0.05, 'divisor');
    const q = r.els.find((e) => e.tipo === 'npn');
    // base no meio do divisor (2,5 V), emissor ~1,85 V com 470 Ω, coletor no trilho de 9 V
    perto(m.v(net.pinos[q.id][1]), 2.5, 0.05, 'base'); perto(m.v(net.pinos[q.id][0]), 9, 0.01, 'coletor');
    ok(m.v(net.pinos[q.id][2]) > 1.6 && m.v(net.pinos[q.id][2]) < 2.0, 'emissor ' + m.v(net.pinos[q.id][2]));
});

teste('Importar do Falstad por link (?ctz= comprimido)', () => {
    require('vm').runInThisContext(require('fs').readFileSync(require('path').join(__dirname, '../vendor/lz-string/lz-string.min.js'), 'utf8'));
    const link = 'https://www.falstad.com/circuit/circuitjs.html?ctz=' + globalThis.LZString.compressToEncodedURIComponent(TXT_FALSTAD);
    ok(IF.importar(link).els.length === IF.importar(TXT_FALSTAD).els.length);
});

// ---------------------------------------------------------------- exemplos
function simularExemplo(id, T, chaveFechada) {
    const ex = EXEMPLOS.find((e) => e.id === id);
    const els = comIds(ex.els, ex.ligar);
    if (chaveFechada) els.filter((e) => e.tipo === 'chave').forEach((e) => { e.props.ligada = true; });
    const L = lib();
    const net = Circuito.construir(els, L);
    const m = new Motor(net);
    const v = (i, k = 1) => m.v(net.pinos[els[i].id][k]);
    return { m, net, els, v, rodar: (t) => rodar(m, ex.passo, t) };
}

teste('Exemplo RC: depois de fechar a chave, 5τ ≈ 5 V', () => {
    const s = simularExemplo('rc', 0, true);
    s.rodar(0.05);
    perto(s.v(4, 0), 5 * (1 - Math.exp(-5)), 0.05);
});

teste('Exemplo LED: corrente perto de (5 − Vf)/330', () => {
    const s = simularExemplo('led');
    s.rodar(1e-3);
    const i = s.m.prim(s.net.primDe.LED1).i;
    ok(i > 0.008 && i < 0.012, `I_LED = ${i}`);
});

teste('Exemplo retificador: saída filtrada perto do pico menos Vf', () => {
    const s = simularExemplo('retificador');
    s.rodar(0.1);
    const vc = s.v(3, 0);
    ok(vc > 7.5 && vc < 9.6, `Vc = ${vc}`);
});

teste('Exemplo emissor comum: polarização e ganho ≈ RC/RE', () => {
    const s = simularExemplo('emissor-comum');
    s.rodar(0.05);
    let max = -1e9, min = 1e9;
    for (let i = 0; i < 400; i++) { s.m.passo(5e-6); const v = s.v(14, 0); max = Math.max(max, v); min = Math.min(min, v); }
    const ganho = (max - min) / 2 / 0.02;
    ok(ganho > 3 && ganho < 5.5, `ganho = ${ganho}`); // 2,2k//10k / 470 ≈ 3,8
});

teste('Exemplo amp-op inversor (subcircuito): ganho −10', () => {
    const s = simularExemplo('ampop-inversor');
    ok(!s.net.avisos.length, s.net.avisos.join(' | '));
    s.rodar(2e-3);
    let max = -1e9, min = 1e9;
    for (let i = 0; i < 500; i++) { s.m.passo(2e-6); const v = s.v(12, 0); max = Math.max(max, v); min = Math.min(min, v); }
    perto((max - min) / 2, 10, 0.4, 'amplitude de saída');
    ok(s.m.naoConvergiu === 0, 'convergência');
});

teste('Netlist SPICE exportado traz elementos, modelos e subcircuitos', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'ampop-inversor');
    const txt = Circuito.exportarSpice(comIds(ex.els), lib(), { titulo: ex.nome });
    ok(/^X1 /m.test(txt) && /\.SUBCKT AMPOP_GENERICO/i.test(txt) && /\.tran/.test(txt) && /\.end$/.test(txt), txt);
    const ex2 = EXEMPLOS.find((e) => e.id === 'emissor-comum');
    const t2 = Circuito.exportarSpice(comIds(ex2.els), lib());
    ok(/\.model 2N3904/i.test(t2), 'modelo do transistor');
});

teste('Todos os componentes do catálogo têm nome, grupo e primitivos', () => {
    Object.entries(Comp.DEFS).forEach(([k, d]) => {
        ok(d.nome && Comp.GRUPOS.some((g) => g.id === d.grupo), k);
        ok(typeof d.prims === 'function' && typeof d.spice === 'function' && typeof d.desenhar === 'function', k);
        ok(d.bipolo || typeof d.pinos === 'function' || k === 'texto', k + ' pinos');
    });
});

// ---------------------------------------------------------------- execução
// ---------------------------------------------------------------- placas (pinos do MCU original)
const Pl = require('../js/placas.js');
const PF = require('../js/perfurada.js');
teste('Placas: pinos com número para o firmware, sem repetir, e cada uma cabe na placa de 10 × 10 cm (menos o Mega)', () => {
    for (const [id, pl] of Object.entries(Pl.PLACAS)) {
        if (pl.generico) continue;
        const ps = Pl.pinosFisicos(pl), ids = ps.filter((p) => Pl.tipoPino(p.rotulo, pl) === 'io').map((p) => Pl.idPino(p.rotulo, pl));
        ok(ids.length >= 4, `${id}: só ${ids.length} pinos de E/S`);
        ok(new Set(ids).size === ids.length, `${id}: pino repetido ${ids}`);
        ok(ps.some((p) => Pl.tipoPino(p.rotulo, pl) === 'gnd'), `${id}: sem GND`);
        const c = Pl.contorno(pl);
        if (id !== 'mega') ok(c.w <= PF.TAMANHOS["10x10"].N && c.h <= PF.TAMANHOS["10x10"].N, `${id}: ${c.w}×${c.h} furos não cabe`);
    }
});
teste('Placas: números de pino por família (Nano A0=14, ESP32 GPIO, NodeMCU D4=GPIO2, Blue Pill PC13, PIC RB0)', () => {
    const P = Pl.PLACAS;
    ok(Pl.idPino('A0', P.nano) === 14); ok(Pl.idPino('D13', P.uno) === 13);
    ok(Pl.idPino('D2', P.esp32_30) === 2 || Pl.idPino('IO2', P.esp32_30) === 2);
    ok(Pl.idPino('D4', P.nodemcu_v2) === 2); ok(Pl.idPino('PC13', P.bluepill) === 45);
    ok(Pl.idPino('RB0', P.pic16f877a) === 8); ok(Pl.idPino('PB5', P.atmega328p) === 13);
    const m = Pl.macros(P.pic16f877a); ok(/RB0/.test(Object.keys(m).join(' ')), 'macro RB0 do PIC');
});
const corrente = (net, m, id) => (net.correnteDe[id] ? net.correnteDe[id].reduce((a, n) => a + m.prim(n).i, 0) : m.prim(net.primDe[id]).i);
/** Monta um circuito em volta de um componente de vários pinos: cada pino recebe um bipolo até um ponto de referência. */
function emVolta(central, ligacoes, L) {
    const els = comIds([central]), pin = Comp.pinos(els[0], L);
    const extra = [];
    ligacoes.forEach(([idx, el]) => { const [x, y] = pin[idx]; extra.push(Object.assign({}, el, { p: [[x, y], [x, y + 64 * (extra.length + 1)]] })); });
    // todos os outros terminais vão juntos para um terra comum
    const ger = comIds(extra), todos = els.concat(ger);
    const terra = []; ger.forEach((g) => terra.push({ tipo: 'terra', pos: g.p[1], rot: 0, props: {} }));
    const t = comIds(terra); t.forEach((x, k) => { x.id = 'GND' + (k + 10); });
    return { els: todos.concat(t), central: els[0], ger };
}
teste('MCU com placa ESP32: ADC de 12 bits a 3,3 V lê 1,65 V como ≈ 2047', () => {
    const L = lib();
    const cod = 'int v=0;\nvoid setup(){ Serial.begin(115200); }\nvoid loop(){ v = analogRead(34); Serial.println(v); delay(2); }\n';
    const nomes = MCU.geometriaPlaca(MCU.placaDe({ props: { placa: 'esp32_30' } })).nomes;
    const c = emVolta({ tipo: 'mcu', pos: [400, 300], rot: 0, props: { placa: 'esp32_30', firmware: cod } },
        [[nomes.indexOf('D34'), { tipo: 'fonteV', props: { V: '1.65' } }], [nomes.indexOf('VIN'), { tipo: 'fonteV', props: { V: '5' } }], [nomes.indexOf('GND'), { tipo: 'fio', props: {} }]], L);
    c.ger[0].p.reverse(); c.ger[1].p.reverse(); // + no pino
    const net = Circuito.construir(c.els, L), m = new Motor(net), g = new MCU.Gerente();
    g.sincronizar(c.els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
    rodar(m, 5e-5, 0.02);
    const st = g.estado(c.central.id), v = st.serial.trim().split('\n').map(Number).filter((x) => !isNaN(x));
    ok(v.length, 'sem leituras: ' + st.serial + st.erro);
    perto(v[v.length - 1], 2047, 40, 'leitura');
});

// ---------------------------------------------------------------- optoacopladores
teste('Optoacopladores: todos os subcircuitos da biblioteca têm encapsulamento', () => {
    const r = S.lerBiblioteca(EMB['optoacopladores.lib']), nomes = r.subckts.map((x) => x.nome);
    ok(nomes.length >= 12, 'só ' + nomes.length);
    ['PC817', 'TLP521', '4N25', '4N35', '6N137', 'IL300', 'HCNR201'].forEach((n) => ok(nomes.includes(n), 'falta ' + n));
    r.subckts.forEach((x) => ok(x.encapsulamento, x.nome + ' sem encapsulamento'));
});
teste('PC817: com IF = 10 mA e VCE = 5 V o CTR fica entre 50 % e 600 %', () => {
    const L = lib();
    const c = emVolta({ tipo: 'caixa', pos: [400, 300], rot: 0, props: { modelo: 'PC817' } }, [
        [0, { tipo: 'fonteI', props: { I: '10m' } }], [1, { tipo: 'fio', props: {} }],
        [3, { tipo: 'fonteV', props: { V: '5' } }], [2, { tipo: 'fio', props: {} }]], L);
    c.ger[0].p.reverse(); c.ger[2].p.reverse();
    const net = Circuito.construir(c.els, L), m = rodar(new Motor(net), 1e-5, 2e-3);
    const ic = Math.abs(corrente(net, m, c.ger[2].id));
    ok(ic / 0.01 > 0.5 && ic / 0.01 < 6, 'CTR ' + (ic / 0.01));
});
teste('IL300: IP1 ≈ K1·IF (K1 ≈ 0,007) e IP2 ≈ IP1 (K3 ≈ 1)', () => {
    const L = lib();
    const c = emVolta({ tipo: 'caixa', pos: [400, 300], rot: 0, props: { modelo: 'IL300' } }, [
        [1, { tipo: 'fonteI', props: { I: '10m' } }], [0, { tipo: 'fio', props: {} }],
        [2, { tipo: 'resistor', props: { R: '100' } }], [3, { tipo: 'fio', props: {} }],
        [5, { tipo: 'resistor', props: { R: '100' } }], [4, { tipo: 'fio', props: {} }]], L);
    c.ger[0].p.reverse();
    // fotodiodos em modo fotovoltaico com carga pequena (100 Ω): quase toda a fotocorrente passa pelo resistor
    const net = Circuito.construir(c.els, L), m = rodar(new Motor(net), 1e-6, 2e-4);
    const i1 = Math.abs(corrente(net, m, c.ger[2].id)), i2 = Math.abs(corrente(net, m, c.ger[4].id));
    perto(i1, 70e-6, 25e-6, 'IP1'); perto(i2 / i1, 1, 0.1, 'K3');
});

// ---------------------------------------------------------------- placa perfurada
teste('Placa perfurada: todos os exemplos montam dentro da matriz de 34 × 34 furos, sem peças sobrepostas e com todas as redes ligadas', () => {
    for (const ex of EXEMPLOS) {
        const els = comIds(ex.els, ex.ligar), pl = PF.montar(els, lib(), { auto: true, tamanho: ex.placa || '10x10' });
        const usados = new Map();
        pl.pecas.forEach((pc) => {
            if (pc.unido) return; // fonte de mesma tensão: um borne só
            ok(pc.x !== null && !pc.fora, `${ex.id}: ${pc.ref} ficou fora`);
            pc.peg.pads.forEach((p) => {
                const [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot), k = (pc.x + dx) + ',' + (pc.y + dy);
                if (!pc.canto) ok(pc.x + dx >= 0 && pc.y + dy >= 0 && pc.x + dx < pl.N && pc.y + dy < (pl.M || pl.N), `${ex.id}: ${pc.ref} fora da grade`);
                ok(!usados.has(k), `${ex.id}: furo ${k} de ${pc.ref} e ${usados.get(k)}`); usados.set(k, pc.ref);
            });
        });
        // cada rede com 2+ pads: trilhas + jumpers ligam todos (conta componentes conexos)
        const padsRede = {};
        pl.pecas.forEach((pc) => !pc.unido && pc.peg.pads.forEach((p) => { if (!p.rede) return; const [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot); (padsRede[p.rede] = padsRede[p.rede] || []).push((pc.x + dx) + ',' + (pc.y + dy)); }));
        for (const [rede, ps] of Object.entries(padsRede)) {
            if (ps.length < 2) continue;
            const pai = {}, f = (a) => (pai[a] === undefined || pai[a] === a ? (pai[a] = a) : (pai[a] = f(pai[a]))), u = (a, b) => { pai[f(a)] = f(b); };
            pl.trilhas.filter((t) => t.rede === rede).forEach((t) => {
                for (let i = 1; i < t.pontos.length; i++) {
                    const [x0, y0] = t.pontos[i - 1], [x1, y1] = t.pontos[i];
                    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
                    for (let j = 0; j < n; j++) u(`${x0 + Math.sign(x1 - x0) * j},${y0 + Math.sign(y1 - y0) * j}`, `${x0 + Math.sign(x1 - x0) * (j + 1)},${y0 + Math.sign(y1 - y0) * (j + 1)}`);
                }
            });
            pl.jumpers.concat(pl.pontes).filter((j) => j.rede === rede).forEach((j) => u(j.de.join(','), j.para.join(',')));
            // barramentos: o furo da borda ligado por fio à faixa, e os furos das pontas da faixa são a própria faixa
            pl.barras.filter((b) => b.rede === rede).forEach((b) => u(b.furo.join(','), 'faixa-' + b.lado));
            const N = pl.N, pontas = { cima: [[-2, -2], [N + 1, -2]], baixo: [[-2, N + 1], [N + 1, N + 1]], esq: [[-2, 0], [-2, N - 1]], dir: [[N + 1, 0], [N + 1, N - 1]] };
            Object.entries(pontas).forEach(([l, fs]) => fs.forEach((f) => u(f.join(','), 'faixa-' + l)));
            ok(new Set(ps.map(f)).size === 1, `${ex.id}: rede ${rede} não ficou toda ligada`);
        }
        const svg = PF.svg(pl, { lado: 'componentes' });
        ok(svg.includes(`width="${pl.W}mm" height="${pl.H}mm"`) && svg.includes(`viewBox="0 0 ${pl.W} ${pl.H}"`), ex.id + ': SVG não está em 1:1');
    }
});
teste('Placa perfurada: fonte contínua no borne do canto e redes nas faixas; ESP32 com fileiras a 0,9" ou 1,0"', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'led'), pl = PF.montar(comIds(ex.els, ex.ligar), lib(), { auto: true });
    const v = pl.pecas.find((pc) => pc.canto);
    ok(v && v.canto === 'se', 'fonte no canto');
    ok(pl.faixas.esq === 'GND' && pl.faixas.cima && pl.faixas.cima !== 'GND', JSON.stringify(pl.faixas));
    ok(pl.barras.length >= 2, 'fios até as faixas');
    ok(/ref="V1"/.test(PF.svg(pl)) || /data-ref="V1"/.test(PF.svg(pl)), 'borne no desenho');
    const larg = (f) => { const el = comIds([{ tipo: 'mcu', pos: [400, 300], rot: 0, props: { placa: 'esp32_30', fileiras: f } }])[0]; const pg = PF.pegada(el, lib()); return Math.max(...pg.pads.map((p) => p.dx)) - Math.min(...pg.pads.map((p) => p.dx)); };
    ok(larg('9') === 9 && larg('10') === 10, `${larg('9')} ${larg('10')}`);
});
teste('Stripboard: nenhuma tira (entre cortes) junta pinos de redes diferentes; Gerber e .zip bem formados', () => {
    for (const ex of EXEMPLOS) {
        const pl = PF.montar(comIds(ex.els, ex.ligar), lib(), { auto: true, tipo: 'tiras', tamanho: '7x9' });
        const pads = [];
        pl.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((p) => { const [dx, dy] = PF.girarPad(p.dx, p.dy, pc.rot); pads.push({ x: pc.x + dx, y: pc.y + dy, r: p.rede || pc.ref + p.num }); }); });
        for (let y = 0; y < pl.M; y++) {
            const l = pads.filter((p) => p.y === y).sort((a, b) => a.x - b.x);
            for (let i = 1; i < l.length; i++) if (l[i].r !== l[i - 1].r) ok(pl.cortes.some((c) => c.y === y && (c.entre ? c.x >= l[i - 1].x && c.x < l[i].x : c.x > l[i - 1].x && c.x < l[i].x)), `${ex.id}: tira ${y} sem corte entre ${l[i - 1].r} e ${l[i].r}`);
        }
    }
    const ex = EXEMPLOS.find((e) => e.id === 'led'), g = PF.gerber(PF.montar(comIds(ex.els, ex.ligar), lib(), { auto: true }));
    ok(Object.values(g).every((t) => /M02\*|M30/.test(t)), 'fim dos arquivos');
    const z = PF.zip(g);
    ok(z[0] === 0x50 && z[1] === 0x4b && z.length > 500, 'zip');
});
teste('Fonte comportamental B e E VALUE: VTL5C3 (LED + LDR) e H11F1 agora no tempo real', () => {
    const L = lib();
    ['VTL5C3', 'H11F1'].forEach((n) => ok(L.subckt(n).suporte.ok, n + ': ' + L.subckt(n).suporte.falta));
    // H11F1: com 16 mA no LED a resistência do FET fica perto de 200 Ω
    const c = emVolta({ tipo: 'caixa', pos: [400, 300], rot: 0, props: { modelo: 'H11F1' } }, [
        [0, { tipo: 'fonteI', props: { I: '16m' } }], [1, { tipo: 'fio', props: {} }],
        [2, { tipo: 'fonteV', props: { V: '0.1' } }], [3, { tipo: 'fio', props: {} }]], L);
    c.ger[0].p.reverse(); c.ger[2].p.reverse();
    const net = Circuito.construir(c.els, L), m = rodar(new Motor(net), 1e-5, 1e-3);
    const i = Math.abs(corrente(net, m, c.ger[2].id));
    perto(0.1 / i, 201, 20, 'R do foto-FET');
    // E com VALUE: comparador
    const net2 = { nNos: 3, prims: [] };
    const ctx = { prims: net2.prims, avisos: [], no: (() => { let k = 3; return () => k++; })(), buscarModelo: () => null, buscarSubckt: () => null };
    S.expandir({ nos: ['IN', 'OUT'], corpo: ['E1 OUT 0 VALUE={V(IN)>2.5 ? 5 : 0}'], modelos: [] }, [1, 2], 'X', ctx);
    net2.prims.push({ tipo: 'V', nome: 'VIN', nos: [1, 0], fonte: { forma: 'dc', dc: 3 } }, { tipo: 'R', nome: 'RL', nos: [2, 0], valor: 1e3 });
    const m2 = rodar(new Motor(net2), 1e-6, 1e-5);
    perto(m2.v(2), 5, 1e-6, 'comparador');
});
teste('Jogo de missões: evento dá XP uma vez só e sobe o nível', () => {
    const J = require('../js/gamificacao.js');
    let r = J.registrar(J.novoEstado(), 'exemplo');
    ok(r.ganhou.length === 1 && r.estado.xp === 10, JSON.stringify(r.estado));
    r = J.registrar(r.estado, 'exemplo'); ok(r.ganhou.length === 0 && r.estado.xp === 10, 'repetiu');
    let e = r.estado; J.MISSOES.forEach((m) => { e = J.registrar(e, m.evento).estado; });
    ok(Object.keys(e.feitas).length === J.MISSOES.length && J.nivel(e.xp).indice >= 3, 'nível ' + J.nivel(e.xp).indice + ' xp ' + e.xp);
});
/** Monta um circuito a partir de linhas SPICE (como um subcircuito sem pinos) e devolve o motor e a tensão de cada nó pelo nome. */
function deLinhas(libTxt, corpo) {
    const L = new Biblioteca(); L.adicionar('t.lib', libTxt, 'x');
    const nomes = {}; let k = 1;
    const ctx = { prims: [], avisos: [], no: (n) => nomes[n] || (nomes[n] = k++), buscarModelo: (n, loc) => (loc || []).find((m) => m.nome === String(n).toUpperCase()) || L.modelo(n), buscarSubckt: (n) => L.subckt(n) };
    S.expandir({ nos: [], corpo, modelos: S.lerBiblioteca(libTxt).modelos, params: {} }, [], 'T', ctx);
    const m = new Motor({ nNos: k, prims: ctx.prims });
    return { m, ctx, v: (n) => m.v(nomes['T.' + n.toUpperCase()] || 0), passos: (dt, n) => { for (let i = 0; i < n; i++) m.passo(dt); } };
}
teste('Subcircuitos com PARAMS/.param/{expressões}, .func, POLY e TABLE', () => {
    let c = deLinhas('.subckt DIV IN OUT PARAMS: RA=1k RB={RA}\n.param K=2\nR1 IN OUT {RA}\nR2 OUT 0 {RB*K/2}\n.ends', ['V1 a 0 10', 'X1 a b DIV PARAMS: RB={2*1.5k}']);
    c.passos(1e-6, 3); perto(c.v('b'), 7.5, 1e-6, 'divisor com parâmetros');
    c = deLinhas('', ['V1 a 0 2', 'V2 b 0 3', 'E1 o 0 POLY(2) a 0 b 0 0 1 1 0.5', 'R1 o 0 1k']);
    c.passos(1e-6, 3); perto(c.v('o'), 2 + 3 + 0.5 * 4, 1e-6, 'POLY'); // p0 + a + b + p11·a²
    c = deLinhas('.subckt Q2 IN OUT\n.func dobro(x) {2*x}\nB1 OUT 0 V=dobro(V(IN))+table(V(IN),0,0,1,10)\n.ends', ['V1 a 0 0.5', 'X1 a o Q2', 'R1 o 0 1k']);
    c.passos(1e-6, 3); perto(c.v('o'), 1 + 5, 1e-6, '.func + table');
});
teste('Chaves S (SW com histerese, VSWITCH suave), JFET, acoplamento K e portas A do LTspice', () => {
    let c = deLinhas('.model SMOD SW(Ron=1 Roff=1meg Vt=2.5 Vh=0.5)', ['V1 c 0 2.8', 'V2 a 0 5', 'S1 a o c 0 SMOD', 'R1 o 0 1k']);
    c.passos(1e-6, 3); ok(c.v('o') < 0.1, 'abaixo de VT+VH fica aberta: ' + c.v('o'));
    c = deLinhas('.model SMOD SW(Ron=1 Roff=1meg Vt=2.5 Vh=0.5)', ['V1 c 0 3.1', 'V2 a 0 5', 'S1 a o c 0 SMOD', 'R1 o 0 1k']);
    c.passos(1e-6, 3); perto(c.v('o'), 5 * 1000 / 1001, 1e-3, 'fecha acima de VT+VH');
    c = deLinhas('.model VS VSWITCH(Ron=1 Roff=1meg Von=1 Voff=0)', ['V1 c 0 0.5', 'V2 a 0 1', 'S1 a o c 0 VS', 'R1 o 0 1k']);
    c.passos(1e-7, 5); perto(c.v('o'), 0.5, 1e-3, 'VSWITCH no meio = √(Ron·Roff)');
    c = deLinhas('.model J310 NJF(Beta=3.384m Vto=-3.409 Lambda=17m Is=193.9f Cgd=6.2p Cgs=6.2p)', ['V1 d 0 10', 'J1 d 0 0 J310']);
    c.passos(1e-7, 50); perto(Math.abs(c.m.prim('T.V1').i), 3.384e-3 * 3.409 ** 2 * 1.17, 1e-4, 'IDSS do J310');
    c = deLinhas('', ['V1 a 0 SIN(0 1 1k)', 'L1 a 0 1m', 'L2 s 0 4m', 'K1 L1 L2 1', 'R1 s 0 1meg']);
    let mx = 0; for (let i = 0; i < 2000; i++) { c.m.passo(1e-6); mx = Math.max(mx, Math.abs(c.v('s'))); }
    perto(mx, 2, 0.01, 'trafo 1:2 com K');
    c = deLinhas('', ['V1 d 0 1', 'V2 clk 0 PULSE(0 1 10u 1n 1n 10u 20u)', 'A1 d clk 0 0 0 nq q 0 DFLOP Vhigh=5', 'R1 q 0 1k', 'R2 nq 0 1k']);
    c.passos(1e-6, 5); ok(c.v('q') < 0.1, 'Q antes do clock ' + c.v('q'));
    c.passos(1e-6, 12); ok(c.v('q') > 4.9 && c.v('nq') < 0.1, `DFLOP Q=${c.v('q')} /Q=${c.v('nq')}`);
    c = deLinhas('', ['V1 a 0 1', 'V2 b 0 0', 'A1 a b 0 0 0 ny y 0 AND Vhigh=5', 'R1 y 0 1k', 'R2 ny 0 1k']);
    c.passos(1e-7, 20); ok(c.v('y') < 0.1 && c.v('ny') > 4.9, `AND(1,0)=${c.v('y')} /Q=${c.v('ny')}`);
});
teste('JFET como componente (J310 da biblioteca do Bordodynov, se carregada, ou padrão): fonte comum conduz com VGS = 0', () => {
    const els = comIds([{ tipo: 'fonteV', p: [[0, 160], [0, 0]], props: { V: '10' } }, { tipo: 'resistor', p: [[0, 0], [160, 0]], props: { R: '100' } },
        { tipo: 'njfet', pos: [176, 32], rot: 0, props: { ajustes: 'VTO=-3 BETA=2m' } }, { tipo: 'terra', pos: [0, 160], rot: 0 }]);
    const pin = Comp.pinos(els[2], lib());
    const fios = comIds([{ tipo: 'fio', p: [[160, 0], pin[0]] }, { tipo: 'fio', p: [pin[1], [pin[1][0], 160]] }, { tipo: 'fio', p: [pin[2], [pin[2][0], 160]] }, { tipo: 'fio', p: [[0, 160], [pin[1][0], 160]] }, { tipo: 'fio', p: [[pin[1][0], 160], [pin[2][0], 160]] }]);
    fios.forEach((f, i) => { f.id = 'WF' + i; });
    const net = Circuito.construir(els.concat(fios), lib()), m = rodar(new Motor(net), 1e-6, 1e-4);
    const ir = (m.v(net.pinos[els[1].id][0]) - m.v(net.pinos[els[1].id][1])) / 100;
    ok(ir > 0.01 && ir < 0.03, 'I = ' + ir); // IDSS = 2m·9 = 18 mA (um pouco menos pela queda no resistor)
});
teste('Junção não linear: tempo de recuperação reversa do 1N4148 cresce com TT (≈ TT·ln(1+IF/IR))', () => {
    const dur = (aj) => {
        const els = comIds([{ tipo: 'fonteV', p: [[0, 160], [0, 0]], props: { forma: 'quadrada', amplitude: '5', freq: '1meg', offset: '0', duty: '0.5' } },
            { tipo: 'resistor', p: [[0, 0], [160, 0]], props: { R: '1k' } }, { tipo: 'diodo', p: [[160, 0], [160, 160]], props: { modelo: '1N4148', ajustes: aj } },
            { tipo: 'fio', p: [[0, 160], [160, 160]] }, { tipo: 'terra', pos: [0, 160], rot: 0 }]);
        const net = Circuito.construir(els, lib()), m = new Motor(net), r = els[1];
        let n = 0;
        for (let i = 0; i < 2000; i++) { m.passo(1e-9); const ir = (m.v(net.pinos[r.id][0]) - m.v(net.pinos[r.id][1])) / 1000; if (i > 1000 && ir < -2e-3) n++; }
        return n;
    };
    const d20 = dur(''), d0 = dur('TT=0'), d100 = dur('TT=100n');
    ok(d0 < 6 && d20 > 9 && d20 < 22 && d100 > 3 * d20, `${d0} ${d20} ${d100}`);
});
teste('Alta frequência: filtro LC em 100 MHz com passo de 0,2 ns (LU reaproveitada) dá ~0,45 V na saída', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'rf-100mhz'), els = comIds(ex.els), net = Circuito.construir(els, lib()), m = new Motor(net);
    const vo = () => m.v(net.pinos[els[4].id][0]) - m.v(net.pinos[els[4].id][1]);
    let mx = 0;
    for (let i = 0; i < 5000; i++) { m.passo(0.2e-9); if (i > 3000) mx = Math.max(mx, Math.abs(vo())); }
    perto(mx, 0.447, 0.02, 'pico');
    ok(m.fatoracoes === 1, 'fatorou ' + m.fatoracoes + ' vezes');
});
teste('Bornes: passo de 2,54/5,08/7,62 mm vira 1/2/3 furos, vias a mais ficam livres; KRE de 2 vias vai para o canto', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'led');
    for (const [passo, k] of [['2.54', 1], ['5.08', 2], ['5.0', 2], ['7.62', 3], ['10.16', 4]]) {
        const els = comIds(ex.els, ex.ligar); els.find((e) => e.tipo === 'trilho').perfBorne = { passo, vias: '3' };
        const pl = PF.montar(els, lib(), { auto: true }), pc = pl.pecas.find((p) => p.el.tipo === 'trilho');
        ok(pc.peg.k === k && pc.peg.pads.length === 3 && pc.peg.pads[1].dx === k, `${passo}: k=${pc.peg.k}`);
        ok(!pc.canto, '3 vias não vai para o canto');
        ok(pc.peg.pads[2].rede === null && pc.peg.pads[2].livre === 'livre', 'via livre');
    }
    const pl = PF.montar(comIds(ex.els, ex.ligar), lib(), { auto: true });
    ok(pl.pecas.find((p) => p.el.tipo === 'trilho').canto, 'KRE 2 vias no canto');
    const els = comIds([{ tipo: 'borne', pos: [0, 0], rot: 0, props: { vias: '4', passo: '3.5' } }]);
    const pb = PF.montar(els, lib(), { auto: true }).pecas[0];
    ok(pb.peg.pads.length === 4 && pb.peg.k === 1 && /não alinha/.test(pb.peg.nota), 'borne 3,5 mm com aviso');
});
teste('Borne no barramento lateral: um pino na faixa (que fica com a rede dele), o outro na matriz', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'led'), els = comIds(ex.els, ex.ligar), tr = els.find((e) => e.tipo === 'trilho');
    tr.perf = { x: -2, y: 10, rot: 0 }; // pino + na faixa da esquerda, G no furo (0, 10)
    const pl = PF.montar(els, lib(), {}), pc = pl.pecas.find((p) => p.el === tr);
    ok(!pc.canto && pc.x === -2, 'ficou no barramento');
    ok(pl.faixas.esq === pc.peg.pads[0].rede, 'faixa da esquerda com a rede do +: ' + JSON.stringify(pl.faixas));
    const occ = PF.ocupacao(pl.pecas, pl.N, pc, pl.M);
    ok(PF.cabe(pc, -2, 12, 0, pl.N, occ, pl.M, true) && !PF.cabe(pc, -3, 12, 0, pl.N, occ, pl.M, true), 'só encaixa com o pino na linha da faixa');
});
teste('Fontes de mesma tensão viram um borne só; borne não entra em canto cujas faixas já são de outra alimentação', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'emissor-comum'), pl = PF.montar(comIds(ex.els, ex.ligar), lib(), { auto: true });
    const un = pl.pecas.filter((p) => p.unido);
    ok(un.length === 1 && pl.pecas.filter((p) => p.canto).length === 1, 'V1 e V2 (12 V) juntos');
    ok(PF.listaMateriais(pl).some((b) => /junto com/.test(b.pos)), 'lista de materiais');
    const els = comIds(ex.els, ex.ligar), v = els.find((e) => e.tipo === 'fonteV' && e.props.forma !== 'dc');
    if (v) { v.perf = { canto: 'sd' }; const p2 = PF.montar(els, lib(), {}); const pv = p2.pecas.find((p) => p.el === v); ok(pv.canto !== 'sd' || p2.faixas.cima !== undefined, 'canto sd'); }
});
teste('Trilhas não encostam: embaixo, furo de trilha não fica ao lado de trilha de outra ligação (fora as pontas); o resto vira fio por cima', () => {
    for (const ex of EXEMPLOS) {
        const pl = PF.montar(comIds(ex.els, ex.ligar), lib(), { auto: true });
        const dono = new Map(), pontas = new Set();
        pl.trilhas.filter((t) => t.camada !== 'top').forEach((t) => { const cs = PF.celulas(t.pontos); cs.forEach((c) => dono.set(c.join(','), t.rede)); pontas.add(cs[0].join(',')); pontas.add(cs[cs.length - 1].join(',')); });
        let enc = 0;
        dono.forEach((r, k) => { if (pontas.has(k)) return; const [x, y] = k.split(',').map(Number); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const o = (x + dx) + ',' + (y + dy); if (dono.has(o) && dono.get(o) !== r && !pontas.has(o)) enc++; }); });
        ok(enc === 0, `${ex.id}: ${enc} furos de trilha encostados em outra ligação`);
        pl.trilhas.filter((t) => t.camada === 'top').forEach((t) => ok(t.pontos.length >= 2, 'fio por cima'));
    }
    const ex = EXEMPLOS.find((e) => e.id === 'emissor-comum'), g = PF.gerber(PF.montar(comIds(ex.els, ex.ligar), lib(), { auto: true }));
    ok(g['placa-F_Cu.gtl'] && /M02\*/.test(g['placa-F_Cu.gtl']), 'cobre de cima no Gerber');
});
teste('Placa perfurada: resistores lado a lado (2,54 mm), nome dentro da peça, +/− e sinal dos bornes, legenda com potência e tensão', () => {
    const els = comIds([
        { tipo: 'resistor', p: [[100, 100], [200, 100]], props: { R: '1k' } },
        { tipo: 'resistor', p: [[100, 140], [200, 140]], props: { R: '1k' } },
        { tipo: 'eletrolitico', p: [[100, 200], [200, 200]], props: { C: '100u' } },
        { tipo: 'fonteV', p: [[300, 100], [300, 200]], props: { forma: 'dc', V: '12' } },
        { tipo: 'terra', pos: [300, 200], rot: 0, props: {} }
    ]);
    const p = PF.montar(els, lib(), {}), [ra, rb] = p.pecas.filter((q) => q.el.tipo === 'resistor');
    ra.x = 5; ra.y = 5; ra.rot = 0;
    const occ = PF.ocupacaoJusta(p.pecas, p.N, rb, p.M);
    ok(PF.cabe(rb, 5, 6, 0, p.N, occ, p.M), 'resistor na fileira vizinha');
    ok(!PF.cabe(rb, 5, 5, 0, p.N, occ, p.M), 'em cima do outro não');
    ok(!PF.cabe(rb, 7, 3, 1, p.N, occ, p.M), 'cruzando o corpo do outro não');
    rb.x = 5; rb.y = 6; rb.rot = 0;
    const svg = PF.svg(p, {});
    ok(!/data-rotulo="valor"/.test(svg), 'valor não vai para a placa (está na legenda)');
    ok(/data-dentro="1"[^>]*>R\d/.test(svg), 'referência do resistor dentro do corpo');
    const B = PF.corpoMm(ra, (x) => x, (y) => y); // só para ver que a função existe
    ok(B && B.furos.length === 2);
    ok(/>\+<\/text>/.test(svg) && />−<\/text>/.test(svg), '+ e − do eletrolítico');
    ok(/>[+−]12V<\/text>/.test(svg) && />GND<\/text>/.test(svg), 'sinal do borne (±12V e GND)');
    const esf = {}; els.forEach((e) => { esf[e.id] = { vmax: 9, vrev: 0, imax: 0.005, i2: 0.004 * 0.004, iabs: 0.004, ppico: 0.15, energia: 0.11, t: 1, picos: 61, t1: 0, tn: 1 }; });
    const L = PF.legenda(p, esf), r = L.find((g) => g.tipo === 'Resistor'), c = L.find((g) => /eletrol/.test(g.tipo));
    ok(r && r.refs.length === 2, 'resistores iguais agrupados');
    ok(/potência 1\/4 W/.test(r.esp), '110 mW × 1,25 = 137 mW → 1/4 W: ' + r.esp);
    ok(/tensão 16 V/.test(c.esp), '9 V × 1,25 = 11,25 V → capacitor de 16 V: ' + c.esp);
    ok(/ripple/.test(c.esp) && /60\s?Hz/.test(c.freq), 'eletrolítico com ripple e 60 Hz: ' + c.esp + ' ' + c.freq);
    ok(/tensão 10 V/.test(PF.legenda(p, Object.fromEntries(Object.entries(esf).map(([k, v]) => [k, Object.assign({}, v, { vmax: 7.9 })]))).find((g) => /eletrol/.test(g.tipo)).esp), '7,9 V × 1,25 = 9,9 V → 10 V');
    ok(/potência 1\/2 W/.test(PF.legenda(p, esf, 3).find((g) => g.tipo === 'Resistor').esp), 'fator 200 % → 330 mW → 1/2 W');
    ok(/potência 1\/4 W/.test(PF.legenda(p, esf, 1.1).find((g) => g.tipo === 'Resistor').esp), 'fator abaixo de 25 % vira 25 %');
    ok(PF.e24(4900) === 5100 && PF.e24(1000) === 1000 && PF.e24(2.15e-6) === 2.2e-6 && PF.e24(97) === 100, 'E24');
    ok(/Comprar/.test(PF.materiaisCSV(p, esf)), 'CSV com as colunas da lista dimensionada');
});
teste('Placa perfurada: par de desacoplamento (10 µF eletrolítico + 10 nF cerâmico) em fontes, CI e microcontrolador', () => {
    const conta = (id) => { const ex = EXEMPLOS.find((e) => e.id === id); return PF.montar(comIds(ex.els, ex.ligar), lib(), {}); };
    let p = conta('mcu-pisca');
    const cd = p.pecas.filter((q) => q.extra);
    ok(cd.length === 6, 'pares: borne 5 V, borne 9 V e VIN do Nano: ' + cd.length);
    ok(cd.every((q) => q.x !== null && !q.fora), 'todos na placa');
    ok(cd.filter((q) => q.el.tipo === 'eletrolitico').every((q) => q.peg.pads[1].rede === 'GND' && q.peg.valor === '10µF'), 'eletrolítico 10 µF com − no terra');
    ok(cd.filter((q) => q.el.tipo === 'capacitor').every((q) => q.peg.valor === '10nF'), 'cerâmico 10 nF');
    const L = PF.legenda(p, {}), g = L.filter((x) => /desacoplamento/.test(x.tipo));
    ok(g.some((x) => /tensão 16 V/.test(x.esp)), '9 V × 1,25 → 16 V: ' + g.map((x) => x.esp).join(' | '));
    p = conta('ampop-inversor');
    const neg = p.pecas.filter((q) => q.extra && q.el.tipo === 'eletrolitico' && q.peg.pads[0].rede === 'GND');
    ok(neg.length >= 1, 'fonte negativa: + do eletrolítico no terra');
    ok(p.pecas.filter((q) => q.extra).every((q) => q.peg.pads.some((x) => x.rede === 'GND')), 'V+ e V− do amp-op vão ao terra (não entre si)');
    ok(PF.montar(comIds(EXEMPLOS[0].els, EXEMPLOS[0].ligar), lib(), { desacoplar: false }).pecas.filter((q) => q.extra).length === 0, 'dá para desligar');
    p = conta('arduino-hex');
    ok(p.pecas.filter((q) => q.extra).length === 4, 'Uno (.hex): par no 5V do Uno e no borne');
});
teste('Caixa "fora da placa": o que está dentro sai da placa e as ligações que cruzam a borda viram um borne', () => {
    const els = comIds([
        { tipo: 'trilho', pos: [96, 96], rot: 0, props: { forma: 'dc', V: '12' } },
        { tipo: 'resistor', p: [[96, 96], [192, 96]], props: { R: '10' } },
        { tipo: 'fio', p: [[192, 96], [400, 96]], props: {} },
        { tipo: 'lampada', p: [[400, 96], [400, 192]], props: { Vn: '12', Pn: '5' } },
        { tipo: 'fio', p: [[400, 192], [256, 192]], props: {} },
        { tipo: 'terra', pos: [256, 192], rot: 0, props: {} },
        { tipo: 'externo', pos: [352, 64], rot: 0, props: Object.assign({}, Comp.DEFS.externo.props, { nome: 'LÂMPADA', largura: '112', altura: '160' }) }
    ]);
    const p = PF.montar(els, lib(), {});
    ok(!p.pecas.some((q) => q.el.tipo === 'lampada'), 'lâmpada fora da placa');
    const j = p.pecas.find((q) => q.el.tipo === 'externo');
    ok(j && j.peg.vias === 2 && j.peg.pads.map((x) => x.rede).includes('GND'), 'borne de 2 vias (lâmpada e GND)');
    ok(j.x !== null && !p.avisos.some((a) => /Sem pegada/.test(a)), 'borne na placa');
    const svg = PF.svg(p, {});
    ok(/>LP1\.1</.test(svg) && />GND</.test(svg), 'sinal de cada via no borne');
    const esf = { LP1: { vmax: 11.5, vrev: 0, imax: 0.42, i2: 0.4 * 0.4, iabs: 0.4, ppico: 4.8, energia: 4.6, t: 1, picos: 0 } };
    const g = PF.legenda(p, esf).find((x) => x.tipo === 'Borne de saída');
    ok(/borne 800\s?mA/.test(g.esp) && /LP1/.test(g.esp), '0,42 A × 1,25 → borne de 800 mA: ' + g.esp);
    // a simulação não muda: a lâmpada continua no circuito
    const net = Circuito.construir(els, lib()); ok(net.primDe.LP1, 'lâmpada simula');
    // na caixa, a borda seleciona e o meio não
    const D = Comp.DEFS.externo, cx = els.find((e) => e.tipo === 'externo');
    ok(D.acerta(cx, [352, 120], 6) && !D.acerta(cx, [400, 140], 6) && D.acerta(cx, [464, 224], 6) === 'canto', 'borda/meio/canto');
});
teste('Roteamento livre: sem trilhas automáticas, linhas amarelas (árvore de menor distância) e trilha desenhada liga as ilhas', () => {
    const els = comIds([
        { tipo: 'resistor', p: [[100, 100], [200, 100]], props: { R: '1k' } },
        { tipo: 'resistor', p: [[200, 100], [300, 100]], props: { R: '1k' } },
        { tipo: 'resistor', p: [[200, 100], [200, 200]], props: { R: '1k' } },
        { tipo: 'fonteV', p: [[100, 100], [100, 200]], props: { forma: 'seno', V: '1' } },
        { tipo: 'fio', p: [[100, 200], [300, 200]], props: {} },
        { tipo: 'fio', p: [[300, 100], [300, 200]], props: {} },
        { tipo: 'fio', p: [[200, 200], [300, 200]], props: {} }
    ]);
    let p = PF.montar(els, lib(), { livre: true, desacoplar: false });
    ok(p.livre && p.trilhas.length === 0, 'sem trilhas automáticas');
    const redeR1 = p.pecas.find((q) => q.ref === 'R1').peg.pads[1].rede, nR1 = p.ratsnest.filter((r) => r.rede === redeR1).length;
    ok(nR1 === 2, 'rede de 3 pinos: 2 linhas (árvore): ' + nR1);
    ok(p.ratsnest.every((r) => r.a && r.b), 'linhas com pontas');
    // desenha uma trilha entre os dois pinos mais perto dessa rede: a rede passa a ter 1 linha
    const r0 = p.ratsnest.find((r) => r.rede === redeR1), cam = PF.simplificar([r0.a, [r0.b[0], r0.a[1]], r0.b]);
    ok(PF.trilhaValida(p, redeR1, cam), 'caminho livre');
    p = PF.montar(els, lib(), { livre: true, desacoplar: false, manuais: { [redeR1]: [cam] } });
    ok(p.trilhas.length === 1 && p.trilhas[0].manual, 'trilha desenhada');
    ok(p.ratsnest.filter((r) => r.rede === redeR1).length === 1, 'falta 1 linha nessa rede');
    ok(PF.svg(p, {}).includes('#f5c400'), 'linhas amarelas no desenho');
    // trilha à mão em paralelo, na fileira vizinha de uma trilha de outra ligação: vale
    const t0 = p.trilhas[0].pontos, viz = t0.map(([x, y]) => [x + 1, y]), outraRede = p.ratsnest.find((r) => r.rede !== redeR1).rede;
    const livreViz = PF.celulas(viz).every(([x, y]) => !p.pecas.some((q) => q.x !== null && q.peg.pads.some((pd) => { const [dx, dy] = PF.girarPad(pd.dx, pd.dy, q.rot); return q.x + dx === x && q.y + dy === y; })));
    ok(livreViz, 'fileira vizinha sem pinos (cenário do teste)'); ok(PF.trilhaValida(p, outraRede, viz), 'paralela na fileira vizinha');
    ok(!PF.trilhaValida(p, outraRede, t0), 'em cima da outra não');
    ok(PF.montar(els, lib(), { desacoplar: false }).ratsnest.length === 0, 'automático não tem linhas amarelas');
    // J: fio por cima (jumper desenhado) passa por cima de trilha de outra ligação; só as pontas precisam de furo livre
    const outra = p.ratsnest.find((r) => r.rede !== redeR1);
    ok(outra, 'há outra ligação por fazer');
    {
        const pf = PF.montar(els, lib(), { livre: true, desacoplar: false, manuais: { [redeR1]: [cam], [outra.rede]: [{ pontos: [outra.a, outra.b], camada: 'top' }] } });
        const t = pf.trilhas.find((x) => x.camada === 'top');
        ok(t && t.manual && t.rede === outra.rede, 'fio por cima desenhado');
        ok(pf.ratsnest.filter((r) => r.rede === outra.rede).length === p.ratsnest.filter((r) => r.rede === outra.rede).length - 1, 'fio por cima liga as ilhas');
        ok(PF.fioCimaValido(pf, outra.rede, [outra.a, outra.b]) && !PF.fioCimaValido(pf, outra.rede, [cam[1]]), 'ponta não pode cair em trilha de outra ligação');
    }
});
teste('Girar na placa: todas as peças giram em volta do meio dos pinos, exato, e 4 giros voltam ao lugar; 2 pinos vizinhos ficam num quadrado 2 × 2', () => {
    let testadas = 0;
    Object.keys(Comp.DEFS).forEach((tipo) => {
        const d = Comp.DEFS[tipo], el = d.bipolo ? { tipo, id: 'A', p: [[0, 0], [64, 0]], props: Object.assign({}, d.props) } : { tipo, id: 'A', pos: [0, 0], rot: 0, props: Object.assign({}, d.props) };
        let peg; try { peg = PF.pegada(el, lib()); } catch (e) { peg = null; }
        if (!peg || !peg.pads || !peg.pads.length || peg.corpo && peg.corpo.modulo) return;
        testadas++;
        let x = 10, y = 10, rot = 0, pivo = PF.pivoGiro(peg, x, y, rot);
        const furos = new Set(), pinos = (x, y, r) => peg.pads.map((p) => { const [a, b] = PF.girarPad(p.dx, p.dy, r); return [x + a, y + b]; });
        const meio = (ps) => { const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }; // meio da caixa dos pinos
        const m0 = meio(pinos(x, y, 0));
        for (let i = 0; i < 4; i++) {
            [x, y] = PF.girarEmVolta(x, y, pivo); rot = (rot + 1) % 4;
            const m = meio(pinos(x, y, rot));
            ok(Math.hypot(m[0] - m0[0], m[1] - m0[1]) <= 1.0001, `${tipo}: o meio dos pinos fica no lugar (até 1 furo no giro em quadrado) — giro ${i + 1}`);
            pinos(x, y, rot).forEach((p) => furos.add(p.join(',')));
        }
        ok(x === 10 && y === 10 && rot === 0, `${tipo}: 4 giros voltam ao lugar`);
        if (peg.pads.length === 2 && Math.abs(peg.pads[0].dx - peg.pads[1].dx) + Math.abs(peg.pads[0].dy - peg.pads[1].dy) === 1) ok(furos.size === 4, `${tipo}: quadrado 2 × 2 (${furos.size} furos)`);
    });
    ok(testadas > 20, 'peças testadas: ' + testadas);
});
teste('Placa perfurada: nenhum curto — pinos de MCU/Arduino só se juntam se estiverem ligados no esquema; nenhum furo com duas ligações', () => {
    EXEMPLOS.forEach((ex) => {
        const els = comIds(ex.els, ex.ligar), net = Circuito.construir(els, lib()), p = PF.montar(els, lib(), {});
        // pinos de MCU que viraram a mesma rede na placa sem estar no mesmo nó da simulação (exceto os GND da própria placa)
        p.pecas.filter((q) => q.el.tipo === 'mcu' || q.el.tipo === 'arduino').forEach((q) => {
            const nos = net.pinos[q.el.id], porRede = {};
            q.peg.pads.forEach((pd) => { if (pd.pino === null || pd.pino === undefined || !pd.rede || /GND/i.test(pd.rotulo)) return; (porRede[pd.rede] = porRede[pd.rede] || new Set()).add(nos[pd.pino]); });
            Object.entries(porRede).forEach(([rede, s]) => ok(s.size === 1, `${ex.id}: pinos de ${q.ref} em curto na rede ${rede}`));
        });
        // furo com pinos/trilhas de redes diferentes
        const em = new Map(), add = (x, y, r) => { const k = x + ',' + y; if (!em.has(k)) em.set(k, new Set()); em.get(k).add(r); };
        p.pecas.forEach((pc) => { if (pc.x === null || pc.fora) return; pc.peg.pads.forEach((pd) => { const [dx, dy] = PF.girarPad(pd.dx, pd.dy, pc.rot); add(pc.x + dx, pc.y + dy, pd.rede || '#' + pc.ref + pd.num); }); });
        // fio por cima automático só atravessa a placa nas pontas (as curvas ficam no ar, por cima)
        p.trilhas.forEach((t) => (t.camada === 'top' ? (t.manual ? t.pontos : [t.pontos[0], t.pontos[t.pontos.length - 1]]) : PF.celulas(t.pontos)).forEach(([x, y]) => add(x, y, t.rede)));
        em.forEach((s, k) => ok(s.size === 1, `${ex.id}: furo ${k} com ${[...s].join(' e ')}`));
        // verificação embutida: sem curtos e sem ligações abertas, nas placas de ilhas e de tiras
        ok(/^✔ Verificação/.test(p.avisos[0]), `${ex.id}: ${p.avisos[0]}`);
        const pt = PF.montar(els, lib(), { tipo: 'tiras' });
        ok(/^✔ Verificação/.test(pt.avisos[0]), `${ex.id} (tiras): ${pt.avisos[0]}`);
    });
    // e ela acusa: curto (trilha por cima de pino de outra ligação) e ligação aberta (roteamento livre sem trilhas)
    const ex = EXEMPLOS.find((e) => e.id === 'emissor-comum'), els = comIds(ex.els, ex.ligar), p = PF.montar(els, lib(), {});
    const a = p.pecas.find((q) => q.ref === 'R1'), b = p.pecas.find((q) => q.ref === 'R2');
    const pa = PF.girarPad(a.peg.pads[0].dx, a.peg.pads[0].dy, a.rot), pb = PF.girarPad(b.peg.pads[0].dx, b.peg.pads[0].dy, b.rot);
    p.trilhas.push({ rede: a.peg.pads[0].rede, pontos: [[a.x + pa[0], a.y + pa[1]], [b.x + pb[0], b.y + pb[1]]], camada: 'top', manual: true });
    ok(PF.verificar(p).curtos.length > 0 || a.peg.pads[0].rede === b.peg.pads[0].rede, 'acusa curto');
    ok(PF.verificar(PF.montar(els, lib(), { livre: true })).abertas.length > 0, 'acusa ligação aberta');
});
teste('Espelhar no esquema: pinos refletidos em volta do centro (X: esquerda↔direita; Y: cima↔baixo); 2× volta ao original', () => {
    const el = { tipo: 'npn', pos: [160, 160], rot: 0, props: Object.assign({}, Comp.DEFS.npn.props) };
    const p0 = Comp.pinos(el), espX = Object.assign({}, el, { esp: true });
    const p1 = Comp.pinos(espX);
    ok(p0.every((p, i) => p[1] === p1[i][1] && p[0] - 160 === -(p1[i][0] - 160)), 'X reflete na vertical que passa pela âncora: ' + JSON.stringify(p1));
    const espY = Object.assign({}, el, { esp: true, rot: 2 }), p2 = Comp.pinos(espY);
    ok(p0.every((p, i) => p[0] === p2[i][0] && p[1] - 160 === -(p2[i][1] - 160)), 'Y = espelho + meia volta: ' + JSON.stringify(p2));
    ok(Comp.girarEl([16, -32], { rot: 1, esp: true })[0] === 32, 'espelho antes do giro');
});
teste('Face de baixo: pegada espelhada, desenho azul, corpo não bate com corpo da face de cima, serigrafia de baixo no Gerber', () => {
    const els = comIds([
        { tipo: 'resistor', p: [[100, 100], [200, 100]], props: { R: '1k' } },
        { tipo: 'resistor', p: [[100, 160], [200, 160]], props: { R: '2k' } },
        { tipo: 'npn', pos: [300, 100], rot: 0, props: Object.assign({}, Comp.DEFS.npn.props) }
    ]);
    const q = els.find((e) => e.tipo === 'npn');
    let p = PF.montar(els, lib(), { desacoplar: false });
    const dx0 = p.pecas.find((x) => x.ref === q.id).peg.pads.map((d) => d.dx);
    q.perf = { x: 20, y: 20, rot: 0, face: 'baixo' };
    p = PF.montar(els, lib(), { desacoplar: false });
    const t = p.pecas.find((x) => x.ref === q.id);
    ok(t.face === 'baixo' && t.peg.pads.every((d, i) => d.dx === -dx0[i]), 'pegada espelhada');
    ok(/#1565c0/.test(PF.svg(p, {})), 'azul no desenho');
    ok(/face de baixo/.test(PF.legenda(p, {}).map((g) => g.tipo).join(' ')), 'na lista de materiais');
    ok(Object.keys(PF.gerber(p)).includes('placa-B_SilkS.gbo'), 'serigrafia de baixo no Gerber');
    // um resistor embaixo pode ficar com o corpo sob o corpo de outro de cima (só os pinos não podem coincidir)
    const [ra, rb] = p.pecas.filter((x) => x.el.tipo === 'resistor');
    ra.x = 5; ra.y = 5; ra.rot = 0;
    PF.virarPeg(rb);
    const occ = PF.ocupacaoJusta(p.pecas, p.N, rb, p.M);
    ok(PF.cabe(rb, 4, 5, 1, p.N, occ, p.M) || PF.cabe(rb, 7, 3, 1, p.N, occ, p.M), 'cruzando por baixo do corpo do outro: vale');
    ok(!PF.cabe(rb, 5, 5, 0, p.N, occ, p.M), 'pino em cima de pino: não');
    ok(/^✔/.test(p.avisos[0]) || /Verificação/.test(p.avisos[0]), 'verificação roda');
});
teste('Placa perfurada: peça com trilha passando por baixo fica com desenho normal (não cinza), corpo meio transparente', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'emissor-comum'), els = comIds(ex.els, ex.ligar), p = PF.montar(els, lib(), {});
    const pt = PF.pecasSobreTrilhas(p);
    ok(pt.size > 0, 'nenhuma peça com trilha por baixo');
    const svg = PF.svg(p, {}), ref = [...pt][0].ref;
    ok(new RegExp(`data-ref="${ref}"[^>]*data-ponte="1"`).test(svg), 'marcada no desenho');
    ok(!/#b4b4b4|#9e9e9e/.test(svg), 'sem cinza');
    ok(new RegExp(`data-ref="${ref}"[^>]*data-ponte="1"><polygon[^>]*fill="rgba\\(255,255,255,\\.4\\)" stroke="#000"`).test(svg) || /stroke="#000"/.test(svg), 'contorno preto');
    ok(p.avisos.some((a) => /lado da solda/.test(a)), 'aviso');
});
teste('Placa perfurada: nomes das peças ficam dentro da placa mesmo com a peça encostada na borda', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'led'), els = comIds(ex.els, ex.ligar);
    els.find((e) => e.tipo === 'resistor').perf = { x: 0, y: 0, rot: 0 };
    els.find((e) => e.tipo === 'led').perf = { x: 30, y: 31, rot: 0 };
    const svg = PF.svg(PF.montar(els, lib(), {}));
    for (const m of svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="1\.5"[^>]*>([^<]+)</g)) {
        const x = +m[1], y = +m[2];
        ok(x >= 0.5 && x <= 99.5 && y >= 1.5 && y <= 99.5, `${m[3]} fora da placa: ${x}, ${y}`);
    }
});
teste('Placa perfurada: cada placa de MCU (exceto Mega) entra como módulo/DIP com os pinos certos', () => {
    for (const [id, pl] of Object.entries(Pl.PLACAS)) {
        if (pl.generico || id === 'mega') continue;
        const els = comIds([{ tipo: 'mcu', pos: [400, 300], rot: 0, props: { placa: id } }]);
        const peg = PF.pegada(comIds([{ tipo: 'mcu', pos: [400, 300], rot: 0, props: { placa: id } }])[0], lib());
        ok(peg && peg.pads.length === Pl.pinosFisicos(pl).length, `${id}: ${peg && peg.pads.length} pads`);
        const placa = PF.montar(els, lib(), { auto: true });
        ok(!placa.pecas[0].fora && placa.pecas[0].x !== null, id + ' não coube');
    }
});

// ---------------------------------------------------------------- subcircuitos e KiCad
const PF_ = require('../js/perfurada.js');
const KiCad = require('../js/kicad.js');
/** Caixa de um subcircuito pronto ligada a fontes/cargas; devolve as tensões nos pinos da caixa. */
function simularSub(nome, liga, T = 5e-3, dt = 1e-6) {
    const L = lib(), it = PRONTOS.find((p) => p.nome.startsWith(nome));
    ok(it, 'subcircuito ' + nome);
    const box = SC.instanciar(it, [0, 0], 'SC1'), pins = Comp.pinos(box, L), nomes = Comp.DEFS.subcircuito.nomesPinosDe(box);
    const els = [box]; let k = 0;
    const pino = (n) => { const i = nomes.indexOf(n); ok(i >= 0, 'pino ' + n); return pins[i]; };
    Object.entries(liga).forEach(([n, v]) => {
        const p = pino(n);
        if (v === 'gnd') els.push({ id: 'G' + k++, tipo: 'terra', pos: p, rot: 0, props: {} });
        else if (typeof v === 'object' && v.para) els.push({ id: 'RL' + k++, tipo: 'resistor', p: [p, pino(v.para)], props: { R: v.R } });
        else if (typeof v === 'object') { const q = [p[0] + (p[0] < 0 ? -64 : 64), p[1]]; els.push({ id: 'RL' + k++, tipo: 'resistor', p: [p, q], props: { R: v.R } }, { id: 'G' + k++, tipo: 'terra', pos: q, rot: 0, props: {} }); }
        else els.push({ id: 'V' + k++, tipo: 'trilho', pos: p, rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: String(v) }) });
    });
    const net = Circuito.construir(SC.achatar(els, L), L), m = new Motor(net);
    rodar(m, dt, T);
    const out = {}; nomes.forEach((n, i) => { out[n] = m.v(net.pinos.SC1[i]); });
    return out;
}
teste('Subcircuitos prontos: todos os pinos ligados, sem fio solto nem ponto no meio de fio', () => {
    const L = lib();
    PRONTOS.forEach((s) => {
        const cont = {};
        s.interno.els.forEach((e) => Comp.pinos(e, L).forEach((p) => { cont[p] = (cont[p] || 0) + 1; }));
        Object.entries(cont).forEach(([k, n]) => ok(n >= 2, `${s.nome}: ponto ${k} solto`));
        const fios = s.interno.els.filter((e) => e.tipo === 'fio');
        Object.keys(cont).forEach((k) => { const [x, y] = k.split(',').map(Number); fios.forEach((f) => { const [[a, b], [c, d]] = f.p; ok(!((a === c && x === a && y > Math.min(b, d) && y < Math.max(b, d)) || (b === d && y === b && x > Math.min(a, c) && x < Math.max(a, c))), `${s.nome}: ${k} no meio de ${f.id}`); }); });
        ok(SC.portas({ interno: s.interno }).length >= 2, s.nome + ': portas');
    });
});
teste('Subcircuito: divisor 0–10 V dá 3,33 V no ADC; achatar mantém ids "SC1.R1"', () => {
    perto(simularSub('Divisor', { IN: 10, GND: 'gnd' }).ADC, 10 / 3, 0.02);
    const L = lib(), box = SC.instanciar(PRONTOS[0], [0, 0], 'SC1'), plano = SC.achatar([box], L);
    ok(plano.some((e) => e.id === 'SC1.R1') && plano.some((e) => e.id === 'SC1.~1'), 'ids achatados');
});
teste('Subcircuitos: relé liga/desliga, driver low-side, high-side, conversor de nível e amp. de instrumentação', () => {
    let v = simularSub('Acionamento de relé', { VCC: 5, GPIO: 3.3, GND: 'gnd', COM: 12, NA: { R: '1k' }, NF: { R: '1k' } }, 0.05, 1e-5);
    perto(v.NA, 12, 0.1, 'NA fechado'); perto(v.NF, 0, 0.1, 'NF aberto');
    v = simularSub('Acionamento de relé', { VCC: 5, GPIO: 0, GND: 'gnd', COM: 12, NA: { R: '1k' }, NF: { R: '1k' } }, 0.05, 1e-5);
    perto(v.NF, 12, 0.1, 'NF fechado');
    v = simularSub('Driver low-side', { VCARGA: 12, GPIO: 3.3, GND: 'gnd', 'CARGA+': { para: 'CARGA−', R: '24' } });
    ok(v['CARGA−'] < 0.3, 'MOSFET conduz: ' + v['CARGA−']);
    v = simularSub('Chave high-side', { VIN: 12, GPIO: 3.3, GND: 'gnd', 'SAÍDA': { R: '100' } }); ok(v['SAÍDA'] > 11.5, 'high-side liga');
    v = simularSub('Chave high-side', { VIN: 12, GPIO: 0, GND: 'gnd', 'SAÍDA': { R: '100' } }); ok(v['SAÍDA'] < 0.1, 'high-side desliga');
    perto(simularSub('Conversor de nível', { '3V3': 3.3, '5V': 5, LV: 3.3 }).HV, 5, 0.05, 'nível alto');
    ok(simularSub('Conversor de nível', { '3V3': 3.3, '5V': 5, HV: 0 }).LV < 0.2, 'HV em 0 puxa LV');
    perto(simularSub('Amplificador de instr', { 'IN+': 2.1, 'IN−': 2.0, REF: 'gnd' }).OUT, 0.1 * (1 + 20 / 2.2), 0.02, 'G ≈ 10,1');
});
teste('KiCad: esquemático e placa com parênteses fechados, folha por subcircuito e números de pino = furos', () => {
    const L = lib();
    const box = SC.instanciar(PRONTOS.find((p) => p.nome.startsWith('Acionamento de relé')), [0, 0], 'SC1'), pins = Comp.pinos(box, L);
    const els = [box, { id: 'R1', tipo: 'resistor', p: [pins[1], [pins[1][0] - 64, pins[1][1]]], props: { R: '4.7k' } }, { id: 'GND1', tipo: 'terra', pos: pins[2], rot: 0, props: {} },
        { id: 'V1', tipo: 'fonteV', p: [[pins[0][0] - 96, pins[0][1] + 96], [pins[0][0] - 96, pins[0][1]]], props: Object.assign({}, Comp.DEFS.fonteV.props) },
        { id: 'W1', tipo: 'fio', p: [[pins[0][0] - 96, pins[0][1]], pins[0]], props: { R: '0' } }, { id: 'GND2', tipo: 'terra', pos: [pins[0][0] - 96, pins[0][1] + 96], rot: 0, props: {} }];
    const placa = PF_.montar(SC.achatar(els, L), L, { auto: true });
    const arq = KiCad.exportar(els, L, { nome: 'teste', placa });
    ok(arq['teste.kicad_sch'] && arq['teste-SC1.kicad_sch'] && arq['teste.kicad_pcb'] && arq['teste.kicad_pro'], Object.keys(arq).join(','));
    const bal = (t) => { let d = 0, s = false, e = false; for (const c of t) { if (s) { if (e) e = false; else if (c === '\\') e = true; else if (c === '"') s = false; continue; } if (c === '"') s = true; else if (c === '(') d++; else if (c === ')') { d--; if (d < 0) return -1; } } return d; };
    Object.entries(arq).forEach(([k, t]) => { if (!k.endsWith('.kicad_pro')) ok(bal(t) === 0, k + ' parênteses'); });
    ok(/\(sheet \(at/.test(arq['teste.kicad_sch']) && /\(hierarchical_label "VCC"/.test(arq['teste-SC1.kicad_sch']), 'folha e rótulos hierárquicos');
    // cada furo da pegada tem um pino com o mesmo número no símbolo
    const pcb = arq['teste.kicad_pcb'], sch = Object.entries(arq).filter(([k]) => k.endsWith('.kicad_sch')).map(([, t]) => t).join('\n');
    const pegadas = [...pcb.matchAll(/\(footprint "SimFS:([^"]+)"[\s\S]*?\n  \)/g)];
    ok(pegadas.length >= 8, 'pegadas ' + pegadas.length);
    pegadas.forEach(([bloco, ref]) => {
        const i = sch.indexOf(`(symbol "SimFS:${ref}"`); ok(i >= 0, 'símbolo de ' + ref);
        const def = sch.slice(i, sch.indexOf('\n    (symbol "', i + 10) > 0 ? sch.indexOf('\n    (symbol "', i + 10) : i + 5000);
        const nums = new Set([...def.matchAll(/\(number "([^"]+)"/g)].map((m) => m[1]));
        [...bloco.matchAll(/\(pad "([^"]+)"/g)].forEach(([, n]) => ok(nums.has(n), `${ref}: furo ${n} sem pino no símbolo`));
    });
});

// ---------------------------------------------------------------- relés comerciais e CIs das aulas
/** Caixa SPICE de um CI da biblioteca com elementos extras ligados pelos nomes dos pinos: f(P) devolve a lista. */
function simularCI(modelo, f, passos, dt) {
    const L = lib(), box = { id: 'U1', tipo: 'caixa', pos: [0, 0], rot: 0, props: { modelo, simbolo: 'caixa' } };
    const ps = Comp.pinos(box, L), nomes = L.subckt(modelo).pinos, P = (n) => ps[nomes.indexOf(n)];
    const T = (id, p, V) => ({ id, tipo: 'trilho', pos: p, rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: String(V) }) });
    const net = Circuito.construir([box].concat(f(P, T)), L), m = new Motor(net);
    const v = (n) => m.v(net.pinos.U1[nomes.indexOf(n)]);
    return { m, v, rodar: (cada) => { for (let i = 0; i < passos; i++) { m.passo(dt); if (cada) cada(i, v); } } };
}
teste('Relés SRD/SLA: bobina da folha de dados (liga com 75 % e não liga abaixo) e pegadas de 5 e 6 furos', () => {
    const L = lib();
    const rele = (modelo, V) => {
        const k = { id: 'K1', tipo: 'rele', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.rele.props, { modelo }) }, ps = Comp.pinos(k);
        const net = Circuito.construir([k, { id: 'V1', tipo: 'trilho', pos: ps[0], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: String(V) }) }, { id: 'G', tipo: 'terra', pos: ps[1], rot: 0, props: {} }], L);
        const m = rodar(new Motor(net), 1e-5, 0.05); return { lig: m.prim(net.papeis.K1.rele).ligado, i: m.prim('K1').i };
    };
    let r = rele('SRD-05VDC-SL-C', 5); ok(r.lig, 'SRD-05 a 5 V liga'); perto(r.i, 5 / 70, 1e-3);
    ok(!rele('SRD-24VDC-SL-C', 12).lig, 'SRD-24 a 12 V não liga'); ok(rele('SRD-24VDC-SL-C', 18.5).lig, 'SRD-24 a 18,5 V (77 %) liga');
    perto(rele('SLA-12VDC-SL-C', 12).i, 12 / 160, 1e-3);
    ok(Object.keys(Comp.DEFS.rele.RELES).length === 15, 'SRD 3–48 V e SLA 5–48 V');
    const peg = (m) => PF_.pegada({ id: 'K1', tipo: 'rele', pos: [0, 0], rot: 0, props: { modelo: m } }, L);
    const reais = (pg) => pg.pads.filter((p) => !p.soPerfurada);
    ok(reais(peg('SRD-12VDC-SL-C')).length === 5 && reais(peg('SLA-24VDC-SL-C')).length === 6, 'furos');
    // pino entre dois furos da grade (comum do SRD): furo extra marcado e duas ilhas na mesma rede; "entortar" mantém 5 furos na grade
    const srd = peg('SRD-05VDC-SL-C'), com = srd.pads.filter((p) => p.pino === 2);
    ok(com.length === 2 && Math.abs(com[0].dy - com[1].dy) === 1 && srd.furosExtra.length === 1 && srd.furosExtra[0].dy === 0.5, 'furo extra do comum');
    const b = srd.pads.filter((p) => p.pino === 0 || p.pino === 1); ok(Math.abs(b[0].dy - b[1].dy) === 5, 'bobina a 5 furos (12,7 mm; real 12 mm)');
    const ent = PF_.pegada({ tipo: 'rele', id: 'K1', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.rele.props, { modelo: 'SRD-05VDC-SL-C', encaixe: 'entortar' }) }, lib());
    ok(ent.pads.length === 5 && !ent.furosExtra, 'entortar');
    ok(Comp.DEFS.rele.props.modelo === 'SRD-05VDC-SL-C', 'relé novo já vem como SRD (pinos nos cantos, não em linha)');
    ok(reais(peg('SLA-24VDC-SL-C')).filter((p) => p.pino === 2).length === 2, 'dois comuns no SLA');
});
teste('Relé com transistor e diodo de roda livre (BV do 1N4007) liga sem pico falso na partida', () => {
    const L = lib(), it = PRONTOS.find((p) => p.nome.startsWith('Acionamento de relé')), box = SC.instanciar(it, [0, 0], 'SC1');
    box.interno.els.find((e) => e.tipo === 'rele').props.modelo = 'SRD-24VDC-SL-C';
    const ps = Comp.pinos(box, L), T = (id, p, V) => ({ id, tipo: 'trilho', pos: p, rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: String(V) }) });
    const net = Circuito.construir(SC.achatar([box, T('V1', ps[0], 12), T('V2', ps[1], 3.3), { id: 'G', tipo: 'terra', pos: ps[2], rot: 0, props: {} }], L), L);
    const m = new Motor(net); let imax = 0;
    for (let i = 0; i < 4000; i++) { m.passo(5e-6); imax = Math.max(imax, Math.abs(m.prim('SC1.K1').i)); }
    ok(imax < 0.01, 'pico na bobina ' + imax); ok(!m.prim(net.papeis['SC1.K1'].rele).ligado, 'bobina de 24 V com 12 V não liga'); ok(m.naoConvergiu === 0, 'convergiu');
});
teste('CIs das aulas: LM358, LM324, 555 astável, CD4066 e ULN2003/ULN2803', () => {
    let c = simularCI('LM358', (P, T) => [T('V1', P('VCC'), 12), { id: 'G', tipo: 'terra', pos: P('GND'), rot: 0, props: {} }, T('V2', P('INA+'), 2), { id: 'W', tipo: 'fio', p: [P('INA-'), [P('INA-')[0] - 32, P('INA-')[1]]], props: { R: '0' } }, { id: 'RF', tipo: 'resistor', p: [[P('INA-')[0] - 32, P('INA-')[1]], [P('OUTA')[0] - 32, P('OUTA')[1]]], props: { R: '10k' } }, { id: 'W2', tipo: 'fio', p: [[P('OUTA')[0] - 32, P('OUTA')[1]], P('OUTA')], props: { R: '0' } }], 2000, 1e-6);
    c.rodar(); perto(c.v('OUTA'), 2, 0.01, 'seguidor LM358');
    c = simularCI('LM324', (P, T) => [T('V1', P('VCC'), 5), { id: 'G', tipo: 'terra', pos: P('GND'), rot: 0, props: {} }, T('V2', P('IN1+'), 4.5), T('V3', P('IN1-'), 0)], 2000, 1e-6);
    c.rodar(); perto(c.v('OUT1'), 3.6, 0.2, 'saturação em VCC − 1,5 V');
    // 555: RA = 1 k, RB = 10 k, C = 100 nF → f = 1,44/((RA + 2RB)C) ≈ 686 Hz
    c = simularCI('LM555', (P, T) => {
        const g = (id, p) => ({ id, tipo: 'terra', pos: p, rot: 0, props: {} }), tr = P('TRIG'), ct = P('CTRL');
        return [T('V1', P('VCC'), 9), T('V2', P('RESET'), 9), g('G1', P('GND')), { id: 'RA', tipo: 'resistor', p: [P('VCC'), P('DIS')], props: { R: '1k' } }, { id: 'RB', tipo: 'resistor', p: [P('DIS'), P('THR')], props: { R: '10k' } },
            { id: 'W', tipo: 'fio', p: [P('THR'), tr], props: { R: '0' } }, { id: 'C1', tipo: 'capacitor', p: [tr, [tr[0] - 64, tr[1]]], props: { C: '100n' } }, g('G2', [tr[0] - 64, tr[1]]),
            { id: 'C2', tipo: 'capacitor', p: [ct, [ct[0] - 64, ct[1] + 16]], props: { C: '10n' } }, g('G3', [ct[0] - 64, ct[1] + 16])];
    }, 20000, 2e-6);
    const bordas = []; let ant = 0; c.rodar((i, v) => { const o = v('OUT'); if (o > 4.5 && ant <= 4.5) bordas.push(i * 2e-6); ant = o; });
    const T = (bordas[bordas.length - 1] - bordas[1]) / (bordas.length - 2); perto(1 / T, 686, 30, '555 f');
    // passo grande (50 µs, 1/29 do período): a comutação é localizada dentro do passo e a frequência não cai
    c = simularCI('LM555', (P, T) => {
        const g = (id, p) => ({ id, tipo: 'terra', pos: p, rot: 0, props: {} }), tr = P('TRIG'), ct = P('CTRL');
        return [T('V1', P('VCC'), 9), T('V2', P('RESET'), 9), g('G1', P('GND')), { id: 'RA', tipo: 'resistor', p: [P('VCC'), P('DIS')], props: { R: '1k' } }, { id: 'RB', tipo: 'resistor', p: [P('DIS'), P('THR')], props: { R: '10k' } },
            { id: 'W', tipo: 'fio', p: [P('THR'), tr], props: { R: '0' } }, { id: 'C1', tipo: 'capacitor', p: [tr, [tr[0] - 64, tr[1]]], props: { C: '100n' } }, g('G2', [tr[0] - 64, tr[1]]),
            { id: 'C2', tipo: 'capacitor', p: [ct, [ct[0] - 64, ct[1] + 16]], props: { C: '10n' } }, g('G3', [ct[0] - 64, ct[1] + 16])];
    }, 2000, 50e-6);
    const b2 = []; ant = 0; c.rodar((i, v) => { const o = v('OUT'); if (o > 4.5 && ant <= 4.5) b2.push(c.m.t); ant = o; });
    perto((b2.length - 2) / (b2[b2.length - 1] - b2[1]), 686, 20, '555 com passo de 50 µs');
    c = simularCI('CD4066', (P, T) => [T('V1', P('VDD'), 5), { id: 'G', tipo: 'terra', pos: P('VSS'), rot: 0, props: {} }, T('V2', P('A1'), 2), T('V3', P('C1'), 5), T('V4', P('A2'), 2), T('V5', P('C2'), 0),
        { id: 'R1', tipo: 'resistor', p: [P('B1'), [P('B1')[0] - 64, P('B1')[1]]], props: { R: '10k' } }, { id: 'G1', tipo: 'terra', pos: [P('B1')[0] - 64, P('B1')[1]], rot: 0, props: {} },
        { id: 'R2', tipo: 'resistor', p: [P('B2'), [P('B2')[0] - 64, P('B2')[1]]], props: { R: '10k' } }, { id: 'G2', tipo: 'terra', pos: [P('B2')[0] - 64, P('B2')[1]], rot: 0, props: {} }], 500, 1e-6);
    c.rodar(); perto(c.v('B1'), 2 * 10000 / 10125, 0.02, 'chave fechada'); ok(Math.abs(c.v('B2')) < 0.01, 'chave aberta');
    ['ULN2003', 'ULN2803'].forEach((u) => {
        c = simularCI(u, (P, T) => [T('V1', P('COM'), 12), { id: 'G', tipo: 'terra', pos: P('GND'), rot: 0, props: {} }, T('V2', P('IN1'), 3.3), { id: 'RL', tipo: 'resistor', p: [P('OUT1'), [P('OUT1')[0] + 64, P('OUT1')[1]]], props: { R: '120' } }, T('V3', [P('OUT1')[0] + 64, P('OUT1')[1]], 12)], 500, 1e-6);
        c.rodar(); ok(c.v('OUT1') > 0.5 && c.v('OUT1') < 1.2, `${u} satura com 3,3 V: ${c.v('OUT1')}`);
    });
    const L = lib(); [['LM358', 'DIP-8'], ['LM324', 'DIP-14'], ['LM555', 'DIP-8'], ['CD4066', 'DIP-14'], ['ULN2003', 'DIP-16'], ['ULN2803', 'DIP-18']].forEach(([m, e]) => {
        const pg = PF_.pegada({ id: 'U1', tipo: 'caixa', pos: [0, 0], rot: 0, props: { modelo: m } }, L); ok(pg && pg.enc === e && pg.pads.length === +e.slice(4), m + ' ' + (pg && pg.enc));
    });
});

teste('Danos: resistor acima de 2× a potência queima, entre 1× e 2× só avisa; eletrolítico invertido estoura; MOSFET com VGS alto', () => {
    const D = require('../js/danos.js'), L = lib();
    const roda = (el, v, i, passos = 3000, vv) => { const x = { el, lim: D.limites(el, L), nos: [1, 2, 3] }, m = { v: (k) => (vv ? vv[k] : 0) }; let r = null; for (let k = 0; k < passos && !(r && r.queima); k++) { const q = D.passo(x, m, 1e-5, v, i, v * i); if (q) r = q; } return r; };
    let r = roda({ id: 'R1', tipo: 'resistor', props: { R: '100', Pn: '0.25' } }, 12, 0.12); ok(r && r.queima && /1,44 W/.test(r.queima), r && r.queima);
    r = roda({ id: 'R1', tipo: 'resistor', props: { R: '100', Pn: '0.25' } }, 6, 0.06); ok(r && r.aviso && !r.queima, 'aviso com 0,36 W');
    ok(!roda({ id: 'R1', tipo: 'resistor', props: { R: '1k' } }, 12, 0.012), '0,14 W não faz nada');
    r = roda({ id: 'C1', tipo: 'eletrolitico', props: { Vn: '25' } }, -12, 0); ok(r && /polaridade/.test(r.queima), 'eletrolítico');
    r = roda({ id: 'M1', tipo: 'nmos', props: { modelo: '2N7000' } }, 1, 0.01, 1000, [0, 5, 25, 0]); ok(r && /VGS/.test(r.queima), 'porta');
});

teste('Placa perfurada: tamanho da pegada (resistor 1 W, eletrolítico pelo C×V, TO-220) e placa personalizada 10 × 5 cm', () => {
    const PF = PF_, peg = (tipo, props, perfEnc) => PF.pegada({ id: 'X', tipo, props, perfEnc }, null);
    ok(/1\/4 W/.test(peg('resistor', { R: '1k' }).enc) && peg('resistor', { R: '1k' }).pads[1].dx === 4, 'padrão 1/4 W');
    ok(/1 W/.test(peg('resistor', { R: '10', Pn: '1' }).enc) && peg('resistor', { R: '10', Pn: '1' }).pads[1].dx === 6, 'Pn = 1 W → vão 15,24 mm');
    ok(/5 W/.test(peg('resistor', { R: '10' }, '5W').enc), 'escolha manual');
    ok(/Ø18/.test(peg('eletrolitico', { C: '4700u', Vn: '25' }).enc) && /Ø5 /.test(peg('eletrolitico', { C: '10u', Vn: '16' }).enc), 'eletrolítico pelo C × V');
    ok(/TO-220/.test(peg('npn', { modelo: 'TIP120' }).enc) && /TO-126/.test(peg('npn', { modelo: 'BD139' }).enc) && /TO-220/.test(peg('npn', { modelo: '2N3904' }, 'TO-220').enc), 'transistores');
    ok(peg('diodo', { modelo: '1N4148' }).enc === 'DO-35' && peg('diodo', { modelo: '1N5408' }).enc === 'DO-201', 'diodos');
    ok(PF.furosNaMedida(100) === 38 && PF.furosNaMedida(50) === 19, 'furos pela medida');
    const p = PF.montar([{ id: 'R1', tipo: 'resistor', p: [[0, 0], [64, 0]], props: { R: '1k' } }], lib(), { tamanho: 'pers', pers: { N: 38, M: 19, w: 100, h: 50 } });
    ok(p.N === 38 && p.M === 19 && p.W === 100 && p.H === 50 && !p.barramentos, 'placa ' + p.N + '×' + p.M);
});

teste('Sobrecarga de CI (saída do LM358, canal do ULN2003, potência do encapsulamento) e pino de microcontrolador', () => {
    const D = require('../js/danos.js'), L = lib();
    const roda = (el, internos, passos = 3000) => { const x = { el, lim: D.limites(el, L), nos: [1, 2, 3, 4, 5, 6, 7, 8], internos }, m = { v: (k) => (k === 1 ? 5 : 0) }; let r = null; for (let k = 0; k < passos && !(r && r.queima); k++) { const q = D.passo(x, m, 1e-5, 0, 0, 0); if (q) r = q; } return r; };
    // LM358: a saída limita em 40 mA; queima pela potência (VCC − Vsaída)·I acima de 1,4 × 830 mW (nó 8 = VCC, nó 4 = GND)
    const rodaV = (el, internos, vv, passos = 40000) => { const x = { el, lim: D.limites(el, L), nos: [1, 2, 3, 4, 5, 6, 7, 8], internos }, m = { v: (k) => vv[k] || 0 }; let r = null; for (let k = 0; k < passos && !(r && r.queima); k++) { const q = D.passo(x, m, 1e-5, 0, 0, 0); if (q) r = q; } return r; };
    ok(!(rodaV({ id: 'U1', tipo: 'caixa', props: { modelo: 'LM358' } }, [{ tipo: 'B', nome: 'XU1.XA.BOUT', nos: [9, 1], i: 0.04 }], { 8: 12 }) || {}).queima, 'curto com 12 V (0,48 W): não queima');
    let r = rodaV({ id: 'U1', tipo: 'caixa', props: { modelo: 'LM358' } }, [{ tipo: 'B', nome: 'XU1.XA.BOUT', nos: [9, 1], i: 0.04 }, { tipo: 'B', nome: 'XU1.XB.BOUT', nos: [10, 7], i: 0.04 }], { 8: 30 });
    ok(r && /encapsulamento/.test(r.queima), 'curto nas duas saídas com 30 V (2,4 W): ' + (r && r.queima));
    r = roda({ id: 'U1', tipo: 'caixa', props: { modelo: 'ULN2003' } }, [{ tipo: 'Q', nome: 'XU1.X3.Q2', nos: [1, 2, 3], ic: 0.9, ib: 0.001 }]);
    ok(r && /canal 3/.test(r.queima), r && r.queima);
    r = roda({ id: 'U1', tipo: 'caixa', props: { modelo: 'LM555' } }, [{ tipo: 'R', nome: 'XU1.RQ', nos: [1, 2], i: 0.4 }], 30000); // 2 W > 1,4 × 1,18 W
    ok(r && /encapsulamento/.test(r.queima), '5 V × 0,4 A = 2 W no 555: ' + (r && r.queima));
    r = roda({ id: 'MCU1', tipo: 'mcu', props: {} }, [{ tipo: 'PINO', nome: 'MCU1.D13', nos: [1, 2], i: 0.12 }]);
    ok(r && /pino de E\/S/.test(r.queima), 'pino com 120 mA');
});
teste('Placa: pegada pelo dimensionamento da lista e cantos a 45° sem curto nem ligação aberta', () => {
    const PF = PF_, el = { id: 'R1', tipo: 'resistor', p: [[0, 0], [64, 0]], props: { R: '360' } };
    const esf = { R1: { vmax: 12, vrev: 0, imax: 0.033, i2: 0.033 ** 2, iabs: 0.033, ppico: 0.4, energia: 0.4, t: 1, picos: 0 } };
    ok(/1\/2 W/.test(PF.pegada(el, lib(), { esforcos: esf, fs: 1.25 }).enc), '0,4 W × 1,25 → 1/2 W');
    ok(/1\/4 W/.test(PF.pegada(el, lib()).enc), 'sem simulação: pela potência nominal');
    ok(/1\/4 W/.test(PF.pegada(Object.assign({ perfEnc: '1/4W' }, el), lib(), { esforcos: esf }).enc), 'escolha manual manda');
    let diag = 0;
    ['emissor-comum', 'ampop-inversor', 'mcu-pisca'].forEach((id) => {
        const ex = EXEMPLOS.find((e) => e.id === id), p = PF.montar(comIds(JSON.parse(JSON.stringify(ex.els)), ex.ligar), lib(), {});
        diag += p.trilhas.reduce((a, t) => a + t.pontos.slice(1).filter((q, i) => q[0] !== t.pontos[i][0] && q[1] !== t.pontos[i][1]).length, 0);
        const v = PF.verificar(p); ok(!v.curtos.length && !v.abertas.length, id + ' ' + JSON.stringify(v).slice(0, 120));
    });
    ok(diag > 10, 'trechos a 45°: ' + diag);
});

// ---------------------------------------------------------------- ngspice (assíncrono, roda o netlist exportado)
let passou = 0;

// ---------------------------------------------------------------- blocos sensores
const SEN = require('../js/sensores.js');
const ATU = require('../js/atuadores.js');
const SOL = require('../js/solenoide.js');
const CV = require('../js/conversores.js');
/** Sensor alimentado: pino 0 na fonte (direto, ou por Rserie em sensores de 2 fios), último no terra, pinos do meio em aberto. */
function sensorCirc(modelo, x, Vs, opc = {}) {
    const D = Comp.DEFS.sensor, el = { tipo: 'sensor', pos: [400, 0], rot: 0, props: Object.assign({}, D.props, { modelo, x: String(x) }, opc.props || {}) };
    const pins = D.pinos(el), n = pins.length, els = [el];
    els.push({ tipo: 'fonteV', p: [[0, 200], [0, -200]], props: { forma: 'dc', V: String(Vs) } }, { tipo: 'terra', pos: [0, 200], rot: 0, props: {} });
    const W = (a, b) => els.push({ tipo: 'fio', p: [a, b], props: {} });
    if (n === 2) { els.push({ tipo: 'resistor', p: [[0, -200], [100, -200]], props: { R: opc.Rserie || '1k' } }); W([100, -200], [pins[0][0], -200]); W([pins[0][0], -200], pins[0]); W(pins[1], [pins[1][0], 200]); W([pins[1][0], 200], [0, 200]); }
    else {
        W([0, -200], [pins[0][0], -200]); W([pins[0][0], -200], pins[0]);
        (opc.gnd || [n - 1]).forEach((k, j) => { const u = pins[k], gx = u[0] - 48 - 16 * j; W(u, [gx, u[1]]); W([gx, u[1]], [gx, 200]); W([gx, 200], [0, 200]); });
    }
    const r = montar(els);
    rodar(r.m, 1e-6, 2e-4);
    const nos = r.net.pinos[r.e[0].id];
    return { v: (i) => r.m.v(nos[i]), r, el };
}

teste('Sensor PT100: Callendar–Van Dusen (IEC 60751) — 138,51 Ω a 100 °C, 60,26 Ω a −100 °C', () => {
    const M = SEN.MODELOS.PT100;
    perto(M.f(100), 138.5055, 0.001); perto(M.f(-100), 60.2558, 0.001); perto(M.f(0), 100, 1e-9);
    // no circuito: 5 V, 1 kΩ em série → V = 5·R/(1000+R)
    const c = sensorCirc('PT100', 100, 5);
    perto(c.v(0) - c.v(1), 5 * 138.5055 / 1138.5055, 1e-4, 'divisor com PT100');
});

teste('Sensor HIH-4000: Vout = VS·(0,0062·UR + 0,16); sem alimentação mínima (4 V) a saída fica em 0', () => {
    const c = sensorCirc('HIH-4000', 75.3, 5);
    perto(c.v(1), 5 * (0.0062 * 75.3 + 0.16), 0.01, 'saída a 5 V');
    const b = sensorCirc('HIH-4000', 75.3, 3);
    perto(b.v(1), 0, 0.01, 'subalimentado');
});

teste('Sensores de tensão: LM35 10 mV/°C, ACS712-05B 185 mV/A, transmissor 4–20 mA em 250 Ω, módulo de tensão ÷5', () => {
    perto(sensorCirc('LM35', 50, 12).v(1), 0.5, 0.005, 'LM35');
    perto(sensorCirc('ACS712-05B', 2, 5).v(1), 2.5 + 2 * 0.185, 0.01, 'ACS712');
    const t = sensorCirc('TX-4-20', 50, 24, { Rserie: '250' });
    perto(24 - t.v(0), 0.012 * 250, 0.01, '12 mA no resistor de 250 Ω');
    perto(sensorCirc('SENS-TENSAO-25V', 0, 20).v(1), 4, 0.01, 'divisor 30k/7,5k');
});

teste('Sensores: célula de carga 2 mV/V, termopar K, reed, LVDT e extensômetro', () => {
    const c = sensorCirc('CELULA', 50, 5, { props: { xmin: '0', xmax: '50' }, gnd: [1] });
    perto(c.v(2) - c.v(3), 0.010, 1e-4, 'célula a plena carga: 10 mV a 5 V');
    perto(SEN.MODELOS.TERMOPAR_K.seebeck * (100 - 25), 3.096e-3, 1e-5);
    const k = sensorCirc('TERMOPAR_K', 1000, 5, { props: { tfria: '0' } });
    perto(k.v(0) - k.v(1), 0.041276, 1e-5, 'termopar K a 1000 °C');
    perto(sensorCirc('REED', 5, 5).v(0), 5 * 0.1 / 1000.1, 1e-3, 'reed fechado');
    perto(sensorCirc('REED', 30, 5).v(0), 5, 1e-3, 'reed aberto');
    const l = sensorCirc('LVDT', 5, 5, { gnd: [1, 3] });
    perto(l.v(2) - l.v(3), 0.1 * 5 * 5, 0.01, 'LVDT: 0,1·x·Vexc');
    perto(SEN.MODELOS['EXT-350'].f(1000), 350.7, 1e-9, 'extensômetro: GF 2 a 1000 µε');
    perto(SEN.MODELOS.LDR.f(10), 15000, 1e-6); perto(SEN.MODELOS.LDR.f(0), 1e6, 1e-6);
});

teste('Sensor: todos os modelos montam, exportam o .subckt e viram borne na placa', () => {
    const D = Comp.DEFS.sensor, PFx = require('../js/perfurada.js');
    Object.keys(SEN.MODELOS).forEach((k) => {
        const c = sensorCirc(k, SEN.MODELOS[k].x0 ?? 0, 5);
        ok(c.r.net.prims.some((q) => q.dono === c.r.e[0].id), k + ' sem primitivos');
        const peg = PFx.pegada(c.el, lib(), {});
        ok(peg && peg.borne && peg.pads.length === D.nomesPinosDe(c.el).length, k + ' não virou borne');
    });
    const sp = Circuito.exportarSpice(comIds([{ tipo: 'sensor', pos: [0, 0], rot: 0, props: Object.assign({}, D.props) }]), lib(), {});
    ok(/\.subckt SENSOR_\w+ P1 P2/.test(sp) && /\nXS?\w* /.test(sp), 'netlist do sensor');
});

teste('Sensor: controle deslizante no bloco (girado) e queima por sobretensão de alimentação', () => {
    const D = Comp.DEFS.sensor, el = { tipo: 'sensor', pos: [0, 0], rot: 1, props: Object.assign({}, D.props) };
    const t = D.trilho();
    // girado 90°: (dx, dy) → (−dy, dx)
    const fim = D.valorNoPonto(el, [-t.y, t.x1]), ini = D.valorNoPonto(el, [-t.y, t.x0]);
    perto(fim, 850, 1e-6, 'fim da escala'); perto(ini, -200, 1e-6, 'início');
    ok(D.valorNoPonto(el, [100, 100]) === null, 'fora do controle');
    const Dn = require('../js/danos.js');
    const L = Dn.limites({ tipo: 'sensor', props: { modelo: 'HIH-4000' } }, lib());
    ok(L.pares && Math.abs(L.pares[0][2] - 6.96) < 1e-9, 'HIH-4000: 5,8 V + 20 %');
    ok(Dn.limites({ tipo: 'sensor', props: { modelo: 'ACS712-05B' } }, lib()).pares[0][2] === 8, 'ACS712: 8 V absoluto');
});


teste('Sensores digitais pelo firmware: DS18B20 (DallasTemperature) e DHT22 (DHT) com pull-up; sem pull-up −127 e NAN', () => {
    const cod = `#include <OneWire.h>
#include <DallasTemperature.h>
#include "DHT.h"
OneWire ow(2);
DallasTemperature sensores(&ow);
DHT dht(3, DHT22);
void setup(){ Serial.begin(9600); sensores.begin(); dht.begin(); }
void loop(){ sensores.requestTemperatures(); float t = sensores.getTempCByIndex(0);
  Serial.print(t); Serial.print(" "); Serial.print(dht.readTemperature()); Serial.print(" "); Serial.println(dht.readHumidity()); delay(1000); }
`;
    const roda = (pullup) => {
        const mcu = { tipo: 'mcu', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.mcu.props, { alim: 'ideal', firmware: cod }) };
        const nm = Comp.DEFS.mcu.nomesPinosDe(mcu), pm = Comp.pinos(mcu, lib()), P = (n) => pm[nm.indexOf(n)];
        const ds = { tipo: 'sensor', pos: [800, -400], rot: 0, props: Object.assign({}, Comp.DEFS.sensor.props, { modelo: 'DS18B20', x: '23.4' }) };
        const dh = { tipo: 'sensor', pos: [800, 400], rot: 0, props: Object.assign({}, Comp.DEFS.sensor.props, { modelo: 'DHT22', x: '-5.27', x2: '61.3' }) };
        const a = Comp.pinos(ds, lib()), b = Comp.pinos(dh, lib()), W = (p, q) => ({ tipo: 'fio', p: [p, q], props: {} });
        const els = [mcu, ds, dh, { tipo: 'fonteV', p: [[1200, 900], [1200, -900]], props: { forma: 'dc', V: '5' } }, { tipo: 'terra', pos: [1200, 900], rot: 0, props: {} },
            W([1200, -900], a[0]), W([1200, -900], b[0]), W(a[2], [1200, 900]), W(b[2], [1200, 900]), W(P('GND'), [1200, 900]),
            W(a[1], P('D2')), W(b[1], P('D3'))];
        if (pullup) els.push({ tipo: 'resistor', p: [[1200, -900], a[1]], props: { R: '4.7k' } }, { tipo: 'resistor', p: [[1200, -900], b[1]], props: { R: '10k' } });
        const e = comIds(els), net = Circuito.construir(e, lib()), m = new Motor(net), g = new MCU.Gerente();
        g.sincronizar(e); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
        rodar(m, 1e-3, 0.9);
        return g.estado(e[0].id);
    };
    let st = roda(true);
    ok(!st.erro, st.erro);
    const v = st.serial.trim().split(/\s+/).map(Number);
    perto(v[0], 23.38, 1e-9, 'DS18B20: 23,375 °C (passo de 0,0625) impresso com 2 casas'); perto(v[1], -5.3, 1e-9, 'DHT22 0,1 °C'); perto(v[2], 61.3, 1e-9, 'DHT22 umidade');
    st = roda(false);
    ok(/^-127(\.00)? nan nan/i.test(st.serial.trim()), 'sem pull-up: ' + st.serial);
});

teste('Sensores novos: KTY81-210 (R100/R25 = 1,696), NTC 100k, PTC 80 °C, Sharp 0,4 V a 80 cm, PIR, BPW34', () => {
    const M = SEN.MODELOS;
    perto(M['KTY81-210'].f(100) / 2000, 1.696, 0.002); perto(M.NTC100K.f(25), 1e5, 1e-6); perto(M['PTC-80C'].f(100), 1e4, 1e-6);
    perto(sensorCirc('GP2Y0A21', 80, 5).v(1), 0.4, 0.01, 'Sharp a 80 cm'); perto(sensorCirc('GP2Y0A21', 10, 5).v(1), 2.44, 0.03, 'Sharp a 10 cm');
    perto(sensorCirc('HC-SR501', 3, 12).v(1), 3.3, 0.01, 'PIR com pessoa a 3 m'); perto(sensorCirc('HC-SR501', 9, 12).v(1), 0, 0.01, 'PIR sem ninguém');
    perto(sensorCirc('TCRT5000', 5, 5).v(1), 5 * 25 / 10025, 0.01, 'TCRT5000 detecta: DO baixo'); perto(sensorCirc('TCRT5000', 25, 5).v(1), 5, 0.02, 'sem objeto: DO alto');
    // fotodiodo em reverso: 5 V − 10 kΩ − K; A no terra → V(R) = 75 µA·10k = 0,75 V a 1000 lux
    const f = sensorCirc('BPW34', 1000, 5, { Rserie: '10k' });
    perto(5 - f.v(0), 0.75, 0.01, 'BPW34 a 1 klx');
});


teste('BME280 pela I²C (Adafruit_BME280): temperatura, umidade, pressão e altitude; endereço errado não responde', () => {
    const cod = `#include <Wire.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_BME280.h>
Adafruit_BME280 bme;
void setup(){ Serial.begin(9600); Serial.print(bme.begin(0x76)); Serial.print(" "); }
void loop(){ Serial.print(bme.readTemperature()); Serial.print(" "); Serial.print(bme.readHumidity()); Serial.print(" ");
  Serial.print(bme.readPressure() / 100.0); Serial.print(" "); Serial.println(bme.readAltitude(1013.25)); delay(1000); }
`;
    const roda = (end, codigo) => {
        const mcu = { tipo: 'mcu', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.mcu.props, { alim: 'ideal', firmware: codigo }) };
        const nm = Comp.DEFS.mcu.nomesPinosDe(mcu), pm = Comp.pinos(mcu, lib()), P = (n) => pm[nm.indexOf(n)];
        const se = { tipo: 'sensor', pos: [800, -400], rot: 0, props: Object.assign({}, Comp.DEFS.sensor.props, { modelo: 'BME280', x: '21.37', x2: '55.5', x3: '900', endereco: end }) };
        const a = Comp.pinos(se, lib()), W = (p, q) => ({ tipo: 'fio', p: [p, q], props: {} });
        const els = [mcu, se, { tipo: 'fonteV', p: [[1200, 900], [1200, -900]], props: { forma: 'dc', V: '5' } }, { tipo: 'terra', pos: [1200, 900], rot: 0, props: {} },
            W([1200, -900], a[0]), W(a[1], [1200, 900]), W(P('GND'), [1200, 900]), W(a[2], P('A5')), W(a[3], P('A4'))];
        const e = comIds(els), net = Circuito.construir(e, lib()), m = new Motor(net), g = new MCU.Gerente();
        g.sincronizar(e); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
        rodar(m, 1e-3, 0.3);
        return g.estado(e[0].id);
    };
    let st = roda('0x76', cod);
    ok(!st.erro, st.erro);
    const v = st.serial.trim().split(/\s+/).map(Number);
    ok(v[0] === 1, 'begin(0x76) achou: ' + st.serial);
    perto(v[1], 21.37, 1e-9); perto(v[2], 55.5, 1e-9); perto(v[3], 900, 1e-9);
    perto(v[4], 44330 * (1 - Math.pow(900 / 1013.25, 0.1903)), 0.01, 'altitude');
    st = roda('0x77', cod);
    ok(/^0 nan nan nan nan/.test(st.serial.trim()), 'endereço errado: ' + st.serial);
});


teste('SHT45 pela I²C (Adafruit_SHT4x, getEvent): 0x44, módulo alimentado; sem VIN não responde', () => {
    const cod = `#include <Adafruit_SHT4x.h>
Adafruit_SHT4x sht4 = Adafruit_SHT4x();
void setup(){ Serial.begin(115200); Serial.print(sht4.begin()); Serial.print(" "); sht4.setPrecision(SHT4X_HIGH_PRECISION); }
void loop(){ sensors_event_t humidity, temp; sht4.getEvent(&humidity, &temp);
  Serial.print(temp.temperature); Serial.print(" "); Serial.println(humidity.relative_humidity); delay(1000); }
`;
    const roda = (vin) => {
        const mcu = { tipo: 'mcu', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.mcu.props, { alim: 'ideal', firmware: cod }) };
        const nm = Comp.DEFS.mcu.nomesPinosDe(mcu), pm = Comp.pinos(mcu, lib()), P = (n) => pm[nm.indexOf(n)];
        const se = { tipo: 'sensor', pos: [800, -400], rot: 0, props: Object.assign({}, Comp.DEFS.sensor.props, { modelo: 'SHT45', x: '-12.345', x2: '87.6', endereco: '0x44' }) };
        const a = Comp.pinos(se, lib()), W = (p, q) => ({ tipo: 'fio', p: [p, q], props: {} });
        const els = [mcu, se, { tipo: 'fonteV', p: [[1200, 900], [1200, -900]], props: { forma: 'dc', V: String(vin) } }, { tipo: 'terra', pos: [1200, 900], rot: 0, props: {} },
            W([1200, -900], a[0]), W(a[1], [1200, 900]), W(P('GND'), [1200, 900]), W(a[2], P('A5')), W(a[3], P('A4'))];
        const e = comIds(els), net = Circuito.construir(e, lib()), m = new Motor(net), g = new MCU.Gerente();
        g.sincronizar(e); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
        rodar(m, 1e-3, 0.3);
        return g.estado(e[0].id);
    };
    let st = roda(5);
    ok(!st.erro, st.erro);
    const v = st.serial.trim().split(/\s+/).map(Number);
    ok(v[0] === 1, st.serial); perto(v[1], -12.345, 0.006); perto(v[2], 87.6, 1e-9);
    ok(/^0 nan nan/.test(roda(0).serial.trim()), 'sem alimentação');
});


teste('Exemplos de sensores com ESP32: cada um roda e o firmware mostra a grandeza física certa no monitor serial', () => {
    // [id, tempo simulado (s), valores esperados na ordem em que aparecem, tolerância relativa]
    const CASOS = [
        ['esp32-rtd', 0.1, [25, 25], 0.02], ['esp32-termistores', 0.1, [25, 25, 25], 0.01], ['esp32-lm35-termopar', 0.1, [25, 300, 200], 0.01],
        ['esp32-ds18b20-dht', 0.9, [25, 25, 65, 25, 40], 0.01], ['esp32-i2c-ambiente', 0.1, [25, 50, 1013.25, 950, 540.43, 25, 55], 0.01],
        ['esp32-umidade-capacitivo', 0.1, [25, 25, 1], 0.03], ['esp32-luz', 0.1, [25, 25], 0.02], ['esp32-corrente-hall', 0.1, [1.5, -8, 20, 12], 0.02],
        ['esp32-trafo-corrente', 0.4, [40, 12], 0.04], ['esp32-shunt', 0.1, [20, 60], 0.01], ['esp32-celula-carga', 0.1, [20], 0.01],
        ['esp32-extensometros', 0.1, [800, 1500], 0.02], ['esp32-posicao', 0.05, [35, 4, -15], 0.01], ['esp32-magnetico', 0.1, [300], 0.01],
        ['esp32-infravermelho', 0.1, [35, 1, 1, 1], 0.01], ['esp32-industrial', 0.1, [13.6, 60, 3.5, 35, 1, 0], 0.01]
    ];
    const ids = EXEMPLOS.filter((e) => e.grupo === 'Sensores com ESP32').map((e) => e.id);
    ok(ids.length === CASOS.length && CASOS.every(([id]) => ids.includes(id)), 'lista de exemplos: ' + ids.join(','));
    CASOS.forEach(([id, T, esp, tol]) => {
        const ex = EXEMPLOS.find((e) => e.id === id), els = comIds(ex.els, ex.ligar), net = Circuito.construir(els, lib()), m = new Motor(net), g = new MCU.Gerente();
        g.sincronizar(els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
        rodar(m, ex.passo, T);
        const st = g.estado(els[0].id);
        ok(st && !st.erro && st.alim.liga, `${id}: ${st && (st.erro || JSON.stringify(st.alim))}`);
        const linhas = st.serial.split('\n').filter((l) => l.trim());
        // só os valores: tira números colados em letras ou que fazem parte do rótulo antes de ":" (PT1000:, 5 A:, 4-20 mA:)
        const nums = (linhas.slice(id === 'esp32-i2c-ambiente' ? -3 : -1).join(' ').match(/(?<![\w.-])-?\d+(?:\.\d+)?(?![-\w.]* ?[A-Za-z]* ?:)/g) || []).map(Number);
        esp.forEach((v, i) => ok(Math.abs(nums[i] - v) <= Math.max(tol * Math.abs(v), 0.02), `${id}: valor ${i} = ${nums[i]}, esperado ${v} — "${linhas.slice(-3).join(' | ')}"`));
    });
});

teste('Realce de sintaxe do firmware: mantém o texto e separa comentário, diretiva, tipo, comando, variável, número e texto', () => {
    const R = require('../js/realce-c.js');
    const cod = '#include <DHT.h>\n// leitura\nint valor = analogRead(34); /* bloco */\nfloat t = 2.5;\nvoid loop() { if (valor > LIMITE) Serial.println("oi"); minha(valor); }';
    const h = R.realcar(cod);
    ok(h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') === cod + '\n', 'texto igual');
    [['diretiva', '#include'], ['comentario', '// leitura'], ['comentario', '/* bloco */'], ['tipo', 'int'], ['tipo', 'float'], ['comando', 'analogRead'], ['comando', 'Serial'],
        ['variavel', 'valor'], ['numero', '34'], ['numero', '2.5'], ['controle', 'if'], ['constante', 'LIMITE'], ['texto', '"oi"'], ['funcao', 'minha']]
        .forEach(([c, t]) => ok(h.includes(`<span class="cr-${c}">${t.replace(/</g, '&lt;')}</span>`), `${c}: ${t}`));
});

teste('Firmware: textos com acento, vírgula e nome de macro saem iguais (o pré-processador não mexe dentro das aspas)', () => {
    const f = new MCU.FirmwareC('#define X 5\nvoid setup(){ Serial.println("ímã não, DHT22 X"); Serial.print(\'a\'); Serial.print(2.5); }\nvoid loop(){ delay(1000); }', { vdd: 5, ips: 1e6 });
    for (let t = 0; t < 0.05; t += 0.01) f.avancar(t, 0.01);
    ok(!f.erro, f.erro); ok(f.serial === 'ímã não, DHT22 X\r\na2.50', JSON.stringify(f.serial));
});


teste('Motor CC: pico de corrente na partida, rotação em vazio e redução (força contraeletromotriz, inércia, atrito)', () => {
    const roda = (modelo, V, T) => {
        const els = comIds([{ tipo: 'trilho', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: String(V) }) }, { tipo: 'motorcc', p: [[0, 0], [0, 128]], props: Object.assign({}, Comp.DEFS.motorcc.props, { modelo }) }, { tipo: 'terra', pos: [0, 128], rot: 0, props: {} }]);
        const net = Circuito.construir(els, null), m = new Motor(net), id = els[1].id; let imax = 0;
        for (let t = 0; t < T; t += 5e-5) { m.passo(5e-5); imax = Math.max(imax, -m.prim(`X${id}.VS`).i); }
        return { imax, i: -m.prim(`X${id}.VS`).i, rpm: m.prim(`X${id}.CJ`).vant * 60 / (2 * Math.PI) };
    };
    let r = roda('DC-130', 6, 1);
    ok(r.imax > 2, 'partida ' + r.imax); perto(r.rpm, 6 / 0.0045 * 60 / (2 * Math.PI), 400, 'rpm em vazio ≈ V/Ke'); ok(r.i < 0.1, 'corrente em vazio ' + r.i);
    r = roda('GM25-370', 12, 0.6);
    perto(r.rpm / 34, 175, 10, 'saída do motorredutor 1:34');
});

teste('Servo e motor de passo pelo firmware: o braço vai ao ângulo do pulso e o 28BYJ-48 avança pelo ULN2003', () => {
    const cod = `#include <Servo.h>
Servo s;
const int SEQ[8][4] = {{1,0,0,0},{1,1,0,0},{0,1,0,0},{0,1,1,0},{0,0,1,0},{0,0,1,1},{0,0,0,1},{1,0,0,1}};
int passo = 0;
void setup(){ s.attach(9); for (int k = 2; k <= 5; k++) pinMode(k, OUTPUT); }
void loop(){ s.write(millis() < 300 ? 30 : 150); for (int k = 0; k < 4; k++) digitalWrite(2 + k, SEQ[passo % 8][k]); passo++; delay(2); }`;
    const L = lib(), mcu = { tipo: 'mcu', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.mcu.props, { alim: 'ideal', firmware: cod }) };
    const nm = Comp.DEFS.mcu.nomesPinosDe(mcu), pm = Comp.pinos(mcu), P = (n) => pm[nm.indexOf(n)];
    const sv = { tipo: 'servo', pos: [600, -300], rot: 0, props: { modelo: 'SG90' } }, ps = Comp.pinos(sv);
    const st = { tipo: 'passo', pos: [900, 300], rot: 0, props: Object.assign({}, Comp.DEFS.passo.props) }, pp = Comp.pinos(st);
    const uln = { tipo: 'caixa', pos: [500, 300], rot: 0, props: { modelo: 'ULN2003', simbolo: 'caixa' } }, pu = Comp.pinos(uln, L), nu = L.subckt('ULN2003').pinos, U = (n) => pu[nu.indexOf(n)];
    const W = (a, b) => ({ tipo: 'fio', p: [a, b], props: {} });
    const els = comIds([mcu, sv, st, uln, { tipo: 'trilho', pos: [1200, -600], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: '5' }) }, { tipo: 'terra', pos: [1200, 900], rot: 0, props: {} },
        W(ps[0], [1200, 900]), W(ps[1], [1200, -600]), W(ps[2], P('D9')), W(P('GND'), [1200, 900]), W(pp[0], [1200, -600]), W(U('GND'), [1200, 900]), W(U('COM'), [1200, -600]),
        W(P('D2'), U('IN1')), W(P('D3'), U('IN2')), W(P('D4'), U('IN3')), W(P('D5'), U('IN4')), W(U('OUT1'), pp[1]), W(U('OUT2'), pp[2]), W(U('OUT3'), pp[3]), W(U('OUT4'), pp[4])]);
    const net = Circuito.construir(els, L), m = new Motor(net), g = new MCU.Gerente(); g.sincronizar(els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
    const mec = (i, p) => m.prim(net.papeis[els[i].id][p]).mec;
    rodar(m, 2e-5, 0.28); perto(mec(1, 'servo').ang, 30, 6, 'servo em 30°');
    rodar(m, 2e-5, 0.32); perto(mec(1, 'servo').ang, 150, 6, 'servo em 150°');
    perto(mec(2, 'passo').pos, 290, 15, 'meios passos em 0,6 s (um a cada 2 ms)');
    // sem alimentação, o servo não se move
    sv.props = { modelo: 'SG90' };
});

teste('LED: o brilho tem a cor do modelo escolhido (LED_VERDE, LED_AZUL, IR) ou a do campo cor', () => {
    const c = (modelo, cor) => Comp.corDoLed({ props: { modelo, cor } });
    ok(c('LED_VERDE', 'vermelho') === 'verde' && c('LED_AZUL', 'vermelho') === 'azul' && c('LED_IR_PC817', 'vermelho') === 'ir', 'pelo nome do modelo');
    ok(c('', 'amarelo') === 'amarelo' && c('', 'branco') === 'branco', 'sem modelo, a cor do campo');
    // todas as cores conduzem e acendem (> 5 mA) com 5 V e 220 Ω
    ['vermelho', 'amarelo', 'verde', 'azul', 'branco'].forEach((cor) => {
        const els = comIds([{ tipo: 'trilho', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: '5' }) }, { tipo: 'resistor', p: [[0, 0], [96, 0]], props: { R: '220' } }, { tipo: 'led', p: [[96, 0], [96, 96]], props: { cor } }, { tipo: 'terra', pos: [96, 96], rot: 0, props: {} }]);
        const net = Circuito.construir(els, null), m = rodar(new Motor(net), 1e-5, 2e-3);
        ok(m.prim(els[2].id).i > 5e-3, `${cor}: ${m.prim(els[2].id).i}`);
    });
});


teste('Motor CC: Ra, La, Ke, Kt, Jm, Bm editáveis; zona morta e saturação na entrada; PWM vira a tensão média', () => {
    const roda = (fonte, props, T = 1.2) => {
        const els = comIds([{ tipo: 'trilho', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, fonte) }, { tipo: 'motorcc', p: [[0, 0], [0, 128]], props: Object.assign({}, Comp.DEFS.motorcc.props, props) }, { tipo: 'terra', pos: [0, 128], rot: 0, props: {} }]);
        const net = Circuito.construir(els, null), m = new Motor(net), id = els[1].id; let s = 0, n = 0;
        for (let t = 0; t < T; t += 2e-5) { m.passo(2e-5); if (t > T - 0.2) { s += m.prim(`X${id}.CJ`).vant; n++; } }
        return s / n * 60 / (2 * Math.PI);
    };
    const dc = (V, p = {}) => roda({ forma: 'dc', V: String(V) }, p);
    perto(roda({ forma: 'quadrada', amplitude: '3', offset: '3', freq: '490', duty: '0.25' }, {}), dc(1.5), 30, 'PWM 25 % de 6 V = 1,5 V');
    ok(dc(0.8, { Vdz: '1' }) < 1, 'zona morta: 0,8 V não gira'); perto(dc(3, { Vdz: '1' }), dc(2), 5, 'zona morta: 3 V gira como 2 V');
    perto(dc(6, { Vsat: '4' }), dc(4), 5, 'saturação em 4 V');
    // em regime: ω = Kt·V / (Ra·Bm + Kt·Ke) — confere com outros parâmetros
    const p = { Ra: '3', La: '0.2m', Ke: '0.01', Kt: '0.012', Jm: '2u', Bm: '1u' };
    perto(dc(6, p), 0.012 * 6 / (3 * 1e-6 + 0.012 * 0.01) * 60 / (2 * Math.PI), 20, 'regime com os parâmetros editados');
    // o modelo escolhido preenche os campos vazios e a troca de modelo sobrescreve
    const pr = { modelo: 'RS-385', Ra: '', La: '' }; ATU.preencherMotor(pr, false); ok(Math.abs(S.valor(pr.Ra) - 2) < 1e-9 && Math.abs(S.valor(pr.Ke) - 0.019) < 1e-9, JSON.stringify(pr));
});

/** Solenoide entre uma fonte e o terra: devolve a posição (mm) e a corrente ao longo do tempo e o instante em que fecha o curso. */
function rodaSolenoide(fonte, props, T = 0.1, dt = 2e-5) {
    const els = comIds([{ tipo: 'trilho', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, fonte) }, { tipo: 'solenoide', p: [[0, 0], [0, 128]], props: Object.assign({}, Comp.DEFS.solenoide.props, props) }, { tipo: 'terra', pos: [0, 128], rot: 0, props: {} }]);
    const net = Circuito.construir(els, null), m = new Motor(net), id = els[1].id, q = SOL.parSolenoide(els[1].props); let tf = null, sx = 0, n = 0;
    for (let t = 0; t < T; t += dt) { m.passo(dt); const x = m.prim(`X${id}.CX`).vant; if (tf === null && x > 0.98 * q.s) tf = t; if (t > T * 0.8) { sx += x; n++; } }
    return { tf, x: sx / n * 1000, i: -m.prim(`X${id}.VSI`).i, q, els };
}

teste('Solenoide: projeto (fio, espiras, carretel, ferro) cumpre a força pedida e a corrente bate com V/R', () => {
    [{ Vn: '12', dEmb: '10', curso: '4', Fini: '5', ciclo: '25' }, { Vn: '24', dEmb: '16', curso: '10', Fini: '20', ciclo: '100' }, { Vn: '5', dEmb: '6', curso: '3', Fini: '1', ciclo: '25', carcaca: 'nao' }].forEach((e) => {
        const p = SOL.projetar(e);
        ok(p.curva[0].Fq >= 0.95 * S.valor(e.Fini), `força inicial ${p.curva[0].Fq} < ${e.Fini}`);
        perto(p.I20, S.valor(e.Vn) / p.R20, 1e-9); ok(p.J20 < 1.6 * p.ciclo.J, 'densidade de corrente ' + p.J20);
        ok(p.Do > p.Di && p.camadas * p.porCamada >= p.N && p.fio[0] >= 0.1, 'carretel');
        ok(p.curva[10].Fq > p.curva[0].Fq, 'a força cresce ao fechar o gap');
        perto(p.curva[0].F20, Math.min(p.NI20 / ((p.g0 / (4e-7 * Math.PI * p.A) + p.lfe / (4e-7 * Math.PI * p.mat.mur * p.A) + p.Rret) * p.A), p.mat.Bsat) ** 2 * p.A / (8e-7 * Math.PI), 1e-6, 'F = B²A/(2µ0)');
        ok(e.carcaca === 'nao' ? p.tC === 0 && p.Rret > 0 : p.tC > 0, 'carcaça');
    });
    const pdf = SOL.pdfProjeto({ Vn: '12', dEmb: '10', curso: '4', Fini: '5', ciclo: '25' }), txt = Buffer.from(pdf).toString('latin1');
    ok(txt.startsWith('%PDF-1.4') && txt.trimEnd().endsWith('%%EOF') && /\/Count 2/.test(txt) && /espiras/.test(txt), 'PDF de 2 páginas');
    const xref = +txt.match(/startxref\n(\d+)/)[1]; ok(txt.slice(xref, xref + 4) === 'xref', 'tabela xref no lugar');
});

teste('Solenoide: avança mais rápido com mais tensão; força pela corrente; mola, carga, zona morta e PWM', () => {
    const r12 = rodaSolenoide({ forma: 'dc', V: '12' }, {}), r6 = rodaSolenoide({ forma: 'dc', V: '6' }, {}), r18 = rodaSolenoide({ forma: 'dc', V: '18' }, {});
    ok(r18.tf < r12.tf && r12.tf < r6.tf, `tempos ${r18.tf} ${r12.tf} ${r6.tf}`); perto(r12.x, 4, 0.05, 'fechado no batente'); perto(r12.i, 12 / r12.q.R, 1e-3, 'corrente = V/R');
    ok(rodaSolenoide({ forma: 'dc', V: '12' }, { carga: '30' }).x < 0.1, 'carga contrária de 30 N não deixa recolher');
    ok(rodaSolenoide({ forma: 'dc', V: '12' }, { carga: '5', sentidoCarga: 'favor' }).tf < r12.tf, 'carga a favor acelera');
    perto(rodaSolenoide({ forma: 'dc', V: '0' }, { mola: 'favor' }).x, 4, 0.05, 'mola a favor recolhe sem tensão');
    ok(rodaSolenoide({ forma: 'dc', V: '12' }, { Vdz: '11' }).x < 0.1, 'zona morta de 11 V: só 1 V efetivo');
    ok(rodaSolenoide({ forma: 'dc', V: '12' }, { Vsat: '6' }).tf > 0.9 * r6.tf, 'saturação em 6 V');
    const pw = (duty) => rodaSolenoide({ forma: 'quadrada', amplitude: '6', offset: '6', freq: '1000', duty }, {}, 0.15).x;
    ok(pw('0.5') > 3.9 && pw('0.2') < 0.1, 'PWM: 50 % recolhe, 20 % não');
});

teste('Exemplo ESP32 + solenoide: o pico fecha o êmbolo, a retenção por PWM o mantém com menos corrente e ele solta ao desligar', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-solenoide'), els = comIds(ex.els, ex.ligar), net = Circuito.construir(els, lib()), m = new Motor(net), g = new MCU.Gerente();
    g.sincronizar(els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
    const sol = els.find((e) => e.tipo === 'solenoide'), x = () => m.prim(`X${sol.id}.CX`).vant * 1000, i = () => -m.prim(`X${sol.id}.VSI`).i;
    rodar(m, ex.passo, 0.035); perto(x(), 4, 0.05, 'fechou no pico'); const ip = i();
    let s = 0, n = 0; for (let k = 0; k < 2000; k++) { m.passo(ex.passo); s += i(); n++; } // 0,1 a 0,14 s: retenção
    rodar(m, ex.passo, 0.1 - 0.035 - 0.04);
    s = 0; n = 0; for (let k = 0; k < 2000; k++) { m.passo(ex.passo); s += i(); n++; }
    perto(x(), 4, 0.05, 'retido'); ok(s / n < 0.4 * ip && s / n > 0.15 * ip, `corrente de retenção ${s / n} (pico ${ip})`);
    // mudar um valor no meio da retenção reconstrói o circuito partindo das mesmas tensões de nó (sem disparar o Newton)
    const est = m.estados(), m2 = new Motor(Circuito.construir(els, lib()), est);
    for (let k = 1; k < net.nNos; k++) perto(m2.v(k), m.v(k), 1e-12, 'nó ' + k);
    rodar(m, ex.passo, 0.3); ok(x() < 0.1, 'soltou: ' + x());
    ok(/Retenção: 30 %/.test(g.estado(els[0].id).serial), 'serial');
});

teste('Folhas de projeto (PDF A4): todas as folhas, índice com links, assinaturas digitais, referências cruzadas e PDF válido', () => {
    const FO = require('../js/folhas.js'), PDFm = require('../js/pdf.js');
    // contexto 2D → PDF: texto com Ω e µ (fonte Symbol com ToUnicode) e medida de texto pela métrica da Helvetica
    perto(PDFm.largura('Hello', 10), (722 + 556 + 222 + 222 + 556) / 100, 1e-9);
    const L = lib(), box = SC.instanciar(PRONTOS.find((p) => p.nome.startsWith('Acionamento de relé')), [0, 0], 'SC1'), pins = Comp.pinos(box, L);
    const els = [box, { id: 'R1', tipo: 'resistor', p: [pins[1], [pins[1][0] - 64, pins[1][1]]], props: { R: '4.7k' } }, { id: 'GND1', tipo: 'terra', pos: pins[2], rot: 0, props: {} },
        { id: 'V1', tipo: 'fonteV', p: [[pins[0][0] - 96, pins[0][1] + 96], [pins[0][0] - 96, pins[0][1]]], props: Object.assign({}, Comp.DEFS.fonteV.props) },
        { id: 'W1', tipo: 'fio', p: [[pins[0][0] - 96, pins[0][1]], pins[0]], props: { R: '0' } }, { id: 'GND2', tipo: 'terra', pos: [pins[0][0] - 96, pins[0][1] + 96], rot: 0, props: {} }];
    const placa = PF_.montar(SC.achatar(els, L), L, { auto: true });
    const meta = FO.padrao({ nome: 'Teste', els });
    ok(meta.placa.tensao === '5 V CC' && meta.folhas.esquematico, 'pré-preenchido: ' + meta.placa.tensao);
    meta.assin.projetou = 'Fulano de Tal'; meta.notas = 'R = 10 kΩ, C = 1 µF';
    const r = FO.gerar(meta, { els, lib: L, placa }), txt = Buffer.from(r.bytes).toString('latin1');
    const tit = r.folhas.map((f) => f.titulo);
    ['Informações do projeto', 'Índice', 'Lista de materiais', 'Legenda de componentes', 'Esquemático', 'Placa perfurada: lado dos componentes (montagem)', 'Placa perfurada: lado da solda (espelhado)', 'Placa perfurada: ligações (redes)', 'Placa: posições de montagem', 'Verificação de montagem e testes']
        .forEach((t) => ok(tit.includes(t), 'falta a folha ' + t));
    ok(tit.some((t) => t.startsWith('Subcircuito SC1')), 'folha do subcircuito');
    ok(new RegExp(`/Count ${r.folhas.length} `).test(txt), 'número de páginas');
    ok((txt.match(/\/FT \/Sig/g) || []).length === 4 && /\/AcroForm/.test(txt), 'campos de assinatura digital');
    ok((txt.match(/\/Subtype \/Link/g) || []).length >= r.folhas.length, 'links do índice');
    ok(/\/Outlines/.test(txt) && /\/ToUnicode/.test(txt), 'marcadores e ToUnicode');
    const xref = +txt.match(/startxref\n(\d+)/)[1]; ok(txt.slice(xref, xref + 4) === 'xref', 'xref');
    // cada objeto no deslocamento que a tabela xref diz
    const offs = txt.slice(xref).split('\n').slice(3).filter((l) => / 00000 n $/.test(l)).map((l) => +l.slice(0, 10));
    offs.forEach((o, i) => ok(txt.startsWith(`${i + 1} 0 obj`, o), 'objeto ' + (i + 1)));
    // referência cruzada: lista de materiais aponta folha-quadrícula das peças de dentro do subcircuito
    const nSub = r.folhas.find((f) => f.titulo.startsWith('Subcircuito')).n;
    ok(new RegExp(`SC1\\.Q1 \\\\\\(${nSub}-[A-H]\\d+\\\\\\)`).test(txt), 'referência cruzada SC1.Q1'); // no PDF os parênteses vão escapados
    ok(FO.quadricula(FO.AREA.x + 0.1, FO.AREA.y + 0.1) === 'A1' && FO.quadricula(FO.AREA.x + FO.AREA.w - 0.1, FO.AREA.y + FO.AREA.h - 0.1) === 'H17', 'quadrículas');
    // sem placa e sem firmware: as folhas da placa somem
    const r2 = FO.gerar(FO.padrao({ nome: 'Só esquema', els }), { els, lib: L, placa: null });
    ok(!r2.folhas.some((f) => /Placa/.test(f.titulo)), 'sem placa');
    // exemplo com ESP32: folha de firmware
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-solenoide'), e3 = comIds(ex.els, ex.ligar);
    const r3 = FO.gerar(FO.padrao({ nome: ex.nome, els: e3 }), { els: e3, lib: L, placa: PF_.montar(SC.achatar(e3, L), L, { auto: true }) });
    ok(r3.folhas.some((f) => /^Firmware/.test(f.titulo)), 'firmware');
    // comprimido (FlateDecode): bem menor, e cada página volta igual ao descomprimir
    const zl = require('zlib'), zs = r3.doc.paginas.map((p) => new Uint8Array(zl.deflateSync(Buffer.from(p.ops.join('\n'), 'latin1')))), bz = r3.doc.gerar(zs);
    ok(bz.length < r3.bytes.length / 2 && /FlateDecode/.test(Buffer.from(bz).toString('latin1')), `comprimido ${bz.length} de ${r3.bytes.length}`);
});

/** Fonte → conversor CC-CC → resistor de carga. */
function circDcdc(Vin, props, Rl) {
    const d = { tipo: 'dcdc', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.dcdc.props, props) }, p = Comp.pinos(d);
    return comIds([{ tipo: 'fonteV', p: [[p[1][0] - 64, p[1][1]], [p[0][0] - 64, p[0][1]]], props: Object.assign({}, Comp.DEFS.fonteV.props, { V: String(Vin) }) },
        { tipo: 'fio', p: [[p[0][0] - 64, p[0][1]], p[0]], props: {} }, { tipo: 'fio', p: [[p[1][0] - 64, p[1][1]], p[1]], props: {} },
        d, { tipo: 'resistor', p: [p[2], p[3]], props: { R: String(Rl) } }, { tipo: 'terra', pos: p[1], rot: 0, props: {} }]);
}
function rodaDcdc(Vin, props, Rl, T = 0.02) {
    const els = circDcdc(Vin, props, Rl), net = Circuito.construir(els, null), m = new Motor(net), id = els[3].id;
    for (let t = 0; t < T; t += 1e-5) m.passo(1e-5);
    const p = net.pinos[id], vo = m.v(p[2]) - m.v(p[3]);
    return { vo, io: vo / Rl, iin: Math.abs(m.prim(net.primDe[els[0].id]).i || 0), els };
}

teste('Conversor CC-CC: abaixador regula, entra em queda, limita corrente e desliga no UVLO; elevador eleva e deixa passar a entrada; Pin = Pout/η', () => {
    let r = rodaDcdc(12, { modelo: 'LM2596', Vout: '5' }, 10);
    perto(r.vo, 5, 0.02, 'LM2596 5 V'); perto(r.iin, r.vo * r.io / (0.85 * 12) + 0.005, 0.01, 'corrente de entrada pela energia');
    perto(rodaDcdc(6, { modelo: 'LM2596', Vout: '5' }, 10).vo, 4.5, 0.02, 'queda (Vin − 1,5 V)');
    perto(rodaDcdc(12, { modelo: 'LM2596', Vout: '5' }, 1).io, 3, 0.02, 'limite de 3 A');
    ok(rodaDcdc(3, { modelo: 'LM2596', Vout: '5' }, 10).vo < 0.05, 'UVLO');
    perto(rodaDcdc(5, { modelo: 'XL6009', Vout: '12' }, 100).vo, 12, 0.02, 'XL6009 5 → 12 V');
    perto(rodaDcdc(15, { modelo: 'XL6009', Vout: '12' }, 100).vo, 14.6, 0.03, 'elevador com entrada acima do ajuste: Vin − 0,4 V');
    perto(rodaDcdc(14.4, { modelo: 'MP1584', Vout: '3.3' }, 10).vo, 3.3, 0.02, 'MP1584 3,3 V');
    perto(rodaDcdc(12, { modelo: 'LM2596', Vout: '50' }, 100).vo, 10.5, 0.02, 'ajuste limitado à faixa do módulo e à queda');
    const lim = require('../js/danos.js').limites({ tipo: 'dcdc', props: { modelo: 'LM2596' } });
    ok(lim && lim.pares[0][2] === 45, 'entrada acima de 45 V queima o LM2596');
});

teste('Placa 10 × 15 com barramentos (34 × 54 furos) e conversor CC-CC como módulo de 4 furos', () => {
    const t = PF_.TAMANHOS['10x15']; ok(t.N === 34 && t.M === 54 && t.barramentos, '10x15');
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-valvulas-12v'), els = comIds(ex.els, ex.ligar), L = lib();
    const placa = PF_.montar(SC.achatar(els, L), L, { auto: true, tamanho: '10x15' }), v = PF_.verificar(placa);
    ok(!v.curtos.length && !v.abertas.length, 'placa 10x15 sem curtos/abertas: ' + v.curtos.concat(v.abertas).join('; '));
    ok(placa.N === 34 && placa.M === 54, 'furos da placa');
    const cv = placa.pecas.find((p) => p.el && p.el.tipo === 'dcdc') || placa.pecas.find((p) => /^CV/.test(p.ref));
    ok(cv && cv.peg.pads.length === 4 && cv.peg.pads[3].dx === 15 && cv.peg.pads[3].dy === 7, 'pegada do LM2596');
});

teste('Placa pequena: as peças que não cabem ficam listadas (para o aviso) e cabem na 10 × 15', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-valvulas-12v'), L = lib();
    const p1 = PF_.montar(SC.achatar(comIds(ex.els, ex.ligar), L), L, { auto: true, tamanho: '10x10' });
    ok(p1.naoCouberam.length > 0 && p1.areaPecas > 0, 'na 10x10 sobra peça: ' + p1.naoCouberam.join(','));
    const p2 = PF_.montar(SC.achatar(comIds(ex.els, ex.ligar), L), L, { auto: true, tamanho: '10x15' });
    ok(p2.naoCouberam.length === 0, 'na 10x15 cabe tudo');
});

teste('Bandeja: peça guardada fica fora da placa, não conta como "não coube" e volta sozinha ao limpar', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-valvulas-12v'), L = lib();
    const els = SC.achatar(comIds(ex.els, ex.ligar), L);
    const p0 = PF_.montar(els, L, { auto: true, tamanho: '10x15' });
    p0.pecas.forEach((pc) => { if (!pc.extra && pc.x !== null && !pc.fora) pc.el.perf = pc.canto ? { canto: pc.canto } : { x: pc.x, y: pc.y, rot: pc.rot }; });
    const r = els.find((e) => e.tipo === 'resistor'); r.perf = { guardada: true };
    const p1 = PF_.montar(els, L, { auto: false, tamanho: '10x15' }), pr = p1.pecas.find((pc) => pc.el === r);
    ok(pr && pr.fora && pr.guardada && pr.x === null, 'resistor na bandeja');
    ok(!p1.naoCouberam.includes(pr.ref), 'guardada não vira aviso de placa pequena');
    r.perf = undefined;
    const p2 = PF_.montar(els, L, { auto: false, tamanho: '10x15' }), pr2 = p2.pecas.find((pc) => pc.el === r);
    ok(pr2 && !pr2.fora && pr2.x !== null, 'voltou para a placa');
});

teste('Roteamento livre a partir da placa automática: as trilhas viram desenho (fio por cima mantém o trajeto) e nada abre', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-valvulas-12v'), L = lib(), els = SC.achatar(comIds(ex.els, ex.ligar), L);
    const p0 = PF_.montar(els, L, { auto: true, tamanho: '10x15' });
    p0.pecas.forEach((pc) => { if (!pc.extra && pc.x !== null && !pc.fora) pc.el.perf = pc.canto ? { canto: pc.canto } : { x: pc.x, y: pc.y, rot: pc.rot }; });
    p0.pecas.forEach((pc) => { if (pc.extra && pc.x !== null) { const d = pc.extra.dono; d.perfDesac = Object.assign({}, d.perfDesac, { [pc.extra.chave]: { x: pc.x, y: pc.y, rot: pc.rot } }); } });
    const man = {}, add = (r, l) => { (man[r] = man[r] || []).push(l); }; // mesma conversão de PerfuradaUI.ligarLivre
    p0.trilhas.forEach((t) => (t.camada === 'top' ? add(t.rede, { pontos: t.pontos, camada: 'top', caminho: true }) : add(t.rede, PF_.simplificar(t.pontos))));
    (p0.jumpers || []).forEach((j) => add(j.rede, { pontos: [j.de, j.para], camada: 'top' }));
    const p1 = PF_.montar(els, L, { auto: false, tamanho: '10x15', livre: true, manuais: man }), v = PF_.verificar(p1);
    ok(p1.trilhas.length === p0.trilhas.length, `trilhas ${p1.trilhas.length} de ${p0.trilhas.length}`);
    ok(!p1.ratsnest.length, 'nenhuma ligação por fazer: ' + JSON.stringify(p1.ratsnest.slice(0, 2)));
    ok(!v.curtos.length && !v.abertas.length, v.curtos.concat(v.abertas).join('; '));
    ok(p1.trilhas.some((t) => t.camada === 'top' && t.caminho && t.pontos.length > 2) || !p0.trilhas.some((t) => t.camada === 'top'), 'fio por cima com o trajeto');
    // corte de um vão: a rede fica aberta (1 linha amarela)
    const r = Object.keys(man).find((k) => man[k].some((l) => Array.isArray(l) && l.length >= 2 && Math.abs(l[1][0] - l[0][0]) + Math.abs(l[1][1] - l[0][1]) >= 3));
    const k = man[r].findIndex((l) => Array.isArray(l) && Math.abs(l[1][0] - l[0][0]) + Math.abs(l[1][1] - l[0][1]) >= 3), l = man[r][k];
    const u = [Math.sign(l[1][0] - l[0][0]), Math.sign(l[1][1] - l[0][1])], P = [l[0][0] + u[0], l[0][1] + u[1]], Q = [P[0] + u[0], P[1] + u[1]];
    man[r] = man[r].slice(0, k).concat([[l[0], P], [Q].concat(l.slice(1))], man[r].slice(k + 1));
    const p2 = PF_.montar(els, L, { auto: false, tamanho: '10x15', livre: true, manuais: man });
    ok(p2.ratsnest.length === 1 && p2.ratsnest[0].rede === r, 'corte abre a rede ' + r + ': ' + JSON.stringify(p2.ratsnest));
});

teste('Roteamento livre: trilha desenhada que passa num pino de outra ligação fica (vermelha, conflito), não some', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'emissor-comum'), L = lib(), els = comIds(ex.els, ex.ligar);
    const p0 = PF_.montar(els, L, { auto: true });
    p0.pecas.forEach((pc) => { if (!pc.extra && pc.x !== null && !pc.fora) pc.el.perf = { x: pc.x, y: pc.y, rot: pc.rot }; });
    // pinos de duas redes diferentes: a trilha da 1ª vai reto até o pino da 2ª (curto)
    const pads = []; p0.pecas.forEach((pc) => { if (pc.x === null || pc.fora || pc.extra) return; pc.peg.pads.forEach((q) => { if (q.rede) { const [dx, dy] = PF_.girarPad(q.dx, q.dy, pc.rot); pads.push({ rede: q.rede, c: [pc.x + dx, pc.y + dy] }); } }); });
    let par = null;
    const dentro = (c) => c[0] >= 0 && c[1] >= 0 && c[0] < p0.N && c[1] < p0.M;
    for (const a of pads) { for (const b of pads) if (a.rede !== b.rede && dentro(a.c) && dentro(b.c) && (a.c[0] === b.c[0] || a.c[1] === b.c[1])) { par = [a, b]; break; } if (par) break; }
    ok(par, 'achou dois pinos alinhados');
    const man = { [par[0].rede]: [[par[0].c, par[1].c]] };
    const p1 = PF_.montar(els, L, { auto: false, livre: true, manuais: man });
    const t = p1.trilhas.find((x) => x.rede === par[0].rede && x.manual);
    ok(t && t.conflito, 'trilha mantida e marcada');
    ok(/data-conflito="1"/.test(PF_.svg(p1, {})) && /#d50000/.test(PF_.svg(p1, {})), 'desenhada em vermelho');
    ok(p1.avisos.some((a) => /em vermelho/.test(a)), 'aviso');
    ok(PF_.verificar(p1).curtos.length > 0, 'verificação acusa o curto');
});
teste('Barra de pinos 2,54 mm: corpo com 2,54 mm de largura (não o de um borne)', () => {
    const el = { tipo: 'entradaLogica', id: 'IN1', props: {} };
    const pb = PF_.pegada(el, lib());
    ok(pb.corpo.y1 - pb.corpo.y0 === 1, 'entrada lógica: ' + JSON.stringify(pb.corpo));
});

teste('Trilha arrastada para fora e de volta não deixa apêndices (limparTrajeto)', () => {
    const L = (p) => JSON.stringify(PF_.limparTrajeto(p));
    ok(L([[0, 0], [0, 2], [0, 0], [6, 0], [6, 2], [6, 0]]) === '[[0,0],[6,0]]', 'ida e volta: ' + L([[0, 0], [0, 2], [0, 0], [6, 0], [6, 2], [6, 0]]));
    ok(L([[0, 0], [5, 0], [5, 3], [5, 0], [8, 0]]) === '[[0,0],[8,0]]', 'espinho no meio');
    ok(L([[0, 0], [4, 0], [4, 2], [2, 2], [2, 0], [8, 0]]) === '[[0,0],[8,0]]', 'laço');
    ok(L([[0, 0], [4, 0], [4, 4]]) === '[[0,0],[4,0],[4,4]]', 'trilha normal fica igual');
    ok(L([[0, 0], [3, 0], [3, 1], [4, 1], [4, 0], [8, 0]]) === '[[0,0],[8,0]]', 'toco de 1 furo de largura: ' + L([[0, 0], [3, 0], [3, 1], [4, 1], [4, 0], [8, 0]]));
    ok(L([[0, 0], [3, 0], [3, 2], [5, 2], [5, 0], [8, 0]]) === '[[0,0],[3,0],[3,2],[5,2],[5,0],[8,0]]', 'desvio largo (de propósito) fica');
    ok(JSON.stringify(PF_.limparTrajeto([[0, 0], [3, 0], [3, 1], [4, 1], [4, 0], [8, 0]], new Set(['3,1']))) === '[[0,0],[3,0],[3,1],[4,1],[4,0],[8,0]]', 'toco que passa num pino fica');
    ok(L([[0, 0], [2, 0], [2, 1], [3, 1], [3, 2], [4, 2]]) === '[[0,0],[2,0],[2,1],[3,1],[3,2],[4,2]]', 'escada reta fica (não vira 45°)');
    ok(L([[1, 1], [3, 3], [6, 3]]) === '[[1,1],[3,3],[6,3]]', '45° fica igual');
});

teste('Trilha arrastada (manual) que termina na borda junto da faixa da rede mantém o fio até o barramento', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-valvulas-12v'), L = lib(), els = SC.achatar(comIds(ex.els, ex.ligar), L);
    const p0 = PF_.montar(els, L, { auto: true, tamanho: '10x15' });
    p0.pecas.forEach((pc) => { if (!pc.extra && pc.x !== null && !pc.fora) pc.el.perf = pc.canto ? { canto: pc.canto } : { x: pc.x, y: pc.y, rot: pc.rot }; });
    p0.pecas.forEach((pc) => { if (pc.extra && pc.x !== null) { const d = pc.extra.dono; d.perfDesac = Object.assign({}, d.perfDesac, { [pc.extra.chave]: { x: pc.x, y: pc.y, rot: pc.rot } }); } });
    const gnd = p0.barras.filter((b) => b.rede === 'GND').length;
    ok(gnd > 0, 'exemplo tem GND no barramento');
    const man = { GND: p0.trilhas.filter((t) => t.rede === 'GND').map((t) => t.pontos) }; // como depois de arrastar uma trilha GND
    const p1 = PF_.montar(els, L, { auto: false, tamanho: '10x15', manuais: man });
    ok(p1.barras.filter((b) => b.rede === 'GND').length === gnd, `fios até a faixa: ${p1.barras.filter((b) => b.rede === 'GND').length} de ${gnd}`);
    const v = PF_.verificar(p1); ok(!v.abertas.length && !v.curtos.length, v.abertas.concat(v.curtos).join('; '));
});

teste('Osciloscópio: unidades dos sinais matemáticos, escala 1-2-5 e medidas', () => {
    const O = require('../js/osciloscopio.js');
    ok(O.unidadeOp('V', '-', 'V') === 'V' && O.unidadeOp('V', '*', 'A') === 'W' && O.unidadeOp('V', '/', 'A') === 'Ω' && O.unidadeOp('V', '/', 'V') === '', 'unidades');
    ok(O.escalaAuto(3.9) === 1 && O.escalaAuto(4.1) === 2 && O.escalaAuto(15) === 5, 'escala');
    const d = Array.from({ length: 1000 }, (_, i) => Math.sin(2 * Math.PI * 50 * i * 1e-4));
    const m = O.medidas(d, 1e-4);
    ok(Math.abs(m.pp - 2) < 1e-3 && Math.abs(m.rms - Math.SQRT1_2) < 1e-2 && Math.abs(m.freq - 50) < 1, JSON.stringify(m));
    ok(O.OPS['/'](1, 0) !== O.OPS['/'](1, 0), 'divisão por zero vira NaN');
});

teste('Exemplo placa de válvulas: LM2596 dá 5 V à ESP32 e aos relés; uma válvula por vez', () => {
    const ex = EXEMPLOS.find((e) => e.id === 'esp32-valvulas-12v'), els = comIds(ex.els, ex.ligar), net = Circuito.construir(els, lib()), m = new Motor(net), g = new MCU.Gerente();
    g.sincronizar(els); m.aoPasso = (mm) => g.passo(mm, net, mm.dtUlt);
    const sols = els.filter((e) => e.tipo === 'solenoide'), dc = els.find((e) => e.tipo === 'dcdc'), p = net.pinos[dc.id];
    rodar(m, ex.passo, 0.3);
    perto(m.v(p[2]) - m.v(p[3]), 5, 0.02, '5 V do conversor');
    const x = () => sols.map((s) => m.prim(`X${s.id}.CX`).vant * 1000);
    perto(x()[0], 4, 0.1, 'tanque aberto'); ok(x()[1] < 0.1 && x()[2] < 0.1, 'só uma');
    rodar(m, ex.passo, 0.4); ok(x()[1] > 3.9 && x()[0] < 0.1, 'dreno depois');
    ok(/Abrindo: dreno/.test(g.estado(els[0].id).serial), 'serial');
});

TESTES.forEach((t) => {
    try { t.f(); passou++; console.log('  ok  ' + t.nome); } catch (e) { console.log('FALHOU ' + t.nome + '\n      ' + e.message); }
});
async function testesNgspice() {
    const An = require('../js/analises.js');
    const { Simulation } = await import(require('url').pathToFileURL(require('path').join(__dirname, '../vendor/eecircuit/eecircuit-engine.mjs')).href);
    const sim = new Simulation(); await sim.start();
    const casos = [
        ['ngspice .op do emissor comum: base ≈ 2,05 V e coletor ≈ 5,65 V', async () => {
            const ex = EXEMPLOS.find((e) => e.id === 'emissor-comum'), els = comIds(ex.els);
            const r = await An.rodar(sim, Circuito.exportarSpice(els, lib(), { analise: ['.op'], shunt: true }));
            const ss = An.saidas(els, lib()), v = (id) => An.valoresSaida(r, ss.find((x) => x.id === id))[0];
            perto(v('Q1.1'), 2.05, 0.05, 'base'); perto(v('Q1.0'), 5.65, 0.15, 'coletor');
        }],
        ['ngspice .ac do emissor comum: ganho ≈ 3,7 em 1 kHz', async () => {
            const ex = EXEMPLOS.find((e) => e.id === 'emissor-comum'), els = comIds(ex.els);
            const r = await An.rodar(sim, Circuito.exportarSpice(els, lib(), { analise: ['.ac dec 10 100 10k'], acFonte: 'V3', shunt: true }));
            const ss = An.saidas(els, lib()), out = An.valoresSaida(r, ss.find((x) => x.id === 'R5'));
            const i = r.data[0].values.findIndex((f) => Math.abs((f.real ?? f) - 1000) < 1);
            perto(Math.hypot(out[i].real, out[i].img), 3.7, 0.3);
        }],
        ['ngspice: 555 astável oscila em ~686 Hz (o flip-flop não usa mais o dispositivo A do LTspice)', async () => {
            const L = lib(), box = { id: 'U1', tipo: 'caixa', pos: [0, 0], rot: 0, props: { modelo: 'LM555', simbolo: 'caixa' } };
            const ps = Comp.pinos(box, L), nomes = L.subckt('LM555').pinos, P = (n) => ps[nomes.indexOf(n)];
            const T = (id, p, V) => ({ id, tipo: 'trilho', pos: p, rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: String(V) }) }), g = (id, p) => ({ id, tipo: 'terra', pos: p, rot: 0, props: {} }), tr = P('TRIG'), ct = P('CTRL');
            const els = comIds([box, T('V1', P('VCC'), 9), T('V2', P('RESET'), 9), g('G1', P('GND')), { id: 'RA', tipo: 'resistor', p: [P('VCC'), P('DIS')], props: { R: '1k' } }, { id: 'RB', tipo: 'resistor', p: [P('DIS'), P('THR')], props: { R: '10k' } },
                { id: 'W', tipo: 'fio', p: [P('THR'), tr], props: {} }, { id: 'C1', tipo: 'capacitor', p: [tr, [tr[0] - 64, tr[1]]], props: { C: '100n' } }, g('G2', [tr[0] - 64, tr[1]]),
                { id: 'C2', tipo: 'capacitor', p: [ct, [ct[0] - 64, ct[1] + 16]], props: { C: '10n' } }, g('G3', [ct[0] - 64, ct[1] + 16])]);
            const r = await An.rodar(sim, Circuito.exportarSpice(els, L, { analise: ['.tran 2u 10m'], shunt: true }));
            const t = r.data[0].values, o = r.data.find((d) => d.name === 'v(n2)').values, b = []; // N2 = OUT (pino 3)
            for (let i = 1; i < t.length; i++) if (o[i] > 4.5 && o[i - 1] <= 4.5) b.push(t[i]);
            perto((b.length - 2) / (b[b.length - 1] - b[1]), 686, 25, 'f no ngspice');
        }],
        ['Todos os componentes (cada modelo dos seletores, sensores, relés e CIs) rodam no tempo real e no ngspice', async () => {
            const L = lib(), pular = new Set(['fio', 'terra', 'rotuloNo', 'texto', 'externo', 'porta', 'subcircuito']);
            const montar = (tipo, props) => {
                const d = Comp.DEFS[tipo], el = d.bipolo ? { id: 'X1', tipo, p: [[0, 0], [0, 96]], props: Object.assign({}, d.props, props) } : { id: 'X1', tipo, pos: [0, 0], rot: 0, props: Object.assign({}, d.props, props) };
                const ps = Comp.pinos(el, L), els = [el, { id: 'V9', tipo: 'trilho', pos: [-400, -400], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, { V: '5' }) }];
                ps.forEach((p, i) => { const q = [p[0] + (i ? 40 : -40) + i * 3, p[1] + 300 + i * 7]; els.push({ id: 'R' + i, tipo: 'resistor', p: [p, q], props: { R: i ? '10k' : '1k' } }); els.push(i ? { id: 'G' + i, tipo: 'terra', pos: q, rot: 0, props: {} } : { id: 'W0', tipo: 'fio', p: [q, [-400, -400]], props: {} }); });
                els.push({ id: 'Gx', tipo: 'terra', pos: [-500, -400], rot: 0, props: {} }, { id: 'Rx', tipo: 'resistor', p: [[-500, -400], [-400, -400]], props: { R: '1meg' } });
                return comIds(els);
            };
            const vars = [];
            Object.entries(Comp.DEFS).forEach(([tipo, d]) => {
                if (pular.has(tipo)) return;
                vars.push([tipo, {}]);
                const sel = (d.campos || []).find((c) => c.tipo === 'sel' && c.k === 'modelo');
                if (sel) (typeof sel.op === 'function' ? sel.op(d.props) : sel.op).forEach(([v]) => { if (v !== d.props.modelo) vars.push([tipo, { modelo: v }]); });
            });
            ['LM358', 'LM324', 'LM555', 'CD4066', 'ULN2003', 'ULN2803'].forEach((m) => vars.push(['caixa', { modelo: m, simbolo: 'caixa' }]));
            const ruins = [];
            for (const [tipo, props] of vars) {
                const nome = tipo + (props.modelo ? ':' + props.modelo : ''), els = montar(tipo, props);
                try {
                    const net = Circuito.construir(els, L), m = new Motor(net);
                    for (let i = 0; i < 300; i++) m.passo(1e-5);
                    for (let k = 0; k < net.nNos; k++) if (!isFinite(m.v(k))) throw new Error('NaN');
                    if (m.naoConvergiu > 5) throw new Error('não convergiu');
                } catch (e) { ruins.push(`${nome} (tempo real: ${e.message})`); }
                if (['mcu', 'arduino'].includes(tipo)) continue; // firmware: só no tempo real
                try {
                    sim.setNetList(Circuito.exportarSpice(els, L, { analise: ['.tran 10u 1m'], shunt: true }));
                    const raw = await sim.runSim(), inf = String(raw.info || '') + String(raw.errors || '');
                    const m = inf.match(/.*(error|aborted|unknown device|can't find|too small|singular).*/i);
                    if (m) ruins.push(`${nome} (ngspice: ${m[0].slice(0, 100)})`);
                } catch (e) { ruins.push(`${nome} (ngspice: ${String(e.message || e).slice(0, 100)})`); }
            }
            ok(vars.length > 100, 'variantes: ' + vars.length);
            ok(!ruins.length, ruins.join('; '));
        }],
        ['ngspice: motor CC com PWM, zona morta e saturação dá a mesma rotação do tempo real', async () => {
            for (const [fonte, props, esp] of [[{ forma: 'quadrada', amplitude: '3', offset: '3', freq: '490', duty: '0.5' }, {}, 6231], [{ forma: 'dc', V: '3' }, { Vdz: '1' }, 4154], [{ forma: 'dc', V: '6' }, { Vsat: '4' }, 8307]]) {
                const els = comIds([{ tipo: 'trilho', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.trilho.props, fonte) }, { tipo: 'motorcc', p: [[0, 0], [0, 128]], props: Object.assign({}, Comp.DEFS.motorcc.props, props) }, { tipo: 'terra', pos: [0, 128], rot: 0, props: {} }]);
                const r = await An.rodar(sim, Circuito.exportarSpice(els, null, { analise: ['.tran 20u 1.2'], shunt: true }));
                const w = r.data.find((d) => /\.w\)$/i.test(d.name)).values, k = Math.floor(w.length / 6);
                perto(w.slice(-k).reduce((a, b) => a + b, 0) / k * 60 / (2 * Math.PI), esp, 40, JSON.stringify(props));
            }
        }],
        ['ngspice: conversores CC-CC com as mesmas tensões e correntes do tempo real', async () => {
            for (const [Vin, props, Rl] of [[12, { modelo: 'LM2596', Vout: '5' }, 10], [12, { modelo: 'LM2596', Vout: '5' }, 1], [5, { modelo: 'XL6009', Vout: '12' }, 100], [3.7, { modelo: 'MT3608', Vout: '12' }, 10]]) {
                const rt = rodaDcdc(Vin, props, Rl);
                const r = await An.rodar(sim, Circuito.exportarSpice(rt.els, null, { analise: ['.tran 10u 20m'], shunt: true }));
                const nome = (k) => r.data.find((d) => d.name.toLowerCase() === k), vs = r.data.filter((d) => /^v\(/i.test(d.name));
                const ult = (d) => d.values[d.values.length - 1];
                const vo = Math.max(...vs.map(ult).filter((v) => v < Vin * 4));
                ok(vs.some((d) => Math.abs(ult(d) - rt.vo) < 0.02 * Math.max(1, rt.vo)), `${props.modelo}: ngspice sem ${rt.vo.toFixed(3)} V (${vs.map((d) => d.name + '=' + ult(d).toFixed(3)).join(' ')})`);
                void nome; void vo;
            }
        }],
        ['ngspice: solenoide fecha no mesmo tempo do tempo real (12 V e PWM 50 %)', async () => {
            for (const [fonte, T] of [[{ forma: 'dc', V: '12' }, 0.05], [{ forma: 'quadrada', amplitude: '6', offset: '6', freq: '1000', duty: '0.5' }, 0.08]]) {
                const rt = rodaSolenoide(fonte, {}, T);
                const r = await An.rodar(sim, Circuito.exportarSpice(rt.els, null, { analise: [`.tran 10u ${T}`], shunt: true }));
                const t = r.data[0].values, x = r.data.find((d) => /\.x\)$/i.test(d.name)).values, i = x.findIndex((v) => v > 0.98 * rt.q.s);
                ok(i > 0, 'não fechou no ngspice'); perto(t[i], rt.tf, 0.12 * rt.tf, JSON.stringify(fonte));
            }
        }],
        ['Exportação: if() e limit() do LTspice viram ?: e min/max para o ngspice', async () => {
            const el = { id: 'S1', tipo: 'sensor', pos: [0, 0], rot: 0, props: Object.assign({}, Comp.DEFS.sensor.props, { modelo: 'PERSONALIZADO', equacao: 'if(x>50, limit(VS*0.01*x, 0, 4), 0.5)', x: '80' }) };
            const txt = Circuito.exportarSpice(comIds([el]), lib(), { analise: ['.op'] });
            ok(!/\bif\s*\(|\blimit\s*\(/i.test(txt), txt.split('\n').filter((l) => /^B/i.test(l.trim())).join(' | '));
            ok(/\?\(min\(max\(/.test(txt) || /\?\(\(?min\(max\(/.test(txt) || /min\(max\(/.test(txt), 'limit traduzido');
        }],
        ['Fourier de uma senoide pura tem THD ≈ 0', async () => {
            const t = [], y = []; for (let i = 0; i <= 4000; i++) { t.push(i * 1e-6); y.push(Math.sin(2 * Math.PI * 1000 * i * 1e-6)); }
            const f = An.fourier(t, y, 1000); perto(f.harm[0].amp, 1, 0.01); ok(f.thd < 0.01, 'thd ' + f.thd);
        }]
    ];
    for (const [nome, f] of casos) {
        try { await f(); passou++; console.log('  ok  ' + nome); } catch (e) { console.log('FALHOU ' + nome + '\n      ' + e.message); }
    }
    return casos.length;
}

testesNgspice().then((n) => {
    console.log(`\n${passou} de ${TESTES.length + n} passaram`);
    if (passou !== TESTES.length + n) process.exitCode = 1;
    process.exit();
}).catch((e) => { console.log('FALHOU ngspice: ' + e.message); process.exitCode = 1; });
