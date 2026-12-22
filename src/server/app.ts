import { type Context, Hono } from 'hono'
import { basicAuth } from 'hono/basic-auth'
import { z } from 'zod'
import { TAXA_MAXIMA } from '../core/comissao.ts'
import { diaEm, somarDias } from '../core/datas.ts'
import { FORMATOS } from '../core/entrega.ts'
import { ETAPAS } from '../core/funil.ts'
import { classificar } from '../core/resultado.ts'
import type { Db } from './db.ts'
import { ErroDeRegra, tratarErros } from './erros.ts'
import { type CanalDeVendas, lojaSimulada } from './loja.ts'
import * as campanhas from './servicos/campanhas.ts'
import * as creators from './servicos/creators.ts'
import * as pagamentos from './servicos/pagamentos.ts'
import * as portais from './servicos/portal.ts'
import { ajustar, lerConfig, type Quando } from './servicos/razao.ts'
import * as vendas from './servicos/vendas.ts'

const texto = (max: number) => z.string().trim().min(1, 'Preencha').max(max)
const opcional = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null)
const dia = z.iso.date('Data inválida')
const dinheiro = z.number().int().min(0).max(100_000_000)
const email = z.union([z.literal(''), z.email('E-mail inválido')]).nullish().transform((v) => v || null)

const zCreator = z.object({
  nome: texto(80),
  arroba: z.string().trim().transform((v) => `@${v.replace(/^@/, '').toLowerCase()}`).pipe(z.string().regex(/^@[a-z0-9._]{2,30}$/, 'Use letras, números, ponto ou _')),
  rede: texto(30), nicho: texto(40), seguidores: z.number().int().min(0).max(1_000_000_000),
  email, telefone: opcional(30), cidade: opcional(60), pix: opcional(80), obs: z.string().trim().max(1000).default(''),
})
const zCupom = z.object({ codigo: texto(30), descontoBp: z.number().int().min(0).max(9000) })
const zTaxa = z.number().int().min(1).max(TAXA_MAXIMA)
const zEtapa = z.object({ para: z.enum(ETAPAS), motivo: z.string().trim().max(200).optional(), cupom: zCupom.optional(), taxaBp: zTaxa.optional() })
const zCampanha = z.object({ nome: texto(80), briefing: z.string().trim().max(2000).default(''), inicio: dia, fim: dia })
const zEntrega = z.object({ creatorId: z.number().int(), formato: z.enum(FORMATOS), prazo: dia, cache: dinheiro })
// Só http(s): o link vira href na tela da equipe.
const zLink = z.object({ link: z.url({ protocol: /^https?$/, error: 'Cole o link completo, com https://' }).max(500) })
const zAcao = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('aprovar') }), z.object({ acao: z.literal('cancelar') }),
  z.object({ acao: z.literal('pedir_ajuste'), comentario: texto(500) }), zLink.extend({ acao: z.literal('enviar') }),
])
const zVenda = z.object({
  pedido: texto(30), data: dia, cliente: texto(80), email, produtos: dinheiro.min(1), desconto: dinheiro.default(0), frete: dinheiro.default(0), codigo: opcional(30),
})
const zFiltro = z.object({
  situacao: z.enum(['todas', 'atribuidas', 'sem_creator', 'devolvidas']).default('todas'), busca: z.string().trim().max(60).default(''),
  creatorId: z.coerce.number().int().optional(), limite: z.coerce.number().int().min(1).max(2000).default(50),
})

export interface Opcoes { agora?: () => Date; canal?: CanalDeVendas; senha?: string }

export function createApp(db: Db, o: Opcoes = {}) {
  const app = new Hono()
  tratarErros(app)
  const quando = (): Quando => { const d = (o.agora ?? (() => new Date()))(); return { hoje: diaEm(d), agora: d.toISOString() } }
  const canal = o.canal ?? lojaSimulada({
    hoje: () => quando().hoje,
    codigos: () => { const { hoje } = quando(); return db.all<{ codigo: string }>('SELECT codigo FROM cupom WHERE inicio <= ? AND (fim IS NULL OR fim >= ?) ORDER BY id', hoje, hoje).map((c) => c.codigo) },
  })
  const numero = (c: Context, nome = 'id') => {
    const n = Number(c.req.param(nome))
    if (!Number.isSafeInteger(n) || n < 1) throw new ErroDeRegra('Endereço inválido', 404)
    return n
  }
  const ok = { ok: true }

  // Portal: a pessoa só tem o token, e ele vem no cabeçalho para não ficar em log de acesso.
  const dono = (c: Context) => portais.donoDoToken(db, /^Bearer (\S{1,100})$/.exec(c.req.header('authorization') ?? '')?.[1])
  app.get('/api/portal', async (c) => { const id = await dono(c); c.header('cache-control', 'no-store'); return c.json(portais.portal(db, id, quando())) })
  app.post('/api/portal/entregas/:id', async (c) => {
    const soDe = await dono(c)
    const { link } = zLink.parse(await c.req.json())
    campanhas.agirNaEntrega(db, numero(c), 'enviar', quando(), { link, soDe })
    return c.json(ok)
  })

  // Daqui para baixo é a equipe.
  if (o.senha) app.use('/api/*', basicAuth({ username: 'equipe', password: o.senha }))

  app.get('/api/creators', (c) => c.json(creators.listarCreators(db, quando())))
  app.post('/api/creators', async (c) => c.json({ id: creators.criarCreator(db, zCreator.parse(await c.req.json()), quando()) }, 201))
  app.get('/api/creators/:id', (c) => c.json(creators.ficha(db, numero(c), quando())))
  app.put('/api/creators/:id', async (c) => { creators.editarCreator(db, numero(c), zCreator.parse(await c.req.json())); return c.json(ok) })
  app.post('/api/creators/:id/etapa', async (c) => { creators.mudarEtapa(db, numero(c), zEtapa.parse(await c.req.json()), quando()); return c.json(ok) })
  app.post('/api/creators/:id/cupons', async (c) => {
    const d = zCupom.extend({ inicio: dia.optional() }).parse(await c.req.json())
    return c.json({ id: creators.criarCupom(db, numero(c), d, quando()) }, 201)
  })
  app.post('/api/cupons/:id/encerrar', (c) => { creators.encerrarCupom(db, numero(c), quando()); return c.json(ok) })
  app.post('/api/creators/:id/taxas', async (c) => {
    creators.mudarTaxa(db, numero(c), z.object({ inicio: dia, taxaBp: zTaxa.nullable() }).parse(await c.req.json()), quando())
    return c.json(ok, 201)
  })
  app.post('/api/creators/:id/ajustes', async (c) => {
    const d = z.object({ valor: z.number().int().min(-100_000_000).max(100_000_000).refine((v) => v !== 0, 'Informe um valor'), descricao: texto(120) }).parse(await c.req.json())
    return c.json({ id: ajustar(db, numero(c), d.valor, d.descricao, quando()) }, 201)
  })
  app.get('/api/creators/:id/entregas', (c) => c.json(campanhas.entregasDoCreator(db, creators.creator(db, numero(c)).id, quando().hoje)))
  app.post('/api/creators/:id/portal', async (c) => c.json({ token: await portais.gerarToken(db, numero(c), quando()) }, 201))
  app.delete('/api/creators/:id/portal', (c) => { portais.revogarToken(db, numero(c)); return c.json(ok) })

  app.get('/api/destaques', (c) => {
    const { dias, criterio } = z.object({ dias: z.coerce.number().int().min(1).max(366).default(30), criterio: z.enum(['vendas', 'retorno', 'pedidos']).default('vendas') }).parse(c.req.query())
    const { hoje } = quando()
    const nomes = new Map(db.all<{ id: number; nome: string }>('SELECT id, nome FROM creator').map((l) => [l.id, l.nome]))
    const lista = [...vendas.resultadoDe(db, somarDias(hoje, 1 - dias), hoje).values()].map((r) => ({ ...r, nome: nomes.get(r.creatorId)! }))
    return c.json(classificar(lista, criterio))
  })

  app.get('/api/campanhas', (c) => c.json(campanhas.listarCampanhas(db, quando().hoje)))
  app.post('/api/campanhas', async (c) => c.json({ id: campanhas.criarCampanha(db, zCampanha.parse(await c.req.json())) }, 201))
  app.get('/api/campanhas/:id', (c) => c.json(campanhas.campanha(db, numero(c), quando().hoje)))
  app.put('/api/campanhas/:id', async (c) => { campanhas.editarCampanha(db, numero(c), zCampanha.parse(await c.req.json())); return c.json(ok) })
  app.post('/api/campanhas/:id/entregas', async (c) => c.json({ id: campanhas.criarEntrega(db, numero(c), zEntrega.parse(await c.req.json())) }, 201))
  app.post('/api/entregas/:id', async (c) => {
    const { acao, ...extra } = zAcao.parse(await c.req.json())
    campanhas.agirNaEntrega(db, numero(c), acao, quando(), extra)
    return c.json(ok)
  })

  app.get('/api/vendas', (c) => c.json(vendas.listarVendas(db, zFiltro.parse(c.req.query()))))
  app.post('/api/vendas', async (c) => {
    const r = vendas.registrarVenda(db, zVenda.parse(await c.req.json()), quando())
    if (!r.nova) throw new ErroDeRegra('Esse pedido já foi registrado', 409)
    return c.json({ id: r.id, atribuicao: r.atribuicao }, 201)
  })
  app.post('/api/vendas/:id/devolucoes', async (c) => {
    vendas.devolver(db, numero(c), z.object({ valor: dinheiro.min(1) }).parse(await c.req.json()).valor, quando())
    return c.json(ok, 201)
  })
  app.post('/api/loja/buscar', async (c) => c.json(await vendas.buscarNaLoja(db, canal, quando())))

  app.get('/api/pagamentos', (c) => c.json(pagamentos.painel(db, quando().hoje)))
  app.put('/api/config', async (c) => {
    const d = z.object({ carenciaDias: z.number().int().min(0).max(90), minimo: dinheiro }).parse(await c.req.json())
    db.run('UPDATE config SET carencia_dias = ?, minimo = ? WHERE id = 1', d.carenciaDias, d.minimo)
    return c.json(lerConfig(db))
  })
  app.post('/api/lotes', (c) => c.json({ id: pagamentos.criarLote(db, quando()) }, 201))
  app.post('/api/lotes/:id/recalcular', (c) => { pagamentos.recalcularLote(db, numero(c), quando()); return c.json(ok) })
  app.post('/api/lotes/:id/cancelar', (c) => { pagamentos.cancelarLote(db, numero(c)); return c.json(ok) })
  app.post('/api/lotes/:id/pagar', (c) => { pagamentos.pagarLote(db, numero(c), quando()); return c.json(ok) })
  app.delete('/api/lotes/:id/itens/:creator', (c) => { pagamentos.tirarDoLote(db, numero(c), numero(c, 'creator')); return c.json(ok) })
  app.post('/api/lotes/:id/itens/:creator/devolver', async (c) => {
    pagamentos.devolverPix(db, numero(c), numero(c, 'creator'), z.object({ motivo: texto(120) }).parse(await c.req.json()).motivo, quando())
    return c.json(ok)
  })
  return app
}
