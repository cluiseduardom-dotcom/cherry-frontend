import { apiFetch } from './api';

// Consignação entre empresas do VERTUMNO (backend: docs/CONSIGNACAO.md). Todas as rotas exigem admin e a
// funcionalidade `consignacao`; quem é consignante ou consignatária em cada vínculo/remessa vem no campo `papel`.

const post = (path, dados = {}, chave = null) => apiFetch(path, {
  method: 'POST',
  body: JSON.stringify(dados),
  ...(chave ? { headers: { 'Idempotency-Key': chave } } : {}),
}).then(b => b.data);

// ---- Vínculos (contrato entre as duas empresas) ----

export async function listarVinculos({ status, page = 1, pageSize = 50 } = {}) {
  const params = new URLSearchParams({ page, pageSize });
  if (status) params.set('status', status);
  const body = await apiFetch(`/consignacao/vinculos?${params.toString()}`);
  return body.data;
}

export async function obterVinculo(id) {
  const body = await apiFetch(`/consignacao/vinculos/${id}`);
  return body.data;
}

// { comissao_pct, prazo_devolucao_dias?, periodicidade_acerto?, observacao? } → { vinculo, codigo }.
// O código só aparece nesta resposta (e na renovação): o backend guarda apenas o hash.
export const criarConvite = dados => post('/consignacao/vinculos', dados);
export const renovarConvite = id => post(`/consignacao/vinculos/${id}/convite`);
export const cancelarVinculo = (id, motivo) => post(`/consignacao/vinculos/${id}/cancelar`, { motivo });
export const encerrarVinculo = (id, motivo) => post(`/consignacao/vinculos/${id}/encerrar`, { motivo });

// Consignatária: ver as condições antes de aceitar, e aceitar (podendo ajustar o prazo de devolução).
export const consultarConvite = codigo => post('/consignacao/convites/consultar', { codigo });
export const aceitarConvite = (codigo, prazoDevolucaoDias) => post('/consignacao/convites/aceitar', {
  codigo,
  ...(prazoDevolucaoDias != null ? { prazo_devolucao_dias: prazoDevolucaoDias } : {}),
});

// ---- Remessas (peças da consignante para a consignatária) ----

export async function listarRemessas({ vinculoId, status, page = 1, pageSize = 20 } = {}) {
  const params = new URLSearchParams({ page, pageSize });
  if (vinculoId) params.set('vinculo_id', vinculoId);
  if (status) params.set('status', status);
  const body = await apiFetch(`/consignacao/remessas?${params.toString()}`);
  return body.data;
}

export async function obterRemessa(id) {
  const body = await apiFetch(`/consignacao/remessas/${id}`);
  return body.data;
}

// { origem_local_id, itens: [{ produto_id, quantidade, preco_referencia? }], observacao? }
// `chave` (Idempotency-Key, opcional): repetir o envio com a mesma chave devolve a mesma remessa em vez de criar outra.
export const criarRemessa = (vinculoId, dados, chave) => post(`/consignacao/vinculos/${vinculoId}/remessas`, dados, chave);
// Resposta do aceite traz `avisos` (código de barras não copiado, SKU ocupado, empresa sem canal ativo).
export const aceitarRemessa = id => post(`/consignacao/remessas/${id}/aceitar`);
export const recusarRemessa = (id, motivo) => post(`/consignacao/remessas/${id}/recusar`, { motivo });
export const cancelarRemessa = (id, motivo) => post(`/consignacao/remessas/${id}/cancelar`, { motivo });

// ---- Vendas, estornos e perdas do parceiro (tempo real) ----

export async function listarEventos({ vinculoId, tipo, page = 1, pageSize = 30 } = {}) {
  const params = new URLSearchParams({ page, pageSize });
  if (vinculoId) params.set('vinculo_id', vinculoId);
  if (tipo) params.set('tipo', tipo);
  const body = await apiFetch(`/consignacao/eventos?${params.toString()}`);
  return body.data;
}

// { pecas_com_parceiro, valor_repasse_com_parceiro, pecas_vendidas, pecas_perdidas, devido_em_aberto }
export async function resumoVinculo(id) {
  const body = await apiFetch(`/consignacao/vinculos/${id}/resumo`);
  return body.data;
}

// ---- Acerto do período ----

// { data_corte?, data_vencimento?, observacao? } → acerto pendente (com `eventos`). Só a consignante fecha.
export const fecharAcerto = (vinculoId, dados, chave) => post(`/consignacao/vinculos/${vinculoId}/acertos`, dados, chave);

export async function listarAcertos({ vinculoId, status, page = 1, pageSize = 20 } = {}) {
  const params = new URLSearchParams({ page, pageSize });
  if (vinculoId) params.set('vinculo_id', vinculoId);
  if (status) params.set('status', status);
  const body = await apiFetch(`/consignacao/acertos?${params.toString()}`);
  return body.data;
}

export async function obterAcerto(id) {
  const body = await apiFetch(`/consignacao/acertos/${id}`);
  return body.data;
}

// Consignatária: confirmar (gera a conta a pagar dela) ou contestar. Consignante: cancelar ou registrar o recebimento.
export const confirmarAcerto = id => post(`/consignacao/acertos/${id}/confirmar`);
export const contestarAcerto = (id, motivo) => post(`/consignacao/acertos/${id}/contestar`, { motivo });
export const cancelarAcerto = (id, motivo) => post(`/consignacao/acertos/${id}/cancelar`, { motivo });
export const receberAcerto = (id, dataRecebimento) => post(`/consignacao/acertos/${id}/receber`, dataRecebimento ? { data_recebimento: dataRecebimento } : {});

// ---- Devolução de peças não vendidas (quem tem as peças cria; quem é dona recebe) ----

// Peças deste vínculo no estoque da consignatária: [{ produto_id, nome, sku, estoque_atual, saldo_central }].
export async function pecasDoVinculo(vinculoId) {
  const body = await apiFetch(`/consignacao/vinculos/${vinculoId}/pecas`);
  return body.data;
}

// { itens: [{ produto_id, quantidade }], observacao? } → devolução pendente. As peças saem do estoque na hora.
export const criarDevolucao = (vinculoId, dados, chave) => post(`/consignacao/vinculos/${vinculoId}/devolucoes`, dados, chave);

export async function listarDevolucoes({ vinculoId, status, page = 1, pageSize = 20 } = {}) {
  const params = new URLSearchParams({ page, pageSize });
  if (vinculoId) params.set('vinculo_id', vinculoId);
  if (status) params.set('status', status);
  const body = await apiFetch(`/consignacao/devolucoes?${params.toString()}`);
  return body.data;
}

export async function obterDevolucao(id) {
  const body = await apiFetch(`/consignacao/devolucoes/${id}`);
  return body.data;
}

// `recebimento` (opcional): { itens: [{ produto_id, quantidade }], motivo } quando chegou menos do que foi devolvido.
export const receberDevolucao = (id, destinoLocalId, recebimento = {}) => post(`/consignacao/devolucoes/${id}/receber`, {
  ...(destinoLocalId ? { destino_local_id: Number(destinoLocalId) } : {}),
  ...(recebimento.itens ? { itens: recebimento.itens } : {}),
  ...(recebimento.motivo ? { motivo: recebimento.motivo } : {}),
});
export const recusarDevolucao = (id, motivo) => post(`/consignacao/devolucoes/${id}/recusar`, { motivo });
export const cancelarDevolucao = (id, motivo) => post(`/consignacao/devolucoes/${id}/cancelar`, { motivo });
