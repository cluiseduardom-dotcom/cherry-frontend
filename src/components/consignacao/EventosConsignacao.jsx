import { useEffect, useState } from 'react';
import { Receipt, RefreshCw } from 'lucide-react';
import { listarEventos } from '../../services/consignacao';
import { TIPOS_EVENTO, FILTROS_EVENTO } from '../../utils/consignacao';
import { formatarMoeda } from '../../utils/mascaras';
import { formatarDataHora } from '../../utils/formatarData';
import '../../pages/Estoque.css';
import './Consignacao.css';

const TOM_BADGE = { success: 'badge-success', danger: 'badge-danger', neutral: '' };
const POR_PAGINA = 30;

// Vendas, cancelamentos e perdas das peças consignadas, em tempo real (gravados na hora da venda do parceiro).
// `versao` muda quando a página recarrega (ex.: depois de aceitar uma remessa), para a lista acompanhar.
export default function EventosConsignacao({ versao = 0 }) {
  const [tipo, setTipo] = useState('');
  const [page, setPage] = useState(1);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [recarregar, setRecarregar] = useState(0);

  useEffect(() => {
    let cancelado = false;
    listarEventos({ tipo: tipo || undefined, page, pageSize: POR_PAGINA })
      .then(d => { if (!cancelado) { setDados(d); setErro(''); } })
      .catch(err => { if (!cancelado) setErro(err?.message || 'Não foi possível carregar as vendas.'); });
    return () => { cancelado = true; };
  }, [tipo, page, versao, recarregar]);

  function filtrar(key) {
    setTipo(key);
    setPage(1);
  }

  return (
    <section className="consig-secao">
      <div className="consig-secao-titulo">
        <h2 className="section-title">Vendas e perdas das peças</h2>
        <button type="button" className="btn btn-ghost" onClick={() => setRecarregar(n => n + 1)} aria-label="Atualizar"><RefreshCw size={16} /> Atualizar</button>
      </div>
      <div className="estoque-filter-pills">
        {FILTROS_EVENTO.map(f => (
          <button key={f.key || 'tudo'} type="button" className={`category-pill ${tipo === f.key ? 'category-pill--active' : ''}`} onClick={() => filtrar(f.key)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="card">
        {erro && <div className="empty-state"><p className="text-sm text-secondary">{erro}</p></div>}
        {!erro && !dados && <div className="empty-state"><p className="text-sm text-secondary">Carregando...</p></div>}
        {!erro && dados && dados.items.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-icon"><Receipt size={24} /></div>
            <div className="empty-state-title">Nada por aqui ainda</div>
            <p className="text-sm text-secondary">Cada venda de peça consignada aparece aqui na hora.</p>
          </div>
        )}
        {!erro && dados && dados.items.length > 0 && (
          <div className="consig-tabela-rolagem">
            <table className="estoque-table">
              <thead>
                <tr><th>Quando</th><th>Peça</th><th>O quê</th><th>Qtd.</th><th>Preço praticado</th><th>Referência</th><th>Devido</th></tr>
              </thead>
              <tbody>
                {dados.items.map(e => {
                  const t = TIPOS_EVENTO[e.tipo];
                  return (
                    <tr key={e.id}>
                      <td>{formatarDataHora(e.criado_em)}</td>
                      <td>
                        {e.nome}
                        <span className="text-xs text-muted"> · {e.papel === 'consignante' ? e.empresa_parceira.nome : `de ${e.empresa_parceira.nome}`}{e.venda_id ? ` · venda #${e.venda_id}` : ''}</span>
                      </td>
                      <td><span className={`badge ${TOM_BADGE[t?.tom] ?? ''}`}>{t?.rotulo ?? e.tipo}</span></td>
                      <td>{e.quantidade}</td>
                      <td>{e.preco_praticado != null ? formatarMoeda(e.preco_praticado) : '—'}</td>
                      <td>{formatarMoeda(e.preco_referencia)}</td>
                      <td className={e.valor_devido < 0 ? 'consig-negativo' : undefined}>
                        {formatarMoeda(e.valor_devido)}{e.acertado ? <span className="text-xs text-muted"> · acertado</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {dados && dados.totalPages > 1 && (
        <div className="estoque-filters">
          <button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Anterior</button>
          <span className="text-sm text-secondary">Página {page} de {dados.totalPages}</span>
          <button type="button" className="btn btn-ghost" disabled={page >= dados.totalPages} onClick={() => setPage(p => p + 1)}>Próxima</button>
        </div>
      )}
      <p className="consig-nota">Venda: o devido é o repasse da peça. Perda (avaria, falta na contagem): o devido é o preço de referência cheio. Venda cancelada dentro do prazo de devolução volta a zero.</p>
    </section>
  );
}
