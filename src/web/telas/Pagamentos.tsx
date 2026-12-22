import { type CSSProperties, useState } from 'react'
import { csv, reaisCsv } from '../../core/csv.ts'
import type { SituacaoDaConta } from '../../core/pagamento.ts'
import type { LoteDaTela, PainelDePagamentos } from '../../server/servicos/pagamentos.ts'
import { Avatar, baixar, plural } from '../comum.tsx'
import { api, useDados } from '../kit/api.ts'
import { data, dinheiro } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Numeros, Selo, Tabela, tentar, type Tom, Topo } from '../kit/ui.tsx'
import { Formulario, lerCentesimos } from './formularios.tsx'

const SITUACAO: Record<SituacaoDaConta, [string, Tom]> = {
  pagar: ['A pagar', 'bom'], sem_pix: ['Falta Pix', 'ruim'], abaixo: ['Abaixo do mínimo', 'neutro'], devedor: ['Devedor', 'ruim'], zerada: ['Em aberto', 'neutro'],
}
const csvDoLote = (l: LoteDaTela) => baixar(`lote-${l.id}.csv`, csv([['Nome', 'Chave Pix', 'Valor', 'Situação'], ...l.itens.map((i) => [i.nome, i.pix, reaisCsv(i.valor), i.devolvidoEm ? 'Devolvido' : l.status === 'pago' ? 'Pago' : 'A pagar'])]))

export function Pagamentos() {
  const estado = useDados<PainelDePagamentos>('/api/pagamentos')
  const [regras, setRegras] = useState(false)
  const [visto, setVisto] = useState<number | null>(null)
  const p = estado.dados
  if (!p) return <><Topo titulo="Pagamentos" /><Estado {...estado}>{null}</Estado></>
  const { lote, config } = p
  const agir = async (url: string, ok: string, metodo = 'POST') => { await tentar(() => api(url, metodo), ok); await estado.recarregar() }
  const aberto = p.historico.find((l) => l.id === visto)
  const quantos = p.contas.filter((c) => c.situacao === 'pagar').length
  const mudou = lote?.itens.some((i) => i.semCobertura)
  const topo = Math.max(config.minimo * 1.5, ...p.contas.map((c) => c.liberado + Math.max(0, c.aberto)))
  return (
    <>
      <Topo titulo="Pagamentos">
        <Botao onClick={() => setRegras(true)}>Regras</Botao>
        {!lote && <Botao tipo="primario" disabled={!quantos} onClick={() => agir('/api/lotes', 'Lote montado')}>Montar lote</Botao>}
      </Topo>
      <Numeros itens={[
        { rotulo: 'Pronto para pagar', valor: dinheiro(p.aPagar), nota: plural(quantos, 'creator', 'creators') },
        { rotulo: 'Em aberto', valor: dinheiro(p.contas.reduce((s, c) => s + c.aberto, 0)), nota: `Carência de ${plural(config.carenciaDias, 'dia', 'dias')}` },
        { rotulo: 'Último lote', valor: p.historico[0] ? dinheiro(p.historico[0].total) : 'Nenhum', nota: p.historico[0]?.pagoEm && data(p.historico[0].pagoEm) },
      ]} />
      {lote && (
        <Cartao className="lote" titulo={`Lote ${lote.id}, ${dinheiro(lote.total)}`} acao={<div className="linha-flex">
          <Botao pequeno onClick={() => csvDoLote(lote)}>CSV</Botao>
          <Botao pequeno onClick={() => agir(`/api/lotes/${lote.id}/recalcular`, 'Lote recalculado')}>Recalcular</Botao>
          <Botao pequeno tipo="perigo" onClick={() => agir(`/api/lotes/${lote.id}/cancelar`, 'Lote cancelado')}>Cancelar</Botao>
          <Botao pequeno tipo="primario" disabled={mudou || !lote.itens.length} onClick={() => agir(`/api/lotes/${lote.id}/pagar`, 'Lote pago')}>Marcar como pago</Botao>
        </div>}>
          <Tabela linhas={lote.itens} chave={(i) => i.creatorId} vazio="Lote vazio" colunas={[
            { titulo: 'Creator', ver: (i) => <span className="pessoa"><Avatar id={i.creatorId} nome={i.nome} tamanho={28} />{i.nome}</span> },
            { titulo: 'Pix', ver: (i) => i.pix },
            { titulo: '', ver: (i) => i.semCobertura && <Selo tom="ruim">Saldo mudou</Selo> },
            { titulo: 'Valor', num: true, ver: (i) => dinheiro(i.valor) },
            { titulo: '', num: true, ver: (i) => <Botao pequeno tipo="fantasma" aria-label={`Tirar ${i.nome}`} onClick={() => agir(`/api/lotes/${lote.id}/itens/${i.creatorId}`, `${i.nome} fora do lote`, 'DELETE')}>Tirar</Botao> },
          ]} />
        </Cartao>
      )}
      <Cartao titulo="Saldos" acao={<span className="chaves"><span><i className="ch-liberado" />Liberado</span><span><i className="ch-aberto" />Em aberto</span><span><i className="ch-minimo" />Mínimo {dinheiro(config.minimo)}</span></span>}>
        <Tabela linhas={p.contas} chave={(c) => c.creatorId} aoAbrir={(c) => ir(`/creators/${c.creatorId}`)} vazio="Ninguém com saldo" colunas={[
          { titulo: 'Creator', ver: (c) => <a className="pessoa" href={`#/creators/${c.creatorId}`}><Avatar id={c.creatorId} nome={c.nome} tamanho={28} />{c.nome}</a> },
          { titulo: '', largura: '34%', ver: (c) => (
            <div className="barra-saldo" style={{ '--min': `${(config.minimo / topo) * 100}%` } as CSSProperties} aria-hidden="true">
              <i className="ch-liberado" style={{ width: `${(Math.max(0, c.liberado) / topo) * 100}%` }} /><i className="ch-aberto" style={{ width: `${(Math.max(0, c.aberto) / topo) * 100}%` }} />
            </div>) },
          { titulo: 'Liberado', num: true, ver: (c) => <span className={c.liberado < 0 ? 'tom-ruim' : ''}>{dinheiro(c.liberado)}</span> },
          { titulo: 'Em aberto', num: true, ver: (c) => dinheiro(c.aberto) },
          { titulo: '', ver: (c) => <Selo tom={SITUACAO[c.situacao][1]}>{SITUACAO[c.situacao][0]}</Selo> },
        ]} />
      </Cartao>
      <Cartao titulo="Lotes pagos">
        <Tabela linhas={p.historico} chave={(l) => l.id} aoAbrir={(l) => setVisto(l.id)} vazio="Nenhum lote pago" colunas={[
          { titulo: 'Lote', ver: (l) => l.id }, { titulo: 'Pago em', ver: (l) => data(l.pagoEm!) },
          { titulo: 'Creators', num: true, ver: (l) => l.itens.length },
          { titulo: '', ver: (l) => l.itens.some((i) => i.devolvidoEm) && <Selo tom="aviso">Pix devolvido</Selo> },
          { titulo: 'Total', num: true, ver: (l) => dinheiro(l.total) },
          { titulo: '', num: true, ver: (l) => <Botao pequeno onClick={() => setVisto(l.id)}>Abrir</Botao> },
        ]} />
      </Cartao>
      {regras && <Regras config={config} aoFechar={() => setRegras(false)} aoSalvar={estado.recarregar} />}
      {aberto && <LotePago lote={aberto} aoFechar={() => setVisto(null)} aoMudar={estado.recarregar} />}
    </>
  )
}

function LotePago({ lote, aoFechar, aoMudar }: { lote: LoteDaTela; aoFechar: () => void; aoMudar: () => void }) {
  const [voltou, setVoltou] = useState<{ creatorId: number; nome: string } | null>(null)
  const [motivo, setMotivo] = useState('')
  if (voltou) return (
    <Formulario titulo={`Pix devolvido: ${voltou.nome}`} acao="Devolver ao saldo" aoFechar={() => setVoltou(null)} aoEnviar={async () => {
      const certo = await tentar(() => api(`/api/lotes/${lote.id}/itens/${voltou.creatorId}/devolver`, 'POST', { motivo }), 'Valor de volta ao saldo')
      if (certo) aoMudar()
      return certo
    }}>
      <Campo rotulo="Motivo">{(id) => <input id={id} required autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
    </Formulario>
  )
  return (
    <Dialogo titulo={`Lote ${lote.id}, pago em ${data(lote.pagoEm!)}`} largo aoFechar={aoFechar} pe={<Botao onClick={() => csvDoLote(lote)}>CSV</Botao>}>
      <Tabela linhas={lote.itens} chave={(i) => i.creatorId} colunas={[
        { titulo: 'Creator', ver: (i) => <>{i.nome}<small>{i.pix}</small></> },
        { titulo: '', ver: (i) => i.devolvidoEm && <><Selo tom="aviso">Devolvido {data(i.devolvidoEm)}</Selo><small>{i.motivo}</small></> },
        { titulo: 'Valor', num: true, ver: (i) => (i.devolvidoEm ? <s>{dinheiro(i.valor)}</s> : dinheiro(i.valor)) },
        { titulo: '', num: true, ver: (i) => !i.devolvidoEm && <Botao pequeno tipo="fantasma" onClick={() => { setMotivo(''); setVoltou(i) }}>Pix voltou</Botao> },
      ]} />
    </Dialogo>
  )
}

function Regras({ config, aoFechar, aoSalvar }: { config: PainelDePagamentos['config']; aoFechar: () => void; aoSalvar: () => void }) {
  const [minimo, setMinimo] = useState((config.minimo / 100).toFixed(2).replace('.', ','))
  const [carencia, setCarencia] = useState(String(config.carenciaDias))
  const enviar = async () => {
    const m = lerCentesimos(minimo, 'Mínimo')
    if (m === null) return false
    const certo = await tentar(() => api('/api/config', 'PUT', { minimo: m, carenciaDias: Number(carencia) }), 'Regras salvas')
    if (certo) aoSalvar()
    return certo
  }
  return (
    <Formulario titulo="Regras" acao="Salvar" aoFechar={aoFechar} aoEnviar={enviar}>
      <Campo rotulo="Mínimo para pagar (R$)">{(id) => <input id={id} required autoFocus inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} />}</Campo>
      <Campo rotulo="Carência após o mês (dias)" dica="Vale para as próximas vendas.">{(id) => <input id={id} type="number" required min={0} max={90} value={carencia} onChange={(e) => setCarencia(e.target.value)} />}</Campo>
    </Formulario>
  )
}
