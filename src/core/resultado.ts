export interface Resultado { creatorId: number; vendas: number; pedidos: number; custo: number }
export type Criterio = 'vendas' | 'retorno' | 'pedidos'

/** Reais vendidos por real gasto; sem custo não há razão a calcular. */
export const retorno = (r: { vendas: number; custo: number }) => (r.custo > 0 ? r.vendas / r.custo : null)
const medida = (r: Resultado, c: Criterio) => (c === 'retorno' ? retorno(r) : r[c])

/** Posições com empate dividido (1, 2, 2, 4). `parte` é a fração do primeiro lugar. Sem resultado positivo, fica fora. */
export function classificar<T extends Resultado>(lista: T[], criterio: Criterio): (T & { posicao: number; parte: number; retorno: number | null })[] {
  const com = lista.map((r) => ({ r, m: medida(r, criterio) })).filter((x): x is { r: T; m: number } => x.m !== null && x.m > 0)
    .sort((a, b) => b.m - a.m || b.r.vendas - a.r.vendas || a.r.creatorId - b.r.creatorId)
  const topo = com[0]?.m ?? 1
  return com.map(({ r, m }) => ({ ...r, retorno: retorno(r), posicao: com.findIndex((x) => x.m === m) + 1, parte: m / topo }))
}
