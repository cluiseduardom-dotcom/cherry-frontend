import { describe, it, expect } from 'vitest';
import { aplicarListagem, temFiltroAtivo, FILTROS_PRODUTOS_VAZIOS } from './listagemProdutos';

const f = (extra = {}) => ({ ...FILTROS_PRODUTOS_VAZIOS, ...extra });
const ids = lista => lista.map(p => p.id);

const produtos = [
  { id: 1, nome: 'Brinco Zeta', sku: 'BRC-001', preco_canal: { preco_venda: 50 }, estoque_atual: 3, imagem_url: 'x.jpg', categorias: [{ id: 10, nome: 'Brinco' }] },
  { id: 2, nome: 'anel Alfa', sku: 'ANE-001', preco_canal: { preco_venda: 20 }, estoque_atual: 0, categorias: [{ id: 11, nome: 'Anel' }] },
  { id: 3, nome: 'Colar Beta', sku: null, preco_canal: null, estoque_atual: 9, imagem_url: 'y.jpg', categorias: [] },
  { id: 4, nome: 'Anel Gama', sku: 'ANE-002', preco_canal: { preco_venda: '35.5' }, estoque_atual: 1, categorias: [{ id: 11, nome: 'Anel' }] },
];

describe('aplicarListagem', () => {
  it('padrão mantém a ordem original e não altera o array de entrada', () => {
    const copia = [...produtos];
    expect(ids(aplicarListagem(produtos, f()))).toEqual([1, 2, 3, 4]);
    expect(produtos).toEqual(copia);
  });

  it('busca por nome ou SKU, sem diferenciar maiúsculas', () => {
    expect(ids(aplicarListagem(produtos, f({ busca: 'ANEL' })))).toEqual([2, 4]);
    expect(ids(aplicarListagem(produtos, f({ busca: 'brc-0' })))).toEqual([1]);
    expect(ids(aplicarListagem(produtos, f({ busca: '  ' })))).toEqual([1, 2, 3, 4]);
  });

  it('nome A-Z: anel Alfa, Anel Gama, Brinco Zeta, Colar Beta', () => {
    expect(ids(aplicarListagem(produtos, f({ ordem: 'nome_az' })))).toEqual([2, 4, 1, 3]);
    expect(ids(aplicarListagem(produtos, f({ ordem: 'nome_za' })))).toEqual([3, 1, 4, 2]);
  });

  it('preço: sem preço vai para o fim nos dois sentidos; texto numérico conta', () => {
    expect(ids(aplicarListagem(produtos, f({ ordem: 'preco_menor' })))).toEqual([2, 4, 1, 3]);
    expect(ids(aplicarListagem(produtos, f({ ordem: 'preco_maior' })))).toEqual([1, 4, 2, 3]);
  });

  it('estoque e mais recentes', () => {
    expect(ids(aplicarListagem(produtos, f({ ordem: 'estoque_menor' })))).toEqual([2, 4, 1, 3]);
    expect(ids(aplicarListagem(produtos, f({ ordem: 'estoque_maior' })))).toEqual([3, 1, 4, 2]);
    expect(ids(aplicarListagem(produtos, f({ ordem: 'recentes' })))).toEqual([4, 3, 2, 1]);
  });

  it('SKU: sem SKU por último', () => {
    expect(ids(aplicarListagem(produtos, f({ ordem: 'sku' })))).toEqual([2, 4, 1, 3]);
  });

  it('filtra por categoria e por situação', () => {
    expect(ids(aplicarListagem(produtos, f({ categoriaId: '11' })))).toEqual([2, 4]);
    expect(ids(aplicarListagem(produtos, f({ situacao: 'sem_sku' })))).toEqual([3]);
    expect(ids(aplicarListagem(produtos, f({ situacao: 'sem_preco' })))).toEqual([3]);
    expect(ids(aplicarListagem(produtos, f({ situacao: 'sem_foto' })))).toEqual([2, 4]);
    expect(ids(aplicarListagem(produtos, f({ situacao: 'esgotado' })))).toEqual([2]);
  });

  it('combina busca, categoria e ordem', () => {
    expect(ids(aplicarListagem(produtos, f({ busca: 'anel', categoriaId: '11', ordem: 'preco_maior' })))).toEqual([4, 2]);
  });
});

describe('temFiltroAtivo', () => {
  it('só é falso no estado inicial', () => {
    expect(temFiltroAtivo(FILTROS_PRODUTOS_VAZIOS)).toBe(false);
    expect(temFiltroAtivo(f({ ordem: 'nome_az' }))).toBe(true);
    expect(temFiltroAtivo(f({ busca: 'a' }))).toBe(true);
  });
});
