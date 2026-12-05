import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import SeletorProduto from '../SeletorProduto';
import { listarLocais, saldosDoLocal } from '../../services/locaisEstoque';
import { criarRemessa } from '../../services/consignacao';
import { rotuloDoLocal } from '../../utils/locaisEstoque';
import { validarRemessa, calcularRepasse, lerNumero, chaveDaTentativa } from '../../utils/consignacao';
import { formatarMoeda } from '../../utils/mascaras';
import '../ProductModal.css';
import '../transferencias/Transferencias.css';
import './Consignacao.css';

// Consignante: escolhe de onde saem as peças (Central ou maleta), as peças e, se quiser, o preço de referência de
// cada uma (vazio = o preço atual da peça). As peças ficam em trânsito até o parceiro aceitar.
export default function NovaRemessaModal({ vinculo, onFechar, onCriada }) {
  const tentativa = useRef(null);
  const [locais, setLocais] = useState([]);
  const [origem, setOrigem] = useState('');
  const [saldos, setSaldos] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [escolhido, setEscolhido] = useState('');
  const [itens, setItens] = useState([]);
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    listarLocais()
      .then(l => setLocais((Array.isArray(l) ? l : []).filter(x => x.tipo === 'central' || x.tipo === 'maleta')))
      .catch(err => setErro(err?.message || 'Não foi possível carregar os locais.'));
  }, []);

  useEffect(() => {
    if (!origem) return undefined;
    let cancelado = false;
    setCarregando(true);
    saldosDoLocal(origem)
      .then(d => { if (!cancelado) setSaldos(d.items); })
      .catch(err => { if (!cancelado) { setSaldos([]); setErro(err?.message || 'Não foi possível carregar as peças da origem.'); } })
      .finally(() => { if (!cancelado) setCarregando(false); });
    return () => { cancelado = true; };
  }, [origem]);

  const disponiveis = useMemo(() => saldos.filter(s => !itens.some(i => i.produto_id === s.produto_id)), [saldos, itens]);
  const comissao = vinculo.condicoes.comissao_pct;

  function trocarOrigem(valor) {
    setOrigem(valor);
    setItens([]);
    setSaldos([]);
    setErro('');
  }

  function adicionar() {
    const s = saldos.find(x => String(x.produto_id) === escolhido);
    if (!s) return;
    setItens(prev => [...prev, { produto_id: s.produto_id, nome: s.nome, saldo: s.saldo, quantidade: 1, preco: '' }]);
    setEscolhido('');
  }

  const atualizar = (produtoId, campo, valor) => setItens(prev => prev.map(i => (i.produto_id === produtoId ? { ...i, [campo]: valor } : i)));

  async function enviar(e) {
    e.preventDefault();
    const v = validarRemessa({ origem, itens });
    if (!v.valido) { setErro(v.erro); return; }
    const obs = observacao.trim();
    setSalvando(true);
    setErro('');
    try {
      const corpo = { ...v.dados, ...(obs ? { observacao: obs } : {}) };
      const r = await criarRemessa(vinculo.id, corpo, chaveDaTentativa(tentativa, corpo));
      onCriada(r);
    } catch (err) {
      setErro(err?.message || 'Não foi possível criar a remessa.');
      setSalvando(false);
    }
  }

  const pecas = itens.reduce((s, i) => s + (Number(i.quantidade) || 0), 0);

  return (
    <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && !salvando && onFechar()}>
      <div className="modal-panel card transf-modal" role="dialog" aria-modal="true" aria-labelledby="nova-remessa-titulo" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="nova-remessa-titulo">Nova remessa para {vinculo.empresa_parceira.nome}</h2>
          <button type="button" className="modal-close" onClick={onFechar} disabled={salvando} aria-label="Fechar"><X size={18} /></button>
        </div>
        <form onSubmit={enviar} noValidate>
          <div className="modal-body">
            {erro && <div className="modal-error" role="alert">{erro}</div>}
            <div className="modal-form-grid">
              <div className="input-wrapper modal-form-span-2">
                <label className="input-label" htmlFor="nr-origem">As peças saem de *</label>
                <select id="nr-origem" className="input-field" value={origem} disabled={salvando} onChange={e => trocarOrigem(e.target.value)}>
                  <option value="">Selecione</option>
                  {locais.map(l => <option key={l.id} value={l.id}>{rotuloDoLocal(l)}</option>)}
                </select>
              </div>
              <div className="input-wrapper modal-form-span-2">
                <label className="input-label" htmlFor="nr-produto">Peças *</label>
                <div className="transf-add">
                  <SeletorProduto
                    id="nr-produto"
                    produtos={disponiveis.map(s => ({ id: s.produto_id, nome: s.nome, sku: s.sku, estoque_atual: s.saldo }))}
                    value={escolhido}
                    onChange={setEscolhido}
                    rotuloEstoque="Saldo"
                    disabled={salvando || !origem || carregando}
                    placeholder={!origem ? 'Escolha a origem primeiro' : carregando ? 'Carregando...' : disponiveis.length ? 'Digite o nome ou o código da peça' : 'Sem peças com saldo'}
                  />
                  <button type="button" className="btn btn-secondary" onClick={adicionar} disabled={salvando || !escolhido}><Plus size={16} /> Adicionar</button>
                </div>
              </div>
            </div>

            {itens.length > 0 && (
              <div className="consig-itens">
                <p className="transf-total" aria-live="polite">{itens.length} {itens.length === 1 ? 'peça diferente' : 'peças diferentes'} · {pecas} {pecas === 1 ? 'unidade' : 'unidades'}</p>
                {itens.map(i => {
                  const preco = lerNumero(i.preco);
                  return (
                    <div key={i.produto_id} className="consig-item">
                      <div className="consig-item-nome">
                        <strong>{i.nome}</strong>
                        <span className="text-xs text-muted">saldo na origem: {i.saldo}</span>
                      </div>
                      <label className="consig-item-campo">
                        <span>Qtd.</span>
                        <input type="number" min="1" step="1" className="input-field" value={i.quantidade} disabled={salvando}
                          aria-label={`Quantidade de ${i.nome}`} onChange={e => atualizar(i.produto_id, 'quantidade', e.target.value)} />
                      </label>
                      <label className="consig-item-campo">
                        <span>Preço de referência</span>
                        <input className="input-field" inputMode="decimal" placeholder="preço atual" value={i.preco} disabled={salvando}
                          aria-label={`Preço de referência de ${i.nome}`} onChange={e => atualizar(i.produto_id, 'preco', e.target.value)} />
                      </label>
                      <span className="consig-item-repasse">
                        {Number.isFinite(preco) && preco > 0 ? `você recebe ${formatarMoeda(calcularRepasse(preco, comissao))}/un.` : 'repasse pelo preço atual'}
                      </span>
                      <button type="button" className="btn btn-ghost" aria-label={`Remover ${i.nome}`} disabled={salvando}
                        onClick={() => setItens(prev => prev.filter(x => x.produto_id !== i.produto_id))}><Trash2 size={16} /></button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="input-wrapper">
              <label className="input-label" htmlFor="nr-obs">Observação (opcional)</label>
              <input id="nr-obs" className="input-field" maxLength={500} value={observacao} disabled={salvando} onChange={e => setObservacao(e.target.value)} />
            </div>
            <p className="modal-field-hint">Comissão do parceiro: {String(comissao).replace('.', ',')}% sobre a referência. As peças saem da origem agora e entram no estoque do parceiro quando ele aceitar.</p>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={salvando}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={salvando}>{salvando ? 'Enviando...' : 'Enviar remessa'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
