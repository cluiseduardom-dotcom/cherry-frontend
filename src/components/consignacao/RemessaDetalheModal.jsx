import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { obterRemessa, aceitarRemessa, recusarRemessa, cancelarRemessa } from '../../services/consignacao';
import { STATUS_REMESSA } from '../../utils/consignacao';
import { formatarMoeda } from '../../utils/mascaras';
import { formatarDataHora } from '../../utils/formatarData';
import MotivoDialog from './MotivoDialog';
import '../ProductModal.css';
import '../../pages/Estoque.css';
import './Consignacao.css';

const TOM_BADGE = { warning: 'badge-warning', success: 'badge-success', danger: 'badge-danger', neutral: '' };

// Detalhe da remessa. Consignatária pendente: aceitar (as peças entram no estoque dela) ou recusar.
// Consignante pendente: cancelar. O backend confere de novo quem pode cada ação.
export default function RemessaDetalheModal({ id, onFechar, onAlterada }) {
  const [remessa, setRemessa] = useState(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [motivoPara, setMotivoPara] = useState(null); // 'recusar' | 'cancelar'

  // A página monta este modal com key={id}: cada remessa começa do zero.
  useEffect(() => {
    obterRemessa(id).then(setRemessa).catch(err => setErro(err?.message || 'Não foi possível carregar a remessa.'));
  }, [id]);

  async function aceitar() {
    setEnviando(true);
    setErro('');
    try {
      const r = await aceitarRemessa(id);
      setRemessa(r);
      onAlterada({ acao: 'aceita', avisos: r.avisos ?? [] });
    } catch (err) {
      setErro(err?.message || 'Não foi possível aceitar a remessa.');
    } finally {
      setEnviando(false);
    }
  }

  async function comMotivo(motivo) {
    const r = motivoPara === 'recusar' ? await recusarRemessa(id, motivo) : await cancelarRemessa(id, motivo);
    setRemessa(r);
    setMotivoPara(null);
    onAlterada({ acao: motivoPara === 'recusar' ? 'recusada' : 'cancelada', avisos: [] });
  }

  const status = remessa ? STATUS_REMESSA[remessa.status] : null;
  const pendente = remessa?.status === 'pendente';
  const consignataria = remessa?.papel === 'consignataria';

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !enviando && onFechar()}>
      <div className="modal-panel card transf-modal" role="dialog" aria-modal="true" aria-labelledby="remessa-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="remessa-titulo">Remessa #{id}</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={enviando} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="modal-body">
          {erro && <div className="modal-error" role="alert">{erro}</div>}
          {!remessa && !erro && <p className="text-sm text-secondary">Carregando...</p>}
          {remessa && (
            <>
              <div className="consig-remessa-cabecalho">
                <span className={`badge ${TOM_BADGE[status?.tom] ?? ''}`}>{status?.rotulo ?? remessa.status}</span>
                <span className="text-sm text-secondary">
                  {consignataria ? `De ${remessa.empresa_parceira.nome}` : `Para ${remessa.empresa_parceira.nome}`}
                  {remessa.origem ? ` · saiu de ${remessa.origem.nome}` : ''} · {formatarDataHora(remessa.criado_em)}
                </span>
              </div>
              {remessa.observacao && <p className="text-sm">Observação: {remessa.observacao}</p>}
              <div className="consig-tabela-rolagem">
                <table className="estoque-table">
                  <thead>
                    <tr><th>Peça</th><th>Qtd.</th><th>Referência</th><th>Repasse/un.</th><th>Repasse</th></tr>
                  </thead>
                  <tbody>
                    {remessa.itens.map(i => (
                      <tr key={`${i.nome}-${i.produto_id ?? ''}`}>
                        <td>{i.nome}{i.sku ? <span className="text-xs text-muted"> · {i.sku}</span> : null}</td>
                        <td>{i.quantidade}</td>
                        <td>{formatarMoeda(i.preco_referencia)}</td>
                        <td>{formatarMoeda(i.valor_repasse)}</td>
                        <td>{formatarMoeda(i.subtotal_repasse)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="consig-totais">
                {remessa.totais.pecas} {remessa.totais.pecas === 1 ? 'peça' : 'peças'} · referência {formatarMoeda(remessa.totais.total_referencia)} · repasse {formatarMoeda(remessa.totais.total_repasse)}
              </p>
              {pendente && consignataria && (
                <p className="modal-field-hint">Confira as peças antes de aceitar. Ao aceitar, elas entram no seu estoque com o preço de referência como preço de venda (você pode mudar depois em Precificar) e o repasse como custo.</p>
              )}
              {remessa.motivo_resolucao && <p className="text-sm text-secondary">Motivo: {remessa.motivo_resolucao}</p>}
            </>
          )}
        </div>
        <div className="modal-footer consig-rodape">
          {!pendente && <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={enviando}>Fechar</button>}
          {pendente && consignataria && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setMotivoPara('recusar')} disabled={enviando}>Recusar</button>
              <button type="button" className="btn btn-primary" onClick={aceitar} disabled={enviando}>{enviando ? 'Aceitando...' : 'Aceitar e dar entrada'}</button>
            </>
          )}
          {pendente && !consignataria && remessa && (
            <button type="button" className="btn btn-secondary" onClick={() => setMotivoPara('cancelar')} disabled={enviando}>Cancelar remessa</button>
          )}
        </div>
      </div>

      {motivoPara && <MotivoDialog
        titulo={motivoPara === 'recusar' ? 'Recusar remessa' : 'Cancelar remessa'}
        mensagem={motivoPara === 'recusar' ? 'As peças voltam para quem enviou.' : 'As peças voltam para o local de onde saíram.'}
        rotuloConfirmar={motivoPara === 'recusar' ? 'Recusar' : 'Cancelar remessa'}
        onConfirmar={comMotivo}
        onFechar={() => setMotivoPara(null)}
      />}
    </div>
  );
}
