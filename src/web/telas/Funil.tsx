import { useState } from 'react'
import { type Etapa, NOME_ETAPA } from '../../core/funil.ts'
import type { Criterio, Resultado } from '../../core/resultado.ts'
import type { CreatorDaLista } from '../../server/servicos/creators.ts'
import { Avatar, dias, plural, Segmentos, seguidores, vezes } from '../comum.tsx'
import { useDados } from '../kit/api.ts'
import { dinheiro } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Cartao, Estado, Selo, Topo, Vazio } from '../kit/ui.tsx'
import { FormCreator, useMudanca } from './formularios.tsx'

const COLUNAS = ['descoberta', 'contato', 'negociacao', 'ativa', 'pausada'] as const
const SEGUINTE: Partial<Record<Etapa, Etapa>> = { descoberta: 'contato', contato: 'negociacao', negociacao: 'ativa', pausada: 'ativa' }

export function Funil() {
  const lista = useDados<CreatorDaLista[]>('/api/creators')
  const [novo, setNovo] = useState(false)
  const [arrastado, setArrastado] = useState<CreatorDaLista | null>(null)
  const [sobre, setSobre] = useState<Etapa | null>(null)
  const { mudar, dialogo } = useMudanca(lista.recarregar)
  const soltar = (para: Etapa) => {
    if (arrastado && arrastado.destinos.includes(para)) mudar(arrastado, para)
    setArrastado(null)
    setSobre(null)
  }
  return (
    <>
      <Topo titulo="Funil"><Botao tipo="primario" onClick={() => setNovo(true)}>Novo creator</Botao></Topo>
      <Destaques />
      <Estado {...lista}>
        <div className="quadro">
          {COLUNAS.map((etapa) => {
            const cartoes = (lista.dados ?? []).filter((c) => c.etapa === etapa)
              .sort((a, b) => (etapa === 'ativa' || etapa === 'pausada' ? b.vendas30 - a.vendas30 : b.dias - a.dias))
            const aceita = arrastado?.destinos.includes(etapa)
            return (
              <section key={etapa} aria-label={NOME_ETAPA[etapa]} className={`coluna coluna-${etapa}${aceita ? ' aceita' : ''}${aceita && sobre === etapa ? ' sobre' : ''}${arrastado && !aceita && arrastado.etapa !== etapa ? ' recusa' : ''}`}
                onDragOver={(e) => { if (aceita) { e.preventDefault(); setSobre(etapa) } }} onDrop={(e) => { e.preventDefault(); soltar(etapa) }}>
                <h2>{NOME_ETAPA[etapa]}<b>{cartoes.length}</b></h2>
                {cartoes.map((c) => {
                  const segue = SEGUINTE[etapa]
                  return (
                    <article key={c.id} draggable className={arrastado?.id === c.id ? 'indo' : ''}
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.arroba); setArrastado(c) }}
                      onDragEnd={() => { setArrastado(null); setSobre(null) }}>
                      <a href={`#/creators/${c.id}`} draggable={false}><Avatar id={c.id} nome={c.nome} tamanho={34} /><span><strong>{c.nome}</strong><small>{c.nicho}</small></span></a>
                      <footer>
                        {etapa === 'ativa' || etapa === 'pausada'
                          ? <><span className="valor">{dinheiro(c.vendas30)}</span>{c.atrasadas > 0 ? <Selo tom="ruim">{plural(c.atrasadas, 'atraso', 'atrasos')}</Selo> : <span className="codigo">{c.cupom}</span>}</>
                          : <><span>{seguidores(c.seguidores)}</span><span className={c.parado ? 'tom-aviso' : ''} title={c.parado ? 'Conversa parada' : undefined}>{dias(c.dias)}</span></>}
                        {segue && <button type="button" className="avancar" title={NOME_ETAPA[segue]} aria-label={`Mover ${c.nome} para ${NOME_ETAPA[segue]}`} onClick={() => mudar(c, segue)}>→</button>}
                      </footer>
                    </article>
                  )
                })}
                {!cartoes.length && <p className="mudo">Vazio</p>}
              </section>
            )
          })}
        </div>
      </Estado>
      {novo && <FormCreator aoFechar={() => setNovo(false)} aoSalvar={(id) => ir(`/creators/${id}`)} />}
      {dialogo}
    </>
  )
}

type Destaque = Resultado & { nome: string; posicao: number; parte: number; retorno: number | null }

/** Os anéis são a leitura: quanto o arco fecha é quanto a pessoa fez perto do primeiro lugar. */
function Destaques() {
  const [criterio, setCriterio] = useState<Criterio>('vendas')
  const [periodo, setPeriodo] = useState(30)
  const { dados, erro } = useDados<Destaque[]>(`/api/destaques?criterio=${criterio}&dias=${periodo}`)
  const valor = (d: Destaque) => (criterio === 'vendas' ? dinheiro(d.vendas) : criterio === 'pedidos' ? plural(d.pedidos, 'pedido', 'pedidos') : vezes(d.retorno!))
  const nota = (d: Destaque) => (criterio === 'vendas' ? (d.retorno ? `retorno ${vezes(d.retorno)}` : 'sem custo') : criterio === 'pedidos' ? dinheiro(d.vendas) : `custo ${dinheiro(d.custo)}`)
  return (
    <Cartao className="destaques" titulo="Destaques" acao={
      <div className="linha-flex">
        <Segmentos rotulo="Critério" atual={criterio} aoTrocar={setCriterio} itens={[{ id: 'vendas', rotulo: 'Vendas' }, { id: 'retorno', rotulo: 'Retorno' }, { id: 'pedidos', rotulo: 'Pedidos' }]} />
        <Segmentos rotulo="Período" atual={periodo} aoTrocar={setPeriodo} itens={[{ id: 30, rotulo: '30 dias' }, { id: 90, rotulo: '90 dias' }]} />
      </div>}>
      {erro ? <div className="erro" role="alert">{erro}</div> : !dados ? <div className="carregando" role="status" aria-label="Carregando"><i /></div> : !dados.length ? <Vazio>Sem vendas no período</Vazio> : (
        <ol className="aneis">
          {dados.map((d) => {
            const t = d.posicao === 1 ? 104 : d.posicao <= 3 ? 86 : 68
            return (
              <li key={d.creatorId}>
                <a href={`#/creators/${d.creatorId}`}>
                  <span className="anel" style={{ width: t, height: t }}>
                    <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /><circle className="arco" cx="50" cy="50" r="46" pathLength="100" strokeDasharray={`${d.parte * 100} 100`} /></svg>
                    <Avatar id={d.creatorId} nome={d.nome} tamanho={t - 18} />
                    <b>{d.posicao}</b>
                  </span>
                  <strong>{d.nome.split(' ')[0]}</strong><span className="valor">{valor(d)}</span><small>{nota(d)}</small>
                </a>
              </li>
            )
          })}
        </ol>
      )}
    </Cartao>
  )
}
