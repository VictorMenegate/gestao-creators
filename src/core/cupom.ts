import { RegraViolada } from './erros.ts'

export interface Cupom { id: number; creatorId: number; codigo: string; inicio: string; fim: string | null }

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '')
/** Como o cliente digita: minúsculas, espaço e acento não podem perder a venda. */
export const normalizar = (codigo: string) => semAcento(codigo).replace(/\s+/g, '').toUpperCase()

export function validarCodigo(codigo: string): string {
  const c = normalizar(codigo)
  if (!/^[A-Z0-9]{3,20}$/.test(c)) throw new RegraViolada('O código tem de 3 a 20 letras ou números')
  return c
}

export const valeEm = (c: { inicio: string; fim: string | null }, data: string) => c.inicio <= data && (c.fim === null || data <= c.fim)

/** O mesmo código pode mudar de creator, desde que os dois nunca valham no mesmo dia. */
export function conflito(existentes: Cupom[], novo: { codigo: string; inicio: string; fim: string | null }): Cupom | undefined {
  return existentes.find((c) => c.codigo === novo.codigo && (c.fim === null || c.fim >= novo.inicio) && (novo.fim === null || novo.fim >= c.inicio))
}

export type Atribuicao = 'atribuida' | 'sem_cupom' | 'desconhecido' | 'fora_da_vigencia' | 'compra_propria'

/** De quem é a venda, olhando o dono do código no dia da compra (e não o dono de hoje). */
export function atribuir(
  venda: { codigo: string | null; data: string; email: string | null }, cupons: Cupom[], emailDe: (creatorId: number) => string | null,
): { tipo: Atribuicao; cupom?: Cupom } {
  const codigo = venda.codigo ? normalizar(venda.codigo) : ''
  if (!codigo) return { tipo: 'sem_cupom' }
  const comCodigo = cupons.filter((c) => c.codigo === codigo)
  if (!comCodigo.length) return { tipo: 'desconhecido' }
  const cupom = comCodigo.find((c) => valeEm(c, venda.data))
  if (!cupom) return { tipo: 'fora_da_vigencia' }
  const dono = emailDe(cupom.creatorId)?.trim().toLowerCase()
  if (dono && dono === venda.email?.trim().toLowerCase()) return { tipo: 'compra_propria', cupom }
  return { tipo: 'atribuida', cupom }
}

/** Sugestão "LIA10": primeiro nome mais o desconto. */
export const sugerirCodigo = (nome: string, descontoBp: number) =>
  `${normalizar(nome.trim().split(/\s+/)[0] ?? '').replace(/[^A-Z0-9]/g, '').slice(0, 14)}${Math.round(descontoBp / 100)}`
