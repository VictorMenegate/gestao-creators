import { type FormEvent, useId, useState } from 'react'
import { sugerirCodigo } from '../../core/cupom.ts'
import { type Etapa, NOME_ETAPA } from '../../core/funil.ts'
import type { DadosCreator } from '../../server/servicos/creators.ts'
import { api } from '../kit/api.ts'
import { centavos } from '../kit/formato.ts'
import { avisar, Botao, Campo, Dialogo, tentar } from '../kit/ui.tsx'

/** Diálogo com formulário: Enter envia, e o botão trava enquanto grava. */
export function Formulario(p: { titulo: string; acao: string; aoFechar: () => void; aoEnviar: () => Promise<boolean>; children: React.ReactNode; largo?: boolean; perigo?: boolean }) {
  const id = useId()
  const [indo, setIndo] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setIndo(true)
    if (await p.aoEnviar()) p.aoFechar(); else setIndo(false)
  }
  return (
    <Dialogo titulo={p.titulo} aoFechar={p.aoFechar} largo={p.largo} pe={<><Botao onClick={p.aoFechar}>Voltar</Botao><Botao tipo={p.perigo ? 'perigo' : 'primario'} type="submit" form={id} disabled={indo}>{p.acao}</Botao></>}>
      <form id={id} className="grade" onSubmit={enviar}>{p.children}</form>
    </Dialogo>
  )
}

/** Campo de número em português ("10,5"), que devolve centésimos: serve para dinheiro e para taxa. */
export function lerCentesimos(texto: string, nome: string): number | null {
  const v = centavos(texto)
  if (v === null) avisar(`${nome}: número inválido`, 'ruim')
  return v
}

export const REDES = ['Vídeos curtos', 'Fotos', 'Canal de vídeo', 'Podcast', 'Blog']
export function FormCreator({ creator, aoFechar, aoSalvar }: { creator?: DadosCreator & { id: number }; aoFechar: () => void; aoSalvar: (id: number) => void }) {
  const [d, setD] = useState({
    nome: creator?.nome ?? '', arroba: creator?.arroba ?? '', rede: creator?.rede ?? REDES[0]!, nicho: creator?.nicho ?? '', seguidores: String(creator?.seguidores ?? ''),
    email: creator?.email ?? '', telefone: creator?.telefone ?? '', cidade: creator?.cidade ?? '', pix: creator?.pix ?? '', obs: creator?.obs ?? '',
  })
  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) })
  const enviar = () => tentar(async () => {
    const corpo = { ...d, seguidores: Number(d.seguidores.replace(/\D/g, '')) }
    const r = creator ? await api(`/api/creators/${creator.id}`, 'PUT', corpo) : await api<{ id: number }>('/api/creators', 'POST', corpo)
    aoSalvar(creator?.id ?? (r as { id: number }).id)
  }, creator ? 'Ficha salva' : 'Creator na descoberta')
  return (
    <Formulario titulo={creator ? 'Editar ficha' : 'Novo creator'} acao="Salvar" aoFechar={aoFechar} aoEnviar={enviar} largo>
      <div className="grade g3">
        <Campo rotulo="Nome">{(id) => <input id={id} required autoFocus {...campo('nome')} />}</Campo>
        <Campo rotulo="Perfil">{(id) => <input id={id} required placeholder="@perfil" {...campo('arroba')} />}</Campo>
        <Campo rotulo="Canal">{(id) => <select id={id} {...campo('rede')}>{REDES.map((r) => <option key={r}>{r}</option>)}</select>}</Campo>
        <Campo rotulo="Nicho">{(id) => <input id={id} required {...campo('nicho')} />}</Campo>
        <Campo rotulo="Seguidores">{(id) => <input id={id} required inputMode="numeric" {...campo('seguidores')} />}</Campo>
        <Campo rotulo="Cidade">{(id) => <input id={id} {...campo('cidade')} />}</Campo>
        <Campo rotulo="E-mail">{(id) => <input id={id} type="email" {...campo('email')} />}</Campo>
        <Campo rotulo="Telefone">{(id) => <input id={id} {...campo('telefone')} />}</Campo>
        <Campo rotulo="Chave Pix">{(id) => <input id={id} {...campo('pix')} />}</Campo>
      </div>
      <Campo rotulo="Anotações">{(id) => <textarea id={id} rows={3} {...campo('obs')} />}</Campo>
    </Formulario>
  )
}

interface Alvo { id: number; nome: string; cupom: string | null }
/** Muda a etapa e abre o diálogo quando a etapa pede algo: cupom para ativar, motivo para encerrar. */
export function useMudanca(aoMudar: () => void) {
  const [pedido, setPedido] = useState<{ alvo: Alvo; para: Etapa } | null>(null)
  const gravar = async (alvo: Alvo, para: Etapa, extra: object = {}) => {
    const certo = await tentar(() => api(`/api/creators/${alvo.id}/etapa`, 'POST', { para, ...extra }), `${alvo.nome}: ${NOME_ETAPA[para]}`)
    if (certo) aoMudar()
    return certo
  }
  const mudar = (alvo: Alvo, para: Etapa) => {
    if (para === 'encerrada' || (para === 'ativa' && !alvo.cupom)) setPedido({ alvo, para })
    else void gravar(alvo, para)
  }
  const fechar = () => setPedido(null)
  const dialogo = pedido && (pedido.para === 'encerrada'
    ? <Encerrar nome={pedido.alvo.nome} aoFechar={fechar} aoEnviar={(motivo) => gravar(pedido.alvo, 'encerrada', { motivo })} />
    : <Ativar nome={pedido.alvo.nome} aoFechar={fechar} aoEnviar={(x) => gravar(pedido.alvo, 'ativa', x)} />)
  return { mudar, dialogo }
}

function Encerrar(p: { nome: string; aoFechar: () => void; aoEnviar: (motivo: string) => Promise<boolean> }) {
  const [motivo, setMotivo] = useState('')
  return (
    <Formulario titulo={`Encerrar com ${p.nome}`} acao="Encerrar" perigo aoFechar={p.aoFechar} aoEnviar={() => p.aoEnviar(motivo)}>
      <Campo rotulo="Motivo" dica="Cupom e comissão param de valer amanhã. O saldo continua a pagar.">{(id) => <input id={id} required autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
    </Formulario>
  )
}

function Ativar(p: { nome: string; aoFechar: () => void; aoEnviar: (x: object) => Promise<boolean> }) {
  const [codigo, setCodigo] = useState(sugerirCodigo(p.nome, 1000))
  const [desconto, setDesconto] = useState('10')
  const [comissao, setComissao] = useState(false)
  const [taxa, setTaxa] = useState('10')
  const enviar = async () => {
    const descontoBp = lerCentesimos(desconto, 'Desconto')
    const taxaBp = comissao ? lerCentesimos(taxa, 'Comissão') : undefined
    if (descontoBp === null || taxaBp === null) return false
    return p.aoEnviar({ cupom: { codigo, descontoBp }, taxaBp })
  }
  return (
    <Formulario titulo={`Ativar ${p.nome}`} acao="Ativar" aoFechar={p.aoFechar} aoEnviar={enviar}>
      <div className="grade g2c">
        <Campo rotulo="Cupom">{(id) => <input id={id} required autoFocus className="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} />}</Campo>
        <Campo rotulo="Desconto (%)">{(id) => <input id={id} required inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} />}</Campo>
      </div>
      <label className="linha-flex"><input type="checkbox" checked={comissao} onChange={(e) => setComissao(e.target.checked)} />Pagar comissão</label>
      {comissao && <Campo rotulo="Comissão (%)">{(id) => <input id={id} required inputMode="decimal" value={taxa} onChange={(e) => setTaxa(e.target.value)} />}</Campo>}
    </Formulario>
  )
}
