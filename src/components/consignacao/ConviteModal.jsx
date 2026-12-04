import { useState } from 'react';
import { X, Copy, MessageCircle, Check } from 'lucide-react';
import { criarConvite } from '../../services/consignacao';
import { FORM_CONVITE_VAZIO, PERIODICIDADES, validarConvite, textoConvite, linkWhatsapp, calcularRepasse, lerNumero } from '../../utils/consignacao';
import { formatarMoeda } from '../../utils/mascaras';
import '../ProductModal.css';
import './Consignacao.css';

// Consignante: combina as condições e recebe o código do convite (mostrado UMA vez; o backend guarda só o hash).
// Montado só quando aberto. `codigoRenovado` ({ codigo, comissao }) abre direto na tela do código (novo código de um convite).
export default function ConviteModal({ empresaNome, codigoRenovado = null, onFechar, onConcluido }) {
  const [form, setForm] = useState(FORM_CONVITE_VAZIO);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [resultado, setResultado] = useState(codigoRenovado); // { codigo, comissao }
  const [copiado, setCopiado] = useState(false);

  const exemplo = lerNumero(form.comissao);
  const exemploRepasse = Number.isFinite(exemplo) && exemplo >= 0 && exemplo < 100 ? calcularRepasse(120, exemplo) : null;

  async function enviar(e) {
    e.preventDefault();
    const v = validarConvite(form);
    if (!v.valido) { setErro(v.erro); return; }
    setSalvando(true);
    setErro('');
    try {
      const r = await criarConvite(v.dados);
      setResultado({ codigo: r.codigo, comissao: v.dados.comissao_pct });
    } catch (err) {
      setErro(err?.message || 'Não foi possível criar o convite.');
    } finally {
      setSalvando(false);
    }
  }

  const mensagem = resultado ? textoConvite({ empresa: empresaNome || 'nossa empresa', codigo: resultado.codigo, comissao: resultado.comissao }) : '';

  async function copiar() {
    try {
      await navigator.clipboard.writeText(resultado.codigo);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  function fechar() {
    if (salvando) return;
    if (resultado) onConcluido(); else onFechar();
  }

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !resultado && fechar()}>
      <div className="modal-panel card" role="dialog" aria-modal="true" aria-labelledby="convite-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="convite-titulo">{resultado ? 'Código do convite' : 'Convidar parceiro'}</h2>
          <button type="button" className="modal-close" onClick={fechar} aria-label="Fechar"><X size={18} /></button>
        </div>

        {resultado ? (
          <>
            <div className="modal-body">
              <p className="text-sm text-secondary">Envie este código ao administrador da empresa parceira. Ele vale por 7 dias e só é mostrado agora.</p>
              <div className="consig-codigo" aria-live="polite">{resultado.codigo}</div>
              <div className="consig-acoes-codigo">
                <button type="button" className="btn btn-ghost" onClick={copiar}>
                  {copiado ? <Check size={16} /> : <Copy size={16} />} {copiado ? 'Copiado' : 'Copiar código'}
                </button>
                <a className="btn btn-primary" href={linkWhatsapp(mensagem)} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={16} /> Enviar pelo WhatsApp
                </a>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary" onClick={onConcluido}>Concluir</button>
            </div>
          </>
        ) : (
          <form onSubmit={enviar} noValidate>
            <div className="modal-body">
              {erro && <div className="modal-error" role="alert">{erro}</div>}
              <div className="modal-form-grid">
                <div className="input-wrapper">
                  <label className="input-label" htmlFor="cv-comissao">Comissão do parceiro (%) *</label>
                  <input id="cv-comissao" className="input-field" inputMode="decimal" value={form.comissao} disabled={salvando}
                    onChange={e => setForm(p => ({ ...p, comissao: e.target.value }))} />
                </div>
                <div className="input-wrapper">
                  <label className="input-label" htmlFor="cv-prazo">Prazo de devolução (dias)</label>
                  <input id="cv-prazo" className="input-field" inputMode="numeric" value={form.prazo} disabled={salvando}
                    onChange={e => setForm(p => ({ ...p, prazo: e.target.value }))} />
                </div>
                <div className="input-wrapper">
                  <label className="input-label" htmlFor="cv-acerto">Acerto</label>
                  <select id="cv-acerto" className="input-field" value={form.periodicidade} disabled={salvando}
                    onChange={e => setForm(p => ({ ...p, periodicidade: e.target.value }))}>
                    {PERIODICIDADES.map(p => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
                  </select>
                </div>
                <div className="input-wrapper modal-form-span-2">
                  <label className="input-label" htmlFor="cv-obs">Observação para o parceiro (opcional)</label>
                  <input id="cv-obs" className="input-field" maxLength={500} value={form.observacao} disabled={salvando}
                    onChange={e => setForm(p => ({ ...p, observacao: e.target.value }))} />
                </div>
              </div>
              {exemploRepasse != null && (
                <p className="modal-field-hint">
                  A comissão incide sobre o preço de referência que você define em cada remessa. Ex.: peça de {formatarMoeda(120)} → você recebe {formatarMoeda(exemploRepasse)}, qualquer que seja o preço que o parceiro praticar.
                </p>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={fechar} disabled={salvando}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={salvando}>{salvando ? 'Gerando...' : 'Gerar código'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
