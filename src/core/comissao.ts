import { somarDias } from './datas.ts'
import { RegraViolada } from './erros.ts'

/** A comissão é opt-in: sem vigência, ou com taxa nula, a venda não gera nada. Taxa em pontos-base (1000 = 10%). */
export interface Vigencia { id: number; inicio: string; taxaBp: number | null }
export const TAXA_MAXIMA = 5000

const ordem = (a: Vigencia, b: Vigencia) => (a.inicio === b.inicio ? a.id - b.id : a.inicio < b.inicio ? -1 : 1)

/** Vence a de início mais recente; no mesmo dia, a gravada por último. */
export function taxaEm(vigencias: Vigencia[], data: string): number | null {
  return vigencias.filter((v) => v.inicio <= data).sort(ordem).at(-1)?.taxaBp ?? null
}

/** Primeiro dia em que uma mudança pode valer sem alcançar venda que já podia ter acontecido. */
export const inicioMinimo = (vigencias: Vigencia[], hoje: string) => (taxaEm(vigencias, hoje) === null ? hoje : somarDias(hoje, 1))

export function validarVigencia(vigencias: Vigencia[], nova: { inicio: string; taxaBp: number | null }, hoje: string) {
  const { inicio, taxaBp } = nova
  if (taxaBp !== null && (!Number.isInteger(taxaBp) || taxaBp < 1 || taxaBp > TAXA_MAXIMA)) {
    throw new RegraViolada(`A taxa vai de 0,01% a ${TAXA_MAXIMA / 100}%`)
  }
  if (inicio < hoje) throw new RegraViolada('Taxa nova não vale para o passado')
  if (inicio < inicioMinimo(vigencias, hoje)) throw new RegraViolada('Já há taxa valendo hoje: a mudança começa a partir de amanhã')
  if (taxaEm(vigencias, inicio) === taxaBp) {
    throw new RegraViolada(taxaBp === null ? 'A comissão já está desligada nessa data' : 'Essa já é a taxa nessa data', true)
  }
}

/** Desligar numa data também derruba os aumentos agendados para depois dela. */
export function iniciosParaDesligar(vigencias: Vigencia[], inicio: string): string[] {
  const depois = trechos(vigencias).filter((t) => t.inicio > inicio && t.taxaBp !== null).map((t) => t.inicio)
  return taxaEm(vigencias, inicio) === null ? depois : [inicio, ...depois]
}

export interface Trecho { inicio: string; fim: string | null; taxaBp: number | null }
/** Vigências gravadas viram trechos sem sobreposição; taxas iguais e seguidas se juntam. */
export function trechos(vigencias: Vigencia[]): Trecho[] {
  const saida: Trecho[] = []
  for (const inicio of [...new Set(vigencias.map((v) => v.inicio))].sort()) {
    const taxaBp = taxaEm(vigencias, inicio)
    const anterior = saida.at(-1)
    if ((anterior?.taxaBp ?? null) === taxaBp) continue
    if (anterior) anterior.fim = somarDias(inicio, -1)
    saida.push({ inicio, fim: null, taxaBp })
  }
  return saida
}

export const comissaoDe = (base: number, taxaBp: number | null) => (taxaBp === null ? 0 : Math.round((base * taxaBp) / 10_000))

/**
 * Estorno proporcional de uma devolução. A conta é sobre o acumulado, não sobre a parcela:
 * somar parcelas arredondadas deixaria centavos para trás quando tudo é devolvido.
 */
export function estornoDe(v: { base: number; comissao: number; jaDevolvido: number }, valor: number): number {
  if (!Number.isInteger(valor) || valor <= 0) throw new RegraViolada('O valor devolvido precisa ser maior que zero')
  const resta = v.base - v.jaDevolvido
  if (valor > resta) throw new RegraViolada(resta === 0 ? 'A venda já foi toda devolvida' : 'A devolução passa do que resta da venda', true)
  const ate = (devolvido: number) => Math.round((v.comissao * devolvido) / v.base)
  return ate(v.jaDevolvido + valor) - ate(v.jaDevolvido)
}
