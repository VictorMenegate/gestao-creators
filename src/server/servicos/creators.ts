import { type Vigencia, inicioMinimo, iniciosParaDesligar, taxaEm, trechos, validarVigencia } from '../../core/comissao.ts'
import { type Cupom, conflito, validarCodigo, valeEm } from '../../core/cupom.ts'
import { somarDias } from '../../core/datas.ts'
import { type Etapa, destinosDe, tempoNaEtapa, validarMudanca } from '../../core/funil.ts'
import { agenda, extrato, saldo } from '../../core/razao.ts'
import type { Db } from '../db.ts'
import { ErroDeRegra } from '../erros.ts'
import { type Quando, lancamentosDe, lerConfig, saldos } from './razao.ts'
import { resultadoDe } from './vendas.ts'

export interface DadosCreator {
  nome: string; arroba: string; rede: string; nicho: string; seguidores: number
  email: string | null; telefone: string | null; cidade: string | null; pix: string | null; obs: string
}
export interface CreatorBase extends DadosCreator { id: number; etapa: Etapa; etapaEm: string; tokenEm: string | null; criadoEm: string }
const CAMPOS = 'id, nome, arroba, rede, nicho, seguidores, email, telefone, cidade, pix, obs, etapa, etapa_em AS etapaEm, token_em AS tokenEm, criado_em AS criadoEm'

export function creator(db: Db, id: number): CreatorBase {
  const c = db.get<CreatorBase>(`SELECT ${CAMPOS} FROM creator WHERE id = ?`, id)
  if (!c) throw new ErroDeRegra('Creator não encontrado', 404)
  return c
}

export type CupomDoCreator = Cupom & { descontoBp: number }
export const cuponsDe = (db: Db, creatorId: number) => db.all<CupomDoCreator>(
  'SELECT id, creator_id AS creatorId, codigo, desconto_bp AS descontoBp, inicio, fim FROM cupom WHERE creator_id = ? ORDER BY inicio DESC, id DESC', creatorId)
export const vigenciasDe = (db: Db, creatorId: number) =>
  db.all<Vigencia>('SELECT id, inicio, taxa_bp AS taxaBp FROM vigencia WHERE creator_id = ?', creatorId)

function conferirArroba(db: Db, arroba: string, id = 0) {
  if (db.get('SELECT 1 FROM creator WHERE arroba = ? AND id <> ?', arroba, id)) throw new ErroDeRegra(`${arroba} já está cadastrado`, 409)
}

export function criarCreator(db: Db, d: DadosCreator, q: Quando) {
  conferirArroba(db, d.arroba)
  return db.tx(() => {
    const { id } = db.run(`INSERT INTO creator (nome, arroba, rede, nicho, seguidores, email, telefone, cidade, pix, obs, etapa_em, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      d.nome, d.arroba, d.rede, d.nicho, d.seguidores, d.email, d.telefone, d.cidade, d.pix, d.obs, q.hoje, q.agora)
    db.run('INSERT INTO historico (creator_id, para, em) VALUES (?,?,?)', id, 'descoberta', q.hoje)
    return id
  })
}

export function editarCreator(db: Db, id: number, d: DadosCreator) {
  creator(db, id)
  conferirArroba(db, d.arroba, id)
  db.run('UPDATE creator SET nome=?, arroba=?, rede=?, nicho=?, seguidores=?, email=?, telefone=?, cidade=?, pix=?, obs=? WHERE id=?',
    d.nome, d.arroba, d.rede, d.nicho, d.seguidores, d.email, d.telefone, d.cidade, d.pix, d.obs, id)
}

export function criarCupom(db: Db, creatorId: number, c: { codigo: string; descontoBp: number; inicio?: string }, q: Quando) {
  const dono = creator(db, creatorId)
  if (dono.etapa === 'encerrada') throw new ErroDeRegra('Parceria encerrada não recebe cupom', 409)
  const codigo = validarCodigo(c.codigo)
  const inicio = c.inicio ?? q.hoje
  // Data passada passaria a dizer que vendas já lidas eram de outra pessoa.
  if (inicio < q.hoje) throw new ErroDeRegra('O cupom não pode começar no passado')
  const mesmos = db.all<Cupom>('SELECT id, creator_id AS creatorId, codigo, inicio, fim FROM cupom WHERE codigo = ?', codigo)
  const outro = conflito(mesmos, { codigo, inicio, fim: null })
  if (outro) throw new ErroDeRegra(`${codigo} já é de ${creator(db, outro.creatorId).nome} nesse período`, 409)
  return db.run('INSERT INTO cupom (creator_id, codigo, desconto_bp, inicio) VALUES (?,?,?,?)', creatorId, codigo, c.descontoBp, inicio).id
}

/** Vale até o fim do dia de hoje. Cupom que nem começou some. */
export function encerrarCupom(db: Db, id: number, q: Quando) {
  const c = db.get<{ inicio: string; fim: string | null }>('SELECT inicio, fim FROM cupom WHERE id = ?', id)
  if (!c) throw new ErroDeRegra('Cupom não encontrado', 404)
  if (c.fim !== null) throw new ErroDeRegra('Cupom já encerrado', 409)
  if (c.inicio > q.hoje) db.run('DELETE FROM cupom WHERE id = ?', id)
  else db.run('UPDATE cupom SET fim = ? WHERE id = ?', q.hoje, id)
}

export function mudarTaxa(db: Db, creatorId: number, nova: { inicio: string; taxaBp: number | null }, q: Quando) {
  creator(db, creatorId)
  const atuais = vigenciasDe(db, creatorId)
  const gravar = (inicio: string) => db.run('INSERT INTO vigencia (creator_id, inicio, taxa_bp, criado_em) VALUES (?,?,?,?)', creatorId, inicio, nova.taxaBp, q.agora)
  validarVigencia(atuais, nova, q.hoje)
  db.tx(() => { for (const i of nova.taxaBp === null ? iniciosParaDesligar(atuais, nova.inicio) : [nova.inicio]) gravar(i) })
}

export interface Mudanca { para: Etapa; motivo?: string; cupom?: { codigo: string; descontoBp: number }; taxaBp?: number }
/** Ativar pode já criar cupom e taxa; encerrar desliga os dois. Tudo junto ou nada. */
export function mudarEtapa(db: Db, id: number, m: Mudanca, q: Quando) {
  db.tx(() => {
    const c = creator(db, id)
    if (m.para === 'ativa' && m.cupom) criarCupom(db, id, m.cupom, q)
    const cupons = cuponsDe(db, id)
    const abertas = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM entrega WHERE creator_id = ? AND status IN ('pendente','enviada','ajustes')`, id)!.n
    validarMudanca(c.etapa, m.para, { temCupom: cupons.some((x) => valeEm(x, q.hoje)), entregasAbertas: abertas, motivo: m.motivo })
    if (m.para === 'ativa' && m.taxaBp) {
      const vs = vigenciasDe(db, id)
      const inicio = inicioMinimo(vs, q.hoje)
      if (taxaEm(vs, inicio) !== m.taxaBp) mudarTaxa(db, id, { inicio, taxaBp: m.taxaBp }, q)
    }
    if (m.para === 'encerrada') {
      for (const x of cupons) if (x.fim === null) encerrarCupom(db, x.id, q)
      const amanha = somarDias(q.hoje, 1)
      for (const inicio of iniciosParaDesligar(vigenciasDe(db, id), amanha)) {
        db.run('INSERT INTO vigencia (creator_id, inicio, taxa_bp, criado_em) VALUES (?,?,NULL,?)', id, inicio, q.agora)
      }
    }
    db.run('UPDATE creator SET etapa = ?, etapa_em = ? WHERE id = ?', m.para, q.hoje, id)
    db.run('INSERT INTO historico (creator_id, de, para, motivo, em) VALUES (?,?,?,?,?)', id, c.etapa, m.para, m.motivo?.trim() || null, q.hoje)
  })
}

export function listarCreators(db: Db, q: Quando) {
  const s = saldos(db, q.hoje)
  const res = resultadoDe(db, somarDias(q.hoje, -29), q.hoje)
  const cupons = db.all<{ id: number; codigo: string }>('SELECT creator_id AS id, codigo FROM cupom WHERE inicio <= ? AND (fim IS NULL OR fim >= ?) ORDER BY id', q.hoje, q.hoje)
  const cupomDe = new Map(cupons.map((c) => [c.id, c.codigo]))
  const atrasos = new Map(db.all<{ id: number; n: number }>(`SELECT creator_id AS id, COUNT(*) AS n FROM entrega WHERE status IN ('pendente','ajustes') AND prazo < ? GROUP BY creator_id`, q.hoje).map((l) => [l.id, l.n]))
  return db.all<CreatorBase>(`SELECT ${CAMPOS} FROM creator ORDER BY etapa_em, nome`).map((c) => ({
    id: c.id, nome: c.nome, arroba: c.arroba, rede: c.rede, nicho: c.nicho, seguidores: c.seguidores, etapa: c.etapa,
    ...tempoNaEtapa(c.etapa, c.etapaEm, q.hoje),
    destinos: destinosDe(c.etapa), cupom: cupomDe.get(c.id) ?? null, atrasadas: atrasos.get(c.id) ?? 0,
    vendas30: res.get(c.id)?.vendas ?? 0, saldo: s.get(c.id)?.total ?? 0, liberado: s.get(c.id)?.liberado ?? 0,
  }))
}
export type CreatorDaLista = ReturnType<typeof listarCreators>[number]

export function ficha(db: Db, id: number, q: Quando) {
  const c = creator(db, id)
  const lancamentos = lancamentosDe(db, id)
  const vigencias = vigenciasDe(db, id)
  return {
    creator: c, tempo: tempoNaEtapa(c.etapa, c.etapaEm, q.hoje), destinos: destinosDe(c.etapa),
    saldo: saldo(lancamentos, q.hoje), agenda: agenda(lancamentos, q.hoje), extrato: extrato(lancamentos, q.hoje),
    cupons: cuponsDe(db, id).map((x) => ({ ...x, valendo: valeEm(x, q.hoje) })),
    taxaHoje: taxaEm(vigencias, q.hoje), taxas: trechos(vigencias), inicioMinimo: inicioMinimo(vigencias, q.hoje),
    historico: db.all<{ id: number; de: Etapa | null; para: Etapa; motivo: string | null; em: string }>('SELECT id, de, para, motivo, em FROM historico WHERE creator_id = ? ORDER BY id DESC', id),
    resultado: resultadoDe(db, somarDias(q.hoje, -29), q.hoje).get(id) ?? { creatorId: id, vendas: 0, pedidos: 0, custo: 0 },
    minimo: lerConfig(db).minimo, hoje: q.hoje,
  }
}
export type Ficha = ReturnType<typeof ficha>
