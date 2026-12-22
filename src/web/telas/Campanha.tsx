import { useState } from 'react'
import { diasEntre, somarDias } from '../../core/datas.ts'
import { type AcaoEntrega, FORMATOS, NOME_STATUS } from '../../core/entrega.ts'
import type { CampanhaDaTela, EntregaDaTela } from '../../server/servicos/campanhas.ts'
import { Avatar, diaMes, plural, TOM_ENTREGA } from '../comum.tsx'
import { api, useDados } from '../kit/api.ts'
import { data, dinheiro } from '../kit/formato.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Selo, Tabela, tentar, Topo, Vazio } from '../kit/ui.tsx'
import { FormCampanha } from './Campanhas.tsx'
import { Formulario, lerCentesimos } from './formularios.tsx'

export function Campanha({ id, aoMudar }: { id: number; aoMudar: () => void }) {
  const estado = useDados<CampanhaDaTela>(`/api/campanhas/${id}`)
  const [janela, setJanela] = useState<'editar' | 'entrega' | null>(null)
  const [aberta, setAberta] = useState<number | null>(null)
  const k = estado.dados
  if (!k) return <><h1>Campanha</h1><Estado {...estado}>{null}</Estado></>
  const recarregar = () => { void estado.recarregar(); aoMudar() }
  const entrega = k.entregas.find((e) => e.id === aberta)
  const prazo = (e: EntregaDaTela) => (e.atrasada ? plural(-e.dias, 'dia de atraso', 'dias de atraso') : e.status === 'pendente' || e.status === 'ajustes' ? (e.dias === 0 ? 'Vence hoje' : `Em ${plural(e.dias, 'dia', 'dias')}`) : '')
  return (
    <>
      <Topo titulo={k.nome} sub={`${data(k.inicio)} a ${data(k.fim)}`}>
        <Botao onClick={() => setJanela('editar')}>Editar</Botao>
        <Botao tipo="primario" onClick={() => setJanela('entrega')}>Nova entrega</Botao>
      </Topo>
      <Cartao titulo="Prazos"><Trilha k={k} aoAbrir={setAberta} /></Cartao>
      <Cartao titulo="Entregas">
        <Tabela linhas={k.entregas} chave={(e) => e.id} aoAbrir={(e) => setAberta(e.id)} vazio="Nenhuma entrega" colunas={[
          { titulo: 'Creator', ver: (e) => <span className="pessoa"><Avatar id={e.creatorId} nome={e.creator} tamanho={28} />{e.creator}</span> },
          { titulo: 'Formato', ver: (e) => e.formato },
          { titulo: 'Prazo', ver: (e) => <>{data(e.prazo)}{prazo(e) && <small className={e.atrasada ? 'tom-ruim' : ''}>{prazo(e)}</small>}</> },
          { titulo: 'Situação', ver: (e) => <Selo tom={TOM_ENTREGA[e.status]}>{NOME_STATUS[e.status]}</Selo> },
          { titulo: 'Cachê', num: true, ver: (e) => (e.cache ? dinheiro(e.cache) : <span className="mudo">Sem cachê</span>) },
          { titulo: '', num: true, ver: (e) => <Botao pequeno onClick={() => setAberta(e.id)}>{e.status === 'enviada' ? 'Revisar' : 'Abrir'}</Botao> },
        ]} />
      </Cartao>
      {k.briefing && <Cartao titulo="Briefing"><p className="briefing">{k.briefing}</p></Cartao>}
      {janela === 'editar' && <FormCampanha campanha={k} aoFechar={() => setJanela(null)} aoSalvar={recarregar} />}
      {janela === 'entrega' && <NovaEntrega k={k} aoFechar={() => setJanela(null)} aoSalvar={recarregar} />}
      {entrega && <Revisao key={entrega.id} e={entrega} aoFechar={() => setAberta(null)} aoMudar={recarregar} />}
    </>
  )
}

/** Uma linha por creator, um marco por prazo, e o dia de hoje atravessando todas. */
function Trilha({ k, aoAbrir }: { k: CampanhaDaTela; aoAbrir: (id: number) => void }) {
  const total = Math.max(1, diasEntre(k.inicio, k.fim))
  const em = (d: string) => `${(diasEntre(k.inicio, d) / total) * 100}%`
  const ativas = k.entregas.filter((e) => e.status !== 'cancelada')
  const pessoas = [...new Map(ativas.map((e) => [e.creatorId, e.creator]))]
  if (!pessoas.length) return <Vazio>Nenhum prazo</Vazio>
  const passo = Math.max(1, Math.ceil(total / 6))
  const marcas = Array.from({ length: Math.floor(total / passo) + 1 }, (_, i) => somarDias(k.inicio, i * passo))
  const noAr = k.hoje >= k.inicio && k.hoje <= k.fim
  return (
    <div className="rolagem"><div className="trilha">
      <div className="trilha-eixo"><span /><div>{marcas.map((d) => <time key={d} style={{ left: em(d) }}>{diaMes(d)}</time>)}</div></div>
      {pessoas.map(([id, nome]) => (
        <div key={id} className="trilha-linha">
          <span className="pessoa"><Avatar id={id} nome={nome} tamanho={26} />{nome.split(' ')[0]}</span>
          <div>
            {noAr && <i className="hoje" style={{ left: em(k.hoje) }} />}
            {ativas.filter((e) => e.creatorId === id).map((e) => (
              <button key={e.id} type="button" className={`marco marco-${e.atrasada ? 'atrasada' : e.status}`} style={{ left: em(e.prazo) }} onClick={() => aoAbrir(e.id)}
                aria-label={`${e.formato}, ${data(e.prazo)}, ${e.atrasada ? 'atrasada' : NOME_STATUS[e.status]}`} title={`${e.formato}, ${data(e.prazo)}`} />
            ))}
          </div>
        </div>
      ))}
      <div className="trilha-legenda">{(['aprovada', 'enviada', 'ajustes', 'pendente', 'atrasada'] as const).map((s) => <span key={s}><i className={`marco marco-${s}`} />{s === 'atrasada' ? 'Atrasada' : NOME_STATUS[s]}</span>)}{noAr && <span><i className="hoje" />Hoje</span>}</div>
    </div></div>
  )
}

function NovaEntrega({ k, aoFechar, aoSalvar }: { k: CampanhaDaTela; aoFechar: () => void; aoSalvar: () => void }) {
  const [creatorId, setCreator] = useState(k.disponiveis[0]?.id ?? 0)
  const [formato, setFormato] = useState<string>(FORMATOS[0])
  const [prazo, setPrazo] = useState(k.hoje > k.inicio && k.hoje <= k.fim ? k.hoje : k.inicio)
  const [cache, setCache] = useState('0')
  const enviar = async () => {
    const v = lerCentesimos(cache, 'Cachê')
    if (v === null) return false
    const certo = await tentar(() => api(`/api/campanhas/${k.id}/entregas`, 'POST', { creatorId, formato, prazo, cache: v }), 'Entrega combinada')
    if (certo) aoSalvar()
    return certo
  }
  if (!k.disponiveis.length) return <Dialogo titulo="Nova entrega" aoFechar={aoFechar}><p>Nenhuma parceria ativa.</p></Dialogo>
  return (
    <Formulario titulo="Nova entrega" acao="Criar" aoFechar={aoFechar} aoEnviar={enviar}>
      <div className="grade g2c">
        <Campo rotulo="Creator">{(id) => <select id={id} value={creatorId} onChange={(e) => setCreator(Number(e.target.value))}>{k.disponiveis.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>}</Campo>
        <Campo rotulo="Formato">{(id) => <select id={id} value={formato} onChange={(e) => setFormato(e.target.value)}>{FORMATOS.map((f) => <option key={f}>{f}</option>)}</select>}</Campo>
        <Campo rotulo="Prazo">{(id) => <input id={id} type="date" required min={k.inicio} max={k.fim} value={prazo} onChange={(e) => setPrazo(e.target.value)} />}</Campo>
        <Campo rotulo="Cachê (R$)">{(id) => <input id={id} required inputMode="decimal" value={cache} onChange={(e) => setCache(e.target.value)} />}</Campo>
      </div>
    </Formulario>
  )
}

function Revisao({ e, aoFechar, aoMudar }: { e: EntregaDaTela; aoFechar: () => void; aoMudar: () => void }) {
  const [modo, setModo] = useState<'ver' | 'ajuste' | 'link'>('ver')
  const [texto, setTexto] = useState('')
  const pode = (a: AcaoEntrega) => e.acoes.includes(a)
  const agir = async (corpo: object, ok: string) => {
    const certo = await tentar(() => api(`/api/entregas/${e.id}`, 'POST', corpo), ok)
    if (certo) aoMudar()
    return certo
  }
  const eFechar = async (corpo: object, ok: string) => { if (await agir(corpo, ok)) aoFechar() }
  if (modo === 'ajuste') return (
    <Formulario titulo="Pedir ajuste" acao="Pedir" aoFechar={aoFechar} aoEnviar={() => agir({ acao: 'pedir_ajuste', comentario: texto }, 'Ajuste pedido')}>
      <Campo rotulo="O que mudar">{(id) => <textarea id={id} rows={4} required autoFocus value={texto} onChange={(x) => setTexto(x.target.value)} />}</Campo>
    </Formulario>
  )
  if (modo === 'link') return (
    <Formulario titulo="Registrar conteúdo" acao="Salvar" aoFechar={aoFechar} aoEnviar={() => agir({ acao: 'enviar', link: texto }, 'Conteúdo em revisão')}>
      <Campo rotulo="Link">{(id) => <input id={id} type="url" required autoFocus placeholder="https://" value={texto} onChange={(x) => setTexto(x.target.value)} />}</Campo>
    </Formulario>
  )
  return (
    <Dialogo titulo={`${e.formato} de ${e.creator}`} aoFechar={aoFechar} pe={e.acoes.length > 0 && <>
      {pode('cancelar') && <Botao tipo="perigo" onClick={() => eFechar({ acao: 'cancelar' }, 'Entrega cancelada')}>Cancelar entrega</Botao>}
      <span className="cresce" />
      {pode('enviar') && !pode('aprovar') && <Botao tipo="primario" onClick={() => setModo('link')}>Registrar link</Botao>}
      {pode('pedir_ajuste') && <Botao onClick={() => setModo('ajuste')}>Pedir ajuste</Botao>}
      {pode('aprovar') && <Botao tipo="primario" onClick={() => eFechar({ acao: 'aprovar' }, e.cache ? `Aprovada: ${dinheiro(e.cache)} no extrato` : 'Aprovada')}>Aprovar</Botao>}
    </>}>
      <dl className="dados">
        <div><dt>Situação</dt><dd><Selo tom={TOM_ENTREGA[e.status]}>{NOME_STATUS[e.status]}</Selo></dd></div>
        <div><dt>Prazo</dt><dd className={e.atrasada ? 'tom-ruim' : ''}>{data(e.prazo)}</dd></div>
        <div><dt>Cachê</dt><dd>{e.cache ? dinheiro(e.cache) : 'Sem cachê'}</dd></div>
        {e.link && <div><dt>Conteúdo</dt><dd><a href={e.link} target="_blank" rel="noopener noreferrer">{e.link}</a></dd></div>}
        {e.enviadaEm && <div><dt>Enviada</dt><dd>{data(e.enviadaEm)}</dd></div>}
        {e.aprovadaEm && <div><dt>Aprovada</dt><dd>{data(e.aprovadaEm)}</dd></div>}
        {e.comentario && <div><dt>Ajuste pedido</dt><dd>{e.comentario}</dd></div>}
      </dl>
    </Dialogo>
  )
}
