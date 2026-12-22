import { useState } from 'react'
import type { CampanhaDaLista, DadosCampanha } from '../../server/servicos/campanhas.ts'
import { Avatar, plural } from '../comum.tsx'
import { api, useDados } from '../kit/api.ts'
import { data, dinheiro } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Estado, Selo, tentar, Topo, Vazio } from '../kit/ui.tsx'
import { Formulario } from './formularios.tsx'

const FASE = { futura: ['Por vir', 'neutro'], no_ar: ['No ar', 'bom'], terminada: ['Terminada', 'neutro'] } as const

export function Campanhas() {
  const lista = useDados<CampanhaDaLista[]>('/api/campanhas')
  const [nova, setNova] = useState(false)
  return (
    <>
      <Topo titulo="Campanhas"><Botao tipo="primario" onClick={() => setNova(true)}>Nova campanha</Botao></Topo>
      <Estado {...lista}>
        {!lista.dados?.length ? <Vazio>Nenhuma campanha</Vazio> : <div className="grade g2">{lista.dados.map((k) => (
          <a key={k.id} className="cartao campanha" href={`#/campanhas/${k.id}`}>
            <div className="entre"><strong>{k.nome}</strong><Selo tom={FASE[k.fase][1]}>{FASE[k.fase][0]}</Selo></div>
            <p className="mudo">{data(k.inicio)} a {data(k.fim)}</p>
            <div className="progresso" role="img" aria-label={`${k.aprovadas} de ${k.total} entregas aprovadas`}><i style={{ width: `${k.total ? (k.aprovadas / k.total) * 100 : 0}%` }} /></div>
            <div className="entre"><span>{k.aprovadas} de {plural(k.total, 'entrega', 'entregas')}</span><span className="mudo">{dinheiro(k.cache)}</span></div>
            <div className="entre">
              <span className="pilha">{k.creators.map((c) => <Avatar key={c.id} id={c.id} nome={c.nome} tamanho={28} />)}</span>
              <span className="linha-flex">{k.emRevisao > 0 && <Selo tom="destaque">{k.emRevisao} em revisão</Selo>}{k.atrasadas > 0 && <Selo tom="ruim">{plural(k.atrasadas, 'atraso', 'atrasos')}</Selo>}</span>
            </div>
          </a>))}</div>}
      </Estado>
      {nova && <FormCampanha aoFechar={() => setNova(false)} aoSalvar={(id) => ir(`/campanhas/${id}`)} />}
    </>
  )
}

export function FormCampanha({ campanha, aoFechar, aoSalvar }: { campanha?: DadosCampanha & { id: number }; aoFechar: () => void; aoSalvar: (id: number) => void }) {
  const [d, setD] = useState<DadosCampanha>({ nome: campanha?.nome ?? '', briefing: campanha?.briefing ?? '', inicio: campanha?.inicio ?? '', fim: campanha?.fim ?? '' })
  const campo = (k: keyof DadosCampanha) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) })
  const enviar = () => tentar(async () => {
    const r = campanha ? await api(`/api/campanhas/${campanha.id}`, 'PUT', d) : await api('/api/campanhas', 'POST', d)
    aoSalvar(campanha?.id ?? (r as { id: number }).id)
  }, 'Campanha salva')
  return (
    <Formulario titulo={campanha ? 'Editar campanha' : 'Nova campanha'} acao="Salvar" aoFechar={aoFechar} aoEnviar={enviar}>
      <Campo rotulo="Nome">{(id) => <input id={id} required autoFocus {...campo('nome')} />}</Campo>
      <div className="grade g2c">
        <Campo rotulo="Início">{(id) => <input id={id} type="date" required {...campo('inicio')} />}</Campo>
        <Campo rotulo="Fim">{(id) => <input id={id} type="date" required min={d.inicio} {...campo('fim')} />}</Campo>
      </div>
      <Campo rotulo="Briefing">{(id) => <textarea id={id} rows={5} {...campo('briefing')} />}</Campo>
    </Formulario>
  )
}
