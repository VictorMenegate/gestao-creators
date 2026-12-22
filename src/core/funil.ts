import { diasEntre } from './datas.ts'
import { RegraViolada } from './erros.ts'

export const ETAPAS = ['descoberta', 'contato', 'negociacao', 'ativa', 'pausada', 'encerrada'] as const
export type Etapa = (typeof ETAPAS)[number]
export const NOME_ETAPA: Record<Etapa, string> = {
  descoberta: 'Descoberta', contato: 'Contato', negociacao: 'Negociação', ativa: 'Ativa', pausada: 'Pausada', encerrada: 'Encerrada',
}

const DESTINOS: Record<Etapa, readonly Etapa[]> = {
  descoberta: ['contato', 'negociacao', 'encerrada'],
  contato: ['negociacao', 'descoberta', 'encerrada'],
  negociacao: ['ativa', 'contato', 'encerrada'],
  ativa: ['pausada', 'encerrada'],
  pausada: ['ativa', 'encerrada'],
  encerrada: ['contato'],
}
export const destinosDe = (e: Etapa) => DESTINOS[e]

export interface ContextoDaMudanca { temCupom: boolean; entregasAbertas: number; motivo?: string }

export function validarMudanca(de: Etapa, para: Etapa, ctx: ContextoDaMudanca) {
  if (de === para) throw new RegraViolada(`Já está em ${NOME_ETAPA[de]}`, true)
  if (!DESTINOS[de].includes(para)) throw new RegraViolada(`De ${NOME_ETAPA[de]} não dá para ir direto a ${NOME_ETAPA[para]}`, true)
  if (para === 'ativa' && !ctx.temCupom) throw new RegraViolada('Parceria ativa precisa de um cupom valendo', true)
  if (para === 'encerrada') {
    if (!ctx.motivo?.trim()) throw new RegraViolada('Informe o motivo do encerramento')
    if (ctx.entregasAbertas > 0) {
      throw new RegraViolada(`Há ${ctx.entregasAbertas} ${ctx.entregasAbertas === 1 ? 'entrega em aberto' : 'entregas em aberto'}: conclua ou cancele antes`, true)
    }
  }
}

/** Dias sem andar a partir dos quais a conversa esfriou. Etapas de parceria não esfriam. */
const LIMITE: Partial<Record<Etapa, number>> = { descoberta: 21, contato: 7, negociacao: 10 }
export function tempoNaEtapa(etapa: Etapa, desde: string, hoje: string) {
  const dias = Math.max(0, diasEntre(desde, hoje))
  const limite = LIMITE[etapa]
  return { dias, parado: limite !== undefined && dias > limite }
}
