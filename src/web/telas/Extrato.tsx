import { useState } from 'react'
import { NOME_LANCAMENTO, type TipoLancamento } from '../../core/razao.ts'
import { diaMes, taxa } from '../comum.tsx'
import { data, dinheiro } from '../kit/formato.ts'
import { Botao, Selo, Tabela } from '../kit/ui.tsx'

export interface LinhaExtrato { id: number; tipo: TipoLancamento; valor: number; data: string; liberaEm: string; descricao: string; taxaBp: number | null; saldoApos: number; aberto: boolean }

export function Extrato({ linhas }: { linhas: LinhaExtrato[] }) {
  const [limite, setLimite] = useState(15)
  return (
    <>
      <Tabela linhas={linhas.slice(0, limite)} chave={(l) => l.id} vazio="Nenhum lançamento" colunas={[
        { titulo: 'Data', ver: (l) => <span className="num">{data(l.data)}</span> },
        { titulo: 'Lançamento', ver: (l) => <>{NOME_LANCAMENTO[l.tipo]}{l.taxaBp !== null && <span className="mudo"> {taxa(l.taxaBp)}</span>}<small>{l.descricao}</small></> },
        { titulo: '', ver: (l) => l.aberto && <Selo tom="aviso">Libera {diaMes(l.liberaEm)}</Selo> },
        { titulo: 'Valor', num: true, ver: (l) => <span className={l.valor < 0 ? 'tom-ruim' : ''}>{dinheiro(l.valor)}</span> },
        { titulo: 'Saldo', num: true, ver: (l) => dinheiro(l.saldoApos) },
      ]} />
      {linhas.length > limite && <div className="mais"><Botao pequeno onClick={() => setLimite(limite + 50)}>Mostrar mais</Botao></div>}
    </>
  )
}
