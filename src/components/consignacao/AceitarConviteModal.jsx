import { useState } from 'react';
import { X } from 'lucide-react';
import { consultarConvite, aceitarConvite } from '../../services/consignacao';
import { descricaoCondicoes, lerNumero } from '../../utils/consignacao';
import { formatarDataHora } from '../../utils/formatarData';
import '../ProductModal.css';
import './Consignacao.css';

// Consignatária: digita o código, confere quem convida e as condições, e aceita (pode ajustar o prazo de devolução).
// Montado só quando aberto: cada abertura começa vazia.
export default function AceitarConviteModal({ onFechar, onAceito }) {
  const [codigo, setCodigo] = useState('');
  const [convite, setConvite] = useState(null);
  const [prazo, setPrazo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);


  async function consultar(e) {
    e.preventDefault();
    if (!codigo.trim()) { setErro('Digite o código recebido.'); return; }
    setEnviando(true);
    setErro('');
    try {
      const c = await consultarConvite(codigo.trim());
      setConvite(c);
      setPrazo(String(c.condicoes.prazo_devolucao_dias));
    } catch (err) {
      setErro(err?.message || 'Código inválido ou expirado.');
    } finally {
      setEnviando(false);
    }
  }

  async function aceitar() {
    const dias = lerNumero(prazo);
    if (!Number.isInteger(dias) || dias < 0 || dias > 90) { setErro('Prazo de devolução deve ser de 0 a 90 dias.'); return; }
    setEnviando(true);
    setErro('');
    try {
      const vinculo = await aceitarConvite(codigo.trim(), dias);
      onAceito(vinculo);
    } catch (err) {
      setErro(err?.message || 'Não foi possível aceitar o convite.');
      setEnviando(false);
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !enviando && onFechar()}>
      <div className="modal-panel card" role="dialog" aria-modal="true" aria-labelledby="aceitar-convite-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="aceitar-convite-titulo">Aceitar convite de consignação</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={enviando} aria-label="Fechar"><X size={18} /></button>
        </div>

        {!convite ? (
          <form onSubmit={consultar} noValidate>
            <div className="modal-body">
              {erro && <div className="modal-error" role="alert">{erro}</div>}
              <div className="input-wrapper">
                <label className="input-label" htmlFor="ac-codigo">Código recebido *</label>
                <input id="ac-codigo" className="input-field consig-codigo-input" autoComplete="off" autoCapitalize="characters"
                  placeholder="XXXXX-XXXXX" maxLength={20} value={codigo} disabled={enviando}
                  onChange={e => setCodigo(e.target.value.toUpperCase())} />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={enviando}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={enviando}>{enviando ? 'Verificando...' : 'Ver convite'}</button>
            </div>
          </form>
        ) : (
          <>
            <div className="modal-body">
              {erro && <div className="modal-error" role="alert">{erro}</div>}
              <p className="consig-parceiro">{convite.consignante.nome}</p>
              <p className="text-sm text-secondary">quer deixar peças em consignação com a sua empresa.</p>
              <ul className="consig-lista-condicoes">
                <li>{descricaoCondicoes(convite.condicoes)}</li>
                <li>Você vende pelo preço que quiser; o repasse é o preço de referência de cada peça menos a sua comissão.</li>
                {convite.condicoes.compartilha_preco_venda && <li>O parceiro verá cada venda das peças dele (peça, data e o seu preço de venda). Seus outros produtos continuam só seus.</li>}
                {convite.observacao && <li>Observação: {convite.observacao}</li>}
              </ul>
              <div className="input-wrapper">
                <label className="input-label" htmlFor="ac-prazo">Prazo de devolução do cliente (dias)</label>
                <input id="ac-prazo" className="input-field" inputMode="numeric" value={prazo} disabled={enviando}
                  onChange={e => setPrazo(e.target.value)} />
              </div>
              <p className="modal-field-hint">Convite válido até {formatarDataHora(convite.expira_em)}.</p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setConvite(null)} disabled={enviando}>Voltar</button>
              <button type="button" className="btn btn-primary" onClick={aceitar} disabled={enviando}>{enviando ? 'Aceitando...' : 'Aceitar consignação'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
