import { describe, expect, test } from 'vitest'
import { comissaoDe, estornoDe, iniciosParaDesligar, inicioMinimo, taxaEm, trechos, validarVigencia, type Vigencia } from '../src/core/comissao.ts'
import { atribuir, conflito, type Cupom, normalizar, sugerirCodigo, validarCodigo } from '../src/core/cupom.ts'
import { csv, reaisCsv } from '../src/core/csv.ts'
import { diaEm, diasEntre, inicioDoMesSeguinte, somarDias } from '../src/core/datas.ts'
import { prazoDe, proximoStatus } from '../src/core/entrega.ts'
import { destinosDe, ETAPAS, tempoNaEtapa, validarMudanca } from '../src/core/funil.ts'
import { montarLote, semCobertura, situacaoDaConta } from '../src/core/pagamento.ts'
import { agenda, extrato, type Lancamento, liberacaoDaVenda, liberacaoDoEstorno, saldo } from '../src/core/razao.ts'
import { classificar } from '../src/core/resultado.ts'

const HOJE = '2026-03-10'
const v = (id: number, inicio: string, taxaBp: number | null): Vigencia => ({ id, inicio, taxaBp })

describe('datas', () => {
  test('atravessam mês, ano e fevereiro bissexto', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29')
    expect(diasEntre('2026-02-28', '2026-03-01')).toBe(1)
    expect(inicioDoMesSeguinte('2026-12-05')).toBe('2027-01-01')
    expect(inicioDoMesSeguinte('2026-08-31')).toBe('2026-09-01')
  })
  test('o dia é o da loja, não o do servidor em UTC', () => {
    expect(diaEm(new Date('2026-03-11T02:59:00Z'))).toBe('2026-03-10')
    expect(diaEm(new Date('2026-03-11T03:00:00Z'))).toBe('2026-03-11')
  })
})

describe('funil', () => {
  const ok = { temCupom: true, entregasAbertas: 0 }
  test('só anda pelos caminhos previstos', () => {
    expect(() => validarMudanca('descoberta', 'ativa', ok)).toThrow('não dá para ir direto')
    expect(() => validarMudanca('contato', 'contato', ok)).toThrow('Já está em Contato')
    expect(() => validarMudanca('negociacao', 'ativa', ok)).not.toThrow()
  })
  test('de toda etapa se chega a todas as outras', () => {
    for (const de of ETAPAS) {
      const visto = new Set([de])
      for (const e of visto) for (const d of destinosDe(e)) visto.add(d)
      expect(visto.size).toBe(ETAPAS.length)
    }
  })
  test('ativar pede cupom', () => expect(() => validarMudanca('pausada', 'ativa', { ...ok, temCupom: false })).toThrow('cupom'))
  test('encerrar pede motivo e entregas fechadas', () => {
    expect(() => validarMudanca('ativa', 'encerrada', { ...ok, motivo: '  ' })).toThrow('motivo')
    expect(() => validarMudanca('ativa', 'encerrada', { ...ok, motivo: 'Fim', entregasAbertas: 1 })).toThrow('1 entrega em aberto')
    expect(() => validarMudanca('ativa', 'encerrada', { ...ok, motivo: 'Fim' })).not.toThrow()
  })
  test('conversa esfria depois do limite; parceria ativa, nunca', () => {
    expect(tempoNaEtapa('contato', '2026-03-03', HOJE)).toEqual({ dias: 7, parado: false })
    expect(tempoNaEtapa('contato', '2026-03-02', HOJE)).toEqual({ dias: 8, parado: true })
    expect(tempoNaEtapa('ativa', '2020-01-01', HOJE).parado).toBe(false)
  })
})

describe('vigência da comissão', () => {
  const vs = [v(1, '2026-01-01', 800), v(2, '2026-02-01', 1000), v(3, '2026-04-01', 1200)]
  test('sem opt-in não há taxa', () => {
    expect(taxaEm([], HOJE)).toBeNull()
    expect(taxaEm(vs, '2025-12-31')).toBeNull()
  })
  test('vale a do dia da venda, inclusive nas bordas', () => {
    expect(taxaEm(vs, '2026-01-31')).toBe(800)
    expect(taxaEm(vs, '2026-02-01')).toBe(1000)
    expect(taxaEm(vs, '2026-03-31')).toBe(1000)
    expect(taxaEm(vs, '2026-04-01')).toBe(1200)
  })
  test('no mesmo dia vale a gravada por último, em qualquer ordem de leitura', () => {
    expect(taxaEm([v(9, '2026-02-01', 500), ...vs], '2026-02-02')).toBe(500)
    expect(taxaEm([...vs, v(9, '2026-02-01', null)], '2026-02-02')).toBeNull()
  })
  test('mudança nunca alcança o passado nem o dia corrente', () => {
    expect(() => validarVigencia(vs, { inicio: '2026-03-09', taxaBp: 500 }, HOJE)).toThrow('passado')
    expect(() => validarVigencia(vs, { inicio: HOJE, taxaBp: 500 }, HOJE)).toThrow('amanhã')
    expect(() => validarVigencia(vs, { inicio: '2026-03-11', taxaBp: 500 }, HOJE)).not.toThrow()
  })
  test('a primeira pode começar hoje, e religar também', () => {
    expect(inicioMinimo([], HOJE)).toBe(HOJE)
    expect(inicioMinimo([v(1, '2026-01-01', 800), v(2, '2026-02-01', null)], HOJE)).toBe(HOJE)
    expect(inicioMinimo(vs, HOJE)).toBe('2026-03-11')
  })
  test('qualquer mudança aceita deixa as taxas passadas iguais', () => {
    const dias = Array.from({ length: 80 }, (_, i) => somarDias(HOJE, -i))
    const antes = dias.map((d) => taxaEm(vs, d))
    for (let n = 1; n < 40; n++) {
      const nova = { inicio: somarDias(HOJE, n), taxaBp: n % 3 ? 100 * n : null }
      try { validarVigencia(vs, nova, HOJE) } catch { continue }
      expect(dias.map((d) => taxaEm([...vs, v(99, nova.inicio, nova.taxaBp)], d))).toEqual(antes)
    }
  })
  test('recusa taxa fora da faixa ou sem efeito', () => {
    const em = (taxaBp: number | null, inicio = '2026-03-11') => () => validarVigencia(vs, { inicio, taxaBp }, HOJE)
    expect(em(0)).toThrow('taxa vai')
    expect(em(5001)).toThrow('taxa vai')
    expect(em(10.5)).toThrow('taxa vai')
    expect(em(1000)).toThrow('Essa já é a taxa')
    expect(() => validarVigencia([], { inicio: HOJE, taxaBp: null }, HOJE)).toThrow('já está desligada')
  })
  test('desligar derruba também o aumento agendado', () => {
    const inicios = iniciosParaDesligar(vs, '2026-03-15')
    expect(inicios).toEqual(['2026-03-15', '2026-04-01'])
    const depois = [...vs, ...inicios.map((i, n) => v(10 + n, i, null))]
    expect(taxaEm(depois, '2026-03-14')).toBe(1000)
    expect(taxaEm(depois, '2027-01-01')).toBeNull()
    expect(iniciosParaDesligar([], HOJE)).toEqual([])
  })
  test('trechos não se sobrepõem e juntam taxas iguais', () => {
    expect(trechos([v(1, '2026-01-01', 800), v(2, '2026-01-10', 800), v(3, '2026-02-01', null), v(4, '2026-03-01', 900)])).toEqual([
      { inicio: '2026-01-01', fim: '2026-01-31', taxaBp: 800 },
      { inicio: '2026-02-01', fim: '2026-02-28', taxaBp: null },
      { inicio: '2026-03-01', fim: null, taxaBp: 900 },
    ])
    expect(trechos([v(1, '2026-01-01', null)])).toEqual([])
  })
})

describe('comissão e estorno', () => {
  test('arredonda ao centavo', () => {
    expect(comissaoDe(9999, 1000)).toBe(1000)
    expect(comissaoDe(9994, 1000)).toBe(999)
    expect(comissaoDe(9999, null)).toBe(0)
  })
  test('devolver tudo estorna a comissão inteira', () => {
    expect(estornoDe({ base: 9999, comissao: 1000, jaDevolvido: 0 }, 9999)).toBe(1000)
  })
  test('em quantas parcelas for, a soma fecha exata', () => {
    for (const [base, comissao, parcela] of [[9999, 1000, 7], [10000, 333, 3333], [101, 1, 10], [5000, 4999, 13]] as const) {
      let jaDevolvido = 0
      let soma = 0
      while (jaDevolvido < base) {
        const valor = Math.min(parcela, base - jaDevolvido)
        const e = estornoDe({ base, comissao, jaDevolvido }, valor)
        expect(e).toBeGreaterThanOrEqual(0)
        soma += e
        jaDevolvido += valor
      }
      expect(soma).toBe(comissao)
    }
  })
  test('não devolve mais do que resta', () => {
    const venda = { base: 1000, comissao: 100, jaDevolvido: 700 }
    expect(() => estornoDe(venda, 301)).toThrow('passa do que resta')
    expect(estornoDe(venda, 300)).toBe(30)
    expect(() => estornoDe({ ...venda, jaDevolvido: 1000 }, 1)).toThrow('toda devolvida')
    expect(() => estornoDe(venda, 0)).toThrow('maior que zero')
  })
})

describe('cupom', () => {
  const c = (id: number, creatorId: number, inicio: string, fim: string | null): Cupom => ({ id, creatorId, codigo: 'LIA10', inicio, fim })
  const cupons = [c(1, 1, '2026-01-01', '2026-01-31'), c(2, 2, '2026-02-10', null)]
  const email = (id: number) => `dono${id}@example.com`
  const de = (codigo: string | null, data: string, e: string | null = null) => atribuir({ codigo, data, email: e }, cupons, email)

  test('aceita o código como o cliente digita', () => {
    expect(normalizar('  júlia 10 ')).toBe('JULIA10')
    expect(validarCodigo('lia 10')).toBe('LIA10')
    expect(() => validarCodigo('a-b!')).toThrow('3 a 20')
    expect(sugerirCodigo('Ícaro Bastos', 1000)).toBe('ICARO10')
  })
  test('a venda é de quem tinha o código no dia', () => {
    expect(de('lia10', '2026-01-31').cupom?.creatorId).toBe(1)
    expect(de('lia10', '2026-02-10').cupom?.creatorId).toBe(2)
  })
  test('diz por que não atribuiu', () => {
    expect(de(null, HOJE).tipo).toBe('sem_cupom')
    expect(de('  ', HOJE).tipo).toBe('sem_cupom')
    expect(de('LIA11', HOJE).tipo).toBe('desconhecido')
    expect(de('LIA10', '2026-02-01').tipo).toBe('fora_da_vigencia')
  })
  test('compra com o próprio cupom não conta', () => {
    expect(de('LIA10', HOJE, ' Dono2@Example.com ').tipo).toBe('compra_propria')
    expect(de('LIA10', HOJE, 'dono1@example.com').tipo).toBe('atribuida')
  })
  test('sem e-mail dos dois lados não vira compra própria', () => {
    expect(atribuir({ codigo: 'LIA10', data: HOJE, email: null }, cupons, () => null).tipo).toBe('atribuida')
  })
  test('o código só troca de mãos sem sobrepor dias', () => {
    const novo = (inicio: string, fim: string | null = null) => conflito([cupons[0]!], { codigo: 'LIA10', inicio, fim })
    expect(novo('2026-01-31')).toBeDefined()
    expect(novo('2026-02-01')).toBeUndefined()
    expect(novo('2025-12-01', '2025-12-31')).toBeUndefined()
    expect(conflito(cupons, { codigo: 'OUTRO', inicio: HOJE, fim: null })).toBeUndefined()
  })
})

describe('razão', () => {
  const l = (id: number, tipo: Lancamento['tipo'], valor: number, data: string, liberaEm = data): Lancamento => ({ id, tipo, valor, data, liberaEm })
  test('comissão libera no mês seguinte, depois da carência', () => {
    expect(liberacaoDaVenda('2026-03-01', 15)).toBe('2026-04-16')
    expect(liberacaoDaVenda('2026-03-31', 15)).toBe('2026-04-16')
    expect(liberacaoDaVenda('2026-12-31', 0)).toBe('2027-01-01')
  })
  test('estorno abate no período aberto ou no saldo de agora', () => {
    expect(liberacaoDoEstorno('2026-04-16', HOJE)).toBe('2026-04-16')
    expect(liberacaoDoEstorno('2026-02-16', HOJE)).toBe(HOJE)
  })
  const linhas = [
    l(1, 'comissao', 5000, '2026-01-10', '2026-02-16'), l(2, 'pagamento', -5000, '2026-02-18'),
    l(3, 'comissao', 3000, '2026-03-05', '2026-04-16'), l(4, 'estorno', -1200, HOJE), l(5, 'estorno', -500, HOJE, '2026-04-16'),
  ]
  test('devolução depois do pagamento deixa o liberado negativo, sem tocar no aberto', () => {
    expect(saldo(linhas, HOJE)).toEqual({ total: 1300, liberado: -1200, aberto: 2500 })
    expect(saldo(linhas, '2026-04-16')).toEqual({ total: 1300, liberado: 1300, aberto: 0 })
    expect(saldo([], HOJE)).toEqual({ total: 0, liberado: 0, aberto: 0 })
  })
  test('extrato vem do mais novo, com saldo corrente que termina no total', () => {
    const e = extrato([...linhas].reverse(), HOJE)
    expect(e.map((x) => x.saldoApos)).toEqual([1300, 1800, 3000, 0, 5000])
    expect(e.map((x) => x.aberto)).toEqual([true, false, true, false, false])
  })
  test('agenda soma por data, com o período da comissão', () => {
    expect(agenda([...linhas, l(6, 'estorno', -100, '2026-04-02', '2026-04-16')], HOJE)).toEqual([{ liberaEm: '2026-04-16', periodo: '2026-03', valor: 2400 }])
    expect(agenda([l(1, 'comissao', 100, HOJE, '2026-04-16'), l(2, 'estorno', -100, HOJE, '2026-04-16')], HOJE)).toEqual([])
  })
})

describe('pagamento', () => {
  const conta = (creatorId: number, liberado: number, pix: string | null = 'x@example.com') => ({ creatorId, nome: `C${creatorId}`, liberado, pix })
  test('o mínimo é inclusivo', () => {
    expect(situacaoDaConta(conta(1, 10000), 10000)).toBe('pagar')
    expect(situacaoDaConta(conta(1, 9999), 10000)).toBe('abaixo')
    expect(situacaoDaConta(conta(1, 0), 0)).toBe('zerada')
    expect(situacaoDaConta(conta(1, -1), 0)).toBe('devedor')
    expect(situacaoDaConta(conta(1, 10000, ' '), 10000)).toBe('sem_pix')
  })
  test('o lote leva o liberado inteiro de quem pode', () => {
    expect(montarLote([conta(1, 20000), conta(2, 50), conta(3, 30000, null), conta(4, -900)], 10000)).toEqual([{ creatorId: 1, valor: 20000 }])
  })
  test('acusa quem perdeu saldo depois de montado', () => {
    const itens = [{ creatorId: 1, valor: 100 }, { creatorId: 2, valor: 100 }, { creatorId: 3, valor: 100 }]
    expect(semCobertura(itens, new Map([[1, 100], [2, 99]])).map((i) => i.creatorId)).toEqual([2, 3])
  })
})

describe('entrega', () => {
  test('vai e volta da revisão, e aprovada é final', () => {
    expect(proximoStatus('pendente', 'enviar')).toBe('enviada')
    expect(proximoStatus('enviada', 'pedir_ajuste')).toBe('ajustes')
    expect(proximoStatus('ajustes', 'enviar')).toBe('enviada')
    expect(() => proximoStatus('pendente', 'aprovar')).toThrow()
    expect(() => proximoStatus('aprovada', 'cancelar')).toThrow()
    expect(() => proximoStatus('aprovada', 'enviar')).toThrow()
  })
  test('conteúdo em revisão não atrasa, e o dia do prazo ainda vale', () => {
    expect(prazoDe({ status: 'pendente', prazo: '2026-03-09' }, HOJE)).toEqual({ atrasada: true, dias: -1 })
    expect(prazoDe({ status: 'enviada', prazo: '2026-03-09' }, HOJE).atrasada).toBe(false)
    expect(prazoDe({ status: 'pendente', prazo: HOJE }, HOJE).atrasada).toBe(false)
  })
})

describe('destaques', () => {
  const r = (creatorId: number, vendas: number, pedidos: number, custo: number) => ({ creatorId, vendas, pedidos, custo })
  const lista = [r(1, 1000, 5, 100), r(2, 500, 9, 10), r(3, 0, 0, 0), r(4, 800, 5, 0), r(5, -50, 1, 0)]
  test('cada critério tem o seu primeiro lugar', () => {
    expect(classificar(lista, 'vendas').map((x) => x.creatorId)).toEqual([1, 4, 2])
    expect(classificar(lista, 'retorno').map((x) => x.creatorId)).toEqual([2, 1])
    expect(classificar(lista, 'vendas')[2]).toMatchObject({ parte: 0.5, posicao: 3, retorno: 50 })
  })
  test('empate divide a posição', () => {
    expect(classificar(lista, 'pedidos').map((x) => [x.creatorId, x.posicao])).toEqual([[2, 1], [1, 2], [4, 2], [5, 4]])
    expect(classificar([], 'vendas')).toEqual([])
  })
})

test('csv protege separador, aspas e fórmula', () => {
  expect(csv([['a;b', 'diz "oi"', '=1+1', '@lia', '-12,50', 3]])).toBe('"a;b";"diz ""oi""";\'=1+1;\'@lia;-12,50;3')
  expect([reaisCsv(-1205), reaisCsv(7), reaisCsv(0)]).toEqual(['-12,05', '0,07', '0,00'])
})
