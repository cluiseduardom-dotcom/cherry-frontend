import { lazy, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Plus, AlertTriangle, Package, MapPin, Tag } from 'lucide-react';
import { listarTodosProdutos } from '../services/produtos';
import { apiFetch } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { ACTIONS, podeExecutarAcao } from '../config/access';
import MovimentacaoEstoqueModal from '../components/MovimentacaoEstoqueModal';
import NovoLocalModal from '../components/NovoLocalModal';
// O modal de etiquetas traz a biblioteca de PDF (pesada): só é baixado quando alguém abre as etiquetas.
const EtiquetasModal = lazy(() => import('../components/etiquetas/EtiquetasModal'));
import { listarLocais, saldosDoLocal } from '../services/locaisEstoque';
import { listarEntradasEstoque } from '../services/estoque';
import { formatarData } from '../utils/formatarData';
import { listarTodosFornecedores } from '../services/fornecedores';
import {
  FILTROS_ENTRADA_VAZIOS, MODOS_ENTRADA, ORIGENS_ENTRADA, categoriasDosProdutos, criarPredicadoExtras, paramsDeEntradas, rotuloOrigem, temFiltroExtra, validarPeriodo,
} from '../utils/filtrosEstoque';
import { rotuloDoLocal, filtrarSaldos, totalDeUnidades, produtoDoCardLocal } from '../utils/locaisEstoque';
import { useToast } from '../context/ToastContext';
import ProductCard from '../components/ProductCard';
import SaldosPorLocal from '../components/SaldosPorLocal';
import { corDoProduto as colorForProduto } from '../theme/themes';
import { doTipo } from '../utils/tipoProduto';
import './Estoque.css';

const FILTROS_VALIDOS = ['todos', 'baixo', 'esgotado'];

// UX-04 (Issue #48): normaliza o valor cru do query param ?filtro= — usado
// tanto para o deeplink da Sidebar quanto para a troca manual dos pills.
// Qualquer valor ausente/desconhecido cai em "todos" (comportamento atual
// equivalente), sem quebrar a tela nem exigir um filtro "inválido" visível.
export function normalizarFiltro(valor) {
  return FILTROS_VALIDOS.includes(valor) ? valor : 'todos';
}

function StockBar({ value, max = 20 }) {
  const pct = Math.min(100, (value / max) * 100);
  const color = value === 0 ? 'var(--color-danger)' : value <= 3 ? 'var(--color-warning)' : 'var(--color-success)';
  return (
    <div className="stock-bar-wrapper">
      <div className="stock-bar-track">
        <div className="stock-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="stock-bar-value" style={{ color }}>{value}</span>
    </div>
  );
}

// `tipo` separa o estoque: 'acabado' (Estoque) ou 'insumo' (Estoque de insumos). As regras de entrada
// e saldo por local são as mesmas; só muda o que a tela lista.
export default function Estoque({ tipo = 'acabado' }) {
  const ehInsumo = tipo === 'insumo';
  const { user } = useAuth();
  const podeMovimentar = podeExecutarAcao(user?.role, ACTIONS.MOVIMENTAR_ESTOQUE);
  // Itens para a janela de etiquetas (null = fechada). Vem do botão "Etiquetas" do card ou de uma entrada recém-salva.
  const [etiquetaItens, setEtiquetaItens] = useState(null);
  const podeCriarLocal = podeExecutarAcao(user?.role, ACTIONS.GERENCIAR_ESTOQUE);

  const [produtos, setProdutos] = useState([]);
  const [alertas, setAlertas] = useState([]);
  // Ids de todos os itens deste tipo (inclusive inativos): filtram alertas e saldos por local.
  const [idsDoTipo, setIdsDoTipo] = useState(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = normalizarFiltro(searchParams.get('filtro'));
  const [modalOpen, setModalOpen] = useState(false);
  const toast = useToast();

  // Estoque por local: '' = visão geral (total do produto, como sempre); com um local escolhido
  // a tela mostra o saldo daquele local (Central, Maleta ou Consignado).
  const [locais, setLocais] = useState([]);
  const [localId, setLocalId] = useState('');
  const [saldosLocal, setSaldosLocal] = useState([]);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [erroLocal, setErroLocal] = useState('');
  const [novoLocalOpen, setNovoLocalOpen] = useState(false);
  const localSelecionado = locais.find(l => String(l.id) === localId) ?? null;

  // Filtros de entrada (período/origem), fornecedor e categoria. A lista de entradas vem do backend (GET /estoque/entradas);
  // `entradas` = null enquanto não carregou ou quando o filtro está em "todos". Se o perfil não puder consultar (403), o bloco de entrada some.
  const [filtros, setFiltros] = useState(FILTROS_ENTRADA_VAZIOS);
  const [entradas, setEntradas] = useState(null);
  const [loadingEntradas, setLoadingEntradas] = useState(false);
  const [erroEntradas, setErroEntradas] = useState('');
  const [entradasIndisponivel, setEntradasIndisponivel] = useState(false);
  const [fornecedores, setFornecedores] = useState([]);
  const erroPeriodo = validarPeriodo(filtros.dataDe, filtros.dataAte);
  const paramsEntradasChave = JSON.stringify(paramsDeEntradas(filtros));
  const categoriasFiltro = categoriasDosProdutos(produtos);

  function alterarFiltro(campo, valor) {
    setFiltros(prev => {
      const next = { ...prev, [campo]: valor };
      // Escolher período, origem ou fornecedor só faz sentido na visão "deram entrada".
      if (['dataDe', 'dataAte', 'origem', 'fornecedorId'].includes(campo) && valor) next.modo = MODOS_ENTRADA.COM;
      return next;
    });
  }

  // UX-04 (Issue #48): a URL é a fonte única de verdade do filtro — tanto o
  // deeplink da Sidebar (/estoque?filtro=baixo) quanto o clique manual nos
  // pills abaixo passam por aqui, então os dois casos sempre convergem para
  // o mesmo estado e o botão voltar/avançar do navegador também funciona.
  function selecionarFiltro(key) {
    if (key === 'todos') {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete('filtro');
        return next;
      });
    } else {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set('filtro', key);
        return next;
      });
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const [produtosData, alertasData] = await Promise.all([
          listarTodosProdutos({ canal: 'loja_fisica' }),
          apiFetch('/produtos/estoque-baixo').then(body => body.data),
        ]);
        if (!cancelled) {
          const doTipoAtual = produtosData.items.filter(p => doTipo(p, tipo));
          const ids = new Set(doTipoAtual.map(p => p.id));
          setIdsDoTipo(ids);
          setProdutos(doTipoAtual.filter(p => p.ativo));
          setAlertas(alertasData.filter(a => ids.has(a.id)));
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [tipo]);

  // A lista de locais é complementar: se falhar, a tela segue funcionando na visão geral.
  function carregarLocais() {
    return listarLocais()
      .then(lista => setLocais(Array.isArray(lista) ? lista : []))
      .catch(() => setLocais([]));
  }

  useEffect(() => { carregarLocais(); }, []);

  // Fornecedores só alimentam o filtro; se falhar, o filtro de fornecedor fica vazio e o resto da tela segue.
  useEffect(() => {
    let cancelled = false;
    listarTodosFornecedores()
      .then(dados => { if (!cancelled) setFornecedores(dados.items); })
      .catch(() => { if (!cancelled) setFornecedores([]); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (filtros.modo === MODOS_ENTRADA.TODOS || erroPeriodo) {
      setEntradas(null);
      setErroEntradas('');
      return undefined;
    }

    let cancelled = false;
    setLoadingEntradas(true);
    setErroEntradas('');

    listarEntradasEstoque(JSON.parse(paramsEntradasChave))
      .then(dados => { if (!cancelled) setEntradas(dados.items); })
      .catch(err => {
        if (cancelled) return;
        setEntradas(null);
        if (err.status === 403) setEntradasIndisponivel(true);
        setErroEntradas(err.status === 403 ? 'Seu perfil não pode consultar entradas de estoque.' : err.message);
      })
      .finally(() => { if (!cancelled) setLoadingEntradas(false); });

    return () => { cancelled = true; };
  }, [filtros.modo, paramsEntradasChave, erroPeriodo]);

  useEffect(() => {
    if (!localId) return undefined;

    let cancelled = false;
    setLoadingLocal(true);
    setErroLocal('');

    saldosDoLocal(localId)
      .then(dados => { if (!cancelled) setSaldosLocal(dados.items); })
      .catch(err => { if (!cancelled) { setSaldosLocal([]); setErroLocal(err.message); } })
      .finally(() => { if (!cancelled) setLoadingLocal(false); });

    return () => { cancelled = true; };
  }, [localId]);

  // Sem a lista de entradas (carregando ou com erro) o filtro de entrada não exclui ninguém: o erro aparece acima da lista.
  const entradasProntas = filtros.modo === MODOS_ENTRADA.TODOS ? null : entradas;
  const passaExtras = criarPredicadoExtras(
    entradasProntas ? filtros : { ...filtros, modo: MODOS_ENTRADA.TODOS },
    entradasProntas,
    id => produtos.find(p => p.id === id),
  );
  const saldosFiltrados = filtrarSaldos(saldosLocal.filter(i => idsDoTipo.has(i.produto_id) && passaExtras(i.produto_id)), search);
  const saldosDoTipo = saldosLocal.filter(i => idsDoTipo.has(i.produto_id));

  function handleLocalCriado(local) {
    setNovoLocalOpen(false);
    carregarLocais();
    toast.success(`Local "${rotuloDoLocal(local)}" criado.`);
  }

  const filtered = produtos.filter(p => {
    const term = search.toLowerCase();
    const matchSearch = p.nome.toLowerCase().includes(term) || (p.sku ?? '').toLowerCase().includes(term);
    const matchFilter =
      filter === 'todos' ? true :
      filter === 'baixo' ? (p.estoque_atual > 0 && p.estoque_atual <= p.estoque_minimo) :
      filter === 'esgotado' ? p.estoque_atual === 0 :
      true;
    return matchSearch && matchFilter && passaExtras(p.id);
  });

  const entradaPorProduto = new Map((entradas ?? []).map(e => [e.produto_id, e]));

  const lowStockCount = alertas.filter(a => a.estoque_atual > 0).length;
  const outCount      = alertas.filter(a => a.estoque_atual === 0).length;
  const totalItems    = produtos.reduce((s, p) => s + p.estoque_atual, 0);

  function handleMovimentacaoSaved(movimentacao, opcoes = {}) {
    const produtoAtualizado = produtos.find(p => p.id === movimentacao.produto_id);
    if (!produtoAtualizado) {
      setModalOpen(false);
      return;
    }

    const atualizado = { ...produtoAtualizado, estoque_atual: movimentacao.estoque_resultante };

    setProdutos(prev => prev.map(p => (p.id === atualizado.id ? atualizado : p)));

    setAlertas(prev => {
      const semEsteProduto = prev.filter(a => a.id !== atualizado.id);
      if (atualizado.estoque_atual <= atualizado.estoque_minimo) {
        return [...semEsteProduto, {
          id: atualizado.id,
          sku: atualizado.sku,
          nome: atualizado.nome,
          estoque_atual: atualizado.estoque_atual,
          estoque_minimo: atualizado.estoque_minimo,
        }];
      }
      return semEsteProduto;
    });

    setModalOpen(false);
    toast.success('Movimentação registrada com sucesso.');

    if (opcoes.imprimirEtiquetas) {
      setEtiquetaItens([{ produto_id: atualizado.id, nome: atualizado.nome, quantidade: opcoes.quantidade }]);
    }
  }

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">{ehInsumo ? 'Estoque de insumos' : 'Estoque'}</h1>
          <p className="page-subtitle">{ehInsumo ? 'Embalagens, etiquetas e materiais de uso interno' : 'Controle de inventário e disponibilidade'}</p>
        </div>
        <div className="estoque-header-actions">
          {podeCriarLocal && (
            <button className="btn btn-secondary" onClick={() => setNovoLocalOpen(true)}>
              <MapPin size={16} />
              Novo local
            </button>
          )}
          {podeMovimentar && (
            <button className="btn btn-primary" onClick={() => setModalOpen(true)}>
              <Plus size={16} />
              {ehInsumo ? 'Entrada de insumo' : 'Entrada de Estoque'}
            </button>
          )}
        </div>
      </div>

      {/* Summary cards */}
      {!localId && <div className="estoque-summary">
        <div className="estoque-summary-card card card-padding">
          <div className="estoque-summary-icon" style={{ background: 'var(--color-primary-ultra)', color: 'var(--color-primary)' }}>
            <Package size={20} />
          </div>
          <div>
            <div className="estoque-summary-value">{totalItems}</div>
            <div className="estoque-summary-label">Itens em estoque</div>
          </div>
        </div>
        <div className="estoque-summary-card card card-padding">
          <div className="estoque-summary-icon" style={{ background: 'var(--color-warning-light)', color: 'var(--color-warning)' }}>
            <AlertTriangle size={20} />
          </div>
          <div>
            <div className="estoque-summary-value">{lowStockCount}</div>
            <div className="estoque-summary-label">Estoque baixo</div>
          </div>
        </div>
        <div className="estoque-summary-card card card-padding">
          <div className="estoque-summary-icon" style={{ background: 'var(--color-danger-light)', color: 'var(--color-danger)' }}>
            <Package size={20} />
          </div>
          <div>
            <div className="estoque-summary-value">{outCount}</div>
            <div className="estoque-summary-label">Esgotados</div>
          </div>
        </div>
        <div className="estoque-summary-card card card-padding">
          <div className="estoque-summary-icon" style={{ background: 'var(--color-success-light)', color: 'var(--color-success)' }}>
            <Package size={20} />
          </div>
          <div>
            <div className="estoque-summary-value">{produtos.length}</div>
            <div className="estoque-summary-label">SKUs ativos</div>
          </div>
        </div>
      </div>}

      {localId && (
        <div className="estoque-summary">
          <div className="estoque-summary-card card card-padding">
            <div className="estoque-summary-icon" style={{ background: 'var(--color-primary-ultra)', color: 'var(--color-primary)' }}>
              <MapPin size={20} />
            </div>
            <div>
              <div className="estoque-summary-value">{totalDeUnidades(saldosDoTipo)}</div>
              <div className="estoque-summary-label">Itens em {rotuloDoLocal(localSelecionado)}</div>
            </div>
          </div>
          <div className="estoque-summary-card card card-padding">
            <div className="estoque-summary-icon" style={{ background: 'var(--color-success-light)', color: 'var(--color-success)' }}>
              <Package size={20} />
            </div>
            <div>
              <div className="estoque-summary-value">{saldosDoTipo.length}</div>
              <div className="estoque-summary-label">SKUs no local</div>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="estoque-filters">
        <div className="input-icon-wrapper" style={{ flex: 1, maxWidth: 360 }}>
          <Search size={16} className="input-icon" />
          <input
            type="text"
            className="input-field"
            placeholder="Buscar produto..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {locais.length > 0 && (
          <select
            className="input-field estoque-local-select"
            value={localId}
            onChange={e => setLocalId(e.target.value)}
            aria-label="Local de estoque"
          >
            <option value="">Todos os locais (total)</option>
            {locais.map(l => <option key={l.id} value={l.id}>{rotuloDoLocal(l)}</option>)}
          </select>
        )}
        {!localId && <div className="estoque-filter-pills">
          {[
            { key: 'todos', label: 'Todos' },
            { key: 'baixo', label: 'Estoque baixo' },
            { key: 'esgotado', label: 'Esgotados' },
          ].map(f => (
            <button
              key={f.key}
              className={`category-pill ${filter === f.key ? 'category-pill--active' : ''}`}
              onClick={() => selecionarFiltro(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>}
      </div>

      {!entradasIndisponivel && (
        <div className="estoque-filters estoque-filters--entrada" aria-label="Filtros de entrada">
          <select className="input-field" value={filtros.modo} onChange={e => alterarFiltro('modo', e.target.value)} aria-label="Entrada de mercadoria">
            <option value={MODOS_ENTRADA.TODOS}>Entrada: todos os itens</option>
            <option value={MODOS_ENTRADA.COM}>Itens que deram entrada</option>
            <option value={MODOS_ENTRADA.SEM}>Nunca receberam entrada</option>
          </select>
          {filtros.modo === MODOS_ENTRADA.COM && (
            <>
              <label className="estoque-filtro-data">De
                <input type="date" className="input-field" value={filtros.dataDe} onChange={e => alterarFiltro('dataDe', e.target.value)} />
              </label>
              <label className="estoque-filtro-data">Até
                <input type="date" className="input-field" value={filtros.dataAte} onChange={e => alterarFiltro('dataAte', e.target.value)} />
              </label>
              <select className="input-field" value={filtros.origem} onChange={e => alterarFiltro('origem', e.target.value)} aria-label="Origem da entrada">
                <option value="">Qualquer origem</option>
                {ORIGENS_ENTRADA.map(o => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select>
              <select className="input-field" value={filtros.fornecedorId} onChange={e => alterarFiltro('fornecedorId', e.target.value)} aria-label="Fornecedor">
                <option value="">Qualquer fornecedor</option>
                {fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
            </>
          )}
          {categoriasFiltro.length > 0 && (
            <select className="input-field" value={filtros.categoriaId} onChange={e => alterarFiltro('categoriaId', e.target.value)} aria-label="Categoria">
              <option value="">Todas as categorias</option>
              {categoriasFiltro.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          )}
          {temFiltroExtra(filtros) && (
            <button type="button" className="btn btn-ghost" onClick={() => setFiltros(FILTROS_ENTRADA_VAZIOS)}>Limpar filtros</button>
          )}
        </div>
      )}
      {erroPeriodo && <p className="text-sm text-danger" role="alert">{erroPeriodo}</p>}
      {erroEntradas && !erroPeriodo && <p className="text-sm text-danger" role="alert">Não foi possível consultar as entradas: {erroEntradas}</p>}
      {loadingEntradas && <p className="text-sm text-secondary">Consultando entradas...</p>}

      {localId && loadingLocal && (
        <div className="empty-state"><p className="text-sm text-secondary">Carregando saldo do local...</p></div>
      )}

      {localId && !loadingLocal && erroLocal && (
        <div className="empty-state">
          <div className="empty-state-title">Não foi possível carregar o saldo do local</div>
          <p className="text-sm text-secondary">{erroLocal}</p>
        </div>
      )}

      {localId && !loadingLocal && !erroLocal && (
        <div>
          <div className="product-grid" role="list">
            {saldosFiltrados.map(i => (
              <ProductCard
                key={i.produto_id}
                product={produtoDoCardLocal(i, produtos.find(p => p.id === i.produto_id), colorForProduto(i.produto_id))}
                ocultarPreco
                estoqueRotulo="Saldo no local"
              />
            ))}
          </div>
          {saldosFiltrados.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-icon"><Package size={24} /></div>
              <div className="empty-state-title">
                {saldosDoTipo.length === 0
                  ? (ehInsumo ? 'Nenhum insumo neste local' : 'Nenhum produto neste local')
                  : (ehInsumo ? 'Nenhum insumo encontrado' : 'Nenhum produto encontrado')}
              </div>
            </div>
          )}
        </div>
      )}

      {!localId && loading && (
        <div className="empty-state">
          <p className="text-sm text-secondary">Carregando estoque...</p>
        </div>
      )}

      {!localId && !loading && error && (
        <div className="empty-state">
          <div className="empty-state-title">Não foi possível carregar o estoque</div>
          <p className="text-sm text-secondary">{error}</p>
        </div>
      )}

      {!localId && !loading && !error && (
        <div>
          <div className="product-grid" role="list">
            {filtered.map(p => {
              const status =
                p.estoque_atual === 0 ? 'esgotado' :
                p.estoque_atual <= p.estoque_minimo ? 'baixo' :
                'ok';
              return (
                <ProductCard
                  key={p.id}
                  product={{
                    id: p.id,
                    name: p.nome,
                    sku: p.sku,
                    price: p.preco_canal?.preco_venda ?? null,
                    stock: p.estoque_atual,
                    color: colorForProduto(p.id),
                    categorias: p.categorias,
                    imageUrl: p.imagem_url || p.foto_url || p.imagem || p.foto || null,
                  }}
                  ocultarEstoque
                >
                  <span className="estoque-total-label">Total em todos os locais</span>
                  <StockBar value={p.estoque_atual} />
                  {entradaPorProduto.get(p.id) && (
                    <span className="estoque-entrada-info">
                      Última entrada {formatarData(entradaPorProduto.get(p.id).ultima_entrada)} · +{entradaPorProduto.get(p.id).quantidade_entrada} ({entradaPorProduto.get(p.id).origens.map(rotuloOrigem).join(', ')})
                    </span>
                  )}
                  <SaldosPorLocal produtoId={p.id} />
                  {status === 'esgotado' && <span className="badge badge-danger">Esgotado</span>}
                  {status === 'baixo'    && <span className="badge badge-warning"><AlertTriangle size={10} />Baixo</span>}
                  {status === 'ok'       && <span className="badge badge-success">Normal</span>}
                  {podeMovimentar && !ehInsumo && (
                    <button
                      type="button"
                      className="btn btn-ghost estoque-etiqueta-btn"
                      onClick={() => setEtiquetaItens([{ produto_id: p.id, nome: p.nome, quantidade: 1 }])}
                    >
                      <Tag size={14} /> Etiquetas
                    </button>
                  )}
                </ProductCard>
              );
            })}
          </div>
          {filtered.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-icon"><Package size={24} /></div>
              <div className="empty-state-title">{ehInsumo ? 'Nenhum insumo encontrado' : 'Nenhum produto encontrado'}</div>
            </div>
          )}
        </div>
      )}

      {podeCriarLocal && (
        <NovoLocalModal
          open={novoLocalOpen}
          locais={locais}
          onClose={() => setNovoLocalOpen(false)}
          onSaved={handleLocalCriado}
        />
      )}

      {podeMovimentar && etiquetaItens && (
        <Suspense fallback={null}><EtiquetasModal itens={etiquetaItens} onClose={() => setEtiquetaItens(null)} /></Suspense>
      )}

      {podeMovimentar && (
        <MovimentacaoEstoqueModal
          open={modalOpen}
          produtos={produtos}
          user={user}
          onClose={() => setModalOpen(false)}
          onSaved={handleMovimentacaoSaved}
        />
      )}
    </div>
  );
}
