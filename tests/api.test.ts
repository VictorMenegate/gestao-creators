import { beforeEach, describe, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import type { Db } from '../src/server/db.ts'
import { abrirNode } from '../src/server/db-node.ts'
import type { CanalDeVendas, EventoDaLoja } from '../src/server/loja.ts'
import { criarTabelas, semear } from '../src/server/schema.ts'

let db: Db
let app: ReturnType<typeof createApp>
let dia: string
let eventos: EventoDaLoja[]
const canal: CanalDeVendas = { buscar: async (cursor) => ({ eventos, cursor: cursor + 1 }) }
const agora = () => new Date(`${dia}T15:00:00Z`)

beforeEach(() => {
  db = abrirNode()
  criarTabelas(db)
  dia = '2026-03-10'
  eventos = []
  app = createApp(db, { agora, canal })
})

async function pedir(metodo: string, url: string, corpo?: unknown, cabecalhos: Record<string, string> = {}): Promise<{ status: number; corpo: any }> {
  const r = await app.request(url, { method: metodo, headers: { 'content-type': 'application/json', ...cabecalhos }, body: corpo === undefined ? undefined : JSON.stringify(corpo) })
  return { status: r.status, corpo: await r.json().catch(() => null) }
}
const LIA = { nome: 'Lia Amaral', arroba: 'Lia.Letras', rede: 'Fotos', nicho: 'Lettering', seguidores: 1000, email: 'lia@example.com', pix: 'lia@example.com' }

async function ativar(dados: object = LIA, codigo = 'LIA10', taxaBp: number | null = 1000): Promise<number> {
  const { id } = (await pedir('POST', '/api/creators', dados)).corpo
  await pedir('POST', `/api/creators/${id}/etapa`, { para: 'negociacao' })
  const r = await pedir('POST', `/api/creators/${id}/etapa`, { para: 'ativa', cupom: { codigo, descontoBp: 1000 }, taxaBp: taxaBp ?? undefined })
  expect(r.status).toBe(200)
  return id
}
const BIA = { ...LIA, nome: 'Bia Rocha', arroba: '@biarocha', email: 'bia@example.com' }
const venda = (pedido: string, extra: object = {}) => pedir('POST', '/api/vendas', { pedido, data: dia, cliente: 'Ana', email: 'ana@example.com', produtos: 100000, desconto: 0, frete: 1500, codigo: 'lia10', ...extra })
const ficha = async (id: number) => (await pedir('GET', `/api/creators/${id}`)).corpo

describe('funil', () => {
  test('cadastro normaliza o @ e recusa repetido', async () => {
    const r = await pedir('POST', '/api/creators', LIA)
    expect(r.status).toBe(201)
    expect((await ficha(r.corpo.id)).creator.arroba).toBe('@lia.letras')
    expect((await pedir('POST', '/api/creators', { ...LIA, arroba: '@LIA.letras' })).status).toBe(409)
  })
  test('ativar cria cupom e taxa juntos, ou nada', async () => {
    await ativar()
    const { id } = (await pedir('POST', '/api/creators', BIA)).corpo
    await pedir('POST', `/api/creators/${id}/etapa`, { para: 'negociacao' })
    expect((await pedir('POST', `/api/creators/${id}/etapa`, { para: 'ativa' })).corpo.erro).toContain('cupom')
    const r = await pedir('POST', `/api/creators/${id}/etapa`, { para: 'ativa', cupom: { codigo: 'LIA10', descontoBp: 500 }, taxaBp: 900 })
    expect(r).toMatchObject({ status: 409, corpo: { erro: 'LIA10 já é de Lia Amaral nesse período' } })
    // Da descoberta não se ativa: o cupom criado no meio do caminho tem que sumir junto.
    const outro = (await pedir('POST', '/api/creators', { ...BIA, arroba: '@outra' })).corpo.id
    expect((await pedir('POST', `/api/creators/${outro}/etapa`, { para: 'ativa', cupom: { codigo: 'NOVO', descontoBp: 500 } })).status).toBe(409)
    expect((await ficha(outro)).cupons).toEqual([])
    expect(await ficha(id)).toMatchObject({ creator: { etapa: 'negociacao' }, cupons: [], taxaHoje: null })
  })
  test('encerrar desliga cupom e comissão a partir de amanhã, inclusive o aumento agendado', async () => {
    const id = await ativar()
    await pedir('POST', `/api/creators/${id}/taxas`, { inicio: '2026-04-01', taxaBp: 1500 })
    expect((await pedir('POST', `/api/creators/${id}/etapa`, { para: 'encerrada' })).status).toBe(422)
    expect((await pedir('POST', `/api/creators/${id}/etapa`, { para: 'encerrada', motivo: 'Fim do contrato' })).status).toBe(200)
    const f = await ficha(id)
    expect(f.taxas.at(-1)).toEqual({ inicio: '2026-03-11', fim: null, taxaBp: null })
    expect(f.cupons[0].fim).toBe('2026-03-10')
    dia = '2026-03-11'
    expect((await venda('V1')).corpo.atribuicao).toBe('fora_da_vigencia')
    expect((await pedir('POST', `/api/creators/${id}/cupons`, { codigo: 'X10', descontoBp: 0 })).status).toBe(409)
  })
})

describe('vendas e comissão', () => {
  test('mudar a taxa não altera o que já foi lançado nem venda antiga que chega depois', async () => {
    const id = await ativar()
    await venda('V1')
    expect((await pedir('POST', `/api/creators/${id}/taxas`, { inicio: dia, taxaBp: 2000 })).status).toBe(422)
    expect((await pedir('POST', `/api/creators/${id}/taxas`, { inicio: '2026-03-11', taxaBp: 2000 })).status).toBe(201)
    dia = '2026-03-12'
    await venda('V2', { data: '2026-03-10' })
    await venda('V3')
    expect((await ficha(id)).extrato.map((l: { valor: number }) => l.valor)).toEqual([20000, 10000, 10000])
  })
  test('frete e desconto ficam fora da base; sem opt-in não há lançamento', async () => {
    const lia = await ativar()
    await venda('V1', { desconto: 10000 })
    expect((await ficha(lia)).saldo.total).toBe(9000)
    const bia = await ativar(BIA, 'BIA10', null)
    expect((await venda('V2', { codigo: 'BIA10' })).corpo.atribuicao).toBe('atribuida')
    expect(await ficha(bia)).toMatchObject({ extrato: [], resultado: { vendas: 100000, pedidos: 1 } })
  })
  test('compra própria não paga', async () => {
    const id = await ativar()
    expect((await venda('V1', { email: 'LIA@example.com' })).corpo.atribuicao).toBe('compra_propria')
    expect((await ficha(id)).saldo.total).toBe(0)
  })
  test('devolução em partes estorna tudo e não passa do total', async () => {
    const id = await ativar()
    const v = (await venda('V1', { produtos: 9999 })).corpo.id
    for (const valor of [3333, 3333, 3333]) expect((await pedir('POST', `/api/vendas/${v}/devolucoes`, { valor })).status).toBe(201)
    expect((await pedir('POST', `/api/vendas/${v}/devolucoes`, { valor: 1 })).status).toBe(409)
    expect(await ficha(id)).toMatchObject({ saldo: { total: 0 }, resultado: { vendas: 0 } })
  })
  test('entradas inválidas', async () => {
    expect((await venda('V1', { data: '2026-02-30' })).status).toBe(400)
    expect((await venda('V1', { data: '2026-03-11' })).status).toBe(422)
    expect((await venda('V1', { produtos: 10.5 })).status).toBe(400)
    expect((await venda('V1', { desconto: 100000 })).status).toBe(422)
    await venda('V1')
    expect((await venda('V1')).status).toBe(409)
    expect((await app.request('/api/vendas', { method: 'POST', body: '{' })).status).toBe(400)
    expect((await pedir('POST', '/api/vendas/99/devolucoes', { valor: 1 })).status).toBe(404)
  })
  test('busca filtra e trata % como texto', async () => {
    await ativar()
    await venda('V1')
    await venda('V2', { codigo: null })
    expect((await pedir('GET', '/api/vendas?busca=lia')).corpo.total).toBe(1)
    expect((await pedir('GET', '/api/vendas?busca=%25')).corpo.total).toBe(0)
    expect((await pedir('GET', '/api/vendas?situacao=sem_creator')).corpo.linhas[0].pedido).toBe('V2')
  })
  test('ler a loja é idempotente e um evento ruim não derruba os outros', async () => {
    const id = await ativar()
    const pedido = { pedido: 'E1', data: dia, cliente: 'Ana', email: null, produtos: 10000, desconto: 0, frete: 0, codigo: ' lia10' }
    eventos = [
      { tipo: 'venda', pedido }, { tipo: 'devolucao', externo: 'D9', pedido: 'NAO-EXISTE', valor: 1 },
      { tipo: 'devolucao', externo: 'D1', pedido: 'E1', valor: 5000 }, { tipo: 'venda', pedido: { ...pedido, pedido: 'E2', codigo: null } },
    ]
    expect((await pedir('POST', '/api/loja/buscar')).corpo).toMatchObject({ vendas: 2, atribuidas: 1, devolucoes: 1, repetidos: 0, erros: [expect.stringContaining('NAO-EXISTE')] })
    expect((await pedir('POST', '/api/loja/buscar')).corpo).toMatchObject({ vendas: 0, devolucoes: 0, repetidos: 3 })
    expect((await ficha(id)).saldo.total).toBe(500)
  })
})

describe('razão', () => {
  test('o banco recusa mudar ou apagar lançamento e vigência', async () => {
    await ativar()
    await venda('V1')
    for (const sql of ['UPDATE lancamento SET valor = 1', 'DELETE FROM lancamento', 'UPDATE vigencia SET taxa_bp = 1', 'DELETE FROM vigencia']) {
      expect(() => db.run(sql)).toThrow('imutável')
    }
  })
  test('ajuste corrige com lançamento novo e exige descrição', async () => {
    const id = await ativar()
    expect((await pedir('POST', `/api/creators/${id}/ajustes`, { valor: 500, descricao: ' ' })).status).toBe(400)
    expect((await pedir('POST', `/api/creators/${id}/ajustes`, { valor: 0, descricao: 'x' })).status).toBe(400)
    await pedir('POST', `/api/creators/${id}/ajustes`, { valor: 500, descricao: 'Bônus' })
    await pedir('POST', `/api/creators/${id}/ajustes`, { valor: -200, descricao: 'Correção' })
    expect((await ficha(id)).saldo).toEqual({ total: 300, liberado: 300, aberto: 0 })
    expect((await pedir('POST', '/api/creators/99/ajustes', { valor: 1, descricao: 'x' })).status).toBe(404)
  })
})

describe('pagamentos', () => {
  test('período aberto não entra; liberado entra uma vez só', async () => {
    const id = await ativar()
    await venda('V1', { produtos: 200000 })
    expect((await pedir('POST', '/api/lotes')).status).toBe(409)
    dia = '2026-04-15'
    expect((await ficha(id)).saldo).toMatchObject({ liberado: 0, aberto: 20000 })
    dia = '2026-04-16'
    const lote = (await pedir('POST', '/api/lotes')).corpo.id
    expect((await pedir('POST', '/api/lotes')).status).toBe(409)
    expect((await pedir('POST', `/api/lotes/${lote}/pagar`)).status).toBe(200)
    expect((await pedir('POST', `/api/lotes/${lote}/pagar`)).status).toBe(409)
    expect((await ficha(id)).saldo.total).toBe(0)
  })
  test('devolução entre montar e pagar trava o lote até recalcular', async () => {
    const id = await ativar()
    const v = (await venda('V1', { produtos: 300000 })).corpo.id
    dia = '2026-04-20'
    const lote = (await pedir('POST', '/api/lotes')).corpo.id
    await pedir('POST', `/api/vendas/${v}/devolucoes`, { valor: 100000 })
    const r = await pedir('POST', `/api/lotes/${lote}/pagar`)
    expect(r.status).toBe(409)
    expect(r.corpo.erro).toContain('Lia Amaral')
    expect((await ficha(id)).saldo.liberado).toBe(20000)
    await pedir('POST', `/api/lotes/${lote}/recalcular`)
    expect((await pedir('POST', `/api/lotes/${lote}/pagar`)).status).toBe(200)
    expect((await pedir('GET', '/api/pagamentos')).corpo.historico[0].total).toBe(20000)
  })
  test('devolução depois de pago vira saldo negativo e desconta da próxima', async () => {
    const id = await ativar()
    const v = (await venda('V1', { produtos: 200000 })).corpo.id
    dia = '2026-04-16'
    const lote = (await pedir('POST', '/api/lotes')).corpo.id
    await pedir('POST', `/api/lotes/${lote}/pagar`)
    await pedir('POST', `/api/vendas/${v}/devolucoes`, { valor: 50000 })
    expect((await ficha(id)).saldo.liberado).toBe(-5000)
    await venda('V2', { produtos: 200000 })
    dia = '2026-05-16'
    expect((await ficha(id)).saldo.liberado).toBe(15000)
  })
  test('Pix devolvido volta ao saldo uma vez', async () => {
    const id = await ativar()
    await pedir('POST', `/api/creators/${id}/ajustes`, { valor: 30000, descricao: 'Bônus' })
    const lote = (await pedir('POST', '/api/lotes')).corpo.id
    expect((await pedir('POST', `/api/lotes/${lote}/itens/${id}/devolver`, { motivo: 'x' })).status).toBe(409)
    await pedir('POST', `/api/lotes/${lote}/pagar`)
    expect((await pedir('POST', `/api/lotes/${lote}/itens/${id}/devolver`, { motivo: 'Chave inválida' })).status).toBe(200)
    expect((await pedir('POST', `/api/lotes/${lote}/itens/${id}/devolver`, { motivo: 'x' })).status).toBe(409)
    expect((await ficha(id)).saldo.liberado).toBe(30000)
    expect((await pedir('GET', '/api/pagamentos')).corpo.historico[0].total).toBe(0)
  })
  test('tirar do lote, esvaziar e cancelar', async () => {
    const id = await ativar()
    await pedir('POST', `/api/creators/${id}/ajustes`, { valor: 30000, descricao: 'Bônus' })
    const lote = (await pedir('POST', '/api/lotes')).corpo.id
    expect((await pedir('DELETE', `/api/lotes/${lote}/itens/${id}`)).status).toBe(200)
    expect((await pedir('DELETE', `/api/lotes/${lote}/itens/${id}`)).status).toBe(404)
    expect((await pedir('POST', `/api/lotes/${lote}/pagar`)).corpo.erro).toContain('vazio')
    expect((await pedir('POST', `/api/lotes/${lote}/cancelar`)).status).toBe(200)
    expect((await pedir('POST', '/api/lotes')).status).toBe(201)
  })
  test('mudar a carência só vale para vendas novas', async () => {
    const id = await ativar()
    await venda('V1')
    expect((await pedir('PUT', '/api/config', { carenciaDias: 0, minimo: 0 })).status).toBe(200)
    await venda('V2')
    expect((await ficha(id)).agenda.map((a: { liberaEm: string }) => a.liberaEm)).toEqual(['2026-04-01', '2026-04-16'])
    expect((await pedir('PUT', '/api/config', { carenciaDias: 91, minimo: 0 })).status).toBe(400)
  })
})

describe('campanhas', () => {
  async function comEntrega(cache = 5000) {
    const id = await ativar()
    const k = (await pedir('POST', '/api/campanhas', { nome: 'Outono', briefing: '', inicio: '2026-03-01', fim: '2026-03-31' })).corpo.id
    const e = await pedir('POST', `/api/campanhas/${k}/entregas`, { creatorId: id, formato: 'Foto', prazo: '2026-03-20', cache })
    return { id, k, e: e.corpo.id as number }
  }
  test('aprovar lança o cachê liberado, uma vez', async () => {
    const { id, e } = await comEntrega()
    expect((await pedir('POST', `/api/entregas/${e}`, { acao: 'aprovar' })).status).toBe(409)
    await pedir('POST', `/api/entregas/${e}`, { acao: 'enviar', link: 'https://example.com/1' })
    await pedir('POST', `/api/entregas/${e}`, { acao: 'pedir_ajuste', comentario: 'Mais luz' })
    await pedir('POST', `/api/entregas/${e}`, { acao: 'enviar', link: 'https://example.com/2' })
    expect((await pedir('POST', `/api/entregas/${e}`, { acao: 'aprovar' })).status).toBe(200)
    expect((await pedir('POST', `/api/entregas/${e}`, { acao: 'aprovar' })).status).toBe(409)
    expect((await ficha(id)).saldo).toEqual({ total: 5000, liberado: 5000, aberto: 0 })
  })
  test('recusa link que não é http', async () => {
    const { e } = await comEntrega()
    expect((await pedir('POST', `/api/entregas/${e}`, { acao: 'enviar', link: 'javascript:alert(1)' })).status).toBe(400)
  })
  test('prazo cabe na campanha, antes e depois de editar', async () => {
    const { id, k } = await comEntrega()
    expect((await pedir('POST', `/api/campanhas/${k}/entregas`, { creatorId: id, formato: 'Foto', prazo: '2026-04-01', cache: 0 })).status).toBe(422)
    expect((await pedir('PUT', `/api/campanhas/${k}`, { nome: 'Outono', inicio: '2026-03-01', fim: '2026-03-15' })).status).toBe(409)
    expect((await pedir('POST', '/api/campanhas', { nome: 'X', inicio: '2026-03-02', fim: '2026-03-01' })).status).toBe(422)
  })
  test('entrega aberta segura o encerramento, e só parceria ativa recebe', async () => {
    const { id, k, e } = await comEntrega()
    const encerrar = () => pedir('POST', `/api/creators/${id}/etapa`, { para: 'encerrada', motivo: 'Fim' })
    expect((await encerrar()).status).toBe(409)
    await pedir('POST', `/api/entregas/${e}`, { acao: 'cancelar' })
    expect((await encerrar()).status).toBe(200)
    expect((await pedir('POST', `/api/campanhas/${k}/entregas`, { creatorId: id, formato: 'Foto', prazo: '2026-03-20', cache: 0 })).status).toBe(409)
  })
})

describe('portal', () => {
  const com = (token: string) => ({ authorization: `Bearer ${token}` })
  test('mostra só o que é da pessoa, sem dado de cliente nem anotação', async () => {
    const lia = await ativar({ ...LIA, obs: 'segredo interno' })
    const bia = await ativar(BIA, 'BIA10')
    await venda('V1', { cliente: 'Cliente Sigiloso' })
    await venda('V2', { codigo: 'BIA10' })
    const { token } = (await pedir('POST', `/api/creators/${lia}/portal`)).corpo
    const r = await pedir('GET', '/api/portal', undefined, com(token))
    expect(r.corpo.extrato).toHaveLength(1)
    expect(r.corpo.extrato[0].descricao).toBe('Pedido V1')
    const tudo = JSON.stringify(r.corpo)
    for (const proibido of ['Sigiloso', 'segredo', 'V2', 'Bia', 'ana@']) expect(tudo).not.toContain(proibido)
    expect(JSON.stringify(db.all('SELECT * FROM creator'))).not.toContain(token)
    expect(bia).not.toBe(lia)
  })
  test('token novo derruba o antigo, e revogar fecha', async () => {
    const id = await ativar()
    const a = (await pedir('POST', `/api/creators/${id}/portal`)).corpo.token
    const b = (await pedir('POST', `/api/creators/${id}/portal`)).corpo.token
    expect((await pedir('GET', '/api/portal', undefined, com(a))).status).toBe(404)
    expect((await pedir('GET', '/api/portal', undefined, com(b))).status).toBe(200)
    await pedir('DELETE', `/api/creators/${id}/portal`)
    expect((await pedir('GET', '/api/portal', undefined, com(b))).status).toBe(404)
    expect((await pedir('GET', '/api/portal')).status).toBe(404)
  })
  test('envia a própria entrega e não enxerga a de outra pessoa', async () => {
    const lia = await ativar()
    const bia = await ativar(BIA, 'BIA10')
    const k = (await pedir('POST', '/api/campanhas', { nome: 'Outono', inicio: '2026-03-01', fim: '2026-03-31' })).corpo.id
    const criar = async (creatorId: number) => (await pedir('POST', `/api/campanhas/${k}/entregas`, { creatorId, formato: 'Foto', prazo: '2026-03-20', cache: 0 })).corpo.id
    const [minha, alheia] = [await criar(lia), await criar(bia)]
    const { token } = (await pedir('POST', `/api/creators/${lia}/portal`)).corpo
    const link = { link: 'https://example.com/p' }
    expect((await pedir('POST', `/api/portal/entregas/${minha}`, link, com(token))).status).toBe(200)
    expect((await pedir('POST', `/api/portal/entregas/${alheia}`, link, com(token))).status).toBe(404)
  })
  test('com senha, a equipe entra com ela e o portal só com o token', async () => {
    const id = await ativar()
    const { token } = (await pedir('POST', `/api/creators/${id}/portal`)).corpo
    app = createApp(db, { agora, canal, senha: 'abre-te' })
    expect((await pedir('GET', '/api/creators')).status).toBe(401)
    expect((await pedir('GET', '/api/creators', undefined, com(token))).status).toBe(401)
    expect((await pedir('GET', '/api/creators', undefined, { authorization: `Basic ${btoa('equipe:abre-te')}` })).status).toBe(200)
    expect((await pedir('GET', '/api/portal', undefined, com(token))).status).toBe(200)
  })
})

describe('dados de exemplo', () => {
  test.each(['2026-12-22', '2027-01-05', '2027-03-01', '2028-02-29'])('fecham em %s', async (hoje) => {
    dia = hoje
    semear(db, hoje)
    semear(db, hoje)
    const lista = (await pedir('GET', '/api/creators')).corpo
    expect(lista).toHaveLength(20)
    // Dois caminhos independentes para o mesmo saldo: soma no SQL e soma no core.
    for (const c of lista) expect((await ficha(c.id)).saldo).toMatchObject({ total: c.saldo, liberado: c.liberado })
    // Toda comissão lançada é a da taxa vigente no dia da venda.
    expect(db.get('SELECT COUNT(*) AS n FROM venda v JOIN lancamento l ON l.venda_id = v.id WHERE l.tipo = \'comissao\' AND l.valor <> v.comissao')).toEqual({ n: 0 })
    const p = (await pedir('GET', '/api/pagamentos')).corpo
    expect(p.historico.length).toBeGreaterThan(0)
    expect(p.aPagar).toBeGreaterThan(0)
    expect((await pedir('GET', '/api/portal', undefined, { authorization: 'Bearer demo-lia' })).corpo.nome).toBe('Lia Amaral')
  })
  test('a loja simulada funciona várias vezes seguidas', async () => {
    dia = '2026-12-22'
    semear(db, dia)
    app = createApp(db, { agora })
    const r = []
    for (let i = 0; i < 4; i++) r.push((await pedir('POST', '/api/loja/buscar')).corpo)
    expect(r.every((x) => x.erros.length === 0 && x.vendas === 5)).toBe(true)
    expect(r[1]).toMatchObject({ devolucoes: 1, repetidos: 1 })
  })
  test('destaques seguem o critério', async () => {
    dia = '2026-12-22'
    semear(db, dia)
    const r = (await pedir('GET', '/api/destaques?criterio=vendas&dias=30')).corpo
    expect(r[0]).toMatchObject({ posicao: 1, parte: 1 })
    expect((await pedir('GET', '/api/destaques?criterio=sorte')).status).toBe(400)
  })
})
