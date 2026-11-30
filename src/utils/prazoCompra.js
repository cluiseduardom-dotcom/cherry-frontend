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
