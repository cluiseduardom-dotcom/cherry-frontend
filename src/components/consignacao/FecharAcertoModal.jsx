import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { fecharAcerto } from '../../services/consignacao';
import { validarFechamento, somarDiasISO, VENCIMENTO_PADRAO_DIAS, chaveDaTentativa } from '../../utils/consignacao';
import { hojeBrasilia } from '../../utils/bancos';
import { formatarMoeda } from '../../utils/mascaras';
import '../ProductModal.css';

// Consignante fecha o período: junta as vendas, cancelamentos e perdas em aberto até o dia de corte e manda ao parceiro.
export default function FecharAcertoModal({ vinculo, devidoEmAberto, onFechar, onFechado }) {
  const tentativa = useRef(null);
  const hoje = hojeBrasilia();
  const [form, setForm] = useState({ corte: hoje, vencimento: somarDiasISO(hoje, VENCIMENTO_PADRAO_DIAS), observacao: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Mudar o corte arrasta o vencimento junto, mantendo a folga padrão.
  function mudarCorte(corte) {
    setForm(f => ({ ...f, corte, vencimento: corte ? somarDiasISO(corte, VENCIMENTO_PADRAO_DIAS) : f.vencimento }));
  }

  async function enviar(e) {
    e.preventDefault();
    const v = validarFechamento(form, hoje);
    if (!v.valido) { setErro(v.erro); return; }
    setEnviando(true);
    setErro('');
    try {
      onFechado(await fecharAcerto(vinculo.id, v.dados, chaveDaTentativa(tentativa, v.dados)));
    } catch (err) {
      setErro(err?.message || 'Não foi possível fechar o acerto.');
      setEnviando(false);
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !enviando && onFechar()}>
      <div className="modal-panel card" role="dialog" aria-modal="true" aria-labelledby="fechar-acerto-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="fechar-acerto-titulo">Fechar acerto com {vinculo.empresa_parceira.nome}</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={enviando} aria-label="Fechar"><X size={18} /></button>
        </div>
        <form onSubmit={enviar} noValidate>
          <div className="modal-body">
            {erro && <div className="modal-error" role="alert">{erro}</div>}
            {devidoEmAberto != null && (
              <p className="text-sm text-secondary">Em aberto hoje: <strong>{formatarMoeda(devidoEmAberto)}</strong>. O valor final é o que estiver em aberto até o dia de corte.</p>
            )}
            <div className="input-wrapper">
              <label className="input-label" htmlFor="acerto-corte">Vendas até o dia *</label>
              <input id="acerto-corte" type="date" className="input-field" max={hoje} value={form.corte} disabled={enviando} onChange={e => mudarCorte(e.target.value)} />
            </div>
            <div className="input-wrapper">
              <label className="input-label" htmlFor="acerto-vencimento">Vencimento do pagamento *</label>
              <input id="acerto-vencimento" type="date" className="input-field" min={form.corte} value={form.vencimento} disabled={enviando}
                onChange={e => setForm(f => ({ ...f, vencimento: e.target.value }))} />
            </div>
            <div className="input-wrapper">
              <label className="input-label" htmlFor="acerto-obs">Observação</label>
              <textarea id="acerto-obs" className="input-field" rows={2} maxLength={500} value={form.observacao} disabled={enviando}
                onChange={e => setForm(f => ({ ...f, observacao: e.target.value }))} />
            </div>
            <p className="modal-field-hint">O parceiro confere e confirma; ao confirmar, o valor entra nas contas a pagar dele. Vendas feitas depois do corte ficam para o próximo acerto.</p>
          </div>
          <div className="modal-footer consig-rodape">
            <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={enviando}>Voltar</button>
            <button type="submit" className="btn btn-primary" disabled={enviando}>{enviando ? 'Fechando...' : 'Fechar e enviar ao parceiro'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
