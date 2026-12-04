import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { obterAcerto, confirmarAcerto, contestarAcerto, cancelarAcerto, receberAcerto } from '../../services/consignacao';
import { STATUS_ACERTO, TIPOS_EVENTO, acoesAcerto, textoPagamentoAcerto } from '../../utils/consignacao';
import { hojeBrasilia } from '../../utils/bancos';
import { formatarMoeda } from '../../utils/mascaras';
import { formatarData, formatarDataHora } from '../../utils/formatarData';
import MotivoDialog from './MotivoDialog';
import '../ProductModal.css';
import '../../pages/Estoque.css';
import './Consignacao.css';

const TOM_BADGE = { warning: 'badge-warning', success: 'badge-success', danger: 'badge-danger', neutral: '' };

// Detalhe do acerto, com as peças que entraram nele. As ações dependem da ponta (acoesAcerto); o backend confere de novo.
export default function AcertoDetalheModal({ id, onFechar, onAlterado }) {
  const [acerto, setAcerto] = useState(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [motivoPara, setMotivoPara] = useState(null); // 'contestar' | 'cancelar'
  const [recebimento, setRecebimento] = useState(null); // data digitada, quando aberto

  // A página monta este modal com key={id}: cada acerto começa do zero.
  useEffect(() => {
    obterAcerto(id).then(setAcerto).catch(err => setErro(err?.message || 'Não foi possível carregar o acerto.'));
  }, [id]);

  async function executar(acao, fn) {
    setEnviando(true);
    setErro('');
    try {
      const a = await fn();
      setAcerto(a);
      setRecebimento(null);
      onAlterado(acao);
    } catch (err) {
      setErro(err?.message || 'Não foi possível concluir.');
    } finally {
      setEnviando(false);
    }
  }

  async function comMotivo(motivo) {
    const a = motivoPara === 'contestar' ? await contestarAcerto(id, motivo) : await cancelarAcerto(id, motivo);
    setAcerto(a);
    onAlterado(motivoPara === 'contestar' ? 'contestado' : 'cancelado');
    setMotivoPara(null);
  }

  const status = acerto ? STATUS_ACERTO[acerto.status] : null;
  const acoes = acoesAcerto(acerto);
  const consignataria = acerto?.papel === 'consignataria';
  const pagamento = textoPagamentoAcerto(acerto);
  const hoje = hojeBrasilia();

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !enviando && onFechar()}>
      <div className="modal-panel card transf-modal" role="dialog" aria-modal="true" aria-labelledby="acerto-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="acerto-titulo">Acerto #{id}</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={enviando} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="modal-body">
          {erro && <div className="modal-error" role="alert">{erro}</div>}
          {!acerto && !erro && <p className="text-sm text-secondary">Carregando...</p>}
          {acerto && (
            <>
              <div className="consig-remessa-cabecalho">
                <span className={`badge ${TOM_BADGE[status?.tom] ?? ''}`}>{status?.rotulo ?? acerto.status}</span>
                <span className="text-sm text-secondary">
                  {consignataria ? `De ${acerto.empresa_parceira.nome}` : `Com ${acerto.empresa_parceira.nome}`} · vendas até {formatarData(acerto.data_corte)} · vence {formatarData(acerto.data_vencimento)}
                </span>
              </div>
              <p className="consig-acerto-total">
                {['recebido', 'cancelado'].includes(acerto.status) ? 'Total' : consignataria ? 'A pagar' : 'A receber'}: {formatarMoeda(acerto.total)}
                <span className="text-sm text-secondary"> · {acerto.quantidade_eventos} {acerto.quantidade_eventos === 1 ? 'lançamento' : 'lançamentos'}</span>
              </p>
              {pagamento && <p className="text-sm text-secondary">{pagamento}</p>}
              {acerto.observacao && <p className="text-sm">Observação: {acerto.observacao}</p>}
              {acerto.motivo && <p className="text-sm text-secondary">Motivo: {acerto.motivo}</p>}

              <div className="consig-tabela-rolagem">
                <table className="estoque-table">
                  <thead>
                    <tr><th>Quando</th><th>Peça</th><th>O quê</th><th>Qtd.</th><th>Referência</th><th>Devido</th></tr>
                  </thead>
                  <tbody>
                    {(acerto.eventos ?? []).map((e, i) => (
                      <tr key={`${e.criado_em}-${i}`} className="estoque-row">
                        <td>{formatarDataHora(e.criado_em)}</td>
                        <td>{e.nome}{e.venda_id ? <span className="text-xs text-muted"> · venda #{e.venda_id}</span> : null}</td>
                        <td>{TIPOS_EVENTO[e.tipo]?.rotulo ?? e.tipo}</td>
                        <td>{e.quantidade}</td>
                        <td>{formatarMoeda(e.preco_referencia)}</td>
                        <td className={e.valor_devido < 0 ? 'consig-negativo' : undefined}>{formatarMoeda(e.valor_devido)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {acoes.includes('confirmar') && (
                <p className="modal-field-hint">Confira as vendas e perdas. Ao confirmar, o valor entra nas suas contas a pagar com o vencimento acima. Se algo não bate, conteste e explique.</p>
              )}
              {recebimento != null && acoes.includes('receber') && (
                <div className="input-wrapper">
                  <label className="input-label" htmlFor="acerto-recebido">Recebido em *</label>
                  <input id="acerto-recebido" type="date" className="input-field" max={hoje} value={recebimento} disabled={enviando} onChange={e => setRecebimento(e.target.value)} />
                </div>
              )}
            </>
          )}
        </div>
        <div className="modal-footer consig-rodape">
          {acoes.length === 0 && <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={enviando}>Fechar</button>}
          {acoes.includes('contestar') && <button type="button" className="btn btn-secondary" onClick={() => setMotivoPara('contestar')} disabled={enviando}>Contestar</button>}
          {acoes.includes('confirmar') && (
            <button type="button" className="btn btn-primary" onClick={() => executar('confirmado', () => confirmarAcerto(id))} disabled={enviando}>
              {enviando ? 'Confirmando...' : 'Confirmar e lançar a pagar'}
            </button>
          )}
          {acoes.includes('cancelar') && <button type="button" className="btn btn-secondary" onClick={() => setMotivoPara('cancelar')} disabled={enviando}>Cancelar acerto</button>}
          {acoes.includes('receber') && recebimento == null && (
            <button type="button" className="btn btn-primary" onClick={() => setRecebimento(hoje)} disabled={enviando}>Registrar recebimento</button>
          )}
          {acoes.includes('receber') && recebimento != null && (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRecebimento(null)} disabled={enviando}>Voltar</button>
              <button type="button" className="btn btn-primary" disabled={enviando || !recebimento || recebimento > hoje}
                onClick={() => executar('recebido', () => receberAcerto(id, recebimento))}>
                {enviando ? 'Salvando...' : 'Confirmar recebimento'}
              </button>
            </>
          )}
        </div>
      </div>

      {motivoPara && <MotivoDialog
        titulo={motivoPara === 'contestar' ? 'Contestar acerto' : 'Cancelar acerto'}
        mensagem={motivoPara === 'contestar' ? 'O parceiro vê o motivo e pode fechar o acerto de novo.' : 'As vendas voltam a ficar em aberto para um novo acerto.'}
        rotuloConfirmar={motivoPara === 'contestar' ? 'Contestar' : 'Cancelar acerto'}
        onConfirmar={comMotivo}
        onFechar={() => setMotivoPara(null)}
      />}
    </div>
  );
}
