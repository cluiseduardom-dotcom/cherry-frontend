import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Eye, X, Trash2, ShoppingCart, PackageCheck, Ban, ClipboardList } from 'lucide-react';
import { listarCompras, criarCompra, cancelarCompra } from '../services/compras';
import { listarTodosFornecedores } from '../services/fornecedores';
import { listarTodosProdutos } from '../services/produtos';
import { useAuth } from '../context/AuthContext';
import { podeExecutarAcao, ACTIONS, temFuncionalidade } from '../config/access';
// O modal de etiquetas traz a biblioteca de PDF (pesada): só é baixado quando alguém abre as etiquetas.
const EtiquetasModal = lazy(() => import('../components/etiquetas/EtiquetasModal'));
import { itensEtiquetaDaCompra } from '../utils/etiquetasDaCompra';
import { formatarData } from '../utils/formatarData';
import { LIMITE_PARCELAS, UNIDADES_PRAZO, camposParcelamentoPayload, campoPrazoPayload, previaParcelas, textoPrazoCompra, validarParcelamento, validarPrazo } from '../utils/prazoCompra';
import CancelarCompraModal from '../components/compras/CancelarCompraModal';
import { useConfirmarFechamentoModal } from '../hooks/useConfirmarFechamentoModal';
import { formularioAlterado } from '../utils/formularioAlterado';
import ConfirmarDescarteDialog from '../components/ConfirmarDescarteDialog';
import { useToast } from '../context/ToastContext';
import { formatarMoeda as money } from '../utils/mascaras';
import SeletorProduto from '../components/SeletorProduto';
import './Compras.css';

const today = () => new Date().toLocaleDateString('en-CA');

const SUBVIEWS = [
  { key: 'todas', label: 'Todas' },
  { key: 'recebidas', label: 'Recebidas' },
  { key: 'canceladas', label: 'Canceladas' },
];

function emptyItem() {
  return { produto_id: '', quantidade: 1, custo_unitario: '' };
}

function emptyFiltros() {
  return { fornecedor_id: '', data_de: '', data_ate: '' };
}

function emptyForm() {
  return {
    fornecedor_id: '',
    data_compra: today(),
    nota_fiscal: '',
    forma_pagamento: 'a_vista',
    prazo: '',
    unidade_prazo: UNIDADES_PRAZO.dias,
    parcelas: '1',
    entrada: '',
    itens: [emptyItem()],
  };
}

// KPIs derivados exclusivamente do status real das compras já carregadas —
// não há estado de "em andamento"/"pendência" hoje (compras nascem
// diretamente como 'recebido'), então não fabricamos essas métricas.
export function calcularKpisCompras(compras) {
  const lista = Array.isArray(compras) ? compras : [];
  const recebidas = lista.filter(c => c.status === 'recebido');
  const canceladas = lista.filter(c => c.status === 'cancelado');

  return {
    total: lista.length,
    recebidas: recebidas.length,
    canceladas: canceladas.length,
    valorRecebido: recebidas.reduce((soma, c) => soma + Number(c.valor_total || 0), 0),
  };
}

// Busca client-side sobre a página já carregada (o backend de /compras não
// suporta busca por texto/NF/SKU — ver COMPRAS-UX-GPT-VALIDATION.md #5).
export function filtrarComprasPorBusca(compras, termo) {
  const lista = Array.isArray(compras) ? compras : [];
  const query = (termo || '').trim().toLowerCase();
  if (!query) return lista;

  const semHash = query.replace(/^#/, '');

  return lista.filter(c => {
    const id = String(c.id);
    const fornecedor = (c.fornecedor_nome || '').toLowerCase();
    const nf = (c.nota_fiscal || '').toLowerCase();
    return id.includes(semHash) || fornecedor.includes(query) || nf.includes(query);
  });
}

export function filtrarComprasPorSubview(compras, subview) {
  const lista = Array.isArray(compras) ? compras : [];
  if (subview === 'recebidas') return lista.filter(c => c.status === 'recebido');
  if (subview === 'canceladas') return lista.filter(c => c.status === 'cancelado');
  return lista;
}

export default function Compras() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Backend protege /compras inteiro (criar/cancelar/listar) com
  // requireEstoquista (admin + estoquista) — ACTIONS.MOVIMENTAR_ESTOQUE já
  // reflete essa mesma política, então reaproveitamos em vez de restringir
  // além do que o backend permite.
  const podeGerenciar = podeExecutarAcao(user?.role, ACTIONS.MOVIMENTAR_ESTOQUE);
  // Pedido de compra (compra planejada) só existe com a funcionalidade `compras_avancado`, ligada pela GiroNex.
  const temComprasAvancado = temFuncionalidade(user, 'compras_avancado');

  const [compras, setCompras] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [produtos, setProdutos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // UX-06 (Issue #52): só o que ainda precisa aparecer DENTRO do modal "Nova
  // compra direta" (validação do formulário, scanner não disponível) fica
  // aqui — o usuário está no meio do preenchimento e precisa ver o erro no
  // mesmo lugar onde vai corrigi-lo. Sucesso/cancelamento, que só aparecem
  // DEPOIS que o modal já fechou, vão para o toast (useToast abaixo).
  const [formError, setFormError] = useState('');
  const toast = useToast();

  const [busca, setBusca] = useState('');
  const [subview, setSubview] = useState('todas');
  const [filtros, setFiltros] = useState(emptyFiltros());
  const [filtrosAplicados, setFiltrosAplicados] = useState(emptyFiltros());

  const [modalOpen, setModalOpen] = useState(false);
  const [createIntent, setCreateIntent] = useState('escolha');
  const [form, setForm] = useState(emptyForm());
  const [initialForm, setInitialForm] = useState(form);
  // Itens da compra recém-registrada, para imprimir as etiquetas (o código nasce na entrada no estoque).
  const [etiquetaItens, setEtiquetaItens] = useState(null);
  const [cancelAlvo, setCancelAlvo] = useState(null);

  function fecharModalDireto() {
    setModalOpen(false);
    setCreateIntent('escolha');
  }

  // Issue #42: nunca fechar o modal de "Nova compra" silenciosamente
  // (clique fora, ESC, X ou Cancelar) com itens/dados preenchidos e não
  // salvos — vale tanto na tela de formulário quanto se o usuário voltou
  // para a tela de escolha (o form preenchido continua ali, em risco).
  const isDirty = formularioAlterado(form, initialForm);
  const { confirmando, solicitarFechamento, confirmarDescarte, continuarEditando } =
    useConfirmarFechamentoModal({ open: modalOpen, isDirty, onClose: fecharModalDireto });

  async function load(filtrosParaCarregar = filtrosAplicados) {
    setLoading(true);
    setError('');
    try {
      const [c, f, p] = await Promise.all([
        listarCompras({
          fornecedor_id: filtrosParaCarregar.fornecedor_id || undefined,
          data_de: filtrosParaCarregar.data_de || undefined,
          data_ate: filtrosParaCarregar.data_ate || undefined,
        }),
        listarTodosFornecedores(),
        listarTodosProdutos({ canal: 'loja_fisica' }),
      ]);
      setCompras(c.items || []);
      setFornecedores(f.items || []);
      setProdutos(p.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(emptyFiltros()); }, []);

  const kpis = useMemo(() => calcularKpisCompras(compras), [compras]);

  const comprasVisiveis = useMemo(() => {
    const porSubview = filtrarComprasPorSubview(compras, subview);
    return filtrarComprasPorBusca(porSubview, busca);
  }, [compras, subview, busca]);

  const total = useMemo(
    () => form.itens.reduce((sum, item) => sum + Number(item.quantidade || 0) * Number(item.custo_unitario || 0), 0),
    [form.itens]
  );

  // Só prévia para conferência: quem calcula e grava as contas é o backend.
  const previa = useMemo(
    () => (form.forma_pagamento === 'prazo'
      ? previaParcelas({ total, dataCompra: form.data_compra, unidade: form.unidade_prazo, prazo: form.prazo, parcelas: form.parcelas, entrada: form.entrada })
      : []),
    [form.forma_pagamento, form.data_compra, form.unidade_prazo, form.prazo, form.parcelas, form.entrada, total]
  );

  function updateItem(index, field, value) {
    setForm(prev => ({
      ...prev,
      itens: prev.itens.map((item, i) => i === index ? { ...item, [field]: value } : item),
    }));
  }

  function openCreate() {
    const formInicial = emptyForm();
    setForm(formInicial);
    setInitialForm(formInicial);
    setCreateIntent('escolha');
    setFormError('');
    setModalOpen(true);
  }

  function closeCreate() {
    solicitarFechamento();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    try {
      if (!form.fornecedor_id) throw new Error('Selecione o fornecedor.');
      if (!form.itens.length || form.itens.some(i => !i.produto_id || Number(i.quantidade) <= 0 || Number(i.custo_unitario) <= 0)) {
        throw new Error('Preencha corretamente todos os itens.');
      }
      if (form.forma_pagamento === 'prazo') {
        const erroPrazo = validarPrazo(form.unidade_prazo, form.prazo);
        if (erroPrazo) throw new Error(erroPrazo);
        const erroParcelas = validarParcelamento({ parcelas: form.parcelas, entrada: form.entrada, total });
        if (erroParcelas) throw new Error(erroParcelas);
      }

      const payload = {
        fornecedor_id: Number(form.fornecedor_id),
        data_compra: form.data_compra,
        nota_fiscal: form.nota_fiscal || undefined,
        forma_pagamento: form.forma_pagamento,
        ...(form.forma_pagamento === 'prazo'
          ? { ...campoPrazoPayload(form.unidade_prazo, form.prazo), ...camposParcelamentoPayload({ parcelas: form.parcelas, entrada: form.entrada }) }
          : {}),
        itens: form.itens.map(i => ({
          produto_id: Number(i.produto_id),
          quantidade: Number(i.quantidade),
          custo_unitario: Number(i.custo_unitario),
        })),
      };

      await criarCompra(payload);
      fecharModalDireto();
      toast.success('Compra registrada com sucesso. O estoque foi atualizado.');
      setEtiquetaItens(itensEtiquetaDaCompra(payload.itens, produtos));
      await load();
    } catch (err) {
      setFormError(err.message);
    }
  }

  async function confirmarCancelamento() {
    await cancelarCompra(cancelAlvo.id);
    toast.success('Compra cancelada e estoque estornado.');
    setCancelAlvo(null);
    await load();
  }

  function aplicarFiltros(e) {
    e.preventDefault();
    setFiltrosAplicados(filtros);
    load(filtros);
  }

  function limparFiltros() {
    const vazio = emptyFiltros();
    setFiltros(vazio);
    setFiltrosAplicados(vazio);
    load(vazio);
  }

  const filtrosAtivos = Boolean(filtrosAplicados.fornecedor_id || filtrosAplicados.data_de || filtrosAplicados.data_ate);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Compras</h1>
          <p className="page-subtitle">Entradas de mercadorias, custos e integração financeira</p>
        </div>
        {podeGerenciar && (
          <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Nova compra</button>
        )}
      </div>

      {error && <div className="compra-alert error">{error}</div>}

      <div className="compras-kpis">
        <button
          type="button"
          className={`compras-kpi-card ${subview === 'todas' ? 'compras-kpi-card--active' : ''}`}
          onClick={() => setSubview('todas')}
        >
          <div className="compras-kpi-icon compras-kpi-icon--neutro"><ClipboardList size={18} /></div>
          <div className="compras-kpi-value">{kpis.total}</div>
          <div className="compras-kpi-label">Total de compras</div>
        </button>
        <button
          type="button"
          className={`compras-kpi-card ${subview === 'recebidas' ? 'compras-kpi-card--active' : ''}`}
          onClick={() => setSubview('recebidas')}
        >
          <div className="compras-kpi-icon compras-kpi-icon--sucesso"><PackageCheck size={18} /></div>
          <div className="compras-kpi-value">{kpis.recebidas}</div>
          <div className="compras-kpi-label">Recebidas &middot; {money(kpis.valorRecebido)}</div>
        </button>
        <button
          type="button"
          className={`compras-kpi-card ${subview === 'canceladas' ? 'compras-kpi-card--active' : ''}`}
          onClick={() => setSubview('canceladas')}
        >
          <div className="compras-kpi-icon compras-kpi-icon--perigo"><Ban size={18} /></div>
          <div className="compras-kpi-value">{kpis.canceladas}</div>
          <div className="compras-kpi-label">Canceladas</div>
        </button>
      </div>

      <div className="compras-toolbar">
        <div className="input-icon-wrapper compras-search">
          <Search size={16} className="input-icon" />
          <input
            className="input-field"
            placeholder="Buscar por # da compra, fornecedor ou NF..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
          />
        </div>
      </div>

      <form className="compras-filtros" onSubmit={aplicarFiltros}>
        <div className="compra-field">
          <label>Fornecedor</label>
          <select className="input-field" value={filtros.fornecedor_id} onChange={e => setFiltros({ ...filtros, fornecedor_id: e.target.value })}>
            <option value="">Todos</option>
            {fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </div>
        <div className="compra-field">
          <label>De</label>
          <input type="date" className="input-field" value={filtros.data_de} onChange={e => setFiltros({ ...filtros, data_de: e.target.value })} />
        </div>
        <div className="compra-field">
          <label>Até</label>
          <input type="date" className="input-field" value={filtros.data_ate} onChange={e => setFiltros({ ...filtros, data_ate: e.target.value })} />
        </div>
        <button type="submit" className="btn btn-secondary">Filtrar</button>
        {filtrosAtivos && <button type="button" className="btn btn-ghost" onClick={limparFiltros}>Limpar filtros</button>}
      </form>

      <div className="compras-tabs">
        {SUBVIEWS.map(tab => (
          <button
            key={tab.key}
            type="button"
            className={`compras-tab ${subview === tab.key ? 'compras-tab--active' : ''}`}
            onClick={() => setSubview(tab.key)}
          >
            {tab.label}
          </button>
        ))}
        {/* Recebimentos não é um filtro sobre `compras` — é outro conjunto
            de dados (pedidos de compra/recebimentos, sem relação com
            Compra Direta), por isso navega em vez de filtrar a tabela. */}
        {temComprasAvancado && (
          <>
            <button type="button" className="compras-tab" onClick={() => navigate('/compras/cotacoes')}>
              Cotações
            </button>
            <button type="button" className="compras-tab" onClick={() => navigate('/compras/pedidos')}>
              Pedidos
            </button>
          </>
        )}
        <button type="button" className="compras-tab" onClick={() => navigate('/compras/recebimentos')}>
          Recebimentos
        </button>
      </div>

      {loading ? (
        <div className="empty-state"><p className="text-sm text-secondary">Carregando compras...</p></div>
      ) : compras.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><ShoppingCart size={24} /></div>
          <div className="empty-state-title">Nenhuma compra registrada</div>
          <p className="text-sm text-secondary">Registre a primeira entrada de mercadorias.</p>
        </div>
      ) : comprasVisiveis.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Search size={24} /></div>
          <div className="empty-state-title">Nenhuma compra encontrada</div>
          <p className="text-sm text-secondary">Ajuste a busca, os filtros ou a aba selecionada.</p>
        </div>
      ) : (
        <div className="card compras-table-wrap">
          <table className="compras-table">
            <thead><tr>
              <th>#</th><th>Data</th><th>Fornecedor</th><th>NF</th><th>Pagamento</th>
              <th className="numeric">Total</th><th>Status</th><th />
            </tr></thead>
            <tbody>
              {comprasVisiveis.map(c => (
                <tr key={c.id}>
                  <td>{c.id}</td>
                  <td>{formatarData(c.data_compra)}</td>
                  <td>{c.fornecedor_nome || '—'}</td>
                  <td>{c.nota_fiscal || '—'}</td>
                  <td>{c.forma_pagamento === 'prazo' ? 'A prazo' + (textoPrazoCompra(c) ? ' (' + textoPrazoCompra(c) + ')' : '') : 'À vista'}</td>
                  <td className="numeric">{money(c.valor_total)}</td>
                  <td><span className={c.status === 'cancelado' ? 'badge badge-danger' : 'badge badge-success'}>{c.status}</span></td>
                  <td>
                    <button className="produto-action-btn" title="Ver detalhes" onClick={() => navigate(`/compras/${c.id}`)}><Eye size={14} /></button>
                    {c.status === 'recebido' && podeGerenciar && (
                      <button className="produto-action-btn produto-action-btn--danger" title="Cancelar" onClick={() => setCancelAlvo(c)}><X size={14} /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="compra-modal-backdrop" onMouseDown={e => e.target === e.currentTarget && closeCreate()}>
          {createIntent === 'escolha' ? (
            <div className="compra-modal compra-modal--intent">
              <div className="compra-modal-header">
                <h2>Nova compra</h2>
                <button type="button" className="produto-action-btn" onClick={closeCreate} aria-label="Fechar"><X size={16} /></button>
              </div>
              <p className="text-sm text-secondary" style={{ marginTop: -8, marginBottom: 18 }}>Como você deseja comprar?</p>
              <div className="compra-intent-grid">
                <button type="button" className="compra-intent-card" onClick={() => setCreateIntent('direta')}>
                  <ShoppingCart size={22} />
                  <strong>Compra direta</strong>
                  <span>Preciso comprar agora. Fornecedor, produtos e custos entram no estoque na hora.</span>
                </button>
                {temComprasAvancado ? (
                  <button type="button" className="compra-intent-card" onClick={() => navigate('/compras/pedidos')}>
                    <ClipboardList size={22} />
                    <strong>Pedido de compra</strong>
                    <span>Peço ao fornecedor agora e recebo depois, inteiro ou aos poucos. O estoque e a conta a pagar entram no recebimento.</span>
                  </button>
                ) : (
                  <button type="button" className="compra-intent-card compra-intent-card--disabled" disabled title="Não incluído no seu plano. Fale com a GiroNex.">
                    <ClipboardList size={22} />
                    <strong>Pedido de compra</strong>
                    <span className="compra-intent-badge">Fale com a GiroNex</span>
                    <span>Peça ao fornecedor e receba depois, com conferência.</span>
                  </button>
                )}
              </div>
              <div className="compra-modal-actions">
                <button type="button" className="btn btn-ghost" onClick={closeCreate}>Cancelar</button>
              </div>
            </div>
          ) : (
            <form className="compra-modal" onSubmit={handleSubmit}>
              <div className="compra-modal-header">
                <h2>Nova compra direta</h2>
                <button type="button" className="produto-action-btn" onClick={closeCreate} aria-label="Fechar"><X size={16} /></button>
              </div>

              {formError && <div className="compra-alert error">{formError}</div>}

              <div className="compra-form-section">
                <h3 className="compra-form-section-title">Fornecedor e data</h3>
                <div className="compra-form-grid">
                  <div className="compra-field">
                    <label>Fornecedor *</label>
                    <select className="input-field" value={form.fornecedor_id} onChange={e => setForm({ ...form, fornecedor_id: e.target.value })}>
                      <option value="">Selecione...</option>
                      {fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
                    </select>
                  </div>
                  <div className="compra-field">
                    <label>Data da compra *</label>
                    <input type="date" className="input-field" value={form.data_compra} onChange={e => setForm({ ...form, data_compra: e.target.value })} />
                  </div>
                </div>
              </div>

              <div className="compra-form-section">
                <h3 className="compra-form-section-title">NF-e</h3>
                <div className="compra-form-grid">
                  <div className="compra-field full">
                    <label>Número da NF-e <span className="compra-field-optional">(opcional)</span></label>
                    <input className="input-field" placeholder="Deixe em branco se ainda não houver NF-e" value={form.nota_fiscal} onChange={e => setForm({ ...form, nota_fiscal: e.target.value })} />
                  </div>
                </div>
              </div>

              <div className="compra-form-section">
                <h3 className="compra-form-section-title">Forma de pagamento</h3>
                <div className="compra-form-grid">
                  <div className="compra-field">
                    <label>Forma de pagamento *</label>
                    <select className="input-field" value={form.forma_pagamento} onChange={e => setForm({ ...form, forma_pagamento: e.target.value })}>
                      <option value="a_vista">À vista</option>
                      <option value="prazo">A prazo</option>
                    </select>
                  </div>
                  {form.forma_pagamento === 'prazo' && (
                    <div className="compra-field">
                      <label>{Number(form.parcelas) > 1 ? 'Prazo entre parcelas *' : 'Prazo *'}</label>
                      <div className="compra-prazo-linha">
                        <input type="number" min="1" step="1" inputMode="numeric" aria-label="Prazo" className="input-field" value={form.prazo} onChange={e => setForm({ ...form, prazo: e.target.value })} />
                        <select aria-label="Unidade do prazo" className="input-field" value={form.unidade_prazo} onChange={e => setForm({ ...form, unidade_prazo: e.target.value })}>
                          <option value={UNIDADES_PRAZO.dias}>dias</option>
                          <option value={UNIDADES_PRAZO.meses}>meses</option>
                        </select>
                      </div>
                    </div>
                  )}
                  {form.forma_pagamento === 'prazo' && (
                    <>
                      <div className="compra-field">
                        <label htmlFor="compra-parcelas">Parcelas</label>
                        <input id="compra-parcelas" type="number" min="1" max={LIMITE_PARCELAS} step="1" inputMode="numeric" className="input-field" value={form.parcelas} onChange={e => setForm({ ...form, parcelas: e.target.value })} />
                      </div>
                      <div className="compra-field">
                        <label htmlFor="compra-entrada">Entrada (R$, opcional)</label>
                        <input id="compra-entrada" type="number" min="0.01" step="0.01" inputMode="decimal" className="input-field" placeholder="Paga na data da compra" value={form.entrada} onChange={e => setForm({ ...form, entrada: e.target.value })} />
                      </div>
                      <div className="compra-field full">
                        <span className="compra-parcelas-dica">Ex.: prazo de 30 dias com 2 parcelas: a 1ª vence em 30 dias e a 2ª em 60 dias.</span>
                        {previa.length > 0 && (
                          <ul className="compra-parcelas-previa" aria-label="Prévia das contas a pagar">
                            {previa.map(linha => (
                              <li key={linha.rotulo}>
                                <span>{linha.rotulo}</span>
                                <span>{formatarData(linha.vencimento)}</span>
                                <strong>{money(linha.valor)}</strong>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="compra-items">
                <div className="compra-items-header">
                  <h3 className="compra-form-section-title" style={{ margin: 0 }}>Itens</h3>
                  <button type="button" className="btn btn-secondary" onClick={() => setForm(prev => ({ ...prev, itens: [...prev.itens, emptyItem()] }))}><Plus size={14} /> Item</button>
                </div>
                {form.itens.map((item, index) => (
                  <div className="compra-item-row" key={index}>
                    <div className="compra-field compra-item-product">
                      <label>Produto *</label>
                      <div className="compra-item-product-row">
                        <SeletorProduto produtos={produtos} value={String(item.produto_id ?? '')} onChange={id => updateItem(index, 'produto_id', id)} mostrarEstoque={false} />
                      </div>
                    </div>
                    <div className="compra-field">
                      <label>Qtd. *</label>
                      <input type="number" min="1" step="1" className="input-field" value={item.quantidade} onChange={e => updateItem(index, 'quantidade', e.target.value)} />
                    </div>
                    <div className="compra-field">
                      <label>Custo unit. *</label>
                      <input type="number" min="0.01" step="0.01" className="input-field" value={item.custo_unitario} onChange={e => updateItem(index, 'custo_unitario', e.target.value)} />
                    </div>
                    <div className="compra-field">
                      <label>Total</label>
                      <div className="input-field">{money(Number(item.quantidade || 0) * Number(item.custo_unitario || 0))}</div>
                    </div>
                    <button type="button" className="produto-action-btn produto-action-btn--danger" disabled={form.itens.length === 1} onClick={() => setForm(prev => ({ ...prev, itens: prev.itens.filter((_, i) => i !== index) }))}><Trash2 size={14} /></button>
                  </div>
                ))}
                <div className="compra-total">Total: {money(total)}</div>
              </div>

              <div className="compra-modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setCreateIntent('escolha')}>&lsaquo; Voltar</button>
                <button type="submit" className="btn btn-primary">Registrar compra</button>
              </div>
            </form>
          )}
        </div>
      )}

      {confirmando && (
        <ConfirmarDescarteDialog onContinuar={continuarEditando} onDescartar={confirmarDescarte} />
      )}

      {etiquetaItens && (
        <Suspense fallback={null}><EtiquetasModal itens={etiquetaItens} onClose={() => setEtiquetaItens(null)} /></Suspense>
      )}

      {cancelAlvo && (
        <CancelarCompraModal
          compra={cancelAlvo}
          onClose={() => setCancelAlvo(null)}
          onConfirm={confirmarCancelamento}
        />
      )}
    </div>
  );
}
