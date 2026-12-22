import { useEffect } from 'react'
import type { CampanhaDaLista } from '../server/servicos/campanhas.ts'
import { useDados } from './kit/api.ts'
import { useRota } from './kit/rota.ts'
import { Casca, Vazio } from './kit/ui.tsx'
import { Campanha } from './telas/Campanha.tsx'
import { Campanhas } from './telas/Campanhas.tsx'
import { Creators } from './telas/Creators.tsx'
import { Ficha } from './telas/Ficha.tsx'
import { Funil } from './telas/Funil.tsx'
import { Pagamentos } from './telas/Pagamentos.tsx'
import { Portal } from './telas/Portal.tsx'
import { Vendas } from './telas/Vendas.tsx'

export function App() {
  const { partes } = useRota()
  // O portal é de quem está fora da equipe: nada do painel é carregado nele.
  return partes[0] === 'portal' ? <Portal key={partes[1]} token={partes[1] ?? ''} /> : <Equipe partes={partes} />
}

function Equipe({ partes }: { partes: string[] }) {
  const [secao, id] = partes
  const { dados, recarregar } = useDados<CampanhaDaLista[]>('/api/campanhas')
  useEffect(() => { void recarregar(); scrollTo(0, 0) }, [secao, id, recarregar])
  const emRevisao = dados?.reduce((s, k) => s + k.emRevisao, 0)
  return (
    <Casca nome="Gestão de Creators" rodape="Papelaria Lume" itens={[
      { para: '/', rotulo: 'Funil' }, { para: '/creators', rotulo: 'Creators' }, { para: '/campanhas', rotulo: 'Campanhas', conta: emRevisao },
      { para: '/vendas', rotulo: 'Vendas' }, { para: '/pagamentos', rotulo: 'Pagamentos' },
    ]}>
      {!secao ? <Funil />
        : secao === 'creators' ? (id ? <Ficha key={id} id={Number(id)} /> : <Creators />)
        : secao === 'campanhas' ? (id ? <Campanha key={id} id={Number(id)} aoMudar={recarregar} /> : <Campanhas />)
        : secao === 'vendas' ? <Vendas />
        : secao === 'pagamentos' ? <Pagamentos />
        : <><h1>Página não encontrada</h1><Vazio><a href="#/">Voltar ao funil</a></Vazio></>}
    </Casca>
  )
}
