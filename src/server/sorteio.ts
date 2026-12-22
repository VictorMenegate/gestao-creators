/** Gerador determinístico (mulberry32): a mesma semente dá sempre os mesmos dados. */
export function sorteio(semente: number) {
  let s = semente >>> 0
  const n = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    chance: (p: number) => n() < p,
    entre: (de: number, ate: number) => de + Math.floor(n() * (ate - de + 1)),
    um: <T>(lista: readonly T[]): T => lista[Math.floor(n() * lista.length)]!,
  }
}
