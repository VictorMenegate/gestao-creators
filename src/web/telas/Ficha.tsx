import { useState } from 'react'
import { csv, reaisCsv } from '../../core/csv.ts'
import { sugerirCodigo } from '../../core/cupom.ts'
import { NOME_STATUS } from '../../core/entrega.ts'
import { type Etapa, NOME_ETAPA } from '../../core/funil.ts'
import { NOME_LANCAMENTO } from '../../core/razao.ts'
import type { EntregaDaTela } from '../../server/servicos/campanhas.ts'
import type { Ficha as Dados } from '../../server/servicos/creators.ts'
import type { ListaDeVendas } from '../../server/servicos/vendas.ts'
import { Avatar, baixar, Copiar, dias, seguidores, taxa, TOM_ENTREGA, TOM_ETAPA, vezes } from '../comum.tsx'
import { api, useDados } from '../kit/api.ts'
import { data, dinheiro } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Abas, Botao, Campo, Cartao, Dialogo, Estado, Numeros, Selo, Tabela, tentar } from '../kit/ui.tsx'
import { Extrato } from './Extrato.tsx'
import { FormCreator, Formulario, lerCentesimos, useMudanca } from './formularios.tsx'

type Janela = 'editar' | 'taxa' | 'cupom' | 'ajuste' | 'portal' | null

export function Ficha({ id }: { id: number }) {
  const estado = useDados<Dados>(`/api/creators/${id}`)
  const [aba, setAba] = useState<'extrato' | 'entregas' | 'vendas' | 'historico'>('extrato')
  const [janela, setJanela] = useState<Janela>(null)
  const { mudar, dialogo } = useMudanca(estado.recarregar)
  const f = estado.dados
  if (!f) return <><h1>Creator</h1><Estado {...estado}>{null}</Estado></>
  const c = f.creator
  const fechar = () => setJanela(null)
  const exportar = () => baixar(`extrato-${c.arroba.slice(1)}.csv`, csv([
    ['Data', 'Tipo', 'Descrição', 'Libera em', 'Valor', 'Saldo'],
    ...[...f.extrato].reverse().map((l) => [data(l.data), NOME_LANCAMENTO[l.tipo], l.descricao, data(l.liberaEm), reaisCsv(l.valor), reaisCsv(l.saldoApos)]),
  ]))
  return (
    <>
      <header className="perfil">
        <Avatar id={c.id} nome={c.nome} tamanho={72} />
        <div className="cresce">
          <h1>{c.nome}</h1>
          <p className="mudo">{c.arroba} · {c.rede} · {c.nicho} · {seguidores(c.seguidores)} seguidores</p>
          <p><Selo tom={TOM_ETAPA[c.etapa]}>{NOME_ETAPA[c.etapa]}</Selo> <span className={f.tempo.parado ? 'tom-aviso' : 'mudo'}>{f.tempo.dias ? `há ${dias(f.tempo.dias)}` : 'desde hoje'}</span></p>
        </div>
        <div className="acoes">
          <select aria-label="Mover para" value="" onChange={(e) => mudar({ id: c.id, nome: c.nome, cupom: f.cupons.find((x) => x.valendo)?.codigo ?? null }, e.target.value as Etapa)}>
            <option value="" disabled>Mover para</option>{f.destinos.map((d) => <option key={d} value={d}>{NOME_ETAPA[d]}</option>)}
          </select>
          <Botao onClick={() => setJanela('editar')}>Editar</Botao>
          <Botao onClick={() => setJanela('portal')}>Portal</Botao>
        </div>
      </header>
      <Numeros itens={[
        { rotulo: 'Saldo', valor: dinheiro(f.saldo.total) },
        { rotulo: 'Liberado', valor: dinheiro(f.saldo.liberado), ...(f.saldo.liberado < 0 ? { nota: 'Desconta do próximo', tom: 'ruim' as const } : f.saldo.liberado > 0 && f.saldo.liberado < f.minimo ? { nota: `Mínimo ${dinheiro(f.minimo)}` } : {}) },
        { rotulo: 'Em aberto', valor: dinheiro(f.saldo.aberto), nota: f.agenda[0] && `Libera ${data(f.agenda[0].liberaEm)}` },
        { rotulo: 'Vendas, 30 dias', valor: dinheiro(f.resultado.vendas), nota: f.resultado.custo > 0 ? `Retorno ${vezes(f.resultado.vendas / f.resultado.custo)}` : undefined },
      ]} />
      <div className="ficha">
        <Cartao>
          <div className="abas-topo">
            <Abas atual={aba} aoTrocar={setAba} itens={[{ id: 'extrato', rotulo: 'Extrato' }, { id: 'entregas', rotulo: 'Entregas' }, { id: 'vendas', rotulo: 'Vendas' }, { id: 'historico', rotulo: 'Histórico' }]} />
            {aba === 'extrato' && <div className="linha-flex"><Botao pequeno onClick={exportar} disabled={!f.extrato.length}>CSV</Botao><Botao pequeno onClick={() => setJanela('ajuste')}>Ajuste</Botao></div>}
          </div>
          {aba === 'extrato' && <Extrato linhas={f.extrato} />}
          {aba === 'entregas' && <Entregas id={id} />}
          {aba === 'vendas' && <VendasDoCreator id={id} />}
          {aba === 'historico' && <Tabela linhas={f.historico} chave={(h) => h.id} colunas={[
            { titulo: 'Data', ver: (h) => data(h.em) },
            { titulo: 'Etapa', ver: (h) => (h.de ? `${NOME_ETAPA[h.de]} → ${NOME_ETAPA[h.para]}` : 'Cadastro') },
            { titulo: 'Motivo', ver: (h) => h.motivo ?? '' },
          ]} />}
        </Cartao>
        <div className="lado">
          <Cartao titulo="Comissão" acao={c.etapa !== 'encerrada' && <Botao pequeno onClick={() => setJanela('taxa')}>Mudar</Botao>}>
            {f.taxas.length ? (
              <ol className="taxas">{[...f.taxas].reverse().map((t) => {
                const futura = t.inicio > f.hoje
                const atual = !futura && (t.fim === null || t.fim >= f.hoje)
                return <li key={t.inicio} className={atual ? 'atual' : futura ? 'futura' : ''}><strong>{t.taxaBp === null ? 'Desligada' : taxa(t.taxaBp)}</strong><span>{t.fim ? `${data(t.inicio)} a ${data(t.fim)}` : `desde ${data(t.inicio)}`}</span></li>
              })}</ol>
            ) : <p className="mudo">Sem comissão</p>}
          </Cartao>
          <Cartao titulo="Cupom" acao={c.etapa !== 'encerrada' && <Botao pequeno onClick={() => setJanela('cupom')}>Novo</Botao>}>
            {f.cupons.length ? <ul className="cupons">{f.cupons.map((x) => (
              <li key={x.id} className={x.valendo ? 'valendo' : ''}>
                <span className="codigo">{x.codigo}</span><small>{taxa(x.descontoBp)} · {x.fim ? `até ${data(x.fim)}` : `desde ${data(x.inicio)}`}</small>
                {x.fim === null && <Botao pequeno tipo="fantasma" aria-label={`Encerrar ${x.codigo}`} onClick={() => tentar(() => api(`/api/cupons/${x.id}/encerrar`, 'POST'), 'Cupom vale até hoje').then(estado.recarregar)}>Encerrar</Botao>}
              </li>))}</ul> : <p className="mudo">Nenhum cupom</p>}
          </Cartao>
          <Cartao titulo="Contato">
            <dl className="dados">
              <div><dt>E-mail</dt><dd>{c.email ?? 'Falta'}</dd></div><div><dt>Telefone</dt><dd>{c.telefone ?? 'Falta'}</dd></div>
              <div><dt>Cidade</dt><dd>{c.cidade ?? 'Falta'}</dd></div><div><dt>Pix</dt><dd className={c.pix ? '' : 'tom-aviso'}>{c.pix ?? 'Falta'}</dd></div>
            </dl>
            {c.obs && <p className="obs">{c.obs}</p>}
          </Cartao>
        </div>
      </div>
      {dialogo}
      {janela === 'editar' && <FormCreator creator={c} aoFechar={fechar} aoSalvar={estado.recarregar} />}
      {janela === 'taxa' && <MudarTaxa f={f} aoFechar={fechar} aoSalvar={estado.recarregar} />}
      {janela === 'cupom' && <NovoCupom f={f} aoFechar={fechar} aoSalvar={estado.recarregar} />}
      {janela === 'ajuste' && <Ajuste f={f} aoFechar={fechar} aoSalvar={estado.recarregar} />}
      {janela === 'portal' && <LinkDoPortal f={f} aoFechar={fechar} aoSalvar={estado.recarregar} />}
    </>
  )
}

interface Filho { f: Dados; aoFechar: () => void; aoSalvar: () => void }

function MudarTaxa({ f, aoFechar, aoSalvar }: Filho) {
  const ligada = f.taxas.some((t) => t.taxaBp !== null && (t.fim === null || t.fim >= f.hoje))
  const [pagar, setPagar] = useState(true)
  const [valor, setValor] = useState(f.taxaHoje ? String(f.taxaHoje / 100).replace('.', ',') : '10')
  const [inicio, setInicio] = useState(f.inicioMinimo)
  const enviar = async () => {
    const taxaBp = pagar ? lerCentesimos(valor, 'Taxa') : null
    if (pagar && taxaBp === null) return false
    const certo = await tentar(() => api(`/api/creators/${f.creator.id}/taxas`, 'POST', { inicio, taxaBp }), 'Comissão atualizada')
    if (certo) aoSalvar()
    return certo
  }
  return (
    <Formulario titulo="Mudar comissão" acao={pagar ? 'Salvar' : 'Desligar'} aoFechar={aoFechar} aoEnviar={enviar}>
      {ligada && <div className="linha-flex">
        <label className="linha-flex"><input type="radio" name="pagar" checked={pagar} onChange={() => setPagar(true)} />Nova taxa</label>
        <label className="linha-flex"><input type="radio" name="pagar" checked={!pagar} onChange={() => setPagar(false)} />Desligar</label>
      </div>}
      <div className="grade g2c">
        {pagar && <Campo rotulo="Taxa (%)">{(id) => <input id={id} required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />}</Campo>}
        <Campo rotulo="A partir de" dica="Vendas anteriores ficam como estão.">{(id) => <input id={id} type="date" required min={f.inicioMinimo} value={inicio} onChange={(e) => setInicio(e.target.value)} />}</Campo>
      </div>
    </Formulario>
  )
}

function NovoCupom({ f, aoFechar, aoSalvar }: Filho) {
  const [codigo, setCodigo] = useState(sugerirCodigo(f.creator.nome, 1000))
  const [desconto, setDesconto] = useState('10')
  const [inicio, setInicio] = useState(f.hoje)
  const enviar = async () => {
    const descontoBp = lerCentesimos(desconto, 'Desconto')
    if (descontoBp === null) return false
    const certo = await tentar(() => api(`/api/creators/${f.creator.id}/cupons`, 'POST', { codigo, descontoBp, inicio }), 'Cupom criado')
    if (certo) aoSalvar()
    return certo
  }
  return (
    <Formulario titulo="Novo cupom" acao="Criar" aoFechar={aoFechar} aoEnviar={enviar}>
      <Campo rotulo="Código">{(id) => <input id={id} required autoFocus className="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} />}</Campo>
      <div className="grade g2c">
        <Campo rotulo="Desconto (%)">{(id) => <input id={id} required inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} />}</Campo>
        <Campo rotulo="A partir de">{(id) => <input id={id} type="date" required min={f.hoje} value={inicio} onChange={(e) => setInicio(e.target.value)} />}</Campo>
      </div>
    </Formulario>
  )
}

function Ajuste({ f, aoFechar, aoSalvar }: Filho) {
  const [sinal, setSinal] = useState(1)
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const enviar = async () => {
    const v = lerCentesimos(valor, 'Valor')
    if (v === null) return false
    const certo = await tentar(() => api(`/api/creators/${f.creator.id}/ajustes`, 'POST', { valor: sinal * Math.abs(v), descricao }), 'Ajuste lançado')
    if (certo) aoSalvar()
    return certo
  }
  return (
    <Formulario titulo="Ajuste no extrato" acao="Lançar" aoFechar={aoFechar} aoEnviar={enviar}>
      <div className="grade g2c">
        <Campo rotulo="Tipo">{(id) => <select id={id} value={sinal} onChange={(e) => setSinal(Number(e.target.value))}><option value={1}>Crédito</option><option value={-1}>Débito</option></select>}</Campo>
        <Campo rotulo="Valor (R$)">{(id) => <input id={id} required autoFocus inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />}</Campo>
      </div>
      <Campo rotulo="Descrição" dica="Aparece no portal.">{(id) => <input id={id} required value={descricao} onChange={(e) => setDescricao(e.target.value)} />}</Campo>
    </Formulario>
  )
}

function LinkDoPortal({ f, aoFechar, aoSalvar }: Filho) {
  const [link, setLink] = useState('')
  const url = `/api/creators/${f.creator.id}/portal`
  const gerar = () => tentar(async () => {
    const { token } = await api<{ token: string }>(url, 'POST')
    setLink(`${location.origin}${location.pathname}#/portal/${token}`)
    aoSalvar()
  })
  const desde = f.creator.tokenEm
  return (
    <Dialogo titulo="Portal" aoFechar={aoFechar} pe={<>
      {desde && !link && <Botao tipo="perigo" onClick={() => tentar(() => api(url, 'DELETE'), 'Link desativado').then((certo) => { if (certo) { aoSalvar(); aoFechar() } })}>Desativar</Botao>}
      {link ? <Botao tipo="primario" onClick={aoFechar}>Pronto</Botao> : <Botao tipo="primario" onClick={gerar}>{desde ? 'Trocar link' : 'Gerar link'}</Botao>}
    </>}>
      {link
        ? <><div className="linha-flex"><input className="cresce" readOnly aria-label="Link do portal" value={link} onFocus={(e) => e.target.select()} /><Copiar texto={link} /></div><p className="mudo">Copie agora: ele não aparece de novo.</p></>
        : <p>{desde ? `Link ativo desde ${data(desde)}. Trocar derruba o atual.` : 'Extrato, cupom e entregas de uma pessoa só, sem senha.'}</p>}
    </Dialogo>
  )
}

function Entregas({ id }: { id: number }) {
  const estado = useDados<EntregaDaTela[]>(`/api/creators/${id}/entregas`)
  return (
    <Estado {...estado}><Tabela linhas={estado.dados ?? []} chave={(e) => e.id} aoAbrir={(e) => ir(`/campanhas/${e.campanhaId}`)} vazio="Nenhuma entrega" colunas={[
      { titulo: 'Entrega', ver: (e) => <>{e.formato}<small>{e.campanha}</small></> },
      { titulo: 'Prazo', ver: (e) => <span className={e.atrasada ? 'tom-ruim' : ''}>{data(e.prazo)}</span> },
      { titulo: 'Situação', ver: (e) => <Selo tom={TOM_ENTREGA[e.status]}>{NOME_STATUS[e.status]}</Selo> },
      { titulo: 'Cachê', num: true, ver: (e) => dinheiro(e.cache) },
    ]} /></Estado>
  )
}

function VendasDoCreator({ id }: { id: number }) {
  const [limite, setLimite] = useState(15)
  const estado = useDados<ListaDeVendas>(`/api/vendas?creatorId=${id}&limite=${limite}`)
  if (!estado.dados) return <Estado {...estado}>{null}</Estado>
  return (
    <>
      <Tabela linhas={estado.dados.linhas} chave={(v) => v.id} vazio="Nenhuma venda" colunas={[
        { titulo: 'Pedido', ver: (v) => <>{v.pedido}<small>{data(v.data)}</small></> },
        { titulo: 'Cliente', ver: (v) => v.cliente },
        { titulo: 'Venda', num: true, ver: (v) => <>{dinheiro(v.base)}{v.devolvido > 0 && <small>−{dinheiro(v.devolvido)}</small>}</> },
        { titulo: 'Taxa', num: true, ver: (v) => (v.taxaBp === null ? '' : taxa(v.taxaBp)) },
        { titulo: 'Comissão', num: true, ver: (v) => dinheiro(v.comissao - v.estornado) },
      ]} />
      {estado.dados.total > limite && <div className="mais"><Botao pequeno onClick={() => setLimite(limite + 50)}>Mostrar mais</Botao></div>}
    </>
  )
}
