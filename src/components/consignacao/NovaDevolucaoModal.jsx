import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { pecasDoVinculo, criarDevolucao } from '../../services/consignacao';
import { validarDevolucao, chaveDaTentativa, locaisDeOrigem, linhasDoLocal } from '../../utils/consignacao';
import '../ProductModal.css';
import '../../pages/Estoque.css';
import './Consignacao.css';

// Consignatária devolve peças não vendidas. Ao enviar, elas saem do estoque (Central) na hora; a dona confirma o recebimento.
export default function NovaDevolucaoModal({ vinculo, onFechar, onCriada }) {
  const tentativa = useRef(null);
  const [pecas, setPecas] = useState(null);
  const [origem, setOrigem] = useState(''); // local de onde saem as peças (Central ou maleta)
  const [linhas, setLinhas] = useState(null);
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    pecasDoVinculo(vinculo.id)
      .then(lista => {
        setPecas(lista);
        const locais = locaisDeOrigem(lista);
        const inicial = String((locais.find(l => l.tipo === 'central') ?? locais[0])?.local_id ?? '');
        setOrigem(inicial);
        setLinhas(linhasDoLocal(lista, inicial));
      })
      .catch(err => { setPecas([]); setLinhas([]); setErro(err?.message || 'Não foi possível carregar as peças.'); });
  }, [vinculo.id]);

  // Troca de local zera as quantidades: o saldo é de cada local.
  function escolherOrigem(valor) {
    setOrigem(valor);
    setLinhas(linhasDoLocal(pecas, valor));
  }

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
      const corpo = { ...v.dados, ...(origem && locais.length > 1 ? { origem_local_id: Number(origem) } : {}), ...(obs ? { observacao: obs } : {}) };
      onCriada(await criarDevolucao(vinculo.id, corpo, chaveDaTentativa(tentativa, corpo)));
    } catch (err) {
      setErro(err?.message || 'Não foi possível registrar a devolução.');
      setSalvando(false);
    }
  }

  const locais = locaisDeOrigem(pecas ?? []);
  const total = (linhas ?? []).reduce((s, l) => s + (Number(l.quantidade) || 0), 0);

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
            {!pecas && !erro && <p className="text-sm text-secondary">Carregando...</p>}
            {linhas && linhas.length === 0 && !erro && <p className="text-sm text-secondary">Nenhuma peça desta consignação neste local.</p>}
            {linhas && linhas.length > 0 && (
              <>
                {locais.length > 1 && (
                  <div className="input-wrapper">
                    <label className="input-label" htmlFor="devolucao-origem">Devolver de</label>
                    <select id="devolucao-origem" className="input-field" value={origem} disabled={salvando} onChange={e => escolherOrigem(e.target.value)}>
                      {locais.map(l => <option key={l.local_id} value={l.local_id}>{l.nome}</option>)}
                    </select>
                  </div>
                )}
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
              {salvando ? 'Enviando...' : total ? `Devolver ${total} ${total === 1 ? 'peça' : 'peças'}` : 'Devolver'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
