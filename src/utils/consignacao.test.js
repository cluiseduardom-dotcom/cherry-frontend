import { describe, it, expect } from 'vitest';
import {
  calcularRepasse, lerNumero, validarConvite, validarRemessa, textoConvite, linkWhatsapp,
  agruparVinculos, descricaoCondicoes, FORM_CONVITE_VAZIO, textoResumo,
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
