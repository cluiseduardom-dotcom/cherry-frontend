// Prazo de pagamento de uma compra a prazo: em DIAS (dias_prazo) ou em MESES (meses_prazo), nunca os dois.
// Os tetos espelham o backend (limites.js: MAX_DIAS_PRAZO e MAX_MESES_PRAZO_COMPRA); quem garante é o backend.
export const UNIDADES_PRAZO = { dias: 'dias', meses: 'meses' };
export const LIMITE_PRAZO = { dias: 365, meses: 12 };

/** Erro de preenchimento do prazo, ou '' quando está válido. */
export function validarPrazo(unidade, valor) {
  const n = Number(valor);
  const nome = unidade === UNIDADES_PRAZO.meses ? 'meses' : 'dias';
  const max = LIMITE_PRAZO[nome];

  if (!Number.isInteger(n) || n <= 0) return `Informe o prazo em ${nome}.`;
  if (n > max) return `O prazo máximo é de ${max} ${nome}.`;

  return '';
}

/** Campo da API: { dias_prazo } ou { meses_prazo }. */
export function campoPrazoPayload(unidade, valor) {
  const n = Number(valor);

  return unidade === UNIDADES_PRAZO.meses ? { meses_prazo: n } : { dias_prazo: n };
}

/** "30 dias", "1 mês", "3 meses" ou '' (compra sem prazo informado, ex.: registros antigos). */
export function textoPrazoCompra(compra) {
  const meses = Number(compra?.meses_prazo);
  const dias = Number(compra?.dias_prazo);

  if (meses > 0) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
  if (dias > 0) return `${dias} ${dias === 1 ? 'dia' : 'dias'}`;

  return '';
}

// ---- Parcelamento (entrada + parcelas) -------------------------------------------------------------------------------
// ATENÇÃO: isto é só PRÉVIA para o usuário conferir antes de salvar. Quem calcula e grava as contas é o backend
// (cherry-backend, src/utils/parcelasCompra.js); a regra é a mesma: parcelas iguais em centavos, a última absorve a sobra,
// a k-ésima parcela vence em data + k x prazo, a entrada vence na data da compra.
export const LIMITE_PARCELAS = 12;

const doisDigitos = (n) => String(n).padStart(2, '0');

function partesISO(iso) {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  return { ano, mes, dia };
}

function somarDiasISO(iso, dias) {
  const { ano, mes, dia } = partesISO(iso);
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return `${d.getUTCFullYear()}-${doisDigitos(d.getUTCMonth() + 1)}-${doisDigitos(d.getUTCDate())}`;
}

function somarMesesISO(iso, meses) {
  const { ano, mes, dia } = partesISO(iso);
  const indice = mes - 1 + meses;
  const anoAlvo = ano + Math.floor(indice / 12);
  const mesAlvo = ((indice % 12) + 12) % 12 + 1;
  const ultimoDia = new Date(Date.UTC(anoAlvo, mesAlvo, 0)).getUTCDate();
  return `${anoAlvo}-${doisDigitos(mesAlvo)}-${doisDigitos(Math.min(dia, ultimoDia))}`;
}

const emCentavos = (valor) => Math.round(Number(valor) * 100);

/** Erro de preenchimento de parcelas/entrada, ou '' quando está válido. `total` é o valor da compra. */
export function validarParcelamento({ parcelas, entrada, total }) {
  const n = Number(parcelas === '' || parcelas == null ? 1 : parcelas);

  if (!Number.isInteger(n) || n < 1 || n > LIMITE_PARCELAS) return `O número de parcelas deve ser de 1 a ${LIMITE_PARCELAS}.`;

  if (entrada !== '' && entrada != null) {
    const e = Number(entrada);
    if (!(e > 0)) return 'A entrada deve ser maior que zero.';
    if (Math.abs(e * 100 - emCentavos(e)) > 1e-6) return 'A entrada deve ter no máximo 2 casas decimais.';
    if (emCentavos(e) >= emCentavos(total)) return 'A entrada deve ser menor que o total da compra.';
  }

  const saldo = emCentavos(total) - (entrada ? emCentavos(entrada) : 0);
  if (Math.floor(saldo / n) < 1) return `O saldo da compra é pequeno demais para ${n} parcelas.`;

  return '';
}

/** Campos de parcelamento do payload: só envia o que foge do padrão (1 parcela, sem entrada). */
export function camposParcelamentoPayload({ parcelas, entrada }) {
  const n = Number(parcelas === '' || parcelas == null ? 1 : parcelas);
  const e = entrada === '' || entrada == null ? 0 : Number(entrada);

  return { ...(n > 1 ? { parcelas: n } : {}), ...(e > 0 ? { entrada: e } : {}) };
}

/** Prévia das contas que o backend vai gerar: [{ rotulo, vencimento, valor }]. Vazio se algo ainda não está preenchido/válido. */
export function previaParcelas({ total, dataCompra, unidade, prazo, parcelas, entrada }) {
  const n = Number(parcelas === '' || parcelas == null ? 1 : parcelas);
  const totalCentavos = emCentavos(total);

  if (!dataCompra || !(totalCentavos > 0) || validarPrazo(unidade, prazo) || validarParcelamento({ parcelas: n, entrada, total })) return [];

  const entradaCentavos = entrada ? emCentavos(entrada) : 0;
  const saldo = totalCentavos - entradaCentavos;
  const base = Math.floor(saldo / n);
  const passo = Number(prazo);
  const parcelado = entradaCentavos > 0 || n > 1;
  const linhas = [];

  if (entradaCentavos > 0) linhas.push({ rotulo: 'Entrada', vencimento: dataCompra, valor: entradaCentavos / 100 });

  for (let k = 1; k <= n; k += 1) {
    linhas.push({
      rotulo: parcelado ? `Parcela ${k}/${n}` : 'Pagamento',
      vencimento: unidade === UNIDADES_PRAZO.meses ? somarMesesISO(dataCompra, passo * k) : somarDiasISO(dataCompra, passo * k),
      valor: (k === n ? saldo - base * (n - 1) : base) / 100,
    });
  }

  return linhas;
}

/**
 * "Entrada", "Parcela 1/2" ou "Pagamento" (compra a prazo em 1 conta, sem entrada, como sempre foi).
 * `contas` é a lista de contas da MESMA compra: com entrada, até a única parcela é "Parcela 1/1".
 */
export function rotuloParcela(conta, contas = []) {
  const numero = Number(conta?.parcela_numero);
  const total = Number(conta?.parcela_total);

  if (numero === 0) return 'Entrada';
  if (total > 1 || contas.some((c) => Number(c?.parcela_numero) === 0)) return `Parcela ${numero}/${total}`;

  return 'Pagamento';
}

export function rotuloStatusConta(status) {
  return { pendente: 'Pendente', pago: 'Paga', cancelado: 'Cancelada' }[status] || status || '—';
}
