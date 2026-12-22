import { sorteio } from './sorteio.ts'

export interface PedidoExterno {
  pedido: string; data: string; cliente: string; email: string | null
  produtos: number; desconto: number; frete: number; codigo: string | null
}
export type EventoDaLoja = { tipo: 'venda'; pedido: PedidoExterno } | { tipo: 'devolucao'; externo: string; pedido: string; valor: number }
/** Uma loja de verdade entraria aqui. O cursor é dela: devolvemos na próxima busca o que ela mandou. */
export interface CanalDeVendas { buscar(cursor: number): Promise<{ eventos: EventoDaLoja[]; cursor: number }> }

const CLIENTES = ['Otávio Brandão', 'Helena Sarmento', 'Rui Valadares', 'Cecília Prates', 'Ivo Mascarenhas', 'Noemi Furtado', 'Dario Peçanha', 'Elisa Quintela']
const POR_BUSCA = 5

/**
 * Loja de mentira. Repete de propósito um pedido da busca anterior, manda cupom com erro de digitação
 * e devolve parte de um pedido antigo, que é o que uma integração real faz.
 */
export function lojaSimulada(ctx: { hoje: () => string; codigos: () => string[] }): CanalDeVendas {
  const gerar = (busca: number, codigos: string[]): PedidoExterno[] => {
    const s = sorteio(7000 + busca)
    return Array.from({ length: POR_BUSCA }, (_, i) => {
      const cliente = s.um(CLIENTES)
      const produtos = s.entre(29, 240) * 100 - 10
      const sorte = s.entre(1, 10)
      const codigo = s.um(codigos.length ? codigos : ['LUME5'])
      return {
        pedido: `L-${50001 + busca * POR_BUSCA + i}`, data: ctx.hoje(), cliente, email: `cliente${s.entre(1, 90)}@example.com`,
        produtos, desconto: Math.round(produtos / 10), frete: s.um([0, 1290, 1890]),
        codigo: sorte <= 7 ? ` ${codigo.toLowerCase()}` : sorte === 8 ? `${codigo}X` : null,
      }
    })
  }
  return {
    async buscar(cursor) {
      const codigos = ctx.codigos()
      const eventos: EventoDaLoja[] = gerar(cursor, codigos).map((pedido) => ({ tipo: 'venda', pedido }))
      if (cursor > 0) {
        const antigo = gerar(cursor - 1, codigos)[0]!
        eventos.push({ tipo: 'venda', pedido: antigo })
        eventos.push({ tipo: 'devolucao', externo: `DEV-${cursor}`, pedido: antigo.pedido, valor: Math.round((antigo.produtos - antigo.desconto) / 2) })
      }
      return { eventos, cursor: cursor + 1 }
    },
  }
}
