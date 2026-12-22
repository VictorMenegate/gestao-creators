import { type Conta, montarLote, semCobertura, situacaoDaConta } from '../../core/pagamento.ts'
import type { Db } from '../db.ts'
import { ErroDeRegra } from '../erros.ts'
import { type Quando, lancar, lerConfig, saldos } from './razao.ts'

export interface Lote { id: number; status: 'aberto' | 'pago' | 'cancelado'; criadoEm: string; pagoEm: string | null }
export interface ItemDoLote { creatorId: number; nome: string; pix: string; valor: number; devolvidoEm: string | null; motivo: string | null }
const LOTE = 'SELECT id, status, criado_em AS criadoEm, pago_em AS pagoEm FROM lote'

function contas(db: Db, hoje: string): (Conta & { aberto: number })[] {
  const s = saldos(db, hoje)
  return db.all<{ creatorId: number; nome: string; pix: string | null }>('SELECT id AS creatorId, nome, pix FROM creator ORDER BY nome')
    .filter((c) => s.has(c.creatorId)).map((c) => ({ ...c, liberado: s.get(c.creatorId)!.liberado, aberto: s.get(c.creatorId)!.aberto }))
}
const itensDe = (db: Db, id: number) => db.all<ItemDoLote>(
  'SELECT i.creator_id AS creatorId, c.nome, i.pix, i.valor, i.devolvido_em AS devolvidoEm, i.motivo FROM lote_item i JOIN creator c ON c.id = i.creator_id WHERE i.lote_id = ? ORDER BY i.valor DESC, c.nome', id)

export function verLote(db: Db, id: number, hoje: string) {
  const lote = db.get<Lote>(`${LOTE} WHERE id = ?`, id)
  if (!lote) throw new ErroDeRegra('Lote não encontrado', 404)
  const itens = itensDe(db, id)
  const s = saldos(db, hoje)
  const faltam = new Set(lote.status === 'aberto' ? semCobertura(itens, new Map([...s].map(([k, v]) => [k, v.liberado]))).map((i) => i.creatorId) : [])
  return {
    ...lote, itens: itens.map((i) => ({ ...i, semCobertura: faltam.has(i.creatorId) })),
    total: itens.reduce((t, i) => t + (i.devolvidoEm ? 0 : i.valor), 0),
  }
}
export type LoteDaTela = ReturnType<typeof verLote>

export function painel(db: Db, hoje: string) {
  const config = lerConfig(db)
  const aberto = db.get<{ id: number }>(`SELECT id FROM lote WHERE status = 'aberto'`)
  const lista = contas(db, hoje).map((c) => ({ ...c, situacao: situacaoDaConta(c, config.minimo) })).sort((a, b) => b.liberado - a.liberado)
  return {
    config, contas: lista.filter((c) => c.liberado !== 0 || c.aberto !== 0),
    aPagar: lista.filter((c) => c.situacao === 'pagar').reduce((t, c) => t + c.liberado, 0),
    lote: aberto ? verLote(db, aberto.id, hoje) : null,
    historico: db.all<{ id: number }>(`SELECT id FROM lote WHERE status = 'pago' ORDER BY id DESC`).map((l) => verLote(db, l.id, hoje)),
  }
}
export type PainelDePagamentos = ReturnType<typeof painel>

function preencher(db: Db, loteId: number, hoje: string) {
  const lista = contas(db, hoje)
  const itens = montarLote(lista, lerConfig(db).minimo)
  for (const i of itens) db.run('INSERT INTO lote_item (lote_id, creator_id, valor, pix) VALUES (?,?,?,?)', loteId, i.creatorId, i.valor, lista.find((c) => c.creatorId === i.creatorId)!.pix)
  return itens.length
}

export function criarLote(db: Db, q: Quando) {
  return db.tx(() => {
    if (db.get(`SELECT 1 FROM lote WHERE status = 'aberto'`)) throw new ErroDeRegra('Já há um lote aberto', 409)
    const { id } = db.run('INSERT INTO lote (criado_em) VALUES (?)', q.hoje)
    if (!preencher(db, id, q.hoje)) throw new ErroDeRegra('Ninguém atingiu o mínimo com Pix cadastrado', 409)
    return id
  })
}

function exigirAberto(db: Db, id: number) {
  const l = db.get<Lote>(`${LOTE} WHERE id = ?`, id)
  if (!l) throw new ErroDeRegra('Lote não encontrado', 404)
  if (l.status !== 'aberto') throw new ErroDeRegra(`Lote já ${l.status}`, 409)
}

/** Refaz o lote com os saldos de agora; quem tinha sido tirado volta. */
export function recalcularLote(db: Db, id: number, q: Quando) {
  db.tx(() => {
    exigirAberto(db, id)
    db.run('DELETE FROM lote_item WHERE lote_id = ?', id)
    if (!preencher(db, id, q.hoje)) throw new ErroDeRegra('Ninguém mais atinge o mínimo: cancele o lote', 409)
  })
}
export function tirarDoLote(db: Db, id: number, creatorId: number) {
  exigirAberto(db, id)
  if (!db.run('DELETE FROM lote_item WHERE lote_id = ? AND creator_id = ?', id, creatorId).mudou) throw new ErroDeRegra('Não está no lote', 404)
}
export function cancelarLote(db: Db, id: number) {
  exigirAberto(db, id)
  db.run(`UPDATE lote SET status = 'cancelado' WHERE id = ?`, id)
}

export function pagarLote(db: Db, id: number, q: Quando) {
  db.tx(() => {
    exigirAberto(db, id)
    const { itens } = verLote(db, id, q.hoje)
    if (!itens.length) throw new ErroDeRegra('O lote está vazio', 409)
    const faltam = itens.filter((i) => i.semCobertura)
    if (faltam.length) throw new ErroDeRegra(`O saldo mudou desde que o lote foi montado (${faltam.map((i) => i.nome).join(', ')}): recalcule`, 409)
    for (const i of itens) lancar(db, { creatorId: i.creatorId, tipo: 'pagamento', valor: -i.valor, data: q.hoje, liberaEm: q.hoje, descricao: `Lote ${id}`, loteId: id }, q)
    db.run(`UPDATE lote SET status = 'pago', pago_em = ? WHERE id = ?`, q.hoje, id)
  })
}

/** Pix que voltou: o pagamento continua no extrato e um lançamento contrário devolve o saldo. */
export function devolverPix(db: Db, id: number, creatorId: number, motivo: string, q: Quando) {
  db.tx(() => {
    const lote = verLote(db, id, q.hoje)
    if (lote.status !== 'pago') throw new ErroDeRegra('Só lote pago tem Pix devolvido', 409)
    const item = lote.itens.find((i) => i.creatorId === creatorId)
    if (!item) throw new ErroDeRegra('Não está no lote', 404)
    if (item.devolvidoEm) throw new ErroDeRegra('Esse Pix já foi devolvido', 409)
    db.run('UPDATE lote_item SET devolvido_em = ?, motivo = ? WHERE lote_id = ? AND creator_id = ?', q.hoje, motivo, id, creatorId)
    lancar(db, { creatorId, tipo: 'pagamento_devolvido', valor: item.valor, data: q.hoje, liberaEm: q.hoje, descricao: `Lote ${id}: ${motivo}`, loteId: id }, q)
  })
}
