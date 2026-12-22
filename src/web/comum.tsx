import { type CSSProperties, useState } from 'react'
import type { Atribuicao } from '../core/cupom.ts'
import type { StatusEntrega } from '../core/entrega.ts'
import type { Etapa } from '../core/funil.ts'
import { avisar, Botao, type Tom } from './kit/ui.tsx'

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
export const seguidores = (n: number) => compacto.format(n)
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
/** Pontos-base para "10%" ou "7,5%". */
export const taxa = (bp: number) => `${decimal.format(bp / 100)}%`
export const vezes = (n: number) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n)}×`
export const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
export const mes = (aaaamm: string) => new Date(`${aaaamm}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' })
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
export const dias = (n: number) => (n === 0 ? 'hoje' : n === 1 ? '1 dia' : `${n} dias`)

export const TOM_ETAPA: Record<Etapa, Tom> = { descoberta: 'neutro', contato: 'neutro', negociacao: 'aviso', ativa: 'bom', pausada: 'aviso', encerrada: 'neutro' }
export const TOM_ENTREGA: Record<StatusEntrega, Tom> = { pendente: 'neutro', enviada: 'destaque', ajustes: 'aviso', aprovada: 'bom', cancelada: 'neutro' }
export const NOME_ATRIBUICAO: Record<Atribuicao, string> = {
  atribuida: 'Atribuída', sem_cupom: 'Sem cupom', desconhecido: 'Cupom desconhecido', fora_da_vigencia: 'Cupom vencido', compra_propria: 'Compra própria',
}

export function Avatar({ id, nome, tamanho = 32 }: { id: number; nome: string; tamanho?: number }) {
  const partes = nome.split(/\s+/)
  const iniciais = `${partes[0]?.[0] ?? ''}${partes.length > 1 ? partes.at(-1)![0] : ''}`
  return <span className="avatar" aria-hidden="true" style={{ '--h': (id * 67 + 300) % 360, '--t': `${tamanho}px` } as CSSProperties}>{iniciais}</span>
}

export function Segmentos<T extends string | number>(p: { rotulo: string; itens: { id: T; rotulo: string }[]; atual: T; aoTrocar: (id: T) => void }) {
  return (
    <div className="segmentos" role="group" aria-label={p.rotulo}>
      {p.itens.map((i) => <button type="button" key={i.id} aria-pressed={i.id === p.atual} onClick={() => p.aoTrocar(i.id)}>{i.rotulo}</button>)}
    </div>
  )
}

export function baixar(nome: string, conteudo: string) {
  // O BOM faz a planilha abrir os acentos certos.
  const url = URL.createObjectURL(new Blob([`\uFEFF${conteudo}`], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: nome })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Copiar({ texto, rotulo = 'Copiar' }: { texto: string; rotulo?: string }) {
  const [feito, setFeito] = useState(false)
  return (
    <Botao pequeno onClick={async () => {
      try { await navigator.clipboard.writeText(texto); setFeito(true); setTimeout(() => setFeito(false), 1500) } catch { avisar('O navegador não deixou copiar', 'ruim') }
    }}>{feito ? 'Copiado' : rotulo}</Botao>
  )
}
