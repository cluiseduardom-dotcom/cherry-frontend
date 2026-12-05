import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { pecasDoVinculo, criarDevolucao } from '../../services/consignacao';
import { validarDevolucao, chaveDaTentativa } from '../../utils/consignacao';
import '../ProductModal.css';
import '../../pages/Estoque.css';
import './Consignacao.css';

// Consignatária devolve peças não vendidas. Ao enviar, elas saem do estoque (Central) na hora; a dona confirma o recebimento.
export default function NovaDevolucaoModal({ vinculo, onFechar, onCriada }) {
  const tentativa = useRef(null);
  const [linhas, setLinhas] = useState(null);
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    pecasDoVinculo(vinculo.id)
      .then(pecas => setLinhas(pecas.filter(p => p.saldo_central > 0).map(p => ({ produto_id: p.produto_id, nome: p.nome, saldo: p.saldo_central, quantidade: '' }))))
      .catch(err => { setLinhas([]); setErro(err?.message || 'Não foi possível carregar as peças.'); });
  }, [vinculo.id]);

  const mudar = (produtoId, quantidade) => setLinhas(prev => prev.map(l => (l.produto_id === produtoId ? { ...l, quantidade } : l)));
  const todas = () => setLinhas(prev => prev.map(l => ({ ...l, quantidade: String(l.saldo) })));

  async function enviar(e) {
    e.preventDefault();
    const v = validarDevolucao(linhas ?? []);
    if (!v.valido) { setErro(v.erro); return; }
    const obs = observacao.trim();
    setSalvando(true);
    setErro('');
    try {
      const corpo = { ...v.dados, ...(obs ? { observacao: obs } : {}) };
      onCriada(await criarDevolucao(vinculo.id, corpo, chaveDaTentativa(tentativa, corpo)));
    } catch (err) {
      setErro(err?.message || 'Não foi possível registrar a devolução.');
      setSalvando(false);
    }
  }

  const pecas = (linhas ?? []).reduce((s, l) => s + (Number(l.quantidade) || 0), 0);

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !salvando && onFechar()}>
      <div className="modal-panel card transf-modal" role="dialog" aria-modal="true" aria-labelledby="devolucao-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="devolucao-titulo">Devolver peças a {vinculo.empresa_parceira.nome}</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={salvando} aria-label="Fechar"><X size={18} /></button>
        </div>
        <form onSubmit={enviar} noValidate>
          <div className="modal-body">
            {erro && <div className="modal-error" role="alert">{erro}</div>}
            {!linhas && <p className="text-sm text-secondary">Carregando...</p>}
            {linhas && linhas.length === 0 && !erro && <p className="text-sm text-secondary">Nenhuma peça desta consignação no seu estoque central.</p>}
            {linhas && linhas.length > 0 && (
              <>
                <div className="consig-devolucao-topo">
                  <span className="text-sm text-secondary">Quantas de cada peça vão voltar?</span>
                  <button type="button" className="btn btn-ghost" onClick={todas} disabled={salvando}>Devolver todas</button>
                </div>
                <div className="consig-itens">
                  {linhas.map(l => (
                    <label key={l.produto_id} className="consig-devolucao-linha">
                      <span className="consig-item-nome"><strong>{l.nome}</strong><span className="text-xs text-muted">{l.saldo} no estoque</span></span>
                      <input type="number" inputMode="numeric" min="0" max={l.saldo} step="1" className="input-field" placeholder="0"
                        value={l.quantidade} disabled={salvando} onChange={e => mudar(l.produto_id, e.target.value)} aria-label={`Quantidade de ${l.nome}`} />
                    </label>
                  ))}
                </div>
                <div className="input-wrapper">
                  <label className="input-label" htmlFor="devolucao-obs">Observação</label>
                  <textarea id="devolucao-obs" className="input-field" rows={2} maxLength={500} value={observacao} disabled={salvando} onChange={e => setObservacao(e.target.value)} />
                </div>
                <p className="modal-field-hint">As peças saem do seu estoque agora e deixam de poder ser vendidas. Se a dona não confirmar o recebimento, elas voltam para você.</p>
              </>
            )}
          </div>
          <div className="modal-footer consig-rodape">
            <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={salvando}>Voltar</button>
            <button type="submit" className="btn btn-primary" disabled={salvando || !linhas?.length}>
              {salvando ? 'Enviando...' : pecas ? `Devolver ${pecas} ${pecas === 1 ? 'peça' : 'peças'}` : 'Devolver'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
