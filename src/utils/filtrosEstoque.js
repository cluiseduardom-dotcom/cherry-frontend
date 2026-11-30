// Filtros extras da tela Estoque: entrada (período e origem), fornecedor e categoria.
// A regra de "o que deu entrada" é do backend (GET /estoque/entradas); aqui só se cruza o resultado com os produtos da tela.

export const ORIGENS_ENTRADA = [
  { valor: 'compra', rotulo: 'Compra' },
  { valor: 'recebimento', rotulo: 'Recebimento' },
  { valor: 'estoque_inicial', rotulo: 'Estoque inicial' },
  { valor: 'recebimento_sem_compra', rotulo: 'Recebimento sem compra' },
];

export const MODOS_ENTRADA = { TODOS: 'todos', COM: 'com', SEM: 'sem' };

export const FILTROS_ENTRADA_VAZIOS = { modo: MODOS_ENTRADA.TODOS, dataDe: '', dataAte: '', origem: '', fornecedorId: '', categoriaId: '' };

export function rotuloOrigem(valor) {
  return ORIGENS_ENTRADA.find(o => o.valor === valor)?.rotulo ?? valor;
}

/** Período invertido (de > até) gera 400 no backend: barra antes de chamar. Retorna mensagem ou ''. */
export function validarPeriodo(dataDe, dataAte) {
  if (dataDe && dataAte && dataDe > dataAte) return 'A data inicial deve ser anterior ou igual à final.';
  return '';
}

/** Query de GET /estoque/entradas. "Nunca receberam entrada" olha o histórico inteiro: sem nenhum filtro. */
export function paramsDeEntradas(filtros) {
  if (filtros.modo !== MODOS_ENTRADA.COM) return {};
  const params = {};
  if (filtros.dataDe) params.data_de = filtros.dataDe;
  if (filtros.dataAte) params.data_ate = filtros.dataAte;
  if (filtros.origem) params.origem = filtros.origem;
  if (filtros.fornecedorId) params.fornecedor_id = filtros.fornecedorId;
  return params;
}

/** Categorias distintas dos produtos carregados, em ordem alfabética (evita uma chamada extra à API). */
export function categoriasDosProdutos(produtos) {
  const mapa = new Map();
  for (const p of produtos) {
    for (const c of Array.isArray(p.categorias) ? p.categorias : []) {
      const chave = String(c.id ?? c.nome);
      if (!mapa.has(chave)) mapa.set(chave, { id: chave, nome: c.nome });
    }
  }
  return [...mapa.values()].sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

export function temFiltroExtra(filtros) {
  return filtros.modo !== MODOS_ENTRADA.TODOS || Boolean(filtros.categoriaId);
}

/**
 * Cria o predicado "este produto passa nos filtros extras?". `entradas` é a lista do backend (ou null enquanto não
 * carregou/sem modo); em modo 'com' o produto precisa estar nela, em 'sem' não pode estar.
 */
export function criarPredicadoExtras(filtros, entradas, produtoPorId) {
  const ids = entradas ? new Set(entradas.map(e => e.produto_id)) : null;

  return (produtoId) => {
    if (filtros.modo === MODOS_ENTRADA.COM && !(ids && ids.has(produtoId))) return false;
    if (filtros.modo === MODOS_ENTRADA.SEM && ids && ids.has(produtoId)) return false;
    if (filtros.categoriaId) {
      const cats = produtoPorId(produtoId)?.categorias;
      if (!Array.isArray(cats) || !cats.some(c => String(c.id ?? c.nome) === filtros.categoriaId)) return false;
    }
    return true;
  };
}
