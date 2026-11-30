import { describe, it, expect } from 'vitest';
import { campoPrazoPayload, textoPrazoCompra, validarPrazo } from './prazoCompra';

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
