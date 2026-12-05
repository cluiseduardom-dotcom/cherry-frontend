import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker } from 'react-router-dom';
import {
  Search, SlidersHorizontal, Barcode, ShoppingCart,
  Trash2, Plus, Minus, X, CheckCircle, Layers, ChevronDown, ChevronUp, ChevronRight
} from 'lucide-react';
import ProductCard from '../components/ProductCard';
import EscolherVariacaoModal from '../components/EscolherVariacaoModal';
import { agruparPorGrade } from '../utils/gradePdv';
import QuantidadePeso from '../components/QuantidadePeso';
import { avisosAbaixoDoRepasse, abaixoDoRepasse, margemEstimadaConsignado } from '../utils/consignacao';
import { totalDaLinha, ehPorPeso, quantidadeInicial, somarQuantidade, PASSO_PESO } from '../utils/vendaPeso';
import BarcodeScannerModal from '../components/compras/BarcodeScannerModal';
import { buscarProdutoPorCodigo } from '../services/produtosCodigos';
import { listarTodosProdutos } from '../services/produtos';
import { criarVenda } from '../services/vendas';
import { listarClientes } from '../services/clientes';
import { listarLocais, saldosDoLocal } from '../services/locaisEstoque';
import { useAuth } from '../context/AuthContext';
import { useCaixaPdv } from '../hooks/useCaixaPdv';
import { ApiError } from '../services/api';
import { formatarMoeda } from '../utils/mascaras';
import {
  avisoPixIndisponivel, ROTA_CONEXAO_MERCADO_PAGO, riscoPixGateway, confirmacaoPerdaPix, pagamentoDoGateway, confirmarLinkCartao,
} from '../utils/pixGateway';
import PagamentoPDV from '../components/PagamentoPDV';
import { consultarDisponibilidadePix, criarCobrancaPix, criarLinkCartao } from '../services/pagamentosGateway';
import { selecionarProdutosPdv, contarSemPrecoNoCanal, mensagemSemPreco } from '../utils/produtosPdv';
import { canAccessRoute } from '../config/access';
import {
  aplicarSaldosNosProdutos, locaisDeVenda, localPadraoDeVenda, mapaDeSaldos, reduzirSaldosAposVenda,
  rotuloEstoqueDoLocal,
} from '../utils/locaisVenda';
import { rotuloDoLocal } from '../utils/locaisEstoque';
import {
  calcularResumoPagamento,
  confirmarPagamentoPendente,
  deCentavos,
  pagamentosAposMudancaDoCarrinho,
  pagamentosParaEnvio,
  recusarPagamentoPendente,
  removerPagamentoDaLista,
  STATUS_PAGAMENTO,
} from '../utils/pagamentoVenda';
import ConfirmarDescarteDialog from '../components/ConfirmarDescarteDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import { useConfirmAction } from '../hooks/useConfirmAction';
import { corDoProduto as colorForProduto } from '../theme/themes';
import FiltrosVenda from '../components/FiltrosVenda';
import { FILTROS_PADRAO, aplicarFiltrosVitrine, contarFiltrosAtivos } from '../utils/filtrosVitrine';
import './Venda.css';

// O preço exibido/vendido é sempre o vigente para o canal (preco_canal),
// nunca o preco_venda "cru" da tabela produtos — é o que o backend usa
// para travar o preço da venda. Produto sem preço definido para o canal
// fica visível na vitrine (price: null) mas não pode ser adicionado ao
// carrinho — ProductCard desabilita o botão nesse caso.
export function toCartProduct(p) {
  const precoCanal = p.preco_canal?.preco_venda;
  // Filtro de pills usa o nível 1 da categorização estruturada (família, na Cherry)
  // como agrupamento — mesmo papel que o antigo campo texto-livre `categoria` cumpria.
  const categoriaNivel1 = p.categorias?.find(c => c.nivel === 1)?.nome;

  return {
    id: p.id,
    sku: p.sku || '—',
    name: p.nome,
    category: categoriaNivel1,
    price: precoCanal == null ? null : Number(precoCanal),
    stock: p.estoque_atual,
    unidade: p.unidade,
    // Variação de grade (tamanho, cor...): a vitrine agrupa as variações num cartão; cada variação segue sendo um produto normal.
    grade_id: p.grade_id ?? null,
    variacao: p.variacao ?? null,
    // O preço vale para `base` unidades-base (R$ 45 o kg = base 1000, quantidade em g). 1 = por unidade, como sempre.
    base: p.preco_base_quantidade ?? 1,
    tipo: p.tipo,
    // Peça consignada (de outra empresa). `repasse` = custo da peça para o salão; só vem para quem pode ver custo.
    consignado: p.origem === 'consignado',
    repasse: p.origem === 'consignado' && p.custo != null ? Number(p.custo) : null,
    color: colorForProduto(p.id),
    imageUrl: p.imagem_url || p.foto_url || p.imagem || p.foto || null,
  };
}

// Produto lido pelo código de barras → produto da vitrine do PDV, já com o preço do canal. A resposta de
// /produtos/buscar-codigo é o REGISTRO DO CÓDIGO: `id` é do código e o produto vem em `produto_id`.
// Recusa com mensagem clara o que o PDV também recusaria no clique (inativo, sem preço, sem estoque).
export function produtoLidoParaCarrinho(produtoLido, produtos, cart = []) {
  const produtoId = Number(produtoLido?.produto_id ?? produtoLido?.id);
  const produto = produtos.find(p => Number(p.id) === produtoId);
  const nome = produtoLido?.nome ?? 'Produto';

  if (!produto) return { erro: `${nome} não está à venda nesta loja (inativo ou fora da vitrine).` };
  if (produto.price == null) return { erro: `${produto.name} está sem preço na loja. Defina o preço antes de vender.` };
  if (produto.stock != null && produto.stock <= 0) return { erro: `${produto.name} está sem estoque.` };

  const noCarrinho = cart.find(i => i.type === 'avulso' && i.id === produto.id);
  if (noCarrinho && produto.stock != null && noCarrinho.qty >= produto.stock) {
    return { erro: `Todo o estoque de ${produto.name} (${produto.stock}) já está no carrinho.` };
  }

  return { produto };
}

/* --- Kit draft (montagem de kit) — lógica pura, testável isoladamente --- */

// "Confirmar kit" exige 2+ componentes DISTINTOS: o backend conta linhas por
// kit_id (não soma de quantidade) e exige 2+ linhas; como cada componente
// distinto gera sua própria linha no payload (ver buildVendaItens), um kit
// de um único produto nunca teria 2 linhas, mesmo com quantidade alta.
export function canConfirmKit(kitDraft) {
  return kitDraft.length >= 2;
}

export function addToKitDraft(kitDraft, product) {
  if (product.price == null) return kitDraft;
  const existing = kitDraft.find(i => i.id === product.id);
  if (existing) {
    if (existing.qty >= product.stock) return kitDraft;
    return kitDraft.map(i => i.id === product.id ? { ...i, qty: i.qty + 1 } : i);
  }
  return [...kitDraft, { ...product, qty: 1 }];
}

export function changeKitDraftQty(kitDraft, id, delta) {
  return kitDraft.map(i => i.id === id ? { ...i, qty: Math.min(i.stock, Math.max(1, i.qty + delta)) } : i);
}

export function removeFromKitDraft(kitDraft, id) {
  return kitDraft.filter(i => i.id !== id);
}

/* --- Payload da venda: agrupa linhas do carrinho em itens da API --- */
export function buildVendaItens(cart, localId) {
  const itens = [];
  // local_id explícito em todo item quando há local escolhido; sem local, o backend decide
  // (Maleta ativa do vendedor, senão Central).
  const comLocal = (item) => (localId ? { ...item, local_id: Number(localId) } : item);
  let nextKitId = 1;

  for (const row of cart) {
    if (row.type === 'kit') {
      const kitId = nextKitId++;
      for (const component of row.components) {
        itens.push(comLocal({ produto_id: component.id, quantidade: component.qty, kit_id: kitId }));
      }
    } else {
      itens.push(comLocal({ produto_id: row.id, quantidade: row.qty }));
    }
  }

  return itens;
}

/* --- Baixa de estoque local pós-venda: soma TODAS as ocorrências do
   produto na venda (pode aparecer avulso e dentro de kit(s) ao mesmo
   tempo), não só a primeira --- */
export function reduceEstoqueAposVenda(produtos, itensVenda) {
  return produtos.map(p => {
    const quantidadeVendida = itensVenda
      .filter(i => i.produto_id === p.id)
      .reduce((sum, i) => sum + i.quantidade, 0);
    return quantidadeVendida > 0 ? { ...p, stock: p.stock - quantidadeVendida } : p;
  });
}

function rowTotal(row) {
  return row.type === 'kit'
    ? row.components.reduce((sum, c) => sum + totalDaLinha(c.price, c.qty, c.base), 0)
    : totalDaLinha(row.price, row.qty, row.base);
}

function rowQtyCount(row) {
  return row.type === 'kit'
    ? row.components.reduce((sum, c) => sum + c.qty, 0)
    : ehPorPeso(row) ? 1 : row.qty; // 350 g é uma linha, não 350 itens
}

export default function Venda() {
  const { user } = useAuth();
  const caixaPdv = useCaixaPdv(user);
  const [produtos, setProdutos] = useState([]);
  // Local de saída: Central ou a própria Maleta. `saldos` = estoque do local escolhido
  // ({ produto_id: saldo }); null = sem local (usa o estoque do catálogo).
  const [opcoesLocal, setOpcoesLocal] = useState([]);
  const [localId, setLocalId] = useState('');
  const [saldos, setSaldos] = useState(null);
  const [saldosErro, setSaldosErro] = useState('');
  const [loading, setLoading]   = useState(true);
  const [loadError, setLoadError] = useState('');

  const [search, setSearch]         = useState('');
  const [scannerAberto, setScannerAberto] = useState(false);
  const [avisoBusca, setAvisoBusca] = useState('');
  const [activeCategory, setCategory] = useState('Todos');
  const [filtros, setFiltros] = useState(FILTROS_PADRAO);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [cart, setCart]             = useState([]);
  const [saleSuccess, setSaleSuccess] = useState(false);
  const [saleTotal, setSaleTotal]   = useState(0);
  const [saving, setSaving]         = useState(false);
  const [saveError, setSaveError]   = useState('');

  const [clientes, setClientes] = useState([]);
  const [clienteId, setClienteId] = useState('');
  const [desconto, setDesconto] = useState('0');
  const [juros, setJuros] = useState('0');
  const [pagamentos, setPagamentos] = useState([]);
  // Pix com QR no Mercado Pago: tenta enquanto a loja puder; um 409 do backend (loja sem Mercado Pago
  // conectado ou integração desligada) desliga e o PDV segue com o Pix manual.
  const [pixGatewayAtivo, setPixGatewayAtivo] = useState(true);
  // Motivo informado pelo backend quando o Pix automático está desligado (null = não informado/ativo).
  const [pixGatewayMotivo, setPixGatewayMotivo] = useState(null);
  // false = o backend informou que o Pix lançado à mão está bloqueado para a empresa (o PDV esconde o Pix manual).
  const [pixManualLiberado, setPixManualLiberado] = useState(true);
  // Teto global de parcelas do link de cartão (backend: parcelas_maximas_link); null = não informado.
  const [parcelasMaximasLink, setParcelasMaximasLink] = useState(null);

  // Pergunta ao backend antes de cobrar. Se a consulta falhar (API antiga, rede), segue como antes:
  // tenta o Pix automático e o 409 ainda derruba para o manual.
  useEffect(() => {
    let cancelled = false;
    consultarDisponibilidadePix()
      .then(d => {
        if (cancelled || !d) return;
        if (Number.isInteger(d.parcelas_maximas_link)) setParcelasMaximasLink(d.parcelas_maximas_link);
        if (d.pix_manual === false) setPixManualLiberado(false);
        if (d.pix !== false) return;
        setPixGatewayAtivo(false);
        setPixGatewayMotivo(d.motivo ?? null);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const [kitMode, setKitMode]   = useState(false);
  const [kitDraft, setKitDraft] = useState([]);
  const kitKeyCounterRef = useRef(0);
  // Celular: o carrinho fica depois do catálogo. Enquanto ele está fora da tela e tem itens, uma faixa fixa acima
  // da barra inferior mostra quantidade e total e leva até ele.
  const cartColRef = useRef(null);
  const [carrinhoNaTela, setCarrinhoNaTela] = useState(false);
  const saleIdempotencyKeyRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const data = await listarTodosProdutos({ canal: 'loja_fisica' });
        if (!cancelled) setProdutos(data.items.filter(p => p.ativo).map(toCartProduct));
      } catch (err) {
        if (!cancelled) setLoadError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    listarClientes().then(data => {
      if (!cancelled) setClientes(Array.isArray(data) ? data : data.items ?? []);
    }).catch(() => {});
    listarLocais().then(locais => {
      if (cancelled) return;
      const opcoes = locaisDeVenda(locais, user?.id);
      setOpcoesLocal(opcoes);
      const padrao = localPadraoDeVenda(opcoes);
      if (padrao) setLocalId(String(padrao.id));
    }).catch(() => {}); // sem locais: PDV segue como antes (backend escolhe o local)
    return () => { cancelled = true; };
  }, [user?.id]);

  // Estoque do local escolhido. Enquanto carrega (ou se falhar) tudo conta como 0: nunca
  // vende com saldo desconhecido.
  useEffect(() => {
    if (!localId) return undefined;
    let cancelled = false;
    setSaldos({});
    setSaldosErro('');
    saldosDoLocal(localId).then(data => {
      if (!cancelled) setSaldos(mapaDeSaldos(data.items));
    }).catch(err => {
      if (!cancelled) setSaldosErro(err.message || 'Não foi possível carregar o estoque do local.');
    });
    return () => { cancelled = true; };
  }, [localId]);

  // UX-02 (VERTUMNO-UX-FOUNDATION-P0): "venda em andamento" cobre tudo que o
  // usuário perderia silenciosamente se saísse do PDV agora — itens no
  // carrinho, um kit sendo montado, desconto/juros já digitados ou
  // pagamentos já lançados. Uma venda vazia (estado inicial ou logo após
  // finalizar, já que limparVenda() zera tudo isso) segue liberando saída
  // normal, sem bloqueio.
  const vendaEmAndamento = cart.length > 0 || kitDraft.length > 0 || pagamentos.length > 0 ||
    Number(desconto || 0) > 0 || Number(juros || 0) > 0;

  // useBlocker exige um data router (createBrowserRouter/RouterProvider) —
  // é o único jeito de impedir, de forma nativa, a saída do PDV pelo menu
  // lateral/bottom nav com dados não salvos. Só bloqueia troca de rota
  // (navegação dentro do app); fechar a aba/atualizar a página é coberto
  // pelo beforeunload abaixo.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      vendaEmAndamento && currentLocation.pathname !== nextLocation.pathname
  );

  useEffect(() => {
    function handleBeforeUnload(e) {
      if (!vendaEmAndamento) return;
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [vendaEmAndamento]);

  // Proteção do Pix do Mercado Pago (pago ou com QR aberto): descartar a venda com ele deixa o dinheiro
  // sem venda. Toda ação que descarta pagamentos pede confirmação antes; ver utils/pixGateway.js.
  const riscoPix = riscoPixGateway(pagamentos);
  // Texto do aviso: de cartão só quando TODA cobrança em risco é de cartão (Pix + cartão usa o texto do Pix).
  const cobrancasEmRisco = pagamentos.filter(p => pagamentoDoGateway(p) && p.status !== STATUS_PAGAMENTO.RECUSADO);
  const riscoDeCartao = cobrancasEmRisco.length > 0 && cobrancasEmRisco.every(p => p.forma_pagamento !== 'pix');
  const { acaoPendente, pedirConfirmacao, confirmar, cancelar } = useConfirmAction();

  function protegerPix(acaoDescricao, executar, { descarta = true } = {}) {
    if (!descarta || !riscoPix) {
      executar();
      return;
    }
    pedirConfirmacao({ ...confirmacaoPerdaPix(riscoPix, acaoDescricao, { cartao: riscoDeCartao }), tone: 'danger', execute: executar });
  }

  // Vitrine do PDV: só o que dá para vender (esgotados ao final; sem preço e
  // insumos ficam de fora) — ver utils/produtosPdv.js.
  const produtosVitrine = useMemo(
    () => selecionarProdutosPdv(aplicarSaldosNosProdutos(produtos, localId ? saldos : null)),
    [produtos, saldos, localId]
  );

  // Produtos ativos que ficam fora da vitrine só por não terem preço no canal: avisa em vez de
  // deixar a tela parecer vazia sem explicação.
  const avisoSemPreco = useMemo(
    () => mensagemSemPreco(contarSemPrecoNoCanal(produtos), canAccessRoute('/produtos/:id/precos', user)),
    [produtos, user]
  );

  const rotuloEstoque = useMemo(
    () => (localId ? rotuloEstoqueDoLocal(opcoesLocal.find(l => String(l.id) === String(localId))) : 'Estoque'),
    [opcoesLocal, localId]
  );

  const categories = useMemo(
    () => ['Todos', ...new Set(produtosVitrine.map(p => p.category).filter(Boolean))],
    [produtosVitrine]
  );

  /* --- Filtered products --- */
  const filtered = useMemo(() => {
    const porBusca = produtosVitrine.filter(p => {
      const matchCat = activeCategory === 'Todos' || p.category === activeCategory;
      const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) ||
                          p.sku.toLowerCase().includes(search.toLowerCase());
      return matchCat && matchSearch;
    });
    return aplicarFiltrosVitrine(porBusca, filtros);
  }, [produtosVitrine, search, activeCategory, filtros]);

  const filtrosAtivos = contarFiltrosAtivos(filtros);
  const itensVitrine = useMemo(() => agruparPorGrade(filtered), [filtered]);
  const [gradeAberta, setGradeAberta] = useState(null);

  /* --- Cart operations (itens avulsos) --- */
  function addToCart(product) {
    if (product.price == null) return;
    setSaveError('');
    setCart(prev => {
      const existing = prev.find(i => i.type === 'avulso' && i.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) return prev;
        return prev.map(i => i.type === 'avulso' && i.id === product.id ? { ...i, qty: somarQuantidade(i, 1) } : i);
      }
      return [...prev, { type: 'avulso', ...product, qty: quantidadeInicial(product) }];
    });
  }

  function removeFromCart(id) {
    const proximo = cart.filter(i => !(i.type === 'avulso' && i.id === id));
    // Esvaziar o carrinho zera os pagamentos (pagamentosAposMudancaDoCarrinho): só aí há perda.
    protegerPix('remover este item', () => {
      setCart(proximo);
      setPagamentos(prev => pagamentosAposMudancaDoCarrinho(proximo, prev));
    }, { descarta: proximo.length === 0 });
  }

  function changeQty(id, delta) {
    setCart(prev => prev
      .map(i => i.type === 'avulso' && i.id === id ? { ...i, qty: somarQuantidade(i, delta) } : i)
    );
  }

  // Quantidade digitada (já em g/ml) de um item por peso.
  function setQty(id, qty) {
    setCart(prev => prev.map(i => i.type === 'avulso' && i.id === id ? { ...i, qty } : i));
  }

  function clearCart() {
    setCart([]);
    setSaveError('');
  }

  /* --- Modo kit --- */
  function handleProductClick(product) {
    if (kitMode && ehPorPeso(product)) {
      setAvisoBusca('Produto vendido por kg ou litro não entra em kit.');
      return;
    }
    if (kitMode) {
      setKitDraft(prev => addToKitDraft(prev, product));
    } else {
      addToCart(product);
    }
  }

  // Leitura pela câmera (modal contínuo): adiciona e devolve a mensagem que o modal mostra; erro aparece no modal.
  function adicionarProdutoLido(produtoLido) {
    const r = produtoLidoParaCarrinho(produtoLido, produtos, cart);
    if (r.erro) throw new Error(r.erro);
    handleProductClick(r.produto);
    if (kitMode) return `${r.produto.name} adicionado ao kit.`;
    const qtd = (cart.find(i => i.type === 'avulso' && i.id === r.produto.id)?.qty ?? 0) + 1;
    return qtd > 1 ? `${r.produto.name}: agora ${qtd} no carrinho.` : `${r.produto.name} adicionado ao carrinho.`;
  }

  // Enter na busca: leitor USB/Bluetooth (digita o código + Enter) ou código digitado à mão. SKU exato resolve na
  // hora; senão pergunta ao backend pelo código de barras da etiqueta.
  async function buscarPorCodigoNaBusca() {
    const codigo = search.trim();
    if (!codigo) return;
    setAvisoBusca('');

    const porSku = produtos.find(p => p.sku.toLowerCase() === codigo.toLowerCase());
    try {
      const alvo = porSku ? { produto_id: porSku.id, nome: porSku.name } : await buscarProdutoPorCodigo(codigo);
      const r = produtoLidoParaCarrinho(alvo, produtos, cart);
      if (r.erro) {
        setAvisoBusca(r.erro);
        return;
      }
      handleProductClick(r.produto);
      setSearch('');
    } catch (err) {
      // 404 = não é código de etiqueta: a busca por nome continua valendo, só avisa.
      if (err?.status !== 404) setAvisoBusca(err.message);
    }
  }

  function startKitMode() {
    setKitMode(true);
    setKitDraft([]);
  }

  function cancelKitMode() {
    setKitMode(false);
    setKitDraft([]);
  }

  function confirmKit() {
    if (!canConfirmKit(kitDraft)) return;
    kitKeyCounterRef.current += 1;
    setCart(prev => [...prev, {
      type: 'kit',
      kitKey: `kit-${kitKeyCounterRef.current}`,
      components: kitDraft,
      expanded: false,
    }]);
    setKitMode(false);
    setKitDraft([]);
  }

  function removeKitFromCart(kitKey) {
    const proximo = cart.filter(row => row.kitKey !== kitKey);
    protegerPix('remover este kit', () => {
      setCart(proximo);
      setPagamentos(prev => pagamentosAposMudancaDoCarrinho(proximo, prev));
    }, { descarta: proximo.length === 0 });
  }

  function toggleKitExpanded(kitKey) {
    setCart(prev => prev.map(row => row.type === 'kit' && row.kitKey === kitKey ? { ...row, expanded: !row.expanded } : row));
  }

  /* --- Totals (espelha o cálculo do backend: soma qty * preço vigente) --- */
  const subtotal = Number(cart.reduce((sum, row) => sum + rowTotal(row), 0).toFixed(2));
  const total = Number(Math.max(0, subtotal - Number(desconto || 0) + Number(juros || 0)).toFixed(2));
  const itemCount = cart.reduce((sum, row) => sum + rowQtyCount(row), 0);
  // Peças consignadas: margem sobre o repasse com o desconto geral rateado (só quem vê custo tem `repasse`).
  const consignadasNoCarrinho = useMemo(() => avisosAbaixoDoRepasse(cart, desconto), [cart, desconto]);
  const consignadasAbaixo = abaixoDoRepasse(consignadasNoCarrinho);

  useEffect(() => {
    const alvo = cartColRef.current;
    if (!alvo || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(([entrada]) => setCarrinhoNaTela(entrada.isIntersecting), { threshold: 0 });
    obs.observe(alvo);
    return () => obs.disconnect();
  }, []);

  function irParaCarrinho() {
    cartColRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const mostrarFaixaCarrinho = (itemCount > 0 || kitMode) && !carrinhoNaTela;
  // Pagamento calculado em centavos inteiros (ver utils/pagamentoVenda.js).
  const resumoPagamento = calcularResumoPagamento(total, pagamentos);
  // "Pago" é o que já entrou; crediário abate o saldo mas fica em "A receber".
  const totalPagamentos = deCentavos(resumoPagamento.pagoCentavos - resumoPagamento.aReceberCentavos);
  const saldoPagamento = deCentavos(resumoPagamento.saldoCentavos);

  const kitDraftTotal    = kitDraft.reduce((sum, i) => sum + totalDaLinha(i.price, i.qty, i.base), 0);
  const kitDraftQtyCount = kitDraft.reduce((sum, i) => sum + i.qty, 0);

  /* --- Pagamentos (UI e regras de entrada em PagamentoPDV + utils/pagamentoVenda) --- */
  function adicionarPagamento(pagamento) {
    setPagamentos(prev => [...prev, pagamento]);
    setSaveError('');
  }

  // PIX nasce "aguardando": só conta como pago quando o operador confirma o
  // recebimento; se falhar, vira "recusado" e não mexe no saldo.
  function confirmarPagamento(index) {
    setPagamentos(prev => confirmarPagamentoPendente(prev, index));
  }

  // O link de cartão foi pago: a linha vira crédito/débito com as parcelas que o cliente escolheu no Mercado Pago.
  function confirmarLinkDeCartao(index, cobranca) {
    setPagamentos(prev => confirmarLinkCartao(prev, index, cobranca));
  }

  function recusarPagamento(index) {
    setPagamentos(prev => recusarPagamentoPendente(prev, index));
  }

  function removerPagamento(index) {
    protegerPix(pagamentos[index]?.forma_pagamento === 'pix' ? 'remover este Pix' : 'remover este pagamento de cartão', () => setPagamentos(prev => removerPagamentoDaLista(prev, index)), {
      descarta: pagamentoDoGateway(pagamentos[index]) && pagamentos[index]?.status !== STATUS_PAGAMENTO.RECUSADO,
    });
  }

  function limparVenda() {
    clearCart();
    setPagamentos([]);
    setClienteId('');
    setDesconto('0');
    setJuros('0');
  }

  /* --- Finalize --- */
  async function finalizeSale() {
    if (cart.length === 0 || saving || caixaPdv.bloqueia) return;

    setSaving(true);
    setSaveError('');

    try {
      if (total <= 0) throw new Error('O total da venda deve ser maior que zero.');
      if (!resumoPagamento.podeFinalizar) {
        throw new Error(resumoPagamento.excedente
          ? `Os pagamentos excedem o total em ${formatarMoeda(Math.abs(saldoPagamento))}. Remova ou ajuste um pagamento.`
          : resumoPagamento.aguardando
            ? 'Há pagamento aguardando confirmação. Confirme o recebimento ou remova o pagamento.'
            : `Falta distribuir ${formatarMoeda(Math.abs(saldoPagamento))} entre os pagamentos.`);
      }

      if (!saleIdempotencyKeyRef.current) {
        saleIdempotencyKeyRef.current = crypto.randomUUID();
      }

      const venda = await criarVenda({
        canal: 'loja_fisica',
        cliente_id: clienteId ? Number(clienteId) : undefined,
        itens: buildVendaItens(cart, localId),
        pagamentos: pagamentosParaEnvio(pagamentos),
        desconto: Number(desconto || 0),
        juros: Number(juros || 0),
        idempotencyKey: saleIdempotencyKeyRef.current,
      });

      saleIdempotencyKeyRef.current = null;
      if (localId) setSaldos(prev => reduzirSaldosAposVenda(prev, venda.itens));
      else setProdutos(prev => reduceEstoqueAposVenda(prev, venda.itens));
      setSaleTotal(Number(venda.total));
      setSaleSuccess(true);
      limparVenda();
      setTimeout(() => setSaleSuccess(false), 2500);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : err.message || 'Não foi possível finalizar a venda. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`page-content venda-page${mostrarFaixaCarrinho ? ' venda-page--com-faixa' : ''}`}>
      <ConfirmDialog
        open={acaoPendente !== null}
        title={acaoPendente?.title}
        message={acaoPendente?.message}
        confirmLabel={acaoPendente?.confirmLabel}
        tone={acaoPendente?.tone}
        onConfirm={confirmar}
        onCancel={cancelar}
      />

      {blocker.state === 'blocked' && riscoPix && (
        <ConfirmDialog
          open
          {...confirmacaoPerdaPix(riscoPix, 'sair do PDV', { cartao: riscoDeCartao })}
          tone="danger"
          cancelLabel="Continuar no PDV"
          onConfirm={() => blocker.proceed()}
          onCancel={() => blocker.reset()}
        />
      )}

      {mostrarFaixaCarrinho && (
        <button type="button" className="venda-faixa-carrinho" onClick={irParaCarrinho}>
          <span className="venda-faixa-carrinho-icone" aria-hidden="true"><ShoppingCart size={18} /></span>
          <span className="venda-faixa-carrinho-texto">
            {kitMode ? 'Montando kit' : `${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`}
            {!kitMode && <strong>{formatarMoeda(total)}</strong>}
          </span>
          <span className="venda-faixa-carrinho-acao">{kitMode ? 'Ver kit' : 'Ver carrinho'} <ChevronRight size={16} aria-hidden="true" /></span>
        </button>
      )}

      {scannerAberto && (
        <BarcodeScannerModal
          continuo
          titulo={kitMode ? 'Ler código (montando kit)' : 'Ler código de barras'}
          onDetect={adicionarProdutoLido}
          onClose={() => setScannerAberto(false)}
        />
      )}

      {blocker.state === 'blocked' && !riscoPix && (
        <ConfirmarDescarteDialog
          onContinuar={() => blocker.reset()}
          onDescartar={() => blocker.proceed()}
        />
      )}

      {/* Success overlay */}
      {saleSuccess && (
        <div className="sale-success-overlay">
          <div className="sale-success-card">
            <div className="sale-success-icon">
              <CheckCircle size={48} strokeWidth={1.5} />
            </div>
            <h2>Venda Finalizada!</h2>
            <p>Total: {formatarMoeda(saleTotal)}</p>
          </div>
        </div>
      )}

      <div className="page-header">
        <div>
          <h1 className="page-title">Nova Venda</h1>
          <p className="page-subtitle">Selecione os produtos e finalize o atendimento</p>
          {caixaPdv.visivel && (
            <p className={`text-sm venda-caixa${caixaPdv.bloqueia ? ' venda-caixa--fechado' : ''}`} role={caixaPdv.bloqueia ? 'alert' : 'status'}>
              {caixaPdv.mensagem}{caixaPdv.bloqueia && <> <Link to="/caixa">Abrir o caixa</Link></>}
            </p>
          )}
        </div>
        {opcoesLocal.length > 1 && (
          <div className="venda-local">
            <label htmlFor="venda-local" className="venda-local-label">Vender do local</label>
            <select
              id="venda-local"
              className="input-field"
              value={localId}
              onChange={e => setLocalId(e.target.value)}
              disabled={vendaEmAndamento}
            >
              {opcoesLocal.map(l => <option key={l.id} value={l.id}>{rotuloDoLocal(l)}</option>)}
            </select>
            {vendaEmAndamento && (
              <span className="venda-local-hint">Finalize ou limpe a venda para trocar o local.</span>
            )}
          </div>
        )}
      </div>

      {saldosErro && (
        <p className="text-sm venda-payment-error" role="alert">
          Não foi possível carregar o estoque do local: {saldosErro} Nenhum produto pode ser vendido até recarregar.
        </p>
      )}

      {!loading && avisoSemPreco && (
        <p className="text-sm venda-aviso-sem-preco" role="status">{avisoSemPreco}</p>
      )}

      <div className="venda-layout">
        {/* ===== LEFT COLUMN ===== */}
        <div className="venda-products-col">
          {/* Search + filter */}
          <div className="venda-search-row">
            <div className="input-icon-wrapper venda-search-input">
              <Search size={16} className="input-icon" />
              <input
                id="venda-search"
                type="text"
                className="input-field"
                placeholder="Buscar produto ou SKU..."
                value={search}
                onChange={e => { setSearch(e.target.value); setAvisoBusca(''); }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    buscarPorCodigoNaBusca();
                  }
                }}
              />
            </div>
            <button
              type="button"
              className={`btn btn-ghost venda-filter-btn${filtrosAtivos > 0 ? ' venda-filter-btn--ativo' : ''}`}
              aria-label={filtrosAtivos > 0 ? `Filtrar (${filtrosAtivos} ativo${filtrosAtivos > 1 ? 's' : ''})` : 'Filtrar'}
              aria-expanded={filtrosAbertos}
              aria-controls="venda-filtros-painel"
              onClick={() => setFiltrosAbertos(v => !v)}
            >
              <SlidersHorizontal size={16} />
              {filtrosAtivos > 0 && <span className="venda-filter-badge" aria-hidden="true">{filtrosAtivos}</span>}
            </button>
            {/* Leitor sempre ao alcance: no celular a linha de busca fica fixa no topo enquanto o catálogo rola. */}
            <button
              type="button"
              className="btn btn-primary venda-scan-btn"
              aria-label="Ler código de barras"
              title="Ler código de barras"
              onClick={() => setScannerAberto(true)}
            >
              <Barcode size={18} />
            </button>
          </div>
          {avisoBusca && <p className="text-sm venda-aviso-busca" role="alert">{avisoBusca}</p>}

          {filtrosAbertos && (
            <FiltrosVenda
              filtros={filtros}
              onChange={setFiltros}
              onLimpar={() => setFiltros(FILTROS_PADRAO)}
              ativos={filtrosAtivos}
            />
          )}

          {kitMode && (
            <div className="kit-mode-banner">
              <Layers size={14} />
              Modo kit: clique nos produtos para adicionar ao kit
            </div>
          )}

          {/* Category pills */}
          <div className="venda-categories">
            {categories.map(cat => (
              <button
                key={cat}
                className={`category-pill ${activeCategory === cat ? 'category-pill--active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {loading && (
            <div className="empty-state">
              <p className="text-sm text-secondary">Carregando produtos...</p>
            </div>
          )}

          {!loading && loadError && (
            <div className="empty-state">
              <div className="empty-state-title">Não foi possível carregar os produtos</div>
              <p className="text-sm text-secondary">{loadError}</p>
            </div>
          )}

          {/* Product list */}
          {!loading && !loadError && (
            filtered.length > 0 ? (
              <div className="venda-product-list product-grid" role="list">
                {itensVitrine.map(p => (
                  <ProductCard key={p.id} product={p} onAddToCart={p.ehGrade ? setGradeAberta : handleProductClick} rotuloEstoque estoqueRotulo={rotuloEstoque} />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-state-icon"><Search size={24} /></div>
                <div className="empty-state-title">Nenhum produto encontrado</div>
                <p className="text-sm text-secondary">Tente outro termo ou categoria</p>
              </div>
            )
          )}

          {/* Barcode button */}
          <button type="button" className="btn btn-ghost btn-full venda-barcode-btn" onClick={() => setScannerAberto(true)}>
            <Barcode size={18} />
            Ler código de barras
          </button>
        </div>

        {/* ===== RIGHT COLUMN — Cart ===== */}
        <div className="venda-cart-col card" ref={cartColRef}>
          {/* Cart header */}
          <div className="cart-header">
            <div className="cart-header-left">
              <ShoppingCart size={18} />
              <span className="cart-title">{kitMode ? 'Montando kit' : 'Carrinho'}</span>
              {!kitMode && itemCount > 0 && (
                <span className="cart-count">{itemCount}</span>
              )}
            </div>
            {!kitMode && (
              <div className="cart-header-actions">
                <button className="btn btn-ghost btn-sm cart-kit-btn" onClick={startKitMode}>
                  <Layers size={14} />
                  Montar kit
                </button>
                {cart.length > 0 && (
                  <button className="btn btn-ghost btn-sm cart-clear-btn" onClick={() => protegerPix('limpar a venda', limparVenda)}>
                    <Trash2 size={14} />
                    Limpar
                  </button>
                )}
              </div>
            )}
          </div>

          {kitMode ? (
            <>
              {/* Kit draft items */}
              <div className="cart-items">
                {kitDraft.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-state-icon"><Layers size={22} /></div>
                    <div className="empty-state-title">Nenhum componente ainda</div>
                    <p className="text-xs text-secondary">Clique nos produtos da vitrine para montar o kit</p>
                  </div>
                ) : (
                  kitDraft.map(item => (
                    <div key={item.id} className="cart-item">
                      <div
                        className="cart-item-thumb"
                        style={{ background: `linear-gradient(135deg, ${item.color}33, ${item.color}77)` }}
                      >
                        <span style={{ color: item.color, fontSize: 12, fontWeight: 800 }}>
                          {item.name.split(' ').slice(0, 2).map(w => w[0]).join('')}
                        </span>
                      </div>
                      <div className="cart-item-info">
                        <div className="cart-item-name">{item.name}</div>
                        <div className="cart-item-sku">{item.sku}</div>
                      </div>
                      <div className="cart-item-controls">
                        <button
                          className="cart-qty-btn"
                          onClick={() => setKitDraft(prev => item.qty === 1
                            ? removeFromKitDraft(prev, item.id)
                            : changeKitDraftQty(prev, item.id, -1))}
                          aria-label="Diminuir quantidade"
                        >
                          <Minus size={11} strokeWidth={3} />
                        </button>
                        <span className="cart-qty">{item.qty}</span>
                        <button
                          className="cart-qty-btn"
                          onClick={() => setKitDraft(prev => changeKitDraftQty(prev, item.id, 1))}
                          disabled={item.qty >= item.stock}
                          aria-label="Aumentar quantidade"
                        >
                          <Plus size={11} strokeWidth={3} />
                        </button>
                      </div>
                      <div className="cart-item-price">
                        {formatarMoeda(totalDaLinha(item.price, item.qty, item.base))}
                      </div>
                      <button
                        className="cart-item-remove"
                        onClick={() => setKitDraft(prev => removeFromKitDraft(prev, item.id))}
                        aria-label="Remover componente"
                      >
                        <X size={13} strokeWidth={2.5} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Kit draft summary */}
              <div className="cart-summary">
                <div className="cart-total-row">
                  <span className="cart-total-label">Total do kit ({kitDraftQtyCount} itens)</span>
                  <span className="cart-total-value">
                    {formatarMoeda(kitDraftTotal)}
                  </span>
                </div>
                <div className="kit-draft-actions">
                  <button className="btn btn-ghost" onClick={cancelKitMode}>
                    Cancelar
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={confirmKit}
                    disabled={!canConfirmKit(kitDraft)}
                  >
                    Confirmar kit
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="cart-scroll">
              {/* Cart items */}
              <div className="cart-items">
                {cart.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-state-icon">
                      <ShoppingCart size={22} />
                    </div>
                    <div className="empty-state-title">Carrinho vazio</div>
                    <p className="text-xs text-secondary">Adicione produtos ao carrinho</p>
                  </div>
                ) : (
                  cart.map(row => row.type === 'kit' ? (
                    <div key={row.kitKey} className="cart-item cart-item--kit">
                      <div className="cart-item-kit-header">
                        <div className="cart-item-thumb cart-item-thumb--kit">
                          <Layers size={16} />
                        </div>
                        <div className="cart-item-info">
                          <div className="cart-item-name">Kit ({rowQtyCount(row)} itens)</div>
                          <button
                            className="cart-kit-toggle"
                            onClick={() => toggleKitExpanded(row.kitKey)}
                          >
                            {row.expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            {row.expanded ? 'Ocultar itens' : 'Ver itens'}
                          </button>
                        </div>
                        <div className="cart-item-price">
                          {formatarMoeda(rowTotal(row))}
                        </div>
                        <button
                          className="cart-item-remove"
                          onClick={() => removeKitFromCart(row.kitKey)}
                          aria-label="Remover kit"
                        >
                          <X size={13} strokeWidth={2.5} />
                        </button>
                      </div>
                      {row.expanded && (
                        <div className="cart-kit-components">
                          {row.components.map(c => (
                            <div key={c.id} className="cart-kit-component">
                              <span className="cart-kit-component-name">{c.name}</span>
                              <span className="cart-kit-component-qty">x{c.qty}</span>
                              <span className="cart-kit-component-price">
                                {formatarMoeda(totalDaLinha(c.price, c.qty, c.base))}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div key={row.id} className="cart-item">
                      <div
                        className="cart-item-thumb"
                        style={{ background: `linear-gradient(135deg, ${row.color}33, ${row.color}77)` }}
                      >
                        <span style={{ color: row.color, fontSize: 12, fontWeight: 800 }}>
                          {row.name.split(' ').slice(0, 2).map(w => w[0]).join('')}
                        </span>
                      </div>
                      <div className="cart-item-info">
                        <div className="cart-item-name">{row.name}</div>
                        <div className="cart-item-sku">{row.sku}{row.consignado && <span className="selo-consignado">Consignado</span>}</div>
                      </div>
                      {ehPorPeso(row) ? (
                        <QuantidadePeso
                          item={row}
                          onMenos={() => (row.qty <= PASSO_PESO ? removeFromCart(row.id) : changeQty(row.id, -1))}
                          onMais={() => changeQty(row.id, 1)}
                          onDigitar={(qtd) => setQty(row.id, qtd)}
                        />
                      ) : (
                      <div className="cart-item-controls">
                        <button
                          className="cart-qty-btn"
                          onClick={() => row.qty === 1 ? removeFromCart(row.id) : changeQty(row.id, -1)}
                          aria-label="Diminuir quantidade"
                        >
                          <Minus size={11} strokeWidth={3} />
                        </button>
                        <span className="cart-qty">{row.qty}</span>
                        <button
                          className="cart-qty-btn"
                          onClick={() => changeQty(row.id, 1)}
                          disabled={row.qty >= row.stock}
                          aria-label="Aumentar quantidade"
                        >
                          <Plus size={11} strokeWidth={3} />
                        </button>
                      </div>
                      )}
                      <div className="cart-item-price">
                        {formatarMoeda(totalDaLinha(row.price, row.qty, row.base))}
                      </div>
                      <button
                        className="cart-item-remove"
                        onClick={() => removeFromCart(row.id)}
                        aria-label="Remover item"
                      >
                        <X size={13} strokeWidth={2.5} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Cliente, ajustes e pagamento */}
              <div className="cart-summary">
                <div className="venda-payment-fields">
                  <div className="input-wrapper">
                    <label className="input-label" htmlFor="venda-cliente">Cliente</label>
                    <select id="venda-cliente" className="input-field" value={clienteId} onChange={e => setClienteId(e.target.value)}>
                      <option value="">Cliente não identificado</option>
                      {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                  </div>

                  {consignadasNoCarrinho.length > 0 && (
                    <div className={`venda-consig-aviso${consignadasAbaixo.length ? ' venda-consig-aviso--perigo' : ''}`} role={consignadasAbaixo.length ? 'alert' : 'status'}>
                      {consignadasAbaixo.length > 0 && (
                        <>
                          <strong>Abaixo do repasse</strong>
                          <ul>
                            {consignadasAbaixo.map(a => (
                              <li key={a.id}>{a.nome}: vende a {formatarMoeda(a.precoEfetivo)} e o repasse é {formatarMoeda(a.repasse)}.</li>
                            ))}
                          </ul>
                          <span>A venda continua permitida; a diferença sai do seu lucro.</span>
                        </>
                      )}
                      <span>Margem estimada nas peças consignadas: <strong>{formatarMoeda(margemEstimadaConsignado(consignadasNoCarrinho))}</strong></span>
                    </div>
                  )}

                  <div className="venda-payment-adjustments">
                    <div className="input-wrapper">
                      <label className="input-label" htmlFor="venda-desconto">Desconto</label>
                      <input id="venda-desconto" className="input-field" type="number" min="0" step="0.01" value={desconto} onChange={e => setDesconto(e.target.value)} />
                    </div>
                    <div className="input-wrapper">
                      <label className="input-label" htmlFor="venda-juros">Juros</label>
                      <input id="venda-juros" className="input-field" type="number" min="0" step="0.01" value={juros} onChange={e => setJuros(e.target.value)} />
                    </div>
                  </div>

                  {total > 0 && (
                    <PagamentoPDV
                      resumo={resumoPagamento}
                      pagamentos={pagamentos}
                      temCliente={Boolean(clienteId)}
                      clienteTelefone={clientes.find(c => String(c.id) === String(clienteId))?.telefone}
                      onAdicionar={adicionarPagamento}
                      onConfirmarPendente={confirmarPagamento}
                      onRecusarPendente={recusarPagamento}
                      onRemover={removerPagamento}
                      criarCobrancaPix={pixGatewayAtivo ? criarCobrancaPix : undefined}
                      criarLinkCartao={pixGatewayAtivo ? criarLinkCartao : undefined}
                      parcelasMaximasLink={parcelasMaximasLink ?? undefined}
                      onConfirmarLinkCartao={confirmarLinkDeCartao}
                      pixManualLiberado={pixManualLiberado}
                      avisoPix={pixGatewayAtivo ? null : avisoPixIndisponivel(pixGatewayMotivo, { podeConectar: canAccessRoute(ROTA_CONEXAO_MERCADO_PAGO, user) })}
                      onGatewayIndisponivel={() => setPixGatewayAtivo(false)}
                    />
                  )}
                </div>
              </div>
              </div>

              {/* Rodapé fixo do carrinho: Pago / Restante e o Finalizar nunca saem da tela.
                  O destaque grande de Total/Restante fica no topo do PagamentoPDV. */}
              <div className={`cart-footer ${total > 0 && resumoPagamento.saldoCentavos > 0 ? 'cart-footer--inline' : ''}`}>
                {saveError && (
                  <p className="text-sm venda-payment-error" role="alert">{saveError}</p>
                )}

                <div
                  className={`venda-payment-balance ${resumoPagamento.completo && !resumoPagamento.aguardando ? 'venda-payment-balance--ok' : ''} ${total > 0 && resumoPagamento.saldoCentavos > 0 ? 'venda-payment-balance--falta' : ''} ${resumoPagamento.excedente ? 'venda-payment-balance--excess' : ''}`}
                  role="status"
                  aria-live="polite"
                >
                  {total > 0 && (
                    <>
                      <div className="venda-balance-line"><span>Pago</span><strong>{formatarMoeda(totalPagamentos)}</strong></div>
                      {resumoPagamento.aReceberCentavos > 0 && (
                        <div className="venda-balance-line">
                          <span>A receber (crediário)</span>
                          <strong>{formatarMoeda(deCentavos(resumoPagamento.aReceberCentavos))}</strong>
                        </div>
                      )}
                      <div className="venda-balance-line venda-balance-line--saldo">
                        <span>{resumoPagamento.excedente ? 'Excedente' : 'Restante'}</span>
                        <strong>{formatarMoeda(Math.abs(saldoPagamento))}</strong>
                      </div>
                      {resumoPagamento.aguardando && (
                        <div className="venda-balance-line">
                          <span>Aguardando confirmação</span>
                          <strong>{formatarMoeda(deCentavos(resumoPagamento.pendenteCentavos))}</strong>
                        </div>
                      )}
                    </>
                  )}
                  {resumoPagamento.trocoCentavos > 0 && (
                    <div className="venda-balance-line venda-balance-line--troco">
                      <span>Troco a devolver</span>
                      <strong>{formatarMoeda(deCentavos(resumoPagamento.trocoCentavos))}</strong>
                    </div>
                  )}
                  {(total <= 0 || resumoPagamento.excedente || resumoPagamento.aguardando || resumoPagamento.completo) && (
                    <p className="venda-balance-status">
                      {total <= 0
                        ? 'Adicione produtos ao carrinho'
                        : resumoPagamento.excedente
                          ? 'Pagamentos acima do total — remova ou ajuste um pagamento'
                          : resumoPagamento.aguardando
                            ? 'Aguardando confirmação do pagamento'
                            : '✓ Pagamento completo'}
                    </p>
                  )}
                </div>

                <button
                  className="btn btn-primary btn-full btn-lg cart-finalize-btn"
                  onClick={finalizeSale}
                  disabled={cart.length === 0 || saving || !resumoPagamento.podeFinalizar || caixaPdv.bloqueia}
                  id="btn-finalizar-venda"
                >
                  <CheckCircle size={18} />
                  {saving ? 'Finalizando...' : 'Finalizar Venda'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {gradeAberta && (
        <EscolherVariacaoModal
          grade={gradeAberta}
          onClose={() => setGradeAberta(null)}
          onEscolher={(variacao) => { handleProductClick(variacao); setGradeAberta(null); }}
        />
      )}
    </div>
  );
}
