import { useState } from 'react'
import { normalizar } from '../../core/cupom.ts'
import { ETAPAS, type Etapa, NOME_ETAPA } from '../../core/funil.ts'
import type { CreatorDaLista } from '../../server/servicos/creators.ts'
import { Avatar, seguidores, TOM_ETAPA } from '../comum.tsx'
import { useDados } from '../kit/api.ts'
import { dinheiro } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Cartao, Estado, Selo, Tabela, Topo } from '../kit/ui.tsx'
import { FormCreator } from './formularios.tsx'

export function Creators() {
  const lista = useDados<CreatorDaLista[]>('/api/creators')
  const [busca, setBusca] = useState('')
  const [etapa, setEtapa] = useState<Etapa | ''>('')
  const [novo, setNovo] = useState(false)
  const t = normalizar(busca)
  const linhas = (lista.dados ?? []).filter((c) => (!etapa || c.etapa === etapa) && normalizar(`${c.nome}|${c.arroba}|${c.nicho}|${c.cupom ?? ''}`).includes(t))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  return (
    <>
      <Topo titulo="Creators"><Botao tipo="primario" onClick={() => setNovo(true)}>Novo creator</Botao></Topo>
      <div className="linha-flex">
        <input type="search" className="cresce" placeholder="Nome, perfil, nicho ou cupom" aria-label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select aria-label="Etapa" value={etapa} onChange={(e) => setEtapa(e.target.value as Etapa | '')}><option value="">Todas as etapas</option>{ETAPAS.map((e) => <option key={e} value={e}>{NOME_ETAPA[e]}</option>)}</select>
      </div>
      <Cartao><Estado {...lista}>
        <Tabela linhas={linhas} chave={(c) => c.id} aoAbrir={(c) => ir(`/creators/${c.id}`)} vazio="Ninguém encontrado" colunas={[
          { titulo: 'Creator', ver: (c) => <a className="pessoa" href={`#/creators/${c.id}`}><Avatar id={c.id} nome={c.nome} /><span><strong>{c.nome}</strong><small>{c.arroba}</small></span></a> },
          { titulo: 'Etapa', ver: (c) => <Selo tom={TOM_ETAPA[c.etapa]}>{NOME_ETAPA[c.etapa]}</Selo> },
          { titulo: 'Nicho', ver: (c) => c.nicho },
          { titulo: 'Cupom', ver: (c) => (c.cupom ? <span className="codigo">{c.cupom}</span> : <span className="mudo">Nenhum</span>) },
          { titulo: 'Seguidores', num: true, ver: (c) => seguidores(c.seguidores) },
          { titulo: 'Vendas, 30 dias', num: true, ver: (c) => dinheiro(c.vendas30) },
          { titulo: 'Saldo', num: true, ver: (c) => dinheiro(c.saldo) },
        ]} />
      </Estado></Cartao>
      {novo && <FormCreator aoFechar={() => setNovo(false)} aoSalvar={(id) => ir(`/creators/${id}`)} />}
    </>
  )
}
