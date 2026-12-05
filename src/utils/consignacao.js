import { novaChave } from './fiado';
// Regras de apresentação da consignação entre empresas. Sem DOM, testável.
// O backend é a autoridade (calcula e grava o repasse); aqui só a prévia e os textos.

export const PERIODICIDADES = [
  { valor: 'semanal', rotulo: 'Semanal' },
  { valor: 'quinzenal', rotulo: 'Quinzenal' },
  { valor: 'mensal', rotulo: 'Mensal' },
];

export const STATUS_VINCULO = {
  pendente: { rotulo: 'Aguardando aceite', tom: 'warning' },
  ativo: { rotulo: 'Ativo', tom: 'success' },
  cancelado: { rotulo: 'Cancelado', tom: 'neutral' },
  encerrado: { rotulo: 'Encerrado', tom: 'neutral' },
};

export const STATUS_REMESSA = {
  pendente: { rotulo: 'Aguardando aceite', tom: 'warning' },
  aceita: { rotulo: 'Aceita', tom: 'success' },
  recusada: { rotulo: 'Recusada', tom: 'danger' },
  cancelada: { rotulo: 'Cancelada', tom: 'neutral' },
};

export const FORM_CONVITE_VAZIO = { comissao: '15', prazo: '7', periodicidade: 'mensal', observacao: '' };

// Número digitado no padrão brasileiro ("15", "12,5", "1.234,56") → Number, ou NaN.
export function lerNumero(texto) {
  if (texto == null) return NaN;
  const limpo = String(texto).trim().replace(/\s/g, '');
  if (!limpo) return NaN;
  const normalizado = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
  return /^-?\d+(\.\d+)?$/.test(normalizado) ? Number(normalizado) : NaN;
}

const duasCasas = v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9;

// Repasse da peça, com a MESMA conta do backend: round(referência × (100 − comissão) / 100, 2), em centavos.
export function calcularRepasse(precoReferencia, comissaoPct) {
  const precoCentavos = Math.round(Number(precoReferencia) * 100);
  return Math.round((precoCentavos * (100 - Number(comissaoPct))) / 100) / 100;
}

export function validarConvite(form) {
  const comissao = lerNumero(form.comissao);
  if (!Number.isFinite(comissao) || comissao < 0 || comissao >= 100 || !duasCasas(comissao)) {
    return { valido: false, erro: 'Comissão deve ser um percentual de 0 a 99,99.' };
  }
  const prazo = lerNumero(form.prazo);
  if (!Number.isInteger(prazo) || prazo < 0 || prazo > 90) {
    return { valido: false, erro: 'Prazo de devolução deve ser de 0 a 90 dias.' };
  }
  if (!PERIODICIDADES.some(p => p.valor === form.periodicidade)) {
    return { valido: false, erro: 'Escolha a periodicidade do acerto.' };
  }
  const dados = { comissao_pct: comissao, prazo_devolucao_dias: prazo, periodicidade_acerto: form.periodicidade };
  const observacao = form.observacao?.trim();
  if (observacao) dados.observacao = observacao;
  return { valido: true, dados };
}

// Itens da remessa: [{ produto_id, nome, quantidade, saldo, preco }] (preco = texto digitado, vazio = preço atual).
export function validarRemessa({ origem, itens }) {
  if (!origem) return { valido: false, erro: 'Escolha de onde saem as peças.' };
  if (!itens.length) return { valido: false, erro: 'Inclua ao menos uma peça.' };

  const saida = [];
  for (const item of itens) {
    const quantidade = Number(item.quantidade);
    if (!Number.isInteger(quantidade) || quantidade < 1) return { valido: false, erro: `Quantidade inválida em ${item.nome}.` };
    if (item.saldo != null && quantidade > item.saldo) return { valido: false, erro: `${item.nome}: só há ${item.saldo} na origem.` };

    const linha = { produto_id: item.produto_id, quantidade };
    if (String(item.preco ?? '').trim()) {
      const preco = lerNumero(item.preco);
      if (!Number.isFinite(preco) || preco <= 0 || !duasCasas(preco)) return { valido: false, erro: `Preço de referência inválido em ${item.nome}.` };
      linha.preco_referencia = preco;
    }
    saida.push(linha);
  }
  return { valido: true, dados: { origem_local_id: Number(origem), itens: saida } };
}

// Mensagem pronta para mandar o código ao parceiro pelo WhatsApp (o código só é mostrado uma vez).
export function textoConvite({ empresa, codigo, comissao }) {
  return [
    `Olá! A ${empresa} quer deixar peças em consignação com você pelo VERTUMNO.`,
    `Comissão combinada: ${String(comissao).replace('.', ',')}% sobre o preço de referência de cada peça.`,
    `Para aceitar, entre no VERTUMNO como administrador, abra Consignação → "Tenho um código" e digite: ${codigo}`,
    'O código vale por 7 dias.',
  ].join('\n');
}

export function linkWhatsapp(texto) {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

// Separa os vínculos pelo papel da empresa, mais recentes primeiro (o backend já ordena: ativos, pendentes, demais).
export function agruparVinculos(vinculos = []) {
  return {
    envio: vinculos.filter(v => v.papel === 'consignante'),
    recebo: vinculos.filter(v => v.papel === 'consignataria'),
  };
}

export function descricaoCondicoes(c) {
  if (!c) return '';
  const per = PERIODICIDADES.find(p => p.valor === c.periodicidade_acerto)?.rotulo.toLowerCase() ?? c.periodicidade_acerto;
  return `Comissão ${String(c.comissao_pct).replace('.', ',')}% sobre a referência · devolução em ${c.prazo_devolucao_dias} dias · acerto ${per}`;
}

export const TIPOS_EVENTO = {
  venda: { rotulo: 'Venda', tom: 'success' },
  estorno: { rotulo: 'Venda cancelada', tom: 'neutral' },
  perda: { rotulo: 'Perda', tom: 'danger' },
};

export const FILTROS_EVENTO = [
  { key: '', label: 'Tudo' },
  { key: 'venda', label: 'Vendas' },
  { key: 'perda', label: 'Perdas' },
  { key: 'estorno', label: 'Cancelamentos' },
];

// Uma linha de resumo do vínculo, do ponto de vista de quem lê (quem envia ou quem recebe as peças).
export function textoResumo(r) {
  if (!r) return '';
  const pecas = n => `${n} ${n === 1 ? 'peça' : 'peças'}`;
  const partes = [`${pecas(r.pecas_com_parceiro)} ${r.papel === 'consignante' ? 'com o parceiro' : 'em consignação'}`];
  if (r.pecas_vendidas) partes.push(`${pecas(r.pecas_vendidas)} ${r.pecas_vendidas === 1 ? 'vendida' : 'vendidas'}`);
  if (r.pecas_perdidas) partes.push(`${pecas(r.pecas_perdidas)} ${r.pecas_perdidas === 1 ? 'perdida' : 'perdidas'}`);
  if (r.pecas_em_devolucao) partes.push(`${pecas(r.pecas_em_devolucao)} voltando`);
  return partes.join(' · ');
}

export const STATUS_ACERTO = {
  pendente: { rotulo: 'Aguardando o parceiro', tom: 'warning' },
  contestado: { rotulo: 'Contestado', tom: 'danger' },
  confirmado: { rotulo: 'Confirmado', tom: 'success' },
  recebido: { rotulo: 'Recebido', tom: 'success' },
  cancelado: { rotulo: 'Cancelado', tom: 'neutral' },
};

export const FILTROS_ACERTO = [
  { key: '', label: 'Todos' },
  { key: 'pendente', label: 'Aguardando' },
  { key: 'confirmado', label: 'A receber' },
];

export const VENCIMENTO_PADRAO_DIAS = 5;

// 'YYYY-MM-DD' + n dias, sem fuso (meio-dia UTC não vira o dia anterior em lugar nenhum).
export function somarDiasISO(dataIso, dias) {
  const d = new Date(`${dataIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

// Fechamento do acerto: corte até hoje, vencimento a partir do corte (o backend confere de novo).
export function validarFechamento(form, hoje) {
  if (!DATA_ISO.test(form.corte ?? '')) return { valido: false, erro: 'Informe até que dia entram as vendas.' };
  if (form.corte > hoje) return { valido: false, erro: 'O corte não pode ser depois de hoje.' };
  if (!DATA_ISO.test(form.vencimento ?? '')) return { valido: false, erro: 'Informe o vencimento.' };
  if (form.vencimento < form.corte) return { valido: false, erro: 'O vencimento não pode ser antes do corte.' };
  const dados = { data_corte: form.corte, data_vencimento: form.vencimento };
  const observacao = form.observacao?.trim();
  if (observacao) dados.observacao = observacao;
  return { valido: true, dados };
}

// O que cada ponta pode fazer com o acerto agora (o backend é quem garante).
export function acoesAcerto(a) {
  if (!a) return [];
  if (a.papel === 'consignataria') return a.status === 'pendente' ? ['contestar', 'confirmar'] : [];
  if (a.status === 'pendente' || a.status === 'contestado') return ['cancelar'];
  if (a.status === 'confirmado') return ['receber'];
  return [];
}

const ROTULO_PAGAMENTO = { pendente: 'em aberto', pago: 'paga', cancelado: 'cancelada' };

// Situação do dinheiro, em uma linha, do ponto de vista de quem lê.
export function textoPagamentoAcerto(a) {
  if (!a) return '';
  if (a.status === 'recebido') return `Recebido em ${a.data_recebimento.split('-').reverse().join('/')}`;
  if (a.status !== 'confirmado') return '';
  const conta = a.pagamento_parceiro ? ROTULO_PAGAMENTO[a.pagamento_parceiro.status] ?? a.pagamento_parceiro.status : null;
  if (a.papel === 'consignataria') return `Lançado em Contas a pagar${conta ? ` (${conta})` : ''}`;
  return conta ? `Conta do parceiro: ${conta}` : 'Aguardando pagamento do parceiro';
}

export const STATUS_DEVOLUCAO = {
  pendente: { rotulo: 'A caminho', tom: 'warning' },
  recebida: { rotulo: 'Recebida', tom: 'success' },
  recusada: { rotulo: 'Recusada', tom: 'danger' },
  cancelada: { rotulo: 'Cancelada', tom: 'neutral' },
};

// Linhas da devolução: [{ produto_id, nome, saldo, quantidade (texto) }]; vazias ou zero ficam de fora.
export function validarDevolucao(linhas) {
  const itens = [];
  for (const l of linhas) {
    const texto = String(l.quantidade ?? '').trim();
    if (!texto || texto === '0') continue;
    const quantidade = Number(texto);
    if (!Number.isInteger(quantidade) || quantidade < 0) return { valido: false, erro: `Quantidade inválida em ${l.nome}.` };
    if (quantidade > l.saldo) return { valido: false, erro: `${l.nome}: só há ${l.saldo} no estoque.` };
    itens.push({ produto_id: l.produto_id, quantidade });
  }
  if (!itens.length) return { valido: false, erro: 'Informe quantas peças vão voltar.' };
  return { valido: true, dados: { itens } };
}

// Linhas da devolução (uma por item de remessa FIFO) agrupadas por peça: [{ produto_id, nome, quantidade, quantidade_recebida }].
export function agruparItensDevolucao(itens) {
  const mapa = new Map();
  for (const i of itens ?? []) {
    const atual = mapa.get(i.produto_id) ?? { produto_id: i.produto_id, nome: i.nome, quantidade: 0, quantidade_recebida: null };
    atual.quantidade += i.quantidade;
    if (i.quantidade_recebida != null) atual.quantidade_recebida = (atual.quantidade_recebida ?? 0) + i.quantidade_recebida;
    mapa.set(i.produto_id, atual);
  }
  return [...mapa.values()];
}

// Recebimento: linhas [{ produto_id, nome, quantidade, recebida (texto) }]. Parcial (alguma < devolvida) exige motivo;
// nada recebido é recusa. Tudo igual ao devolvido → sem `itens` (o servidor recebe tudo).
export function validarRecebimento(linhas, motivo) {
  const itens = [];
  let parcial = false;
  for (const l of linhas) {
    const texto = String(l.recebida ?? '').trim();
    const recebida = texto === '' ? l.quantidade : Number(texto);
    if (!Number.isInteger(recebida) || recebida < 0) return { valido: false, erro: `Quantidade inválida em ${l.nome}.` };
    if (recebida > l.quantidade) return { valido: false, erro: `${l.nome}: foram devolvidas só ${l.quantidade}.` };
    if (recebida < l.quantidade) parcial = true;
    itens.push({ produto_id: l.produto_id, quantidade: recebida });
  }
  if (itens.every(i => i.quantidade === 0)) return { valido: false, erro: 'Nenhuma peça chegou? Use "Recusar".' };
  const texto = String(motivo ?? '').trim();
  if (!parcial) return { valido: true, parcial: false, dados: {} };
  if (texto.length < 3) return { valido: false, erro: 'Explique em poucas palavras o que não chegou.' };
  return { valido: true, parcial: true, dados: { itens, motivo: texto } };
}

// Locais de onde dá para devolver (Central/maleta com saldo), sem repetir: [{ local_id, nome, tipo }]. `pecas` vem de GET /vinculos/:id/pecas.
export function locaisDeOrigem(pecas) {
  const mapa = new Map();
  for (const p of pecas ?? []) {
    for (const l of p.locais ?? []) if (l.saldo > 0 && !mapa.has(l.local_id)) mapa.set(l.local_id, { local_id: l.local_id, nome: l.nome, tipo: l.tipo });
  }
  return [...mapa.values()].sort((a, b) => (b.tipo === 'central') - (a.tipo === 'central') || a.local_id - b.local_id);
}

// Linhas da devolução para o local escolhido, com o saldo daquele local.
export function linhasDoLocal(pecas, localId) {
  const alvo = Number(localId);
  return (pecas ?? []).flatMap(p => {
    const saldo = (p.locais ?? []).find(l => l.local_id === alvo)?.saldo ?? 0;
    return saldo > 0 ? [{ produto_id: p.produto_id, nome: p.nome, saldo, quantidade: '' }] : [];
  });
}

export function acoesDevolucao(d) {
  if (!d || d.status !== 'pendente') return [];
  return d.papel === 'consignante' ? ['recusar', 'receber'] : ['cancelar'];
}

// Idempotency-Key da tentativa: o mesmo conteúdo reaproveita a chave (retry, duplo clique, "tentar de novo"); conteúdo
// diferente ganha chave nova, porque o servidor recusa (422) a mesma chave com outro corpo. `ref` é um useRef do modal.
export function chaveDaTentativa(ref, corpo) {
  const resumo = JSON.stringify(corpo);
  if (!ref.current || ref.current.resumo !== resumo) ref.current = { resumo, chave: novaChave() };
  return ref.current.chave;
}

// ---- Sinais na tela (peça consignada) ----

const emCentavos = valor => Math.round(Number(valor) * 100);

// Peça consignada no carrinho do PDV cujo preço efetivo (já com o desconto geral rateado) fica abaixo do repasse. Só avisa:
// a venda continua permitida (decisão do PO). `repasse` só existe para quem vê custo; sem ele a linha não entra, e o
// vendedor nunca recebe esse número. Linhas: [{ id, name, price, qty, base, consignado, repasse }].
export function avisosAbaixoDoRepasse(linhas, desconto = 0) {
  const avulsas = linhas.filter(l => l.type !== 'kit');
  const subtotal = avulsas.reduce((s, l) => s + (Number(l.price) * Number(l.qty)) / (l.base || 1), 0);
  const fator = subtotal > 0 ? Math.max(0, (subtotal - Number(desconto || 0)) / subtotal) : 1;

  return avulsas
    .filter(l => l.consignado && l.repasse != null && Number(l.price) > 0)
    .map(l => {
      const precoEfetivo = emCentavos(Number(l.price) * fator) / 100;
      return {
        id: l.id, nome: l.name, precoEfetivo, repasse: Number(l.repasse), qty: Number(l.qty),
        margem: (emCentavos(precoEfetivo) - emCentavos(l.repasse)) / 100,
      };
    });
}

export const abaixoDoRepasse = avisos => avisos.filter(a => a.margem < 0);

// Margem estimada total das peças consignadas do carrinho = Σ (preço efetivo − repasse) × quantidade.
export function margemEstimadaConsignado(avisos) {
  return avisos.reduce((s, a) => s + Math.round(a.margem * 100) * a.qty, 0) / 100;
}

// Indicadores da Central por vínculo, a partir do resumo (sem texto quando não há nada a destacar).
export function sinaisDoVinculo(r) {
  if (!r) return [];
  const sinais = [];
  if (r.acertos_pendentes) sinais.push({ tom: 'warning', texto: `${r.acertos_pendentes} ${r.acertos_pendentes === 1 ? 'acerto esperando' : 'acertos esperando'}` });
  if (r.acertos_a_receber) sinais.push({ tom: 'success', texto: `${r.acertos_a_receber} ${r.acertos_a_receber === 1 ? 'acerto confirmado a receber' : 'acertos confirmados a receber'}` });
  if (r.pecas_paradas) sinais.push({ tom: 'danger', texto: `${r.pecas_paradas} ${r.pecas_paradas === 1 ? 'peça parada' : 'peças paradas'} há mais de 30 dias` });
  return sinais;
}
