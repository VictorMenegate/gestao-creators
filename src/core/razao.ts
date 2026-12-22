import { inicioDoMesSeguinte, maior, mesDe, somarDias } from './datas.ts'

export type TipoLancamento = 'comissao' | 'estorno' | 'cache' | 'ajuste' | 'pagamento' | 'pagamento_devolvido'
export const NOME_LANCAMENTO: Record<TipoLancamento, string> = {
  comissao: 'Comissão', estorno: 'Estorno', cache: 'Cachê', ajuste: 'Ajuste', pagamento: 'Pagamento', pagamento_devolvido: 'Pix devolvido',
}
export interface Lancamento { id: number; tipo: TipoLancamento; valor: number; data: string; liberaEm: string }

/** A comissão do mês fica aberta até o mês acabar e passar a carência das devoluções. */
export const liberacaoDaVenda = (dataDaVenda: string, carenciaDias: number) => somarDias(inicioDoMesSeguinte(dataDaVenda), carenciaDias)

/** Período ainda aberto: o estorno abate lá dentro. Já liberado: abate do saldo de agora, mesmo que fique negativo. */
export const liberacaoDoEstorno = (liberacaoDaComissao: string, hoje: string) => maior(liberacaoDaComissao, hoje)

export interface Saldo { total: number; liberado: number; aberto: number }
export function saldo(lancamentos: Lancamento[], hoje: string): Saldo {
  let liberado = 0
  let aberto = 0
  for (const l of lancamentos) if (l.liberaEm <= hoje) liberado += l.valor; else aberto += l.valor
  return { total: liberado + aberto, liberado, aberto }
}

/** Do mais novo para o mais antigo, com o saldo depois de cada lançamento. */
export function extrato<T extends Lancamento>(lancamentos: T[], hoje: string): (T & { saldoApos: number; aberto: boolean })[] {
  let acumulado = 0
  return [...lancamentos].sort((a, b) => a.id - b.id)
    .map((l) => ({ ...l, saldoApos: (acumulado += l.valor), aberto: l.liberaEm > hoje }))
    .reverse()
}

/** O que ainda vai liberar, por data. */
export function agenda(lancamentos: Lancamento[], hoje: string): { liberaEm: string; periodo: string; valor: number }[] {
  const soma = new Map<string, { liberaEm: string; periodo: string; valor: number }>()
  for (const l of lancamentos) {
    if (l.liberaEm <= hoje) continue
    const grupo = soma.get(l.liberaEm) ?? { liberaEm: l.liberaEm, periodo: mesDe(l.data), valor: 0 }
    // Estorno pode ser de um mês posterior ao da venda; o período é o da comissão.
    if (l.tipo === 'comissao') grupo.periodo = mesDe(l.data)
    grupo.valor += l.valor
    soma.set(l.liberaEm, grupo)
  }
  return [...soma.values()].filter((g) => g.valor !== 0).sort((a, b) => (a.liberaEm < b.liberaEm ? -1 : 1))
}
