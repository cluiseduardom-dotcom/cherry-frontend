import { describe, it, expect } from 'vitest';
import { camposParcelamentoPayload, campoPrazoPayload, previaParcelas, rotuloParcela, rotuloStatusConta, textoPrazoCompra, validarParcelamento, validarPrazo } from './prazoCompra';

describe('validarPrazo', () => {
  it('aceita dias e meses dentro do teto', () => {
    expect(validarPrazo('dias', '30')).toBe('');
    expect(validarPrazo('dias', 365)).toBe('');
    expect(validarPrazo('meses', '3')).toBe('');
    expect(validarPrazo('meses', 12)).toBe('');
  });

  it('rejeita vazio, zero, negativo e fracionado', () => {
    for (const v of ['', '0', '-1', '1.5', 'abc']) {
      expect(validarPrazo('dias', v)).toBe('Informe o prazo em dias.');
      expect(validarPrazo('meses', v)).toBe('Informe o prazo em meses.');
    }
  });

  it('rejeita acima do teto de cada unidade', () => {
    expect(validarPrazo('dias', 366)).toBe('O prazo máximo é de 365 dias.');
    expect(validarPrazo('meses', 13)).toBe('O prazo máximo é de 12 meses.');
  });
});

describe('campoPrazoPayload', () => {
  it('envia só o campo da unidade escolhida', () => {
    expect(campoPrazoPayload('dias', '30')).toEqual({ dias_prazo: 30 });
    expect(campoPrazoPayload('meses', '2')).toEqual({ meses_prazo: 2 });
  });
});

describe('textoPrazoCompra', () => {
  it('descreve meses e dias, com singular e plural', () => {
    expect(textoPrazoCompra({ meses_prazo: 1 })).toBe('1 mês');
    expect(textoPrazoCompra({ meses_prazo: 3 })).toBe('3 meses');
    expect(textoPrazoCompra({ dias_prazo: 1 })).toBe('1 dia');
    expect(textoPrazoCompra({ dias_prazo: 30 })).toBe('30 dias');
  });

  it('devolve vazio quando a compra não tem prazo', () => {
    expect(textoPrazoCompra({ dias_prazo: null, meses_prazo: null })).toBe('');
    expect(textoPrazoCompra(undefined)).toBe('');
  });
});

describe('parcelamento (prévia, a regra de verdade é do backend)', () => {
  const base = { total: 647.15, dataCompra: '2026-11-27', unidade: 'dias', prazo: '30', parcelas: '2', entrada: '' };

  it('2 parcelas a cada 30 dias vencem em 30 e 60 dias; a última absorve os centavos e a soma fecha', () => {
    const linhas = previaParcelas(base);

    expect(linhas).toEqual([
      { rotulo: 'Parcela 1/2', vencimento: '2026-12-27', valor: 323.57 },
      { rotulo: 'Parcela 2/2', vencimento: '2027-01-26', valor: 323.58 },
    ]);
    expect(Math.round(linhas.reduce((s, l) => s + l.valor * 100, 0))).toBe(64715);
  });

  it('entrada vence na data da compra e o saldo é dividido', () => {
    expect(previaParcelas({ ...base, entrada: '200' })).toEqual([
      { rotulo: 'Entrada', vencimento: '2026-11-27', valor: 200 },
      { rotulo: 'Parcela 1/2', vencimento: '2026-12-27', valor: 223.57 },
      { rotulo: 'Parcela 2/2', vencimento: '2027-01-26', valor: 223.58 },
    ]);
  });

  it('prazo em meses é por calendário a partir da data da compra', () => {
    const linhas = previaParcelas({ ...base, dataCompra: '2026-11-30', unidade: 'meses', prazo: '1', parcelas: '3' });

    expect(linhas.map((l) => l.vencimento)).toEqual(['2026-12-30', '2027-01-30', '2027-02-28']);
  });

  it('1 parcela sem entrada é só "Pagamento"', () => {
    expect(previaParcelas({ ...base, parcelas: '1' })).toEqual([{ rotulo: 'Pagamento', vencimento: '2026-12-27', valor: 647.15 }]);
  });

  it('sem prévia quando falta dado ou algo é inválido', () => {
    expect(previaParcelas({ ...base, prazo: '' })).toEqual([]);
    expect(previaParcelas({ ...base, total: 0 })).toEqual([]);
    expect(previaParcelas({ ...base, entrada: '700' })).toEqual([]);
  });
});

describe('validarParcelamento', () => {
  it('aceita o padrão e valores dentro dos limites', () => {
    expect(validarParcelamento({ parcelas: '', entrada: '', total: 100 })).toBe('');
    expect(validarParcelamento({ parcelas: '12', entrada: '10.50', total: 100 })).toBe('');
  });

  it('recusa parcelas fora de 1..12, entrada inválida e saldo pequeno demais', () => {
    expect(validarParcelamento({ parcelas: '0', entrada: '', total: 100 })).toBe('O número de parcelas deve ser de 1 a 12.');
    expect(validarParcelamento({ parcelas: '13', entrada: '', total: 100 })).toBe('O número de parcelas deve ser de 1 a 12.');
    expect(validarParcelamento({ parcelas: '2.5', entrada: '', total: 100 })).toBe('O número de parcelas deve ser de 1 a 12.');
    expect(validarParcelamento({ parcelas: '1', entrada: '0', total: 100 })).toBe('A entrada deve ser maior que zero.');
    expect(validarParcelamento({ parcelas: '1', entrada: '10.005', total: 100 })).toBe('A entrada deve ter no máximo 2 casas decimais.');
    expect(validarParcelamento({ parcelas: '1', entrada: '100', total: 100 })).toBe('A entrada deve ser menor que o total da compra.');
    expect(validarParcelamento({ parcelas: '3', entrada: '', total: 0.02 })).toBe('O saldo da compra é pequeno demais para 3 parcelas.');
  });
});

describe('camposParcelamentoPayload', () => {
  it('só envia o que foge do padrão', () => {
    expect(camposParcelamentoPayload({ parcelas: '1', entrada: '' })).toEqual({});
    expect(camposParcelamentoPayload({ parcelas: '', entrada: '0' })).toEqual({});
    expect(camposParcelamentoPayload({ parcelas: '2', entrada: '200' })).toEqual({ parcelas: 2, entrada: 200 });
    expect(camposParcelamentoPayload({ parcelas: '1', entrada: '50' })).toEqual({ entrada: 50 });
  });
});

describe('rotuloParcela / rotuloStatusConta', () => {
  it('descreve entrada, parcelas e pagamento único', () => {
    expect(rotuloParcela({ parcela_numero: 0, parcela_total: 2 })).toBe('Entrada');
    expect(rotuloParcela({ parcela_numero: 2, parcela_total: 2 })).toBe('Parcela 2/2');
    expect(rotuloParcela({ parcela_numero: 1, parcela_total: 1 })).toBe('Pagamento');
    // com entrada, até a única parcela é "Parcela 1/1"
    const comEntrada = [{ parcela_numero: 0, parcela_total: 1 }, { parcela_numero: 1, parcela_total: 1 }];
    expect(rotuloParcela(comEntrada[1], comEntrada)).toBe('Parcela 1/1');
  });

  it('traduz o status e tolera valor desconhecido', () => {
    expect(rotuloStatusConta('pendente')).toBe('Pendente');
    expect(rotuloStatusConta('pago')).toBe('Paga');
    expect(rotuloStatusConta('cancelado')).toBe('Cancelada');
    expect(rotuloStatusConta(undefined)).toBe('—');
  });
});
