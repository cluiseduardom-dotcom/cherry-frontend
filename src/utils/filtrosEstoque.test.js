import { describe, it, expect } from 'vitest';
import {
  FILTROS_ENTRADA_VAZIOS, MODOS_ENTRADA, paramsDeEntradas, validarPeriodo, categoriasDosProdutos, criarPredicadoExtras, temFiltroExtra, rotuloOrigem,
} from './filtrosEstoque';

describe('paramsDeEntradas', () => {
  it('só envia os filtros preenchidos, no modo "deram entrada"', () => {
    const f = { ...FILTROS_ENTRADA_VAZIOS, modo: 'com', dataDe: '2026-11-01', origem: 'compra', fornecedorId: '3', categoriaId: '9' };
    expect(paramsDeEntradas(f)).toEqual({ data_de: '2026-11-01', origem: 'compra', fornecedor_id: '3' });
  });

  it('"nunca receberam entrada" consulta o histórico inteiro, sem filtros', () => {
    expect(paramsDeEntradas({ ...FILTROS_ENTRADA_VAZIOS, modo: 'sem', dataDe: '2026-11-01', origem: 'compra' })).toEqual({});
  });
});

describe('validarPeriodo', () => {
  it('recusa período invertido e aceita o resto', () => {
    expect(validarPeriodo('2026-12-01', '2026-11-01')).not.toBe('');
    expect(validarPeriodo('2026-11-01', '2026-11-01')).toBe('');
    expect(validarPeriodo('', '2026-11-01')).toBe('');
  });
});

describe('categoriasDosProdutos', () => {
  it('junta as categorias sem repetir e ordena pelo nome', () => {
    const produtos = [
      { categorias: [{ id: 2, nome: 'Brincos' }, { id: 1, nome: 'Anéis' }] },
      { categorias: [{ id: 2, nome: 'Brincos' }] },
      { categorias: null },
    ];
    expect(categoriasDosProdutos(produtos)).toEqual([{ id: '1', nome: 'Anéis' }, { id: '2', nome: 'Brincos' }]);
  });
});

describe('criarPredicadoExtras', () => {
  const produtos = { 1: { categorias: [{ id: 5, nome: 'A' }] }, 2: { categorias: [{ id: 6, nome: 'B' }] }, 3: {} };
  const porId = id => produtos[id];
  const entradas = [{ produto_id: 1 }, { produto_id: 2 }];

  it('modo com: só quem está na lista de entradas', () => {
    const ok = criarPredicadoExtras({ ...FILTROS_ENTRADA_VAZIOS, modo: MODOS_ENTRADA.COM }, entradas, porId);
    expect([1, 2, 3].filter(ok)).toEqual([1, 2]);
  });

  it('modo sem: só quem nunca recebeu entrada', () => {
    const ok = criarPredicadoExtras({ ...FILTROS_ENTRADA_VAZIOS, modo: MODOS_ENTRADA.SEM }, entradas, porId);
    expect([1, 2, 3].filter(ok)).toEqual([3]);
  });

  it('categoria combina com a entrada', () => {
    const ok = criarPredicadoExtras({ ...FILTROS_ENTRADA_VAZIOS, modo: MODOS_ENTRADA.COM, categoriaId: '6' }, entradas, porId);
    expect([1, 2, 3].filter(ok)).toEqual([2]);
  });

  it('sem filtros, todos passam', () => {
    const ok = criarPredicadoExtras(FILTROS_ENTRADA_VAZIOS, null, porId);
    expect([1, 2, 3].filter(ok)).toEqual([1, 2, 3]);
  });
});

describe('temFiltroExtra / rotuloOrigem', () => {
  it('detecta filtro ativo e rotula a origem', () => {
    expect(temFiltroExtra(FILTROS_ENTRADA_VAZIOS)).toBe(false);
    expect(temFiltroExtra({ ...FILTROS_ENTRADA_VAZIOS, categoriaId: '1' })).toBe(true);
    expect(rotuloOrigem('estoque_inicial')).toBe('Estoque inicial');
  });
});
