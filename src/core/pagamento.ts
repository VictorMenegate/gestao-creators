export interface Conta { creatorId: number; nome: string; pix: string | null; liberado: number }
export type SituacaoDaConta = 'pagar' | 'sem_pix' | 'abaixo' | 'devedor' | 'zerada'

export function situacaoDaConta(c: { liberado: number; pix: string | null }, minimo: number): SituacaoDaConta {
  if (c.liberado < 0) return 'devedor'
  if (c.liberado === 0) return 'zerada'
  if (c.liberado < minimo) return 'abaixo'
  return c.pix?.trim() ? 'pagar' : 'sem_pix'
}

/** Paga o liberado inteiro de quem atingiu o mínimo; o resto continua acumulando. */
export const montarLote = (contas: Conta[], minimo: number) =>
  contas.filter((c) => situacaoDaConta(c, minimo) === 'pagar').map((c) => ({ creatorId: c.creatorId, valor: c.liberado }))

/** Itens que o saldo já não cobre: uma devolução pode chegar entre montar e pagar. */
export const semCobertura = <T extends { creatorId: number; valor: number }>(itens: T[], liberado: Map<number, number>) =>
  itens.filter((i) => i.valor > (liberado.get(i.creatorId) ?? 0))
