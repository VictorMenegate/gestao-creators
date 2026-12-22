import { taxaEm } from '../../core/comissao.ts'
import { valeEm } from '../../core/cupom.ts'
import { agenda, extrato, saldo } from '../../core/razao.ts'
import type { Db } from '../db.ts'
import { ErroDeRegra } from '../erros.ts'
import { entregasDoCreator } from './campanhas.ts'
import { creator, cuponsDe, vigenciasDe } from './creators.ts'
import { type Quando, lancamentosDe, lerConfig } from './razao.ts'

export async function hashDoToken(token: string) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** O link só aparece uma vez: o banco guarda o hash. Gerar outro derruba o anterior. */
export async function gerarToken(db: Db, creatorId: number, q: Quando) {
  creator(db, creatorId)
  const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+', '-').replaceAll('/', '_')
  db.run('UPDATE creator SET token_hash = ?, token_em = ? WHERE id = ?', await hashDoToken(token), q.hoje, creatorId)
  return token
}
export function revogarToken(db: Db, creatorId: number) {
  creator(db, creatorId)
  db.run('UPDATE creator SET token_hash = NULL, token_em = NULL WHERE id = ?', creatorId)
}
export async function donoDoToken(db: Db, token: string | undefined): Promise<number> {
  const c = token ? db.get<{ id: number }>('SELECT id FROM creator WHERE token_hash = ?', await hashDoToken(token)) : undefined
  if (!c) throw new ErroDeRegra('Link inválido ou substituído. Peça um novo.', 404)
  return c.id
}

/** Lista branca: só sai daqui o que é da própria pessoa, sem dado de cliente nem anotação interna. */
export function portal(db: Db, creatorId: number, q: Quando) {
  const c = creator(db, creatorId)
  const lancamentos = lancamentosDe(db, creatorId)
  return {
    nome: c.nome, arroba: c.arroba, pix: c.pix, hoje: q.hoje, minimo: lerConfig(db).minimo,
    saldo: saldo(lancamentos, q.hoje), agenda: agenda(lancamentos, q.hoje), extrato: extrato(lancamentos, q.hoje),
    taxaHoje: taxaEm(vigenciasDe(db, creatorId), q.hoje),
    cupons: cuponsDe(db, creatorId).filter((x) => valeEm(x, q.hoje)).map((x) => ({ codigo: x.codigo, descontoBp: x.descontoBp })),
    entregas: entregasDoCreator(db, creatorId, q.hoje).filter((e) => e.status !== 'cancelada').map((e) => ({
      id: e.id, campanha: e.campanha, formato: e.formato, prazo: e.prazo, cache: e.cache, status: e.status, link: e.link,
      comentario: e.status === 'ajustes' ? e.comentario : null, atrasada: e.atrasada, dias: e.dias, podeEnviar: e.acoes.includes('enviar'),
    })),
  }
}
export type Portal = ReturnType<typeof portal>
