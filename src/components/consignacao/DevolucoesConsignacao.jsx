import { useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { listarDevolucoes } from '../../services/consignacao';
import { STATUS_DEVOLUCAO } from '../../utils/consignacao';
import { formatarMoeda } from '../../utils/mascaras';
import { formatarDataHora } from '../../utils/formatarData';
import '../../pages/Estoque.css';
import './Consignacao.css';

const TOM_BADGE = { warning: 'badge-warning', success: 'badge-success', danger: 'badge-danger', neutral: '' };
const FILTROS = [{ key: '', label: 'Todas' }, { key: 'pendente', label: 'A caminho' }];

// Devoluções de peças não vendidas, das duas pontas (a caminho primeiro). Some quando não há nenhuma e nenhum filtro.
export default function DevolucoesConsignacao({ versao = 0, onAbrir }) {
  const [status, setStatus] = useState('');
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let cancelado = false;
    listarDevolucoes({ status: status || undefined, pageSize: 50 })
      .then(d => { if (!cancelado) { setDados(d); setErro(''); } })
      .catch(err => { if (!cancelado) setErro(err?.message || 'Não foi possível carregar as devoluções.'); });
    return () => { cancelado = true; };
  }, [status, versao]);

  if (!erro && dados && dados.total === 0 && !status) return null;

  return (
    <section className="consig-secao">
      <h2 className="section-title">Devoluções</h2>
      <div className="estoque-filter-pills">
        {FILTROS.map(f => (
          <button key={f.key || 'todas'} type="button" className={`category-pill ${status === f.key ? 'category-pill--active' : ''}`} onClick={() => setStatus(f.key)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="card">
        {erro && <div className="empty-state"><p className="text-sm text-secondary">{erro}</p></div>}
        {!erro && !dados && <div className="empty-state"><p className="text-sm text-secondary">Carregando...</p></div>}
        {!erro && dados && dados.items.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-icon"><Undo2 size={24} /></div>
            <div className="empty-state-title">Nenhuma devolução a caminho</div>
          </div>
        )}
        {!erro && dados && dados.items.length > 0 && (
          <div className="consig-tabela-rolagem">
            <table className="estoque-table">
              <thead><tr><th>#</th><th>Parceiro</th><th>Peças</th><th>Referência</th><th>Status</th><th>Data</th></tr></thead>
              <tbody>
                {dados.items.map(d => {
                  const s = STATUS_DEVOLUCAO[d.status];
                  return (
                    <tr key={d.id} className="estoque-row transf-linha" onClick={() => onAbrir(d.id)}>
                      <td><button type="button" className="btn btn-ghost transf-abrir" onClick={e => { e.stopPropagation(); onAbrir(d.id); }}>#{d.id}</button></td>
                      <td>{d.papel === 'consignante' ? `de ${d.empresa_parceira.nome}` : `para ${d.empresa_parceira.nome}`}</td>
                      <td>{d.totais.pecas}</td>
                      <td>{formatarMoeda(d.totais.total_referencia)}</td>
                      <td><span className={`badge ${TOM_BADGE[s?.tom] ?? ''}`}>{s?.rotulo ?? d.status}</span></td>
                      <td>{formatarDataHora(d.criado_em)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
