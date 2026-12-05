import { describe, it, expect } from 'vitest';
import {
  chaveDaTentativa, calcularRepasse, lerNumero, validarConvite, validarRemessa, textoConvite, linkWhatsapp,
  agruparVinculos, descricaoCondicoes, FORM_CONVITE_VAZIO, textoResumo,
  somarDiasISO, validarFechamento, acoesAcerto, textoPagamentoAcerto, validarDevolucao, acoesDevolucao, agruparItensDevolucao, validarRecebimento, locaisDeOrigem, linhasDoLocal,
} from './consignacao';

describe('repasse (mesma conta do backend)', () => {
  it('referência × (100 − comissão) / 100, arredondado a centavos', () => {
    expect(calcularRepasse(120, 15)).toBe(102);
    expect(calcularRepasse(130, 15)).toBe(110.5);
    expect(calcularRepasse(150, 15)).toBe(127.5);
    expect(calcularRepasse(99.99, 12.5)).toBe(87.49); // 8749,125 centavos → 8749
    expect(calcularRepasse(10, 0)).toBe(10);
  });
});

describe('lerNumero', () => {
  it('aceita o padrão brasileiro e recusa o resto', () => {
    expect(lerNumero('15')).toBe(15);
    expect(lerNumero('12,5')).toBe(12.5);
    expect(lerNumero('1.234,56')).toBe(1234.56);
    expect(lerNumero('120.5')).toBe(120.5);
    expect(lerNumero('')).toBeNaN();
    expect(lerNumero('abc')).toBeNaN();
    expect(lerNumero('1,2,3')).toBeNaN();
  });
});

describe('validarConvite', () => {
  it('padrão: 15%, 7 dias, mensal', () => {
    expect(validarConvite(FORM_CONVITE_VAZIO)).toEqual({ valido: true, dados: { comissao_pct: 15, prazo_devolucao_dias: 7, periodicidade_acerto: 'mensal' } });
  });

  it('recusa comissão fora de 0–99,99 ou com 3 casas, prazo fora de 0–90 e periodicidade desconhecida', () => {
    expect(validarConvite({ ...FORM_CONVITE_VAZIO, comissao: '100' }).valido).toBe(false);
    expect(validarConvite({ ...FORM_CONVITE_VAZIO, comissao: '12,345' }).valido).toBe(false);
    expect(validarConvite({ ...FORM_CONVITE_VAZIO, prazo: '91' }).valido).toBe(false);
    expect(validarConvite({ ...FORM_CONVITE_VAZIO, prazo: '2,5' }).valido).toBe(false);
    expect(validarConvite({ ...FORM_CONVITE_VAZIO, periodicidade: 'anual' }).valido).toBe(false);
  });

  it('observação só vai quando preenchida', () => {
    expect(validarConvite({ ...FORM_CONVITE_VAZIO, observacao: '  Joias no balcão ' }).dados.observacao).toBe('Joias no balcão');
  });
});

describe('validarRemessa', () => {
  const item = { produto_id: 7, nome: 'Brinco', quantidade: 2, saldo: 5, preco: '' };

  it('sem preço digitado não manda preco_referencia (vale o preço atual da peça)', () => {
    expect(validarRemessa({ origem: '3', itens: [item] })).toEqual({ valido: true, dados: { origem_local_id: 3, itens: [{ produto_id: 7, quantidade: 2 }] } });
  });

  it('com preço digitado manda o valor', () => {
    expect(validarRemessa({ origem: '3', itens: [{ ...item, preco: '130,00' }] }).dados.itens[0]).toEqual({ produto_id: 7, quantidade: 2, preco_referencia: 130 });
  });

  it('recusa origem vazia, lista vazia, quantidade acima do saldo e preço inválido', () => {
    expect(validarRemessa({ origem: '', itens: [item] }).valido).toBe(false);
    expect(validarRemessa({ origem: '3', itens: [] }).valido).toBe(false);
    expect(validarRemessa({ origem: '3', itens: [{ ...item, quantidade: 6 }] }).erro).toContain('só há 5');
    expect(validarRemessa({ origem: '3', itens: [{ ...item, quantidade: 0 }] }).valido).toBe(false);
    expect(validarRemessa({ origem: '3', itens: [{ ...item, preco: '0' }] }).valido).toBe(false);
    expect(validarRemessa({ origem: '3', itens: [{ ...item, preco: '10,555' }] }).valido).toBe(false);
  });
});

describe('convite por WhatsApp', () => {
  it('texto traz empresa, comissão, código e validade; o link codifica o texto', () => {
    const texto = textoConvite({ empresa: 'Cherry Semijoias', codigo: 'ABCDE-FGHJK', comissao: 12.5 });
    expect(texto).toContain('Cherry Semijoias');
    expect(texto).toContain('12,5%');
    expect(texto).toContain('ABCDE-FGHJK');
    expect(texto).toContain('7 dias');
    expect(linkWhatsapp('a b&c')).toBe('https://wa.me/?text=a%20b%26c');
  });
});

describe('agrupamento e condições', () => {
  it('separa o que a empresa envia do que ela recebe', () => {
    const r = agruparVinculos([{ id: 1, papel: 'consignante' }, { id: 2, papel: 'consignataria' }, { id: 3, papel: 'consignante' }]);
    expect(r.envio.map(v => v.id)).toEqual([1, 3]);
    expect(r.recebo.map(v => v.id)).toEqual([2]);
  });

  it('descreve as condições em uma linha', () => {
    expect(descricaoCondicoes({ comissao_pct: 15, prazo_devolucao_dias: 7, periodicidade_acerto: 'mensal' }))
      .toBe('Comissão 15% sobre a referência · devolução em 7 dias · acerto mensal');
  });
});

describe('textoResumo', () => {
  it('fala do ponto de vista de quem lê e omite o que é zero', () => {
    expect(textoResumo({ papel: 'consignante', pecas_com_parceiro: 5, pecas_vendidas: 1, pecas_perdidas: 0 }))
      .toBe('5 peças com o parceiro · 1 peça vendida');
    expect(textoResumo({ papel: 'consignataria', pecas_com_parceiro: 1, pecas_vendidas: 0, pecas_perdidas: 2 }))
      .toBe('1 peça em consignação · 2 peças perdidas');
  });
});

describe('acerto', () => {
  it('soma dias sem escorregar de fuso, virando mês e ano', () => {
    expect(somarDiasISO('2026-11-28', 5)).toBe('2026-12-03');
    expect(somarDiasISO('2026-12-30', 5)).toBe('2027-01-04');
    expect(somarDiasISO('2028-02-27', 2)).toBe('2028-02-29');
  });

  it('valida o fechamento: corte até hoje, vencimento não antes do corte', () => {
    const hoje = '2026-12-04';
    expect(validarFechamento({ corte: '2026-12-05', vencimento: '2026-12-10' }, hoje)).toMatchObject({ valido: false });
    expect(validarFechamento({ corte: '2026-12-04', vencimento: '2026-12-03' }, hoje).erro).toContain('antes do corte');
    expect(validarFechamento({ corte: '', vencimento: '2026-12-03' }, hoje)).toMatchObject({ valido: false });
    expect(validarFechamento({ corte: '2026-11-30', vencimento: '2026-12-05', observacao: '  novembro ' }, hoje)).toEqual({
      valido: true, dados: { data_corte: '2026-11-30', data_vencimento: '2026-12-05', observacao: 'novembro' },
    });
    expect(validarFechamento({ corte: '2026-12-04', vencimento: '2026-12-04', observacao: ' ' }, hoje).dados).not.toHaveProperty('observacao');
  });

  it('cada ponta só vê as ações que lhe cabem', () => {
    expect(acoesAcerto({ papel: 'consignataria', status: 'pendente' })).toEqual(['contestar', 'confirmar']);
    expect(acoesAcerto({ papel: 'consignataria', status: 'confirmado' })).toEqual([]);
    expect(acoesAcerto({ papel: 'consignante', status: 'pendente' })).toEqual(['cancelar']);
    expect(acoesAcerto({ papel: 'consignante', status: 'contestado' })).toEqual(['cancelar']);
    expect(acoesAcerto({ papel: 'consignante', status: 'confirmado' })).toEqual(['receber']);
    expect(acoesAcerto({ papel: 'consignante', status: 'recebido' })).toEqual([]);
    expect(acoesAcerto(null)).toEqual([]);
  });

  it('descreve a situação do pagamento para cada ponta', () => {
    expect(textoPagamentoAcerto({ papel: 'consignante', status: 'pendente' })).toBe('');
    expect(textoPagamentoAcerto({ papel: 'consignataria', status: 'confirmado', pagamento_parceiro: { status: 'pendente' } })).toBe('Lançado em Contas a pagar (em aberto)');
    expect(textoPagamentoAcerto({ papel: 'consignante', status: 'confirmado', pagamento_parceiro: { status: 'pago' } })).toBe('Conta do parceiro: paga');
    expect(textoPagamentoAcerto({ papel: 'consignante', status: 'recebido', data_recebimento: '2026-12-04' })).toBe('Recebido em 04/12/2026');
  });
});

describe('devolução', () => {
  const linhas = [
    { produto_id: 1, nome: 'Brinco', saldo: 3, quantidade: '2' },
    { produto_id: 2, nome: 'Colar', saldo: 1, quantidade: '' },
    { produto_id: 3, nome: 'Anel', saldo: 2, quantidade: '0' },
  ];

  it('leva só as linhas com quantidade e respeita o saldo', () => {
    expect(validarDevolucao(linhas)).toEqual({ valido: true, dados: { itens: [{ produto_id: 1, quantidade: 2 }] } });
    expect(validarDevolucao([{ ...linhas[0], quantidade: '4' }]).erro).toContain('só há 3');
    expect(validarDevolucao([{ ...linhas[0], quantidade: '1,5' }]).valido).toBe(false);
    expect(validarDevolucao([linhas[1], linhas[2]]).erro).toContain('quantas peças');
  });

  it('recebimento: agrupa linhas FIFO por peça e valida parcial, zero e acima do devolvido', () => {
    const linhas = agruparItensDevolucao([
      { produto_id: 1, nome: 'Brinco', quantidade: 1, quantidade_recebida: 1 },
      { produto_id: 1, nome: 'Brinco', quantidade: 1, quantidade_recebida: 0 },
      { produto_id: 2, nome: 'Colar', quantidade: 2, quantidade_recebida: null },
    ]);
    expect(linhas).toEqual([
      { produto_id: 1, nome: 'Brinco', quantidade: 2, quantidade_recebida: 1 },
      { produto_id: 2, nome: 'Colar', quantidade: 2, quantidade_recebida: null },
    ]);
    const l = [{ produto_id: 1, nome: 'Brinco', quantidade: 2, recebida: '2' }, { produto_id: 2, nome: 'Colar', quantidade: 2, recebida: '' }];
    expect(validarRecebimento(l, '')).toEqual({ valido: true, parcial: false, dados: {} });
    const p = [{ ...l[0], recebida: '1' }, l[1]];
    expect(validarRecebimento(p, '').erro).toContain('Explique');
    expect(validarRecebimento(p, 'veio danificada')).toEqual({
      valido: true, parcial: true,
      dados: { itens: [{ produto_id: 1, quantidade: 1 }, { produto_id: 2, quantidade: 2 }], motivo: 'veio danificada' },
    });
    expect(validarRecebimento([{ ...l[0], recebida: '0' }, { ...l[1], recebida: '0' }], 'x y z').erro).toContain('Recusar');
    expect(validarRecebimento([{ ...l[0], recebida: '3' }], '').erro).toContain('só 2');
    expect(validarRecebimento([{ ...l[0], recebida: '1,5' }], '').valido).toBe(false);
  });

  it('origem da devolução: Central primeiro, maleta com saldo e linhas com o saldo do local', () => {
    const pecas = [
      { produto_id: 1, nome: 'Brinco', locais: [{ local_id: 9, nome: 'Maleta', tipo: 'maleta', saldo: 1 }, { local_id: 3, nome: 'Central', tipo: 'central', saldo: 2 }] },
      { produto_id: 2, nome: 'Colar', locais: [{ local_id: 3, nome: 'Central', tipo: 'central', saldo: 4 }] },
    ];
    expect(locaisDeOrigem(pecas).map(l => l.local_id)).toEqual([3, 9]);
    expect(linhasDoLocal(pecas, '9')).toEqual([{ produto_id: 1, nome: 'Brinco', saldo: 1, quantidade: '' }]);
    expect(linhasDoLocal(pecas, 3).map(l => l.saldo)).toEqual([2, 4]);
    expect(locaisDeOrigem([])).toEqual([]);
  });

  it('ações: dona recebe ou recusa; quem devolve só cancela; nada depois de resolvida', () => {
    expect(acoesDevolucao({ papel: 'consignante', status: 'pendente' })).toEqual(['recusar', 'receber']);
    expect(acoesDevolucao({ papel: 'consignataria', status: 'pendente' })).toEqual(['cancelar']);
    expect(acoesDevolucao({ papel: 'consignante', status: 'recebida' })).toEqual([]);
  });

  it('resumo mostra as peças voltando', () => {
    expect(textoResumo({ papel: 'consignante', pecas_com_parceiro: 1, pecas_vendidas: 0, pecas_perdidas: 0, pecas_em_devolucao: 2 }))
      .toBe('1 peça com o parceiro · 2 peças voltando');
  });
});

describe('chaveDaTentativa', () => {
  it('reaproveita a chave para o mesmo conteúdo e troca quando o conteúdo muda', () => {
    const ref = { current: null };
    const a = chaveDaTentativa(ref, { itens: [{ produto_id: 1, quantidade: 2 }] });
    expect(chaveDaTentativa(ref, { itens: [{ produto_id: 1, quantidade: 2 }] })).toBe(a);
    const b = chaveDaTentativa(ref, { itens: [{ produto_id: 1, quantidade: 3 }] });
    expect(b).not.toBe(a);
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
  });
});

import { avisosAbaixoDoRepasse, abaixoDoRepasse, margemEstimadaConsignado, sinaisDoVinculo } from './consignacao';

describe('avisosAbaixoDoRepasse', () => {
  const linha = (over = {}) => ({ type: 'avulso', id: 1, name: 'Brinco', price: 120, qty: 1, base: 1, consignado: true, repasse: 102, ...over });

  it('sem desconto: margem = preço − repasse', () => {
    const [a] = avisosAbaixoDoRepasse([linha()], 0);
    expect(a).toMatchObject({ precoEfetivo: 120, repasse: 102, margem: 18 });
    expect(abaixoDoRepasse([a])).toEqual([]);
  });

  it('o desconto geral entra rateado no preço efetivo: 120 com 30 de desconto em 1 peça vira 90 < 102', () => {
    const avisos = avisosAbaixoDoRepasse([linha()], 30);
    expect(avisos[0]).toMatchObject({ precoEfetivo: 90, margem: -12 });
    expect(abaixoDoRepasse(avisos)).toHaveLength(1);
    expect(margemEstimadaConsignado(avisos)).toBe(-12);
  });

  it('rateia o desconto entre linhas: 2 peças de 120 + 1 própria de 60, desconto 30 → fator 0,9167', () => {
    const avisos = avisosAbaixoDoRepasse([
      linha({ qty: 2 }),
      { type: 'avulso', id: 2, name: 'Anel', price: 60, qty: 1, base: 1, consignado: false, repasse: null },
    ], 30);
    // subtotal 300; (300 − 30)/300 = 0,9 → 120 × 0,9 = 108; margem 6 por peça; 2 peças = 12.
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ precoEfetivo: 108, margem: 6 });
    expect(margemEstimadaConsignado(avisos)).toBe(12);
  });

  it('sem repasse (vendedor, que não vê custo) ou sem ser consignada, nada entra', () => {
    expect(avisosAbaixoDoRepasse([linha({ repasse: null }), linha({ consignado: false })], 50)).toEqual([]);
  });

  it('kit não entra', () => {
    expect(avisosAbaixoDoRepasse([{ type: 'kit', components: [] }], 0)).toEqual([]);
  });
});

describe('sinaisDoVinculo', () => {
  it('lista só o que existe', () => {
    expect(sinaisDoVinculo(null)).toEqual([]);
    expect(sinaisDoVinculo({ acertos_pendentes: 0, acertos_a_receber: 0, pecas_paradas: 0 })).toEqual([]);
    expect(sinaisDoVinculo({ acertos_pendentes: 2, acertos_a_receber: 1, pecas_paradas: 1 }).map(s => s.texto)).toEqual([
      '2 acertos esperando', '1 acerto confirmado a receber', '1 peça parada há mais de 30 dias',
    ]);
  });
});
