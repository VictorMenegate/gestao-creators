import { diasEntre } from './datas.ts'
import { RegraViolada } from './erros.ts'

export const FORMATOS = ['Vídeo curto', 'Foto', 'Stories', 'Vídeo longo', 'Live'] as const
export type StatusEntrega = 'pendente' | 'enviada' | 'ajustes' | 'aprovada' | 'cancelada'
export type AcaoEntrega = 'enviar' | 'aprovar' | 'pedir_ajuste' | 'cancelar'
export const NOME_STATUS: Record<StatusEntrega, string> = {
  pendente: 'Pendente', enviada: 'Em revisão', ajustes: 'Em ajuste', aprovada: 'Aprovada', cancelada: 'Cancelada',
}

const FLUXO: Record<StatusEntrega, Partial<Record<AcaoEntrega, StatusEntrega>>> = {
  pendente: { enviar: 'enviada', cancelar: 'cancelada' },
  enviada: { enviar: 'enviada', aprovar: 'aprovada', pedir_ajuste: 'ajustes', cancelar: 'cancelada' },
  ajustes: { enviar: 'enviada', cancelar: 'cancelada' },
  // Aprovar já lançou o cachê: daqui só se corrige com ajuste no extrato.
  aprovada: {},
  cancelada: {},
}
export const acoesDe = (s: StatusEntrega) => Object.keys(FLUXO[s]) as AcaoEntrega[]
export function proximoStatus(atual: StatusEntrega, acao: AcaoEntrega): StatusEntrega {
  const p = FLUXO[atual][acao]
  if (!p) throw new RegraViolada(`Entrega ${NOME_STATUS[atual].toLowerCase()} não aceita essa ação`, true)
  return p
}

export const emAberto = (s: StatusEntrega) => s === 'pendente' || s === 'enviada' || s === 'ajustes'

/** Só atrasa o que depende da creator: conteúdo parado na nossa revisão não conta contra ela. */
export function prazoDe(e: { status: StatusEntrega; prazo: string }, hoje: string): { atrasada: boolean; dias: number } {
  const dias = diasEntre(hoje, e.prazo)
  return { atrasada: dias < 0 && (e.status === 'pendente' || e.status === 'ajustes'), dias }
}
