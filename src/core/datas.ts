/** Datas são texto AAAA-MM-DD: comparam com < e >, e não mudam de dia com o fuso de quem lê. */
const DIA = 86_400_000
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`)

export const somarDias = (d: string, n: number) => new Date(utc(d) + n * DIA).toISOString().slice(0, 10)
export const diasEntre = (de: string, ate: string) => Math.round((utc(ate) - utc(de)) / DIA)
export const mesDe = (d: string) => d.slice(0, 7)
export const maior = (a: string, b: string) => (a > b ? a : b)

export function inicioDoMesSeguinte(d: string): string {
  const [ano = 0, mes = 0] = d.split('-').map(Number)
  return mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, '0')}-01`
}

/** O dia civil da loja, qualquer que seja o fuso do servidor. */
export function diaEm(agora: Date, fuso = 'America/Sao_Paulo'): string {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(agora)
  const v = (t: string) => p.find((x) => x.type === t)!.value
  return `${v('year')}-${v('month')}-${v('day')}`
}
