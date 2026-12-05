import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { obterDevolucao, receberDevolucao, recusarDevolucao, cancelarDevolucao } from '../../services/consignacao';
import { listarLocais } from '../../services/locaisEstoque';
import { rotuloDoLocal } from '../../utils/locaisEstoque';
import { STATUS_DEVOLUCAO, acoesDevolucao, agruparItensDevolucao, validarRecebimento } from '../../utils/consignacao';
import { formatarMoeda } from '../../utils/mascaras';
import { formatarDataHora } from '../../utils/formatarData';
import MotivoDialog from './MotivoDialog';
import '../ProductModal.css';
import '../../pages/Estoque.css';
import './Consignacao.css';

const TOM_BADGE = { warning: 'badge-warning', success: 'badge-success', danger: 'badge-danger', neutral: '' };

// Detalhe da devolução. Dona (consignante): receber no local escolhido ou recusar. Quem devolveu: cancelar enquanto pendente.
export default function DevolucaoDetalheModal({ id, onFechar, onAlterada }) {
  const [devolucao, setDevolucao] = useState(null);
  const [locais, setLocais] = useState([]);
  const [destino, setDestino] = useState('');
  const [recebidas, setRecebidas] = useState({}); // produto_id → texto digitado; vazio = chegou tudo
  const [motivoParcial, setMotivoParcial] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [motivoPara, setMotivoPara] = useState(null); // 'recusar' | 'cancelar'

  // A página monta este modal com key={id}.
  useEffect(() => {
    obterDevolucao(id)
      .then(d => {
        setDevolucao(d);
        if (d.papel === 'consignante' && d.status === 'pendente') {
          listarLocais()
            .then(l => {
              const validos = (Array.isArray(l) ? l : []).filter(x => x.tipo === 'central' || x.tipo === 'maleta');
              setLocais(validos);
              setDestino(String(validos.find(x => x.tipo === 'central')?.id ?? validos[0]?.id ?? ''));
            })
            .catch(() => setLocais([]));
        }
      })
      .catch(err => setErro(err?.message || 'Não foi possível carregar a devolução.'));
  }, [id]);

  async function receber() {
    const v = validarRecebimento(pecas.map(p => ({ ...p, recebida: recebidas[p.produto_id] })), motivoParcial);
    if (!v.valido) { setErro(v.erro); return; }
    setEnviando(true);
    setErro('');
    try {
      setDevolucao(await receberDevolucao(id, destino || undefined, v.dados));
      onAlterada('recebida');
    } catch (err) {
      setErro(err?.message || 'Não foi possível registrar o recebimento.');
    } finally {
      setEnviando(false);
    }
  }

  async function comMotivo(motivo) {
    const d = motivoPara === 'recusar' ? await recusarDevolucao(id, motivo) : await cancelarDevolucao(id, motivo);
    setDevolucao(d);
    onAlterada(motivoPara === 'recusar' ? 'recusada' : 'cancelada');
    setMotivoPara(null);
  }

  const status = devolucao ? STATUS_DEVOLUCAO[devolucao.status] : null;
  const acoes = acoesDevolucao(devolucao);
  const consignante = devolucao?.papel === 'consignante';
  const pecas = agruparItensDevolucao(devolucao?.itens);
  const resolvida = devolucao?.status === 'recebida';
  const parcial = pecas.some(p => (recebidas[p.produto_id] ?? '') !== '' && Number(recebidas[p.produto_id]) < p.quantidade);

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !enviando && onFechar()}>
      <div className="modal-panel card transf-modal" role="dialog" aria-modal="true" aria-labelledby="dev-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="dev-titulo">Devolução #{id}</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={enviando} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="modal-body">
          {erro && <div className="modal-error" role="alert">{erro}</div>}
          {!devolucao && !erro && <p className="text-sm text-secondary">Carregando...</p>}
          {devolucao && (
            <>
              <div className="consig-remessa-cabecalho">
                <span className={`badge ${TOM_BADGE[status?.tom] ?? ''}`}>{status?.rotulo ?? devolucao.status}</span>
                <span className="text-sm text-secondary">
                  {consignante ? `De ${devolucao.empresa_parceira.nome}` : `Para ${devolucao.empresa_parceira.nome}`}
                  {devolucao.origem ? ` · saiu de ${devolucao.origem.nome}` : ''}
                  {devolucao.destino ? ` · entrou em ${devolucao.destino.nome}` : ''} · {formatarDataHora(devolucao.criado_em)}
                </span>
              </div>
              {devolucao.observacao && <p className="text-sm">Observação: {devolucao.observacao}</p>}
              {devolucao.motivo && <p className="text-sm text-secondary">Motivo: {devolucao.motivo}</p>}
              <div className="consig-tabela-rolagem">
                <table className="estoque-table">
                  <thead><tr><th>Peça</th><th>Devolvidas</th>{(acoes.includes('receber') || resolvida) && <th>Chegaram</th>}<th>Referência</th></tr></thead>
                  <tbody>
                    {pecas.map(p => {
                      const linha = devolucao.itens.find(i => i.produto_id === p.produto_id);
                      return (
                        <tr key={p.produto_id} className="estoque-row">
                          <td>{p.nome}</td>
                          <td>{p.quantidade}</td>
                          {acoes.includes('receber') && (
                            <td>
                              <input type="number" inputMode="numeric" min="0" max={p.quantidade} step="1" className="input-field" placeholder={String(p.quantidade)}
                                value={recebidas[p.produto_id] ?? ''} disabled={enviando} aria-label={`Chegaram de ${p.nome}`}
                                onChange={e => setRecebidas(prev => ({ ...prev, [p.produto_id]: e.target.value }))} />
                            </td>
                          )}
                          {resolvida && <td>{p.quantidade_recebida ?? p.quantidade}</td>}
                          <td>{formatarMoeda(linha.preco_referencia)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="consig-totais">
                {devolucao.totais.pecas} {devolucao.totais.pecas === 1 ? 'peça' : 'peças'} · referência {formatarMoeda(devolucao.totais.total_referencia)}
                {resolvida && devolucao.totais.pecas_recebidas != null && devolucao.totais.pecas_recebidas < devolucao.totais.pecas
                  ? ` · ${devolucao.totais.pecas_recebidas} recebidas, o resto voltou ao parceiro` : ''}
              </p>
              {acoes.includes('receber') && (
                <>
                  <div className="input-wrapper">
                    <label className="input-label" htmlFor="dev-destino">Guardar em</label>
                    <select id="dev-destino" className="input-field" value={destino} disabled={enviando} onChange={e => setDestino(e.target.value)}>
                      {locais.map(l => <option key={l.id} value={l.id}>{rotuloDoLocal(l)}</option>)}
                    </select>
                  </div>
                  {parcial && (
                    <div className="input-wrapper">
                      <label className="input-label" htmlFor="dev-motivo-parcial">O que aconteceu com as que não chegaram?</label>
                      <textarea id="dev-motivo-parcial" className="input-field" rows={2} maxLength={300} value={motivoParcial} disabled={enviando} onChange={e => setMotivoParcial(e.target.value)} />
                    </div>
                  )}
                  <p className="modal-field-hint">Confira as peças antes de confirmar. Se chegou menos, informe quanto chegou: o resto volta ao estoque do parceiro. Se nada chegou, recuse.</p>
                </>
              )}
            </>
          )}
        </div>
        <div className="modal-footer consig-rodape">
          {acoes.length === 0 && <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={enviando}>Fechar</button>}
          {acoes.includes('cancelar') && <button type="button" className="btn btn-secondary" onClick={() => setMotivoPara('cancelar')} disabled={enviando}>Cancelar devolução</button>}
          {acoes.includes('recusar') && <button type="button" className="btn btn-secondary" onClick={() => setMotivoPara('recusar')} disabled={enviando}>Recusar</button>}
          {acoes.includes('receber') && (
            <button type="button" className="btn btn-primary" onClick={receber} disabled={enviando}>{enviando ? 'Recebendo...' : 'Recebi as peças'}</button>
          )}
        </div>
      </div>

      {motivoPara && <MotivoDialog
        titulo={motivoPara === 'recusar' ? 'Recusar devolução' : 'Cancelar devolução'}
        mensagem="As peças voltam ao estoque de quem devolveu."
        rotuloConfirmar={motivoPara === 'recusar' ? 'Recusar' : 'Cancelar devolução'}
        onConfirmar={comMotivo}
        onFechar={() => setMotivoPara(null)}
      />}
    </div>
  );
}
