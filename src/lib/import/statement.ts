/**
 * Leitura de extratos bancários em PDF (formato "Consultar saldos e movimentos" da Caixa Directa / CGD).
 *
 * O PDF não tem "tabela" de verdade: só pedaços de texto com posição (x, y). A leitura:
 * 1. acha o cabeçalho da tabela em cada página e usa a posição x de cada título como início da coluna;
 * 2. cada linha começa com uma data na coluna "Data mov."; tudo o que vem abaixo dela
 *    (descrição quebrada em várias linhas, categoria quebrada etc.) pertence ao mesmo lançamento.
 */

/** Pedaço de texto de uma página do PDF. `y` cresce de baixo para cima (padrão do PDF). */
export interface TextItem {
  str: string
  x: number
  y: number
}

export interface StatementRow {
  /** Data em que o banco registrou (YYYY-MM-DD). */
  movementDate: string
  /** Data-valor: normalmente o dia da compra (YYYY-MM-DD). */
  valueDate: string
  /** Descrição limpa, para exibir e salvar. */
  description: string
  debit: number | null
  credit: number | null
  /** Categoria que o próprio banco atribuiu (ex.: "COMPRAS", "Diversos"). */
  bankCategory: string
}

type Column = "movementDate" | "valueDate" | "description" | "debit" | "credit" | "balance" | "category"

/** Títulos do cabeçalho → coluna. Comparação sem acentos e sem maiúsculas. */
const HEADERS: [string, Column][] = [
  ["data mov", "movementDate"],
  ["data valor", "valueDate"],
  ["descricao", "description"],
  ["debito", "debit"],
  ["credito", "credit"],
  ["saldo", "balance"],
  ["categoria", "category"],
]

const plain = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()

const DATE = /^(\d{2})-(\d{2})-(\d{4})$/
const MONEY = /^\d{1,3}(\.\d{3})*,\d{2}$/

/** "1.234,56" → 1234.56 */
export const parseMoney = (s: string) => Number(s.replace(/\./g, "").replace(",", "."))

/** "03-12-2026" → "2026-12-03" */
const toISO = (s: string) => s.replace(DATE, "$3-$2-$1")

/** Acha as colunas a partir do cabeçalho da página (null se a página não tiver tabela). */
function findColumns(items: TextItem[]) {
  const starts: { x: number; column: Column }[] = []
  let headerY: number | null = null
  for (const it of items) {
    const text = plain(it.str)
    const match = HEADERS.find(([title]) => text.startsWith(title))
    if (!match) continue
    // Os títulos ficam todos na mesma linha; "contabilístico"/"disponível" ficam logo abaixo.
    if (headerY !== null && Math.abs(it.y - headerY) > 2) continue
    headerY = it.y
    if (!starts.some((s) => s.column === match[1] && Math.abs(s.x - it.x) < 2))
      starts.push({ x: it.x, column: match[1] })
  }
  const required: Column[] = ["movementDate", "description", "debit", "category"]
  if (headerY === null || !required.every((c) => starts.some((s) => s.column === c))) return null
  return { headerY, starts: starts.sort((a, b) => a.x - b.x) }
}

function columnAt(x: number, starts: { x: number; column: Column }[]): Column | null {
  let found: Column | null = null
  for (const s of starts) if (x + 3 >= s.x) found = s.column
  return found
}

/** Limpa a descrição do banco: junta as linhas e tira prefixos/sufixos sem significado. */
export function cleanDescription(lines: string[]) {
  // Linha que termina e continua em minúscula é palavra quebrada ("JazzyDanceSt" + "udios").
  const joined = lines.reduce(
    (acc, line) => (!acc ? line : /[a-z]$/.test(acc) && /^[a-z]/.test(line) ? acc + line : `${acc} ${line}`),
    ""
  )
  return (
    joined
      .replace(/\s+/g, " ")
      .trim()
      // "COMPRAS C.DEB IKEA LO" → "IKEA LO" (prefixo de compra com cartão de débito)
      .replace(/^COMPRAS C\.?DEB\.?\s+/i, "")
      // "PINGO DOCE L" → "PINGO DOCE" (letra solta no fim é código interno da loja)
      .replace(/\s+[A-Z]$/, "")
      .trim()
  )
}

type Columns = NonNullable<ReturnType<typeof findColumns>>

interface Draft {
  movementDate: string
  valueDate: string
  description: string[]
  debit: string[]
  credit: string[]
  category: string[]
}

export function parseStatement(pages: TextItem[][]): StatementRow[] {
  const rows: StatementRow[] = []
  let lastColumns: Columns | null = null

  for (const page of pages) {
    const columns: Columns | null = findColumns(page) ?? lastColumns
    if (!columns) continue
    lastColumns = columns

    // De cima para baixo e, na mesma linha, da esquerda para a direita.
    const items = page
      .filter((it) => it.str.trim() && it.y < columns.headerY - 2)
      .sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x))

    let draft: Draft | null = null
    const flush = () => {
      if (!draft) return
      const debit = draft.debit.find((s) => MONEY.test(s))
      const credit = draft.credit.find((s) => MONEY.test(s))
      if (debit || credit) {
        rows.push({
          movementDate: draft.movementDate,
          valueDate: draft.valueDate || draft.movementDate,
          description: cleanDescription(draft.description),
          debit: debit ? parseMoney(debit) : null,
          credit: credit ? parseMoney(credit) : null,
          // "LEVANTAMEN" + "TOS": a categoria quebra no meio da palavra
          bankCategory: draft.category.join("").trim(),
        })
      }
      draft = null
    }

    for (const it of items) {
      const text = it.str.trim()
      const column = columnAt(it.x, columns.starts)
      if (column === "movementDate") {
        // Uma data nesta coluna abre um novo lançamento; qualquer outro texto aqui (rodapé) encerra.
        flush()
        if (DATE.test(text)) {
          draft = { movementDate: toISO(text), valueDate: "", description: [], debit: [], credit: [], category: [] }
        }
        continue
      }
      if (!draft) continue
      if (column === "valueDate" && DATE.test(text) && !draft.valueDate) draft.valueDate = toISO(text)
      else if (column === "description") draft.description.push(text)
      else if (column === "debit") draft.debit.push(text)
      else if (column === "credit") draft.credit.push(text)
      else if (column === "category") draft.category.push(text)
    }
    flush()
  }
  return rows
}
