import { inicioMinimo } from '../core/comissao.ts'
import { diaEm, inicioDoMesSeguinte, somarDias } from '../core/datas.ts'
import type { AcaoEntrega } from '../core/entrega.ts'
import type { Etapa } from '../core/funil.ts'
import type { Db } from './db.ts'
import { agirNaEntrega, criarCampanha } from './servicos/campanhas.ts'
import { mudarEtapa, mudarTaxa, vigenciasDe } from './servicos/creators.ts'
import { criarLote, devolverPix, pagarLote, painel, verLote } from './servicos/pagamentos.ts'
import { ajustar, type Quando } from './servicos/razao.ts'
import { devolver, registrarVenda } from './servicos/vendas.ts'
import { sorteio } from './sorteio.ts'

/** sha256 de "demo-lia": o portal de exemplo abre em #/portal/demo-lia. */
const TOKEN_DE_EXEMPLO = '5f35bbfda1028c69bfd6dfe03f8d76ac1923adffdb83a04cb31bec08928edb39'
const INICIO = -130

type Passo = (q: Quando) => void
interface Perfil {
  nome: string; arroba: string; rede: string; nicho: string; seguidores: number; cidade: string; pix?: boolean; obs?: string
  /** Dias relativos a hoje em que entrou em cada etapa. */
  trilha: [Etapa, number, string?][]
  cupom?: string; taxas?: [dia: number, bp: number | null][]
  /** Chance de vender num dia. */
  ritmo?: number
}

const PERFIS: Perfil[] = [
  { nome: 'Lia Amaral', arroba: '@lia.letras', rede: 'Vídeos curtos', nicho: 'Lettering', seguidores: 184_000, cidade: 'Campinas, SP', trilha: [['contato', -129], ['negociacao', -127], ['ativa', -124]], cupom: 'LIA10', taxas: [[-124, 800], [-62, 1000], [0, 1200]], ritmo: 0.92, obs: 'Prefere briefing por áudio. Grava às terças.' },
  { nome: 'Tomás Vidigal', arroba: '@tomas.aquarela', rede: 'Canal de vídeo', nicho: 'Aquarela', seguidores: 96_400, cidade: 'Curitiba, PR', trilha: [['contato', -126], ['negociacao', -121], ['ativa', -115]], cupom: 'TOMAS10', taxas: [[-115, 900]], ritmo: 0.6 },
  { nome: 'Júlia Serpa', arroba: '@ju.planeja', rede: 'Fotos', nicho: 'Organização', seguidores: 52_300, cidade: 'Recife, PE', trilha: [['contato', -118], ['negociacao', -112], ['ativa', -104]], cupom: 'JULIA10', taxas: [[-104, 1000]], ritmo: 0.42 },
  { nome: 'Caio Montenegro', arroba: '@caio.estuda', rede: 'Vídeos curtos', nicho: 'Estudos', seguidores: 231_000, cidade: 'Belo Horizonte, MG', trilha: [['contato', -100], ['negociacao', -96], ['ativa', -88]], cupom: 'CAIO15', ritmo: 0.3, obs: 'Fechou só cachê, sem comissão.' },
  { nome: 'Bruna Salgueiro', arroba: '@bruna.bujo', rede: 'Fotos', nicho: 'Bullet journal', seguidores: 28_700, cidade: 'Florianópolis, SC', trilha: [['contato', -95], ['negociacao', -90], ['ativa', -83]], cupom: 'BRUNA10', taxas: [[-83, 1200], [-20, 1000]], ritmo: 0.26, pix: false },
  { nome: 'Nando Ferraz', arroba: '@nandorabisca', rede: 'Vídeos curtos', nicho: 'Desenho', seguidores: 74_900, cidade: 'Porto Alegre, RS', trilha: [['contato', -70], ['negociacao', -66], ['ativa', -58]], cupom: 'NANDO10', taxas: [[-58, 1000]], ritmo: 0.24 },
  { nome: 'Rosa Quaresma', arroba: '@cartasdarosa', rede: 'Blog', nicho: 'Correspondência', seguidores: 9_800, cidade: 'Ouro Preto, MG', trilha: [['contato', -60], ['negociacao', -52], ['ativa', -45]], cupom: 'ROSA10', taxas: [[-45, 1500]], ritmo: 0.1 },
  { nome: 'Davi Paranhos', arroba: '@davi.caligrafa', rede: 'Canal de vídeo', nicho: 'Caligrafia', seguidores: 41_200, cidade: 'Salvador, BA', trilha: [['contato', -128], ['negociacao', -122], ['ativa', -110], ['pausada', -18, 'Viagem até o mês que vem']], cupom: 'DAVI10', taxas: [[-110, 900]], ritmo: 0.12 },
  { nome: 'Marina Lobato', arroba: '@marinacolagem', rede: 'Fotos', nicho: 'Scrapbook', seguidores: 63_500, cidade: 'Goiânia, GO', trilha: [['contato', -16], ['negociacao', -4]] },
  { nome: 'Ícaro Bastos', arroba: '@icaro.concurso', rede: 'Podcast', nicho: 'Concursos', seguidores: 118_000, cidade: 'Brasília, DF', trilha: [['contato', -24], ['negociacao', -13]], obs: 'Pediu 20% de comissão; oferecemos 12% mais cachê.' },
  { nome: 'Teresa Nogueira', arroba: '@profa.teresa', rede: 'Canal de vídeo', nicho: 'Redação', seguidores: 87_100, cidade: 'Fortaleza, CE', trilha: [['contato', -9], ['negociacao', -1]] },
  { nome: 'Leo Camargo', arroba: '@leo.canetas', rede: 'Vídeos curtos', nicho: 'Resenhas', seguidores: 35_600, cidade: 'São Paulo, SP', trilha: [['contato', -11]] },
  { nome: 'Pietra Damasceno', arroba: '@pietra.poe', rede: 'Fotos', nicho: 'Poesia visual', seguidores: 19_400, cidade: 'Belém, PA', trilha: [['contato', -3]] },
  { nome: 'Gael Siqueira', arroba: '@gael.origami', rede: 'Vídeos curtos', nicho: 'Origami', seguidores: 142_000, cidade: 'Londrina, PR', trilha: [['contato', -2]] },
  { nome: 'Amanda Coutinho', arroba: '@amandaplanner', rede: 'Fotos', nicho: 'Planner', seguidores: 47_800, cidade: 'Vitória, ES', trilha: [['descoberta', -6]] },
  { nome: 'Breno Aquino', arroba: '@breno.quadrinhos', rede: 'Blog', nicho: 'Quadrinhos', seguidores: 22_100, cidade: 'Natal, RN', trilha: [['descoberta', -27]] },
  { nome: 'Sofia Marinho', arroba: '@sofi.marcatexto', rede: 'Vídeos curtos', nicho: 'Estudos', seguidores: 305_000, cidade: 'Niterói, RJ', trilha: [['descoberta', -1]] },
  { nome: 'Yuri Lacerda', arroba: '@yuri.selos', rede: 'Fotos', nicho: 'Carimbos', seguidores: 12_900, cidade: 'Joinville, SC', trilha: [['descoberta', -8]] },
  { nome: 'Vera Antunes', arroba: '@verafazarte', rede: 'Blog', nicho: 'Encadernação', seguidores: 15_300, cidade: 'Santos, SP', trilha: [['contato', -120], ['negociacao', -114], ['ativa', -105], ['encerrada', -40, 'Mudou de assunto no perfil']], cupom: 'VERA10', taxas: [[-105, 1000]], ritmo: 0.18 },
  { nome: 'Raul Penteado', arroba: '@raulescreve', rede: 'Podcast', nicho: 'Escrita', seguidores: 8_200, cidade: 'Maringá, PR', trilha: [['contato', -34], ['encerrada', -21, 'Não respondeu']] },
]

const CAMPANHAS = [
  { nome: 'Semana do planner', de: -84, ate: -52, briefing: 'Mostrar a rotina de planejamento da semana com o planner semanal e as canetas pastel.' },
  { nome: '30 dias de lettering', de: -22, ate: 18, briefing: 'Uma letra por dia com a brush pen. Mostrar o traço de perto e terminar com a página pronta.\nCitar o cupom nos primeiros 15 segundos.' },
  { nome: 'Kit de aquarela', de: 6, ate: 40, briefing: 'Primeira pintura com o estojo de 24 cores, para quem nunca pegou num pincel.' },
]
/** [campanha, perfil, formato, prazo, cachê, passos]. Passo: [dia, ação]. */
type Passagem = [number, AcaoEntrega, string?]
const ENTREGAS: [number, number, string, number, number, Passagem[]][] = [
  [0, 0, 'Vídeo curto', -70, 45000, [[-72, 'enviar'], [-71, 'aprovar']]],
  [0, 1, 'Vídeo longo', -62, 60000, [[-64, 'enviar'], [-63, 'pedir_ajuste', 'O cupom não aparece na tela'], [-61, 'enviar'], [-60, 'aprovar']]],
  [0, 2, 'Foto', -58, 15000, [[-59, 'enviar'], [-58, 'aprovar']]],
  [0, 3, 'Vídeo curto', -55, 80000, [[-56, 'enviar'], [-55, 'aprovar']]],
  [0, 7, 'Stories', -60, 0, [[-61, 'enviar'], [-60, 'aprovar']]],
  [1, 0, 'Vídeo curto', -14, 45000, [[-15, 'enviar'], [-14, 'aprovar']]],
  [1, 0, 'Live', 9, 60000, []],
  [1, 1, 'Vídeo longo', -1, 60000, [[-2, 'enviar']]],
  [1, 2, 'Foto', -3, 15000, []],
  [1, 2, 'Stories', 4, 0, []],
  [1, 3, 'Vídeo curto', -9, 80000, [[-10, 'enviar'], [-9, 'aprovar']]],
  [1, 3, 'Stories', 12, 20000, []],
  [1, 4, 'Foto', 2, 18000, [[-4, 'enviar'], [-3, 'pedir_ajuste', 'Refazer com luz natural e a embalagem à vista']]],
  [1, 5, 'Vídeo curto', 1, 35000, [[-1, 'enviar']]],
  [1, 6, 'Foto', 15, 0, []],
  [2, 1, 'Vídeo longo', 20, 75000, []],
  [2, 5, 'Vídeo curto', 16, 35000, []],
  [2, 0, 'Vídeo curto', 28, 50000, []],
]

const CLIENTES = ['Alice Fontes', 'Bento Guerra', 'Clara Monteiro', 'Diego Rangel', 'Estela Pinho', 'Fábio Teles', 'Gilda Moraes', 'Hugo Barreto', 'Inês Caldas', 'Jonas Freire', 'Karen Muniz', 'Lauro Bittar', 'Mirela Assis', 'Nilo Tavares', 'Olga Seabra', 'Paulo Vilela']
const PRECOS = [2490, 3890, 4990, 6990, 8990, 11990, 15990, 18990]

/** Dados fictícios. Só entra com o banco vazio. Refaz a história dia a dia pelas mesmas funções da API. */
export function semear(db: Db, hoje = diaEm(new Date())) {
  if (db.get('SELECT 1 FROM creator LIMIT 1')) return
  const agenda = new Map<number, Passo[]>()
  const em = (dia: number, p: Passo) => { agenda.set(dia, [...(agenda.get(dia) ?? []), p]) }

  const ativos: { id: number; codigo: string; desconto: number; ritmo: number; de: number; ate: number }[] = []
  PERFIS.forEach((p, i) => {
    const id = i + 1
    const chegou = p.trilha[0]![0] === 'descoberta' ? p.trilha[0]![1] : p.trilha[0]![1] - 2
    em(Math.max(INICIO, chegou), (q) => {
      const usuario = p.arroba.slice(1)
      db.run(`INSERT INTO creator (id, nome, arroba, rede, nicho, seguidores, email, telefone, cidade, pix, obs, etapa_em, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, p.nome, p.arroba, p.rede, p.nicho, p.seguidores, `${usuario}@example.com`, `(11) 90000-00${String(id).padStart(2, '0')}`, p.cidade,
        p.cupom && p.pix !== false ? `${usuario}@example.com` : null, p.obs ?? '', q.hoje, q.agora)
      db.run('INSERT INTO historico (creator_id, para, em) VALUES (?,?,?)', id, 'descoberta', q.hoje)
    })
    const desconto = p.cupom?.endsWith('15') ? 1500 : 1000
    for (const [para, dia, motivo] of p.trilha) {
      if (para !== 'descoberta') em(dia, (q) => mudarEtapa(db, id, { para, motivo, ...(para === 'ativa' && { cupom: { codigo: p.cupom!, descontoBp: desconto } }) }, q))
    }
    for (const [dia, taxaBp] of p.taxas ?? []) {
      em(dia, (q) => mudarTaxa(db, id, { inicio: dia === 0 ? inicioDoMesSeguinte(q.hoje) : inicioMinimo(vigenciasDe(db, id), q.hoje), taxaBp }, q))
    }
    const ativa = p.trilha.find((t) => t[0] === 'ativa')
    if (ativa) ativos.push({ id, codigo: p.cupom!, desconto, ritmo: p.ritmo ?? 0, de: ativa[1] + 2, ate: p.trilha.find((t) => t[0] === 'encerrada')?.[1] ?? 0 })
  })

  CAMPANHAS.forEach((k) => em(INICIO, (q) => { criarCampanha(db, { nome: k.nome, briefing: k.briefing, inicio: somarDias(q.hoje, k.de - INICIO), fim: somarDias(q.hoje, k.ate - INICIO) }) }))
  ENTREGAS.forEach(([campanha, perfil, formato, prazo, cache, passos], i) => {
    em(Math.min(0, CAMPANHAS[campanha]!.de), () => {
      db.run('INSERT INTO entrega (id, campanha_id, creator_id, formato, prazo, cache) VALUES (?,?,?,?,?,?)', i + 1, campanha + 1, perfil + 1, formato, somarDias(hoje, prazo), cache)
    })
    for (const [dia, acao, comentario] of passos) em(dia, (q) => agirNaEntrega(db, i + 1, acao, q, { link: `https://conteudo.example.com/${i + 1}`, comentario }))
  })
  em(-33, (q) => { ajustar(db, 2, 5000, 'Bônus da Semana do planner', q) })

  const s = sorteio(2024)
  let pedido = 10001
  const aDevolver: { dia: number; venda: number; valor: number }[] = []
  db.tx(() => {
    for (let dia = INICIO; dia <= 0; dia++) {
      const data = somarDias(hoje, dia)
      const q: Quando = { hoje: data, agora: `${data}T13:00:00.000Z` }
      for (const passo of agenda.get(dia) ?? []) passo(q)

      const vender = (codigo: string | null, descontoBp: number, email = `cliente${s.entre(100, 999)}@example.com`) => {
        const produtos = s.um(PRECOS) * s.entre(1, 2) + s.um(PRECOS)
        const { id } = registrarVenda(db, { pedido: `P-${pedido++}`, data, cliente: s.um(CLIENTES), email, produtos, desconto: Math.round((produtos * descontoBp) / 10_000), frete: s.um([0, 1290, 1890]), codigo }, q)
        if (s.chance(0.09)) {
          const base = produtos - Math.round((produtos * descontoBp) / 10_000)
          aDevolver.push({ dia: dia + s.entre(4, 45), venda: id, valor: s.chance(0.6) ? base : Math.round(base / 3) })
        }
      }
      for (const a of ativos) if (dia >= a.de && dia <= a.ate && s.chance(a.ritmo)) for (let n = s.entre(1, 2); n > 0; n--) vender(a.codigo, a.desconto)
      if (s.chance(0.3)) vender(null, 0)
      if (s.chance(0.04)) vender('LUME5', 0)
      if (dia === -12) vender('VERA10', 0)
      if (dia === -6) vender('LIA10', 1000, 'lia.letras@example.com')
      for (const d of aDevolver) if (d.dia === dia) devolver(db, d.venda, d.valor, q)

      // O último mês fica sem pagar, para sempre haver o que liberar na tela.
      if (data.endsWith('-18') && dia <= -30 && painel(db, data).aPagar > 0) {
        const lote = criarLote(db, q)
        pagarLote(db, lote, q)
        if (dia > -61 && verLote(db, lote, data).itens.some((i) => i.creatorId === 2)) devolverPix(db, lote, 2, 'Chave Pix inválida', q)
      }
    }
    db.run('UPDATE creator SET token_hash = ?, token_em = ? WHERE id = 1', TOKEN_DE_EXEMPLO, hoje)
  })
}
