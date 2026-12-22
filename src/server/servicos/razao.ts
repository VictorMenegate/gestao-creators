import type { Saldo, TipoLancamento } from '../../core/razao.ts'
import type { Db } from '../db.ts'
import { ErroDeRegra } from '../erros.ts'

/** O instante de uma operação: o dia da loja e o carimbo exato. */
export interface Quando { hoje: string; agora: string }

export interface NovoLancamento {
  creatorId: number; tipo: TipoLancamento; valor: number; data: string; liberaEm: string; descricao: string
  vendaId?: number; devolucaoId?: number; entregaId?: number; loteId?: number
}
export const lancar = (db: Db, l: NovoLancamento, q: Quando) =>
  db.run(`INSERT INTO lancamento (creator_id, tipo, valor, data, libera_em, descricao, venda_id, devolucao_id, entrega_id, lote_id, criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`, l.creatorId, l.tipo, l.valor, l.data, l.liberaEm, l.descricao,
  l.vendaId ?? null, l.devolucaoId ?? null, l.entregaId ?? null, l.loteId ?? null, q.agora).id

/** Saldo nunca é gravado: é sempre a soma dos lançamentos. */
export function saldos(db: Db, hoje: string): Map<number, Saldo> {
  const linhas = db.all<{ id: number; total: number; liberado: number }>(
    'SELECT creator_id AS id, SUM(valor) AS total, SUM(CASE WHEN libera_em <= ? THEN valor ELSE 0 END) AS liberado FROM lancamento GROUP BY creator_id', hoje)
  return new Map(linhas.map((l) => [l.id, { total: l.total, liberado: l.liberado, aberto: l.total - l.liberado }]))
}

export interface LinhaRazao {
  id: number; tipo: TipoLancamento; valor: number; data: string; liberaEm: string; descricao: string; taxaBp: number | null
}
export const lancamentosDe = (db: Db, creatorId: number) => db.all<LinhaRazao>(
  `SELECT l.id, l.tipo, l.valor, l.data, l.libera_em AS liberaEm, l.descricao, v.taxa_bp AS taxaBp
   FROM lancamento l LEFT JOIN venda v ON v.id = l.venda_id WHERE l.creator_id = ? ORDER BY l.id`, creatorId)

export interface Config { carenciaDias: number; minimo: number }
export const lerConfig = (db: Db) => db.get<Config>('SELECT carencia_dias AS carenciaDias, minimo FROM config WHERE id = 1')!

export function ajustar(db: Db, creatorId: number, valor: number, descricao: string, q: Quando) {
  if (!db.get('SELECT 1 FROM creator WHERE id = ?', creatorId)) throw new ErroDeRegra('Creator não encontrado', 404)
  return lancar(db, { creatorId, tipo: 'ajuste', valor, data: q.hoje, liberaEm: q.hoje, descricao }, q)
}
