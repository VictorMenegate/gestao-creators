import { useState } from 'react'
import { NOME_STATUS } from '../../core/entrega.ts'
import type { Portal as Dados } from '../../server/servicos/portal.ts'
import { Copiar, mes, plural, taxa, TOM_ENTREGA } from '../comum.tsx'
import { api, useDados } from '../kit/api.ts'
import { data, dinheiro } from '../kit/formato.ts'
import { Botao, Campo, Cartao, Estado, Selo, tentar, Vazio } from '../kit/ui.tsx'
import { Extrato } from './Extrato.tsx'
import { Formulario } from './formularios.tsx'

export function Portal({ token }: { token: string }) {
  const estado = useDados<Dados>('/api/portal', token)
  const [envio, setEnvio] = useState<number | null>(null)
  const [link, setLink] = useState('')
  const p = estado.dados
  if (!p) return <main className="portal"><h1>Portal</h1><Estado {...estado}>{null}</Estado></main>
  const { liberado } = p.saldo
  const falta = (e: Dados['entregas'][number]) => e.podeEnviar && e.status !== 'enviada'
  // O que falta fazer vem primeiro, pelo prazo mais próximo; o resto, do mais recente para trás.
  const entregas = [...p.entregas.filter(falta).sort((a, b) => a.prazo.localeCompare(b.prazo)), ...p.entregas.filter((e) => !falta(e))]
  return (
    <main className="portal">
      <header><span className="mudo">Papelaria Lume</span><h1>Oi, {p.nome.split(' ')[0]}</h1></header>
      <section className="carteira">
        <span>Liberado</span><strong>{dinheiro(liberado)}</strong>
        <p>{liberado < 0 ? 'Devoluções a descontar das próximas comissões' : liberado < p.minimo ? `Pagamos a partir de ${dinheiro(p.minimo)}` : p.pix ? `Vai no próximo pagamento, no Pix ${p.pix}` : 'Falta sua chave Pix: mande para a equipe'}</p>
        {p.agenda.length > 0 && <ul>{p.agenda.map((a) => <li key={a.liberaEm}><span>Vendas de {mes(a.periodo)}</span><span>{data(a.liberaEm)}</span><b>{dinheiro(a.valor)}</b></li>)}</ul>}
      </section>
      <Cartao titulo="Seu cupom" acao={p.taxaHoje !== null && <Selo tom="bom">Comissão de {taxa(p.taxaHoje)}</Selo>}>
        {p.cupons.length ? p.cupons.map((c) => <div key={c.codigo} className="cupom-grande"><span className="codigo">{c.codigo}</span><span className="mudo">{taxa(c.descontoBp)} de desconto</span><Copiar texto={c.codigo} /></div>) : <Vazio>Nenhum cupom valendo</Vazio>}
      </Cartao>
      <Cartao titulo="Entregas">
        {entregas.length ? <ul className="tarefas">{entregas.map((e) => (
          <li key={e.id}>
            <div><strong>{e.formato}</strong><small>{e.campanha}{e.cache > 0 && `, ${dinheiro(e.cache)}`}</small>
              {e.comentario && <p className="tom-aviso">{e.comentario}</p>}</div>
            <div className="tarefa-lado"><Selo tom={e.atrasada ? 'ruim' : TOM_ENTREGA[e.status]}>{e.atrasada ? plural(-e.dias, 'dia de atraso', 'dias de atraso') : NOME_STATUS[e.status]}</Selo><small>{data(e.prazo)}</small></div>
            {e.podeEnviar && <Botao pequeno tipo={e.status === 'enviada' ? 'comum' : 'primario'} onClick={() => { setLink(e.link ?? ''); setEnvio(e.id) }}>{e.status === 'enviada' ? 'Trocar link' : 'Enviar'}</Botao>}
          </li>))}</ul> : <Vazio>Nenhuma entrega</Vazio>}
      </Cartao>
      <Cartao titulo="Extrato"><Extrato linhas={p.extrato} /></Cartao>
      {envio !== null && <Formulario titulo="Enviar conteúdo" acao="Enviar" aoFechar={() => setEnvio(null)} aoEnviar={async () => {
        const certo = await tentar(() => api(`/api/portal/entregas/${envio}`, 'POST', { link }, token), 'Enviado para revisão')
        if (certo) void estado.recarregar()
        return certo
      }}>
        <Campo rotulo="Link do conteúdo">{(id) => <input id={id} type="url" required autoFocus placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />}</Campo>
      </Formulario>}
    </main>
  )
}
