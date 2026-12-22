import { type AcaoEntrega, type StatusEntrega, acoesDe, prazoDe, proximoStatus } from '../../core/entrega.ts'
import type { Db } from '../db.ts'
import { ErroDeRegra } from '../erros.ts'
import { creator } from './creators.ts'
import { type Quando, lancar } from './razao.ts'

export interface DadosCampanha { nome: string; briefing: string; inicio: string; fim: string }
interface Entrega {
  id: number; campanhaId: number; campanha: string; creatorId: number; creator: string; formato: string; prazo: string; cache: number
  status: StatusEntrega; link: string | null; comentario: string | null; enviadaEm: string | null; aprovadaEm: string | null
}
const SELECT = `SELECT e.id, e.campanha_id AS campanhaId, k.nome AS campanha, e.creator_id AS creatorId, c.nome AS creator, e.formato, e.prazo, e.cache,
  e.status, e.link, e.comentario, e.enviada_em AS enviadaEm, e.aprovada_em AS aprovadaEm
  FROM entrega e JOIN campanha k ON k.id = e.campanha_id JOIN creator c ON c.id = e.creator_id`
const comPrazo = (e: Entrega, hoje: string) => ({ ...e, ...prazoDe(e, hoje), acoes: acoesDe(e.status) })

export const entregasDoCreator = (db: Db, creatorId: number, hoje: string) =>
  db.all<Entrega>(`${SELECT} WHERE e.creator_id = ? ORDER BY e.prazo DESC, e.id DESC`, creatorId).map((e) => comPrazo(e, hoje))
export type EntregaDaTela = ReturnType<typeof entregasDoCreator>[number]

function conferirDatas(d: DadosCampanha) {
  if (d.fim < d.inicio) throw new ErroDeRegra('O fim vem antes do início')
}
export function criarCampanha(db: Db, d: DadosCampanha) {
  conferirDatas(d)
  return db.run('INSERT INTO campanha (nome, briefing, inicio, fim) VALUES (?,?,?,?)', d.nome, d.briefing, d.inicio, d.fim).id
}
export function editarCampanha(db: Db, id: number, d: DadosCampanha) {
  conferirDatas(d)
  const fora = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM entrega WHERE campanha_id = ? AND status <> 'cancelada' AND prazo NOT BETWEEN ? AND ?`, id, d.inicio, d.fim)!.n
  if (fora) throw new ErroDeRegra(`${fora} ${fora === 1 ? 'entrega ficaria' : 'entregas ficariam'} com prazo fora da campanha`, 409)
  if (!db.run('UPDATE campanha SET nome=?, briefing=?, inicio=?, fim=? WHERE id=?', d.nome, d.briefing, d.inicio, d.fim, id).mudou) throw new ErroDeRegra('Campanha não encontrada', 404)
}

export function listarCampanhas(db: Db, hoje: string) {
  const entregas = db.all<Entrega>(`${SELECT} WHERE e.status <> 'cancelada' ORDER BY e.prazo`).map((e) => comPrazo(e, hoje))
  return db.all<DadosCampanha & { id: number }>('SELECT * FROM campanha ORDER BY fim DESC, id DESC').map((k) => {
    const dela = entregas.filter((e) => e.campanhaId === k.id)
    return {
      ...k, fase: hoje < k.inicio ? 'futura' as const : hoje > k.fim ? 'terminada' as const : 'no_ar' as const,
      total: dela.length, aprovadas: dela.filter((e) => e.status === 'aprovada').length, emRevisao: dela.filter((e) => e.status === 'enviada').length,
      atrasadas: dela.filter((e) => e.atrasada).length, cache: dela.reduce((s, e) => s + e.cache, 0),
      creators: [...new Map(dela.map((e) => [e.creatorId, { id: e.creatorId, nome: e.creator }])).values()],
    }
  })
}
export type CampanhaDaLista = ReturnType<typeof listarCampanhas>[number]

export function campanha(db: Db, id: number, hoje: string) {
  const k = db.get<DadosCampanha & { id: number }>('SELECT * FROM campanha WHERE id = ?', id)
  if (!k) throw new ErroDeRegra('Campanha não encontrada', 404)
  const entregas = db.all<Entrega>(`${SELECT} WHERE e.campanha_id = ? ORDER BY e.prazo, e.id`, id).map((e) => comPrazo(e, hoje))
  return { ...k, hoje, entregas, disponiveis: db.all<{ id: number; nome: string }>(`SELECT id, nome FROM creator WHERE etapa = 'ativa' ORDER BY nome`) }
}
export type CampanhaDaTela = ReturnType<typeof campanha>

export function criarEntrega(db: Db, campanhaId: number, e: { creatorId: number; formato: string; prazo: string; cache: number }) {
  const k = db.get<DadosCampanha>('SELECT * FROM campanha WHERE id = ?', campanhaId)
  if (!k) throw new ErroDeRegra('Campanha não encontrada', 404)
  if (creator(db, e.creatorId).etapa !== 'ativa') throw new ErroDeRegra('Só parceria ativa recebe entrega', 409)
  if (e.prazo < k.inicio || e.prazo > k.fim) throw new ErroDeRegra('O prazo precisa cair dentro da campanha')
  return db.run('INSERT INTO entrega (campanha_id, creator_id, formato, prazo, cache) VALUES (?,?,?,?,?)', campanhaId, e.creatorId, e.formato, e.prazo, e.cache).id
}

/** `soDe` limita ao dono da entrega (portal): a de outra pessoa responde como inexistente. */
export function agirNaEntrega(db: Db, id: number, acao: AcaoEntrega, q: Quando, extra: { link?: string; comentario?: string; soDe?: number } = {}) {
  db.tx(() => {
    const e = db.get<Entrega>(`${SELECT} WHERE e.id = ?`, id)
    if (!e || (extra.soDe !== undefined && e.creatorId !== extra.soDe)) throw new ErroDeRegra('Entrega não encontrada', 404)
    const status = proximoStatus(e.status, acao)
    if (acao === 'enviar') db.run('UPDATE entrega SET status=?, link=?, enviada_em=? WHERE id=?', status, extra.link ?? null, q.hoje, id)
    else if (acao === 'pedir_ajuste') db.run('UPDATE entrega SET status=?, comentario=? WHERE id=?', status, extra.comentario ?? null, id)
    else if (acao === 'cancelar') db.run('UPDATE entrega SET status=? WHERE id=?', status, id)
    else {
      db.run('UPDATE entrega SET status=?, aprovada_em=? WHERE id=?', status, q.hoje, id)
      if (e.cache > 0) lancar(db, { creatorId: e.creatorId, tipo: 'cache', valor: e.cache, data: q.hoje, liberaEm: q.hoje, descricao: `${e.formato}, ${e.campanha}`, entregaId: id }, q)
    }
  })
}
