import { useDeferredValue, useState } from 'react'
import { diaEm } from '../../core/datas.ts'
import type { ListaDeVendas, VendaDaLista } from '../../server/servicos/vendas.ts'
import { NOME_ATRIBUICAO, taxa } from '../comum.tsx'
import { api, useDados } from '../kit/api.ts'
import { data, dinheiro } from '../kit/formato.ts'
import { Abas, avisar, Botao, Campo, Cartao, Dialogo, Estado, Selo, Tabela, tentar, Topo } from '../kit/ui.tsx'
import { Formulario, lerCentesimos } from './formularios.tsx'

type Situacao = 'todas' | 'atribuidas' | 'sem_creator' | 'devolvidas'
interface Leitura { vendas: number; atribuidas: number; devolucoes: number; repetidos: number; erros: string[] }

export function Vendas() {
  const [situacao, setSituacao] = useState<Situacao>('todas')
  const [busca, setBusca] = useState('')
  const [limite, setLimite] = useState(50)
  const lista = useDados<ListaDeVendas>(`/api/vendas?${new URLSearchParams({ situacao, busca: useDeferredValue(busca), limite: String(limite) })}`)
  const [nova, setNova] = useState(false)
  const [devolver, setDevolver] = useState<VendaDaLista | null>(null)
  const [leitura, setLeitura] = useState<Leitura | null>(null)
  const [lendo, setLendo] = useState(false)
  const ler = async () => {
    setLendo(true)
    if (await tentar(async () => setLeitura(await api<Leitura>('/api/loja/buscar', 'POST')))) await lista.recarregar()
    setLendo(false)
  }
  const d = lista.dados
  return (
    <>
      <Topo titulo="Vendas"><Botao onClick={() => setNova(true)}>Registrar</Botao><Botao tipo="primario" disabled={lendo} onClick={ler}>Buscar na loja</Botao></Topo>
      <Cartao>
        <div className="abas-topo">
          <Abas atual={situacao} aoTrocar={(s) => { setSituacao(s); setLimite(50) }} itens={[{ id: 'todas', rotulo: 'Todas' }, { id: 'atribuidas', rotulo: 'Com creator' }, { id: 'sem_creator', rotulo: 'Sem creator' }, { id: 'devolvidas', rotulo: 'Devolvidas' }]} />
          <input type="search" placeholder="Pedido, cliente, cupom" aria-label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        {!d ? <Estado {...lista}>{null}</Estado> : <>
          <Tabela linhas={d.linhas} chave={(v) => v.id} vazio="Nenhuma venda" colunas={[
            { titulo: 'Pedido', ver: (v) => <>{v.pedido}<small>{data(v.data)}</small></> },
            { titulo: 'Cliente', ver: (v) => v.cliente },
            { titulo: 'Creator', ver: (v) => (v.creatorId ? <a href={`#/creators/${v.creatorId}`}>{v.creator}</a> : <Selo tom={v.atribuicao === 'sem_cupom' ? 'neutro' : 'aviso'}>{NOME_ATRIBUICAO[v.atribuicao]}</Selo>) },
            { titulo: 'Cupom', ver: (v) => v.codigo && <span className="codigo">{v.codigo}</span> },
            { titulo: 'Venda', num: true, ver: (v) => <>{dinheiro(v.base)}{v.devolvido > 0 && <small className="tom-ruim">{v.devolvido === v.base ? 'devolvida' : `−${dinheiro(v.devolvido)}`}</small>}</> },
            { titulo: 'Comissão', num: true, ver: (v) => (v.taxaBp === null ? '' : <>{dinheiro(v.comissao - v.estornado)}<small>{taxa(v.taxaBp)}</small></>) },
            { titulo: '', num: true, ver: (v) => v.devolvido < v.base && <Botao pequeno tipo="fantasma" onClick={() => setDevolver(v)}>Devolver</Botao> },
          ]} />
          {d.total > d.linhas.length && <div className="mais"><span className="mudo">{d.linhas.length} de {d.total}</span><Botao pequeno onClick={() => setLimite(limite + 100)}>Mostrar mais</Botao></div>}
        </>}
      </Cartao>
      {nova && <NovaVenda aoFechar={() => setNova(false)} aoSalvar={lista.recarregar} />}
      {devolver && <Devolucao v={devolver} aoFechar={() => setDevolver(null)} aoSalvar={lista.recarregar} />}
      {leitura && <Dialogo titulo="Loja lida" aoFechar={() => setLeitura(null)}>
        <dl className="dados">
          <div><dt>Vendas novas</dt><dd>{leitura.vendas}</dd></div><div><dt>Com creator</dt><dd>{leitura.atribuidas}</dd></div>
          <div><dt>Devoluções</dt><dd>{leitura.devolucoes}</dd></div><div><dt>Já registrados</dt><dd>{leitura.repetidos}</dd></div>
        </dl>
        {leitura.erros.map((e) => <div key={e} className="erro">{e}</div>)}
      </Dialogo>}
    </>
  )
}

function NovaVenda({ aoFechar, aoSalvar }: { aoFechar: () => void; aoSalvar: () => void }) {
  const hoje = diaEm(new Date())
  const [d, setD] = useState({ pedido: '', data: hoje, cliente: '', email: '', produtos: '', desconto: '0', frete: '0', codigo: '' })
  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) })
  const enviar = async () => {
    const [produtos, desconto, frete] = [lerCentesimos(d.produtos, 'Produtos'), lerCentesimos(d.desconto, 'Desconto'), lerCentesimos(d.frete, 'Frete')]
    if (produtos === null || desconto === null || frete === null) return false
    const certo = await tentar(async () => {
      const r = await api<{ atribuicao: VendaDaLista['atribuicao'] }>('/api/vendas', 'POST', { ...d, produtos, desconto, frete })
      avisar(`Venda registrada: ${NOME_ATRIBUICAO[r.atribuicao].toLowerCase()}`)
    })
    if (certo) aoSalvar()
    return certo
  }
  return (
    <Formulario titulo="Registrar venda" acao="Registrar" aoFechar={aoFechar} aoEnviar={enviar}>
      <div className="grade g2c">
        <Campo rotulo="Pedido">{(id) => <input id={id} required autoFocus {...campo('pedido')} />}</Campo>
        <Campo rotulo="Data">{(id) => <input id={id} type="date" required max={hoje} {...campo('data')} />}</Campo>
        <Campo rotulo="Cliente">{(id) => <input id={id} required {...campo('cliente')} />}</Campo>
        <Campo rotulo="E-mail">{(id) => <input id={id} type="email" {...campo('email')} />}</Campo>
        <Campo rotulo="Produtos (R$)">{(id) => <input id={id} required inputMode="decimal" {...campo('produtos')} />}</Campo>
        <Campo rotulo="Desconto (R$)">{(id) => <input id={id} required inputMode="decimal" {...campo('desconto')} />}</Campo>
        <Campo rotulo="Frete (R$)">{(id) => <input id={id} required inputMode="decimal" {...campo('frete')} />}</Campo>
        <Campo rotulo="Cupom">{(id) => <input id={id} className="codigo" {...campo('codigo')} />}</Campo>
      </div>
    </Formulario>
  )
}

function Devolucao({ v, aoFechar, aoSalvar }: { v: VendaDaLista; aoFechar: () => void; aoSalvar: () => void }) {
  const resta = v.base - v.devolvido
  const [valor, setValor] = useState((resta / 100).toFixed(2).replace('.', ','))
  const enviar = async () => {
    const c = lerCentesimos(valor, 'Valor')
    if (c === null) return false
    const certo = await tentar(() => api(`/api/vendas/${v.id}/devolucoes`, 'POST', { valor: c }), v.comissao ? 'Devolução e estorno lançados' : 'Devolução registrada')
    if (certo) aoSalvar()
    return certo
  }
  return (
    <Formulario titulo={`Devolver ${v.pedido}`} acao="Devolver" aoFechar={aoFechar} aoEnviar={enviar}>
      <Campo rotulo="Valor (R$)" dica={`Até ${dinheiro(resta)}`}>{(id) => <input id={id} required autoFocus inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />}</Campo>
    </Formulario>
  )
}
