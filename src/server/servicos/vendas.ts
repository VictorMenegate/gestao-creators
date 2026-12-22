import { comissaoDe, estornoDe, taxaEm, type Vigencia } from '../../core/comissao.ts'
import { type Atribuicao, type Cupom, atribuir, normalizar } from '../../core/cupom.ts'
import { liberacaoDaVenda, liberacaoDoEstorno } from '../../core/razao.ts'
import type { Resultado } from '../../core/resultado.ts'
import type { Db } from '../db.ts'
import { ErroDeRegra } from '../erros.ts'
import type { CanalDeVendas, PedidoExterno } from '../loja.ts'
import { type Quando, lancar, lerConfig } from './razao.ts'

/** Grava a venda, decide de quem ela é e lança a comissão. Pedido repetido não faz nada. */
export function registrarVenda(db: Db, p: PedidoExterno, q: Quando): { id: number; nova: boolean; atribuicao: Atribuicao } {
  if (p.data > q.hoje) throw new ErroDeRegra('A venda não pode ser no futuro')
  if (p.desconto >= p.produtos) throw new ErroDeRegra('O desconto precisa ser menor que os produtos')
  return db.tx(() => {
    const ja = db.get<{ id: number; atribuicao: Atribuicao }>('SELECT id, atribuicao FROM venda WHERE pedido = ?', p.pedido)
    if (ja) return { ...ja, nova: false }
    const codigo = p.codigo ? normalizar(p.codigo) || null : null
    const cupons = codigo ? db.all<Cupom>('SELECT id, creator_id AS creatorId, codigo, inicio, fim FROM cupom WHERE codigo = ?', codigo) : []
    const a = atribuir({ codigo, data: p.data, email: p.email }, cupons, (id) => db.get<{ email: string | null }>('SELECT email FROM creator WHERE id = ?', id)?.email ?? null)
    const creatorId = a.tipo === 'atribuida' ? a.cupom!.creatorId : null
    const taxa = creatorId === null ? null : taxaEm(db.all<Vigencia>('SELECT id, inicio, taxa_bp AS taxaBp FROM vigencia WHERE creator_id = ?', creatorId), p.data)
    const comissao = comissaoDe(p.produtos - p.desconto, taxa)
    const { id } = db.run(`INSERT INTO venda (pedido, data, cliente, email, produtos, desconto, frete, codigo, atribuicao, cupom_id, creator_id, taxa_bp, comissao) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      p.pedido, p.data, p.cliente, p.email, p.produtos, p.desconto, p.frete, codigo, a.tipo, a.cupom?.id ?? null, creatorId, taxa, comissao)
    if (creatorId !== null && comissao > 0) {
      lancar(db, { creatorId, tipo: 'comissao', valor: comissao, data: p.data, liberaEm: liberacaoDaVenda(p.data, lerConfig(db).carenciaDias), descricao: `Pedido ${p.pedido}`, vendaId: id }, q)
    }
    return { id, nova: true, atribuicao: a.tipo }
  })
}

export function devolver(db: Db, vendaId: number, valor: number, q: Quando, externo: string | null = null): boolean {
  return db.tx(() => {
    if (externo && db.get('SELECT 1 FROM devolucao WHERE externo = ?', externo)) return false
    const v = db.get<{ pedido: string; creatorId: number | null; base: number; comissao: number; jaDevolvido: number }>(
      `SELECT pedido, creator_id AS creatorId, produtos - desconto AS base, comissao,
        (SELECT COALESCE(SUM(valor), 0) FROM devolucao WHERE venda_id = venda.id) AS jaDevolvido FROM venda WHERE id = ?`, vendaId)
    if (!v) throw new ErroDeRegra('Venda não encontrada', 404)
    const estorno = estornoDe(v, valor)
    const { id } = db.run('INSERT INTO devolucao (externo, venda_id, data, valor) VALUES (?,?,?,?)', externo, vendaId, q.hoje, valor)
    if (v.creatorId !== null && estorno > 0) {
      const { liberaEm } = db.get<{ liberaEm: string }>(`SELECT libera_em AS liberaEm FROM lancamento WHERE venda_id = ? AND tipo = 'comissao'`, vendaId)!
      lancar(db, {
        creatorId: v.creatorId, tipo: 'estorno', valor: -estorno, data: q.hoje, liberaEm: liberacaoDoEstorno(liberaEm, q.hoje),
        descricao: `Devolução no pedido ${v.pedido}`, vendaId, devolucaoId: id,
      }, q)
    }
    return true
  })
}

/** Lê o que há de novo na loja. Cada evento é uma transação: um ruim não derruba os outros. */
export async function buscarNaLoja(db: Db, canal: CanalDeVendas, q: Quando) {
  const { cursor } = db.get<{ cursor: number }>('SELECT cursor_loja AS cursor FROM config WHERE id = 1')!
  const lote = await canal.buscar(cursor)
  const r = { vendas: 0, atribuidas: 0, devolucoes: 0, repetidos: 0, erros: [] as string[] }
  for (const e of lote.eventos) {
    try {
      if (e.tipo === 'venda') {
        const v = registrarVenda(db, e.pedido, q)
        if (!v.nova) r.repetidos++
        else { r.vendas++; if (v.atribuicao === 'atribuida') r.atribuidas++ }
      } else {
        const v = db.get<{ id: number }>('SELECT id FROM venda WHERE pedido = ?', e.pedido)
        if (!v) throw new ErroDeRegra(`Devolução ${e.externo}: pedido ${e.pedido} não encontrado`, 404)
        if (devolver(db, v.id, e.valor, q, e.externo)) r.devolucoes++; else r.repetidos++
      }
    } catch (erro) {
      r.erros.push((erro as Error).message)
    }
  }
  db.run('UPDATE config SET cursor_loja = ? WHERE id = 1', lote.cursor)
  return r
}

/** Vendas líquidas de devolução e custo (comissão, estorno e cachê), pela data de cada fato. */
export function resultadoDe(db: Db, de: string, ate: string): Map<number, Resultado> {
  const linhas = db.all<Resultado>(`
    SELECT id AS creatorId,
      COALESCE((SELECT SUM(produtos - desconto) FROM venda WHERE creator_id = c.id AND data BETWEEN ? AND ?), 0)
      - COALESCE((SELECT SUM(d.valor) FROM devolucao d JOIN venda v ON v.id = d.venda_id WHERE v.creator_id = c.id AND d.data BETWEEN ? AND ?), 0) AS vendas,
      (SELECT COUNT(*) FROM venda WHERE creator_id = c.id AND data BETWEEN ? AND ?) AS pedidos,
      COALESCE((SELECT SUM(valor) FROM lancamento WHERE creator_id = c.id AND tipo IN ('comissao','estorno','cache') AND data BETWEEN ? AND ?), 0) AS custo
    FROM creator c`, de, ate, de, ate, de, ate, de, ate)
  return new Map(linhas.map((l) => [l.creatorId, l]))
}

export interface VendaDaLista {
  id: number; pedido: string; data: string; cliente: string; base: number; devolvido: number; codigo: string | null
  atribuicao: Atribuicao; creatorId: number | null; creator: string | null; taxaBp: number | null; comissao: number; estornado: number
}
export function listarVendas(db: Db, f: { situacao: 'todas' | 'atribuidas' | 'sem_creator' | 'devolvidas'; busca: string; creatorId?: number; limite: number }) {
  const onde = ['1=1']
  const p: (string | number)[] = []
  if (f.situacao === 'atribuidas') onde.push('v.creator_id IS NOT NULL')
  if (f.situacao === 'sem_creator') onde.push('v.creator_id IS NULL')
  if (f.situacao === 'devolvidas') onde.push('EXISTS (SELECT 1 FROM devolucao WHERE venda_id = v.id)')
  if (f.creatorId) { onde.push('v.creator_id = ?'); p.push(f.creatorId) }
  if (f.busca) {
    onde.push(`(v.pedido LIKE ? ESCAPE '\\' OR v.cliente LIKE ? ESCAPE '\\' OR v.codigo LIKE ? ESCAPE '\\' OR c.nome LIKE ? ESCAPE '\\')`)
    const t = `%${f.busca.replace(/[\\%_]/g, '\\$&')}%`
    p.push(t, t, t, t)
  }
  const de = `FROM venda v LEFT JOIN creator c ON c.id = v.creator_id WHERE ${onde.join(' AND ')}`
  const linhas = db.all<VendaDaLista>(`SELECT v.id, v.pedido, v.data, v.cliente, v.produtos - v.desconto AS base, v.codigo, v.atribuicao, v.creator_id AS creatorId, c.nome AS creator, v.taxa_bp AS taxaBp, v.comissao,
    (SELECT COALESCE(SUM(valor), 0) FROM devolucao WHERE venda_id = v.id) AS devolvido,
    (SELECT COALESCE(-SUM(valor), 0) FROM lancamento WHERE venda_id = v.id AND tipo = 'estorno') AS estornado
    ${de} ORDER BY v.data DESC, v.id DESC LIMIT ?`, ...p, f.limite)
  return { linhas, total: db.get<{ n: number }>(`SELECT COUNT(*) AS n ${de}`, ...p)!.n }
}
export type ListaDeVendas = ReturnType<typeof listarVendas>
