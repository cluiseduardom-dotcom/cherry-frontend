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
  return partes.join(' · ');
}
