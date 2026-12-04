import { useState } from 'react';
import { X } from 'lucide-react';
import '../ProductModal.css';

// Pede o motivo (3–300 caracteres, como o backend exige) antes de cancelar, recusar ou encerrar.
// Quem usa monta o diálogo só quando ele abre: cada abertura começa vazia.
export default function MotivoDialog({ titulo, mensagem, rotuloConfirmar = 'Confirmar', onConfirmar, onFechar }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function confirmar(e) {
    e.preventDefault();
    const texto = motivo.trim();
    if (texto.length < 3) { setErro('Escreva o motivo (ao menos 3 caracteres).'); return; }
    setEnviando(true);
    setErro('');
    try {
      await onConfirmar(texto);
    } catch (err) {
      setErro(err?.message || 'Não foi possível concluir.');
      setEnviando(false);
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !enviando && onFechar()}>
      <div className="modal-panel card" role="dialog" aria-modal="true" aria-labelledby="motivo-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="motivo-titulo">{titulo}</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={enviando} aria-label="Fechar"><X size={18} /></button>
        </div>
        <form onSubmit={confirmar} noValidate>
          <div className="modal-body">
            {erro && <div className="modal-error" role="alert">{erro}</div>}
            {mensagem && <p className="text-sm text-secondary">{mensagem}</p>}
            <div className="input-wrapper">
              <label className="input-label" htmlFor="motivo-texto">Motivo *</label>
              <textarea id="motivo-texto" className="input-field" rows={3} maxLength={300} value={motivo} disabled={enviando}
                onChange={e => setMotivo(e.target.value)} />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={enviando}>Voltar</button>
            <button type="submit" className="btn btn-primary" disabled={enviando}>{enviando ? 'Enviando...' : rotuloConfirmar}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
