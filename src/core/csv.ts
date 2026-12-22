/** CSV com ponto e vírgula. Texto que começaria uma fórmula na planilha ganha apóstrofo. */
export function csv(linhas: (string | number)[][]): string {
  const celula = (v: string | number) => {
    if (typeof v === 'number') return String(v)
    const t = /^[=+\-@\t\r]/.test(v) && !/^-?\d+(,\d+)?$/.test(v) ? `'${v}` : v
    return /[";\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t
  }
  return linhas.map((l) => l.map(celula).join(';')).join('\r\n')
}
export const reaisCsv = (centavos: number) => {
  const abs = Math.abs(centavos)
  return `${centavos < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}
