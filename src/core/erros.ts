/** Violação de regra de negócio. `conflito` marca o que depende do estado atual, e não do que foi digitado. */
export class RegraViolada extends Error {
  conflito: boolean
  constructor(mensagem: string, conflito = false) {
    super(mensagem)
    this.conflito = conflito
  }
}
