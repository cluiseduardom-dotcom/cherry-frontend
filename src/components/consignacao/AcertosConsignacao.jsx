import { useEffect, useState } from 'react';
import { Scale } from 'lucide-react';
import { listarAcertos } from '../../services/consignacao';
import { STATUS_ACERTO, FILTROS_ACERTO } from '../../utils/consignacao';
import { formatarMoeda } from '../../utils/mascaras';
import { formatarData } from '../../utils/formatarData';
import '../../pages/Estoque.css';
import './Consignacao.css';

const TOM_BADGE = { warning: 'badge-warning', success: 'badge-success', danger: 'badge-danger', neutral: '' };

// Lista de acertos das duas pontas (o backend ordena: aguardando, contestados, confirmados, demais).
export default function AcertosConsignacao({ versao = 0, onAbrir }) {
  const [status, setStatus] = useState('');
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let cancelado = false;
    listarAcertos({ status: status || undefined, pageSize: 50 })
      .then(d => { if (!cancelado) { setDados(d); setErro(''); } })
      .catch(err => { if (!cancelado) setErro(err?.message || 'Não foi possível carregar os acertos.'); });
    return () => { cancelado = true; };
  }, [status, versao]);

  return (
    <section className="consig-secao">
      <h2 className="section-title">Acertos</h2>
      <div className="estoque-filter-pills">
        {FILTROS_ACERTO.map(f => (
          <button key={f.key || 'todos'} type="button" className={`category-pill ${status === f.key ? 'category-pill--active' : ''}`} onClick={() => setStatus(f.key)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="card">
        {erro && <div className="empty-state"><p className="text-sm text-secondary">{erro}</p></div>}
        {!erro && !dados && <div className="empty-state"><p className="text-sm text-secondary">Carregando...</p></div>}
        {!erro && dados && dados.items.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-icon"><Scale size={24} /></div>
            <div className="empty-state-title">Nenhum acerto {status ? 'nesta situação' : 'ainda'}</div>
            <p className="text-sm text-secondary">Quem envia as peças fecha o acerto do período no cartão do parceiro; quem vende confirma aqui.</p>
          </div>
        )}
        {!erro && dados && dados.items.length > 0 && (
          <div className="consig-tabela-rolagem">
            <table className="estoque-table">
              <thead>
                <tr><th>#</th><th>Parceiro</th><th>Vendas até</th><th>Vence</th><th>Valor</th><th>Status</th></tr>
              </thead>
              <tbody>
                {dados.items.map(a => {
                  const s = STATUS_ACERTO[a.status];
                  return (
                    <tr key={a.id} className="estoque-row transf-linha" onClick={() => onAbrir(a.id)}>
                      <td><button type="button" className="btn btn-ghost transf-abrir" onClick={e => { e.stopPropagation(); onAbrir(a.id); }}>#{a.id}</button></td>
                      <td>{a.empresa_parceira.nome}<span className="text-xs text-muted"> · {a.papel === 'consignante' ? 'a receber' : 'a pagar'}</span></td>
                      <td>{formatarData(a.data_corte)}</td>
                      <td>{formatarData(a.data_vencimento)}</td>
                      <td>{formatarMoeda(a.total)}</td>
                      <td><span className={`badge ${TOM_BADGE[s?.tom] ?? ''}`}>{s?.rotulo ?? a.status}</span></td>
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
