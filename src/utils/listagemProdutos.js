// Busca, filtros e ordenação da lista de Produtos/Insumos (tudo no navegador, sobre os itens já carregados).
import { categoriasDosProdutos } from './filtrosEstoque';

export { categoriasDosProdutos };

export const ORDENACOES = [
  { valor: 'padrao', rotulo: 'Ordem padrão' },
  { valor: 'nome_az', rotulo: 'Nome (A-Z)' },
  { valor: 'nome_za', rotulo: 'Nome (Z-A)' },
  { valor: 'sku', rotulo: 'SKU' },
  { valor: 'preco_menor', rotulo: 'Menor preço' },
  { valor: 'preco_maior', rotulo: 'Maior preço' },
  { valor: 'estoque_menor', rotulo: 'Menor estoque' },
  { valor: 'estoque_maior', rotulo: 'Maior estoque' },
  { valor: 'recentes', rotulo: 'Mais recentes' },
];

// "Situação" aponta o que falta resolver no cadastro. 'sem_preco' só vale para produto (insumo não tem preço de venda).
export const SITUACOES = [
  { valor: '', rotulo: 'Todas as situações' },
  { valor: 'sem_sku', rotulo: 'Sem categoria (sem SKU)' },
  { valor: 'sem_preco', rotulo: 'Sem preço de venda' },
  { valor: 'sem_foto', rotulo: 'Sem foto' },
  { valor: 'esgotado', rotulo: 'Esgotados' },
];

export const FILTROS_PRODUTOS_VAZIOS = { busca: '', categoriaId: '', situacao: '', ordem: 'padrao' };

const preco = p => (p.preco_canal?.preco_venda == null ? null : Number(p.preco_canal.preco_venda));
const temFoto = p => Boolean(p.imagem_url || p.foto_url || p.imagem || p.foto);

function passaSituacao(p, situacao) {
  switch (situacao) {
    case 'sem_sku': return p.sku == null;
    case 'sem_preco': return preco(p) === null || preco(p) <= 0;
    case 'sem_foto': return !temFoto(p);
    case 'esgotado': return Number(p.estoque_atual) === 0;
    default: return true;
  }
}

function passaCategoria(p, categoriaId) {
  if (!categoriaId) return true;
  return Array.isArray(p.categorias) && p.categorias.some(c => String(c.id ?? c.nome) === categoriaId);
}

function passaBusca(p, busca) {
  const termo = busca.trim().toLowerCase();
  if (!termo) return true;
  return String(p.nome ?? '').toLowerCase().includes(termo) || (p.sku ?? '').toLowerCase().includes(termo);
}

const comNulosPorUltimo = (a, b, cmp) => {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return cmp(a, b);
};

const porTexto = (a, b) => String(a).localeCompare(String(b), 'pt-BR', { sensitivity: 'base', numeric: true });

const COMPARADORES = {
  nome_az: (a, b) => porTexto(a.nome ?? '', b.nome ?? ''),
  nome_za: (a, b) => porTexto(b.nome ?? '', a.nome ?? ''),
  sku: (a, b) => comNulosPorUltimo(a.sku ?? null, b.sku ?? null, porTexto),
  preco_menor: (a, b) => comNulosPorUltimo(preco(a), preco(b), (x, y) => x - y),
  preco_maior: (a, b) => comNulosPorUltimo(preco(a), preco(b), (x, y) => y - x),
  estoque_menor: (a, b) => Number(a.estoque_atual ?? 0) - Number(b.estoque_atual ?? 0),
  estoque_maior: (a, b) => Number(b.estoque_atual ?? 0) - Number(a.estoque_atual ?? 0),
  recentes: (a, b) => Number(b.id) - Number(a.id),
};

/** Aplica busca, categoria, situação e ordenação. Não altera o array recebido; 'padrao' mantém a ordem original. */
export function aplicarListagem(produtos, filtros) {
  const lista = produtos.filter(p => passaBusca(p, filtros.busca) && passaCategoria(p, filtros.categoriaId) && passaSituacao(p, filtros.situacao));
  const comparar = COMPARADORES[filtros.ordem];
  return comparar ? [...lista].sort(comparar) : lista;
}

export function temFiltroAtivo(filtros) {
  return Boolean(filtros.busca.trim() || filtros.categoriaId || filtros.situacao || filtros.ordem !== 'padrao');
}
