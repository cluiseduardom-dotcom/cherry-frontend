import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Tag, DollarSign, Edit, Trash2, Layers, Boxes, FlaskConical } from 'lucide-react';
import { listarTodosProdutos, excluirProduto } from '../services/produtos';
import { listarVinculos } from '../services/consignacao';
import { useAuth } from '../context/AuthContext';
import { ACTIONS, podeExecutarAcao, temFuncionalidade } from '../config/access';
import ProductModal from '../components/ProductModal';
import FichaVendaModal from '../components/FichaVendaModal';
import FichaTecnicaModal from '../components/FichaTecnicaModal';
import CategorizarProdutoModal from '../components/CategorizarProdutoModal';
import AssistenteCadastroProduto from '../components/AssistenteCadastroProduto';
import ConfirmDialog from '../components/ConfirmDialog';
import { useConfirmAction } from '../hooks/useConfirmAction';
import { useToast } from '../context/ToastContext';
import { formatarMoeda } from '../utils/mascaras';
import ProductCard from '../components/ProductCard';
import { doTipo } from '../utils/tipoProduto';
import { aplicarListagem, categoriasDosProdutos, FILTROS_PRODUTOS_VAZIOS, ORDENACOES, SITUACOES, temFiltroAtivo } from '../utils/listagemProdutos';
import './Produtos.css';

export function temSku(produto) {
  return produto?.sku != null;
}

// `tipo` separa o catálogo: 'acabado' (Produtos) ou 'insumo' (Insumos). Insumo não é vendido nem
// precificado e não passa pela categorização de produto.
export default function Produtos({ tipo = 'acabado' }) {
  const ehInsumo = tipo === 'insumo';
  const rotuloItem = ehInsumo ? 'insumo' : 'produto';
  const { user } = useAuth();
  const navigate = useNavigate();
  const podeGerenciar = podeExecutarAcao(user?.role, ACTIONS.GERENCIAR_ESTOQUE);
  const podeGerenciarPrecos = podeExecutarAcao(user?.role, ACTIONS.GERENCIAR_PRECOS);
  const podeCategorizar = podeExecutarAcao(user?.role, ACTIONS.CATEGORIZAR_PRODUTO);

  const [produtos, setProdutos] = useState([]);
  // vinculo_id → nome da empresa parceira, para o selo das peças consignadas. Só admin com o módulo consegue ler; sem isso, selo simples.
  const [parceiros, setParceiros] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtros, setFiltros] = useState(FILTROS_PRODUTOS_VAZIOS);
  const alterarFiltro = (campo, valor) => setFiltros(prev => ({ ...prev, [campo]: valor }));
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create');
  const [editingProduto, setEditingProduto] = useState(null);
  const [fichaProduto, setFichaProduto] = useState(null);
  const [receitaProduto, setReceitaProduto] = useState(null);
  const temReceita = temFuncionalidade(user, 'pcp');
  const [versao, setVersao] = useState(0); // muda para recarregar a lista (ex.: o custo do produto veio da ficha)
  const recarregar = () => setVersao(v => v + 1);
  const [categorizarModalOpen, setCategorizarModalOpen] = useState(false);
  const [categorizandoProduto, setCategorizandoProduto] = useState(null);
  // Produto recém-criado: abre o assistente com os passos que faltam (fotos, categoria, preço, estoque inicial).
  const [assistenteProduto, setAssistenteProduto] = useState(null);

  const { acaoPendente, pedirConfirmacao, confirmar, cancelar } = useConfirmAction();
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await listarTodosProdutos({ canal: 'loja_fisica' });
        if (!cancelled) setProdutos(data.items.filter(p => p.ativo && doTipo(p, tipo)));
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [tipo, versao]);

  const temConsignado = produtos.some(p => p.origem === 'consignado');
  useEffect(() => {
    if (!temConsignado) return undefined;
    let cancelled = false;
    listarVinculos({ pageSize: 100 })
      .then(r => { if (!cancelled) setParceiros(Object.fromEntries(r.items.map(v => [v.id, v.empresa_parceira?.nome]))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [temConsignado]);

  const filtered = aplicarListagem(produtos, filtros);
  const categoriasFiltro = categoriasDosProdutos(produtos);
  // Insumo não tem preço de venda: a situação "sem preço" não se aplica.
  const situacoes = SITUACOES.filter(sit => !(ehInsumo && sit.valor === 'sem_preco'));
  const filtrando = temFiltroAtivo(filtros);

  function handleDelete(id) {
    pedirConfirmacao({
      title: `Excluir ${rotuloItem}`,
      message: `Excluir este ${rotuloItem}?`,
      confirmLabel: 'Excluir',
      tone: 'danger',
      execute: () => executarDelete(id),
    });
  }

  async function executarDelete(id) {
    try {
      await excluirProduto(id);
      setProdutos(prev => prev.filter(p => p.id !== id));
    } catch (err) {
      toast.error(err.message);
    }
  }

  function openCreateModal() {
    setModalMode('create');
    setEditingProduto(null);
    setModalOpen(true);
  }

  function openEditModal(produto) {
    setModalMode('edit');
    setEditingProduto(produto);
    setModalOpen(true);
  }

  function handleSaved(produtoSalvo) {
    setProdutos(prev => {
      if (modalMode === 'create') return [produtoSalvo, ...prev];
      // Mescla: a resposta da edição não traz categorias nem foto, que precisam continuar no card.
      return prev.map(p => (p.id === produtoSalvo.id ? { ...p, ...produtoSalvo } : p));
    });
    setModalOpen(false);
    if (modalMode === 'create' && !ehInsumo) setAssistenteProduto({ tipo, ...produtoSalvo });
    toast.success(modalMode === 'create'
      ? (ehInsumo ? 'Insumo criado com sucesso.' : 'Produto criado com sucesso.')
      : (ehInsumo ? 'Insumo atualizado com sucesso.' : 'Produto atualizado com sucesso.'));
  }

  function handleFotosAlteradas(produtoId, imagens) {
    setProdutos(prev => prev.map(p => (p.id === produtoId ? { ...p, imagem_url: imagens[0]?.url ?? null } : p)));
  }

  function openCategorizarModal(produto) {
    setCategorizandoProduto(produto);
    setCategorizarModalOpen(true);
  }

  function handleProdutoAtualizadoPeloAssistente(produtoSalvo) {
    setProdutos(prev => prev.map(p => (p.id === produtoSalvo.id ? { ...p, ...produtoSalvo } : p)));
  }

  function handleCategorizado(produtoSalvo) {
    // Mescla para não perder campos (ex.: tipo) que a resposta da categorização não traga.
    setProdutos(prev => prev.map(p => (p.id === produtoSalvo.id ? { ...p, ...produtoSalvo } : p)));
    setCategorizarModalOpen(false);
    toast.success('Categorias atualizadas com sucesso.');
  }

  return (
    <div className="page-content">
      {/* Topo fixo: título, "Novo", busca e filtros ficam parados; só a lista rola. */}
      <div className="produtos-topo">
      <div className="page-header">
        <div>
          <h1 className="page-title">{ehInsumo ? 'Insumos' : 'Produtos'}</h1>
          <p className="page-subtitle">{filtrando ? `${filtered.length} de ${produtos.length}` : produtos.length} {ehInsumo ? 'insumos cadastrados' : 'produtos cadastrados'}</p>
        </div>
        {podeGerenciar && (
          <button className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} />
            {ehInsumo ? 'Novo Insumo' : 'Novo Produto'}
          </button>
        )}
      </div>

      <div className="produtos-toolbar">
        <div className="input-icon-wrapper produtos-search">
          <Search size={16} className="input-icon" />
          <input
            type="text"
            className="input-field"
            placeholder={ehInsumo ? 'Buscar insumo ou SKU...' : 'Buscar produto ou SKU...'}
            value={filtros.busca}
            onChange={e => alterarFiltro('busca', e.target.value)}
          />
        </div>
        <select className="input-field produtos-filtro" value={filtros.ordem} onChange={e => alterarFiltro('ordem', e.target.value)} aria-label="Ordenar por">
          {ORDENACOES.map(o => <option key={o.valor} value={o.valor}>{o.valor === 'padrao' ? 'Ordenar: padrão' : o.rotulo}</option>)}
        </select>
        {categoriasFiltro.length > 0 && (
          <select className="input-field produtos-filtro" value={filtros.categoriaId} onChange={e => alterarFiltro('categoriaId', e.target.value)} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {categoriasFiltro.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        )}
        <select className="input-field produtos-filtro" value={filtros.situacao} onChange={e => alterarFiltro('situacao', e.target.value)} aria-label="Situação">
          {situacoes.map(sit => <option key={sit.valor} value={sit.valor}>{sit.rotulo}</option>)}
        </select>
        {filtrando && (
          <button type="button" className="btn btn-ghost" onClick={() => setFiltros(FILTROS_PRODUTOS_VAZIOS)}>Limpar filtros</button>
        )}
      </div>
      </div>

      {loading && (
        <div className="empty-state">
          <p className="text-sm text-secondary">{ehInsumo ? 'Carregando insumos...' : 'Carregando produtos...'}</p>
        </div>
      )}

      {!loading && error && (
        <div className="empty-state">
          <div className="empty-state-title">{ehInsumo ? 'Não foi possível carregar os insumos' : 'Não foi possível carregar os produtos'}</div>
          <p className="text-sm text-secondary">{error}</p>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Product list */}
          <div className="produtos-list product-grid" role="list">
            {filtered.map(p => (
              <ProductCard
                key={p.id}
                ocultarEstoque
                product={{
                  id: p.id,
                  name: p.nome,
                  sku: p.sku,
                  semSku: !ehInsumo && !temSku(p),
                  price: p.preco_canal?.preco_venda ?? null,
                  stock: p.estoque_atual,
                  unidade: p.unidade,
                  imageUrl: p.imagem_url || p.foto_url || p.imagem || p.foto || null,
                  categorias: p.categorias,
                  consignado: p.origem === 'consignado',
                  parceiro: parceiros[p.consignacao_vinculo_id] ?? null,
                }}
                actions={(podeGerenciar || podeCategorizar || (!ehInsumo && podeGerenciarPrecos)) ? (
                  <div className="produto-actions">
                    {!ehInsumo && podeGerenciarPrecos && (
                      <button
                        className="produto-action-btn"
                        aria-label="Precificação por canal"
                        title="Precificação por canal"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/produtos/${p.id}/precos`, { state: { nome: p.nome, sku: p.sku, custo: p.custo, unidade: p.unidade, base: p.preco_base_quantidade } });
                        }}
                      >
                        <DollarSign size={14} />
                      </button>
                    )}
                    {podeCategorizar && (
                      <button
                        className="produto-action-btn"
                        aria-label={`Categorizar ${rotuloItem}`}
                        title={`Categorizar ${rotuloItem}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openCategorizarModal(p);
                        }}
                      >
                        <Layers size={14} />
                      </button>
                    )}
                    {podeGerenciar && !ehInsumo && temReceita && (
                      <button
                        className="produto-action-btn"
                        aria-label="Ficha técnica (receita)"
                        title="Ficha técnica (receita): insumos, custo e rendimento"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReceitaProduto(p);
                        }}
                      >
                        <FlaskConical size={14} />
                      </button>
                    )}
                    {podeGerenciar && !ehInsumo && (
                      <button
                        className="produto-action-btn"
                        aria-label="Ficha de venda"
                        title="Ficha de venda (insumos)"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFichaProduto(p);
                        }}
                      >
                        <Boxes size={14} />
                      </button>
                    )}
                    {podeGerenciar && (
                      <>
                        <button
                          className="produto-action-btn"
                          aria-label={`Editar ${rotuloItem}`}
                          title={`Editar ${rotuloItem}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(p);
                          }}
                        >
                          <Edit size={14} />
                        </button>
                        {p.origem !== 'consignado' && (
                        <button
                          className="produto-action-btn produto-action-btn--danger"
                          aria-label={`Excluir ${rotuloItem}`}
                          title={`Excluir ${rotuloItem}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(p.id);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                        )}
                      </>
                    )}
                  </div>
                ) : null}
              />
            ))}
          </div>

          {filtered.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-icon"><Tag size={24} /></div>
              <div className="empty-state-title">{ehInsumo ? 'Nenhum insumo encontrado' : 'Nenhum produto encontrado'}</div>
              <p className="text-sm text-secondary">{filtrando ? 'Tente outra busca ou limpe os filtros' : `Adicione ${ehInsumo ? 'um novo insumo' : 'um novo produto'}`}</p>
            </div>
          )}
        </>
      )}

      <FichaTecnicaModal
        open={receitaProduto !== null}
        produto={receitaProduto}
        onClose={() => setReceitaProduto(null)}
        onSaved={() => { setReceitaProduto(null); toast.success('Ficha técnica salva.'); recarregar(); }}
      />

      <FichaVendaModal
        open={fichaProduto !== null}
        produto={fichaProduto}
        onClose={() => setFichaProduto(null)}
        onSaved={() => { setFichaProduto(null); toast.success('Ficha de venda salva.'); }}
      />

      <ProductModal
        open={modalOpen}
        mode={modalMode}
        tipo={tipo}
        produto={editingProduto}
        onClose={() => setModalOpen(false)}
        onSaved={handleSaved}
        onFotosAlteradas={handleFotosAlteradas}
      />

      <CategorizarProdutoModal
        open={categorizarModalOpen}
        produto={categorizandoProduto}
        onClose={() => setCategorizarModalOpen(false)}
        onSaved={handleCategorizado}
      />

      {assistenteProduto && (
        <AssistenteCadastroProduto
          key={assistenteProduto.id}
          produto={assistenteProduto}
          user={user}
          onClose={() => setAssistenteProduto(null)}
          onProdutoAtualizado={handleProdutoAtualizadoPeloAssistente}
          onFotosAlteradas={handleFotosAlteradas}
        />
      )}

      <ConfirmDialog
        open={acaoPendente !== null}
        title={acaoPendente?.title}
        message={acaoPendente?.message}
        confirmLabel={acaoPendente?.confirmLabel}
        tone={acaoPendente?.tone}
        onConfirm={confirmar}
        onCancel={cancelar}
      />
    </div>
  );
}
