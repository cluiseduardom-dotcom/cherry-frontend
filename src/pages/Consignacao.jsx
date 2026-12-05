import { useCallback, useEffect, useState } from 'react';
import { Handshake, Send, KeyRound, PackagePlus, RefreshCw, Inbox, Scale, Undo2 } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { listarVinculos, listarRemessas, renovarConvite, cancelarVinculo, encerrarVinculo, resumoVinculo } from '../services/consignacao';
import { obterDadosEmpresa } from '../services/empresa';
import { STATUS_VINCULO, STATUS_REMESSA, agruparVinculos, descricaoCondicoes, textoResumo, sinaisDoVinculo } from '../utils/consignacao';
import { formatarMoeda } from '../utils/mascaras';
import { formatarDataHora } from '../utils/formatarData';
import ConviteModal from '../components/consignacao/ConviteModal';
import AceitarConviteModal from '../components/consignacao/AceitarConviteModal';
import NovaRemessaModal from '../components/consignacao/NovaRemessaModal';
import RemessaDetalheModal from '../components/consignacao/RemessaDetalheModal';
import MotivoDialog from '../components/consignacao/MotivoDialog';
import EventosConsignacao from '../components/consignacao/EventosConsignacao';
import AcertosConsignacao from '../components/consignacao/AcertosConsignacao';
import FecharAcertoModal from '../components/consignacao/FecharAcertoModal';
import AcertoDetalheModal from '../components/consignacao/AcertoDetalheModal';
import DevolucoesConsignacao from '../components/consignacao/DevolucoesConsignacao';
import NovaDevolucaoModal from '../components/consignacao/NovaDevolucaoModal';
import DevolucaoDetalheModal from '../components/consignacao/DevolucaoDetalheModal';
import './Estoque.css';
import '../components/consignacao/Consignacao.css';

const TOM_BADGE = { warning: 'badge-warning', success: 'badge-success', danger: 'badge-danger', neutral: '' };
const FILTROS_REMESSA = [{ key: 'pendente', label: 'Aguardando aceite' }, { key: '', label: 'Todas' }];
const MENSAGEM_ACERTO = {
  confirmado: 'Acerto confirmado: o valor entrou nas suas contas a pagar.',
  contestado: 'Acerto contestado: o parceiro vê o motivo.',
  cancelado: 'Acerto cancelado: as vendas voltam a ficar em aberto.',
  recebido: 'Recebimento registrado.',
};
const MENSAGEM_DEVOLUCAO = {
  recebida: 'Peças recebidas: entraram no seu estoque.',
  recusada: 'Devolução recusada: as peças voltaram ao estoque do parceiro.',
  cancelada: 'Devolução cancelada: as peças voltaram ao seu estoque.',
};

// Consignação entre empresas do VERTUMNO (só admin; funcionalidade `consignacao`). A mesma tela serve às duas pontas:
// quem envia peças (convida, monta remessas) e quem recebe (aceita o convite e as remessas). O backend decide o papel.
export default function Consignacao() {
  const toast = useToast();
  const [vinculos, setVinculos] = useState([]);
  const [remessas, setRemessas] = useState({ items: [], total: 0, totalPages: 1 });
  const [filtro, setFiltro] = useState('pendente');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [empresaNome, setEmpresaNome] = useState('');
  const [resumos, setResumos] = useState({});
  const [versao, setVersao] = useState(0);

  const [conviteAberto, setConviteAberto] = useState(false);
  const [codigoRenovado, setCodigoRenovado] = useState(null);
  const [aceitarAberto, setAceitarAberto] = useState(false);
  const [remessaPara, setRemessaPara] = useState(null);
  const [remessaAberta, setRemessaAberta] = useState(null);
  const [motivo, setMotivo] = useState(null); // { vinculo, acao: 'cancelar' | 'encerrar' }
  const [acertoPara, setAcertoPara] = useState(null);
  const [acertoAberto, setAcertoAberto] = useState(null);
  const [devolucaoPara, setDevolucaoPara] = useState(null);
  const [devolucaoAberta, setDevolucaoAberta] = useState(null);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const [v, r] = await Promise.all([
        listarVinculos(),
        listarRemessas({ status: filtro || undefined, pageSize: 50 }),
      ]);
      setVinculos(v.items);
      setRemessas(r);
      setVersao(n => n + 1);
      // Resumo de cada vínculo ativo (peças com o parceiro, vendidas, a acertar). Falha num resumo não derruba a tela.
      const ativos = v.items.filter(x => x.status === 'ativo');
      const lidos = await Promise.all(ativos.map(x => resumoVinculo(x.id).then(rs => [x.id, rs]).catch(() => [x.id, null])));
      setResumos(Object.fromEntries(lidos));
    } catch (err) {
      setErro(err?.message || 'Não foi possível carregar a consignação.');
    } finally {
      setCarregando(false);
    }
  }, [filtro]);

  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { obterDadosEmpresa().then(d => setEmpresaNome(d?.nome ?? '')).catch(() => {}); }, []);

  const { envio, recebo } = agruparVinculos(vinculos);

  async function renovar(v) {
    try {
      const r = await renovarConvite(v.id);
      setCodigoRenovado({ codigo: r.codigo, comissao: r.vinculo.condicoes.comissao_pct });
      setConviteAberto(true);
    } catch (err) {
      toast.error(err?.message || 'Não foi possível gerar um novo código.');
    }
  }

  async function confirmarMotivo(texto) {
    const { vinculo, acao } = motivo;
    if (acao === 'cancelar') await cancelarVinculo(vinculo.id, texto);
    else await encerrarVinculo(vinculo.id, texto);
    setMotivo(null);
    toast.success(acao === 'cancelar' ? 'Convite cancelado.' : 'Consignação encerrada.');
    carregar();
  }

  function remessaAlterada({ acao, avisos }) {
    if (acao === 'aceita') toast.success('Remessa aceita: as peças entraram no seu estoque.');
    else toast.success(acao === 'recusada' ? 'Remessa recusada: as peças voltam para quem enviou.' : 'Remessa cancelada: as peças voltaram à origem.');
    for (const aviso of avisos) toast.warning(aviso);
    carregar();
  }

  function devolucaoAlterada(acao) {
    toast.success(MENSAGEM_DEVOLUCAO[acao] ?? 'Devolução atualizada.');
    carregar();
  }

  function acertoAlterado(acao) {
    toast.success(MENSAGEM_ACERTO[acao] ?? 'Acerto atualizado.');
    carregar();
  }

  function cartao(v) {
    const status = STATUS_VINCULO[v.status];
    const ativo = v.status === 'ativo';
    const pendente = v.status === 'pendente';
    const envia = v.papel === 'consignante';
    return (
      <div key={v.id} className="card consig-vinculo">
        <div className="consig-vinculo-topo">
          <div>
            <p className="consig-parceiro">{v.empresa_parceira.nome ?? 'Convite aguardando aceite'}</p>
            <p className="text-xs text-muted">{envia ? 'Você envia peças' : 'Você recebe peças'}{v.local ? ` · local: ${v.local.nome}` : ''}</p>
          </div>
          <span className={`badge ${TOM_BADGE[status?.tom] ?? ''}`}>{status?.rotulo ?? v.status}</span>
        </div>
        <p className="text-sm text-secondary">{descricaoCondicoes(v.condicoes)}</p>
        {ativo && resumos[v.id] && (
          <div className="consig-resumo">
            <span>{textoResumo(resumos[v.id])}</span>
            <strong>{envia ? 'A receber' : 'A repassar'}: {formatarMoeda(resumos[v.id].devido_total ?? resumos[v.id].devido_em_aberto)}</strong>
          </div>
        )}
        {ativo && sinaisDoVinculo(resumos[v.id]).length > 0 && (
          <div className="consig-sinais">
            {sinaisDoVinculo(resumos[v.id]).map(s => (
              <span key={s.texto} className={`badge ${TOM_BADGE[s.tom]}`}>{s.texto}</span>
            ))}
          </div>
        )}
        {pendente && v.convite && (
          <p className="text-xs text-muted">{v.convite.expirado ? 'O código expirou: gere um novo.' : `Código válido até ${formatarDataHora(v.convite.expira_em)}.`}</p>
        )}
        {v.status === 'encerrado' && v.motivo_encerramento && <p className="text-xs text-muted">Encerrado: {v.motivo_encerramento}</p>}
        <div className="consig-vinculo-acoes">
          {ativo && envia && <button type="button" className="btn btn-primary" onClick={() => setRemessaPara(v)}><PackagePlus size={16} /> Nova remessa</button>}
          {ativo && envia && resumos[v.id]?.devido_em_aberto > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => setAcertoPara(v)}><Scale size={16} /> Fechar acerto</button>
          )}
          {ativo && !envia && resumos[v.id]?.pecas_com_parceiro > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => setDevolucaoPara(v)}><Undo2 size={16} /> Devolver peças</button>
          )}
          {pendente && envia && <button type="button" className="btn btn-ghost" onClick={() => renovar(v)}><RefreshCw size={16} /> Novo código</button>}
          {pendente && envia && <button type="button" className="btn btn-ghost" onClick={() => setMotivo({ vinculo: v, acao: 'cancelar' })}>Cancelar convite</button>}
          {ativo && <button type="button" className="btn btn-ghost" onClick={() => setMotivo({ vinculo: v, acao: 'encerrar' })}>Encerrar</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Consignação</h1>
          <p className="page-subtitle">Peças deixadas com parceiros que também usam o VERTUMNO, com remessas, aceite e repasse combinados.</p>
        </div>
        <div className="estoque-header-actions">
          <button type="button" className="btn btn-primary" onClick={() => { setCodigoRenovado(null); setConviteAberto(true); }}><Send size={16} /> Convidar parceiro</button>
          <button type="button" className="btn btn-ghost" onClick={() => setAceitarAberto(true)}><KeyRound size={16} /> Tenho um código</button>
        </div>
      </div>

      {carregando && <div className="empty-state"><p className="text-sm text-secondary">Carregando...</p></div>}

      {!carregando && erro && (
        <div className="empty-state">
          <div className="empty-state-title">Não foi possível carregar a consignação</div>
          <p className="text-sm text-secondary">{erro}</p>
        </div>
      )}

      {!carregando && !erro && vinculos.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon"><Handshake size={24} /></div>
          <div className="empty-state-title">Nenhuma consignação ainda</div>
          <p className="text-sm text-secondary">Vai deixar peças com um parceiro? Toque em “Convidar parceiro” e mande o código. Recebeu um código? Toque em “Tenho um código”.</p>
        </div>
      )}

      {!carregando && !erro && vinculos.length > 0 && (
        <>
          {envio.length > 0 && (
            <section className="consig-secao">
              <h2 className="section-title">Parceiros que vendem suas peças</h2>
              <div className="consig-grade">{envio.map(cartao)}</div>
            </section>
          )}
          {recebo.length > 0 && (
            <section className="consig-secao">
              <h2 className="section-title">Peças que você vende em consignação</h2>
              <div className="consig-grade">{recebo.map(cartao)}</div>
            </section>
          )}

          <section className="consig-secao">
            <h2 className="section-title">Remessas</h2>
            <div className="estoque-filter-pills">
              {FILTROS_REMESSA.map(f => (
                <button key={f.key || 'todas'} type="button" className={`category-pill ${filtro === f.key ? 'category-pill--active' : ''}`} onClick={() => setFiltro(f.key)}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="card">
              {remessas.items.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon"><Inbox size={24} /></div>
                  <div className="empty-state-title">{filtro === 'pendente' ? 'Nenhuma remessa aguardando aceite' : 'Nenhuma remessa ainda'}</div>
                </div>
              ) : (
                <div className="consig-tabela-rolagem">
                  <table className="estoque-table">
                    <thead>
                      <tr><th>#</th><th>Parceiro</th><th>Peças</th><th>Referência</th><th>Repasse</th><th>Status</th><th>Data</th></tr>
                    </thead>
                    <tbody>
                      {remessas.items.map(r => {
                        const s = STATUS_REMESSA[r.status];
                        return (
                          <tr key={r.id} className="estoque-row transf-linha" onClick={() => setRemessaAberta(r.id)}>
                            <td><button type="button" className="btn btn-ghost transf-abrir" onClick={e => { e.stopPropagation(); setRemessaAberta(r.id); }}>#{r.id}</button></td>
                            <td>{r.papel === 'consignataria' ? `de ${r.empresa_parceira.nome}` : `para ${r.empresa_parceira.nome}`}</td>
                            <td>{r.totais?.pecas ?? '—'}</td>
                            <td>{r.totais ? formatarMoeda(r.totais.total_referencia) : '—'}</td>
                            <td>{r.totais ? formatarMoeda(r.totais.total_repasse) : '—'}</td>
                            <td><span className={`badge ${TOM_BADGE[s?.tom] ?? ''}`}>{s?.rotulo ?? r.status}</span></td>
                            <td>{formatarDataHora(r.criado_em)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {vinculos.some(v => v.status !== 'pendente') && <DevolucoesConsignacao versao={versao} onAbrir={setDevolucaoAberta} />}
          {vinculos.some(v => v.status !== 'pendente') && <AcertosConsignacao versao={versao} onAbrir={setAcertoAberto} />}
          {vinculos.some(v => v.status !== 'pendente') && <EventosConsignacao versao={versao} />}
        </>
      )}

      {conviteAberto && <ConviteModal
        empresaNome={empresaNome}
        codigoRenovado={codigoRenovado}
        onFechar={() => setConviteAberto(false)}
        onConcluido={() => { setConviteAberto(false); carregar(); }}
      />}
      {aceitarAberto && <AceitarConviteModal
        onFechar={() => setAceitarAberto(false)}
        onAceito={v => { setAceitarAberto(false); toast.success(`Consignação com ${v.empresa_parceira.nome} ativa.`); carregar(); }}
      />}
      {remessaPara && (
        <NovaRemessaModal
          vinculo={remessaPara}
          onFechar={() => setRemessaPara(null)}
          onCriada={r => { setRemessaPara(null); toast.success(`Remessa #${r.id} enviada. Aguardando o aceite do parceiro.`); setFiltro('pendente'); carregar(); }}
        />
      )}
      {remessaAberta && <RemessaDetalheModal key={remessaAberta} id={remessaAberta} onFechar={() => setRemessaAberta(null)} onAlterada={remessaAlterada} />}
      {acertoPara && <FecharAcertoModal
        vinculo={acertoPara}
        devidoEmAberto={resumos[acertoPara.id]?.devido_em_aberto}
        onFechar={() => setAcertoPara(null)}
        onFechado={a => { setAcertoPara(null); toast.success(`Acerto #${a.id} enviado ao parceiro.`); carregar(); setAcertoAberto(a.id); }}
      />}
      {acertoAberto && <AcertoDetalheModal key={acertoAberto} id={acertoAberto} onFechar={() => setAcertoAberto(null)} onAlterado={acertoAlterado} />}
      {devolucaoPara && <NovaDevolucaoModal
        vinculo={devolucaoPara}
        onFechar={() => setDevolucaoPara(null)}
        onCriada={d => { setDevolucaoPara(null); toast.success(`Devolução #${d.id} registrada: ${d.empresa_parceira.nome} confirma quando receber.`); carregar(); }}
      />}
      {devolucaoAberta && <DevolucaoDetalheModal key={devolucaoAberta} id={devolucaoAberta} onFechar={() => setDevolucaoAberta(null)} onAlterada={devolucaoAlterada} />}
      {motivo && <MotivoDialog
        titulo={motivo?.acao === 'cancelar' ? 'Cancelar convite' : 'Encerrar consignação'}
        mensagem={motivo?.acao === 'encerrar' ? 'Só é possível encerrar sem peças com o parceiro e sem valores em aberto: receba a devolução das peças e faça o acerto antes.' : 'O código deixa de valer.'}
        rotuloConfirmar={motivo?.acao === 'cancelar' ? 'Cancelar convite' : 'Encerrar'}
        onConfirmar={confirmarMotivo}
        onFechar={() => setMotivo(null)}
      />}
    </div>
  );
}
