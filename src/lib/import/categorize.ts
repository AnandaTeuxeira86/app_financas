import type { Category } from "@/lib/finance"

/**
 * Sugestão de categoria para um lançamento importado, nesta ordem:
 * 1. o que você já usou antes para a mesma descrição (aprende com suas correções);
 * 2. o estabelecimento reconhecido por palavra-chave (Pingo Doce → Supermercado…);
 * 3. a categoria do próprio banco (COMPRAS → Compras, Diversos → Outros, SEGUROS → Seguros).
 */

/**
 * Chave de comparação: sem acentos, sem espaços e sem pontuação, em maiúsculas.
 * O banco quebra palavras no meio ("METROPOLI TANO"), então juntar tudo torna a busca confiável.
 */
export const compactKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")

/**
 * Palavras-chave (já no formato de `compactKey`) de cada categoria. A primeira regra que casar vence.
 * Ordem: regras específicas → transferências ("TRF…") → regras gerais.
 */
const SPECIFIC_RULES: [Category, string[]][] = [
  // Pagamentos a pessoas/empresas específicas vêm antes da regra geral de transferências.
  ["Diarista", ["TRFCLAUDIAQUEIROZ"]],
  ["Carro", ["MATRIZAUTO"]],
  ["Supermercado", ["MAFONTESPEREIRA"]],
  ["Compras", ["NORMALAS", "TIGERSALDANHA"]],
  ["Beleza", ["ESPACOBRASILCABEL"]],
  ["Telefone/Net", ["MEOSA"]],
  ["Esporte", ["VIVAGYM", "JAZZYDANCE", "GYM", "FITNESS", "GINASIO", "CROSSFIT", "PILATES", "YOGA", "PADEL"]],
]

/** Transferências: descrição começa com "TRF" (ex.: "TRF Bento Ribeiro Fra"). */
const isTransfer = (key: string) => key.startsWith("TRF")

const RULES: [Category, string[]][] = [
  ["Seguros", ["GENERALI", "TRANQUILIDAD", "FIDELIDADE", "ALLIANZ", "AGEAS", "MGEN", "SEGURO", "MULTICARE", "MEDIS"]],
  [
    "Saúde",
    ["FARMACIA", "CLINICA", "CLINMEDICA", "HOSPITAL", "CUF", "MEDICO", "DENT", "LUZSAUDE", "LABORATORIO", "OPTICA"],
  ],
  [
    "Supermercado",
    [
      "PINGODOCE", "AUCHAN", "CONTINENTE", "LIDL", "ALDI", "MINIPRECO", "INTERMARCHE", "MERCADONA",
      "CELEIRO", "SPAR", "MERCEARIA", "GARRAFEIRA", "TALHO", "FRUTARIA",
    ],
  ],
  [
    "Restaurante",
    [
      "CAFE", "CAFFE", "CAFNICOLA", "RESTAUR", "BRASSERIE", "CERVEJARIA", "IZAKAYA", "PIZZ", "SUSHI", "BURGER",
      "MCDONALD", "PADARIA", "PASTELARIA", "BALTHAZAR", "AMELIA", "PRAIANOPARQUE", "BAIADOPEIXE", "FISHBELEM",
      "DOLCEVITA", "TASCA", "TABERNA", "QUIOSQUE", "BARCENTRAL", "BARCANGURU", "CAISDARIBEIRA",
      "LISBOALINDA", "TEIMAR", "UBEREATS", "GLOVO", "BOLTFOOD",
    ],
  ],
  [
    "Transporte",
    [
      "METROPOLITANO", "METROPO", "CARRIS", "COMBOIOS", "UBER", "BOLT", "EMEL", "ESTACIONAMENT", "PORTAGENS",
      "VIAVERDE", "REPSOL", "GALP", "BPLIS", "POSTOABASTECIMENTO", "PRIO", "TAXI", "STARWASH",
    ],
  ],
  [
    "Vestuário",
    [
      "PRIMARK", "HMPT", "ZARA", "MANGO", "PULLBEAR", "BERSHKA", "STRADIVARIUS", "UNIQLO", "KIABI",
      "VERTBAUDET", "DECATHLON", "CALZEDONIA", "INTIMISSIMI", "SPRINGFIELD", "MASSIMODUTTI",
    ],
  ],
  [
    "Lazer",
    [
      "DANCE", "DANCA", "CINEMA", "OCEANARIO", "ZOOLOGICO", "WONDERLAND",
      "TOYSRUS", "TEATRO", "MUSEU", "NETFLIX", "SPOTIFY", "DISNEY", "HBO", "TIVOLI",
    ],
  ],
  ["Beleza", ["CABELEIREIR", "BARBEARIA", "MANICURE", "ESTETICA", "SALAODEBELEZA", "NAILS"]],
  ["Telefone/Net", ["VODAFONE", "NOSCOMUNICACOES", "NOWO", "DIGIPORTUGAL"]],
  ["Educação", ["SCHOOL", "ESCOLA", "COLEGIO", "UNIVERSIDADE", "LIVRARIA", "BERTRAND"]],
]

/** Categoria do banco → categoria do app (quando nenhuma regra reconhece o estabelecimento). */
function fromBank(bankCategory: string): Category {
  const key = compactKey(bankCategory)
  if (key.startsWith("SEGURO")) return "Seguros"
  if (key.startsWith("COMPRA")) return "Compras"
  return "Outros" // "Diversos" e qualquer outra
}

export function suggestCategory(
  description: string,
  bankCategory: string,
  /** Descrição (compactKey) → categoria que você já usou. */
  learned: Map<string, Category>
): { category: Category; source: "historico" | "regra" | "banco" } {
  const key = compactKey(description)
  const known = learned.get(key)
  if (known) return { category: known, source: "historico" }
  const match = (rules: [Category, string[]][]) => rules.find(([, words]) => words.some((w) => key.includes(w)))?.[0]
  const specific = match(SPECIFIC_RULES)
  if (specific) return { category: specific, source: "regra" }
  if (isTransfer(key)) return { category: "Transf. Bancária", source: "regra" }
  const general = match(RULES)
  if (general) return { category: general, source: "regra" }
  return { category: fromBank(bankCategory), source: "banco" }
}

/** Créditos e saques não entram como gastos. */
export function isImportableDebit(bankCategory: string, debit: number | null) {
  if (!debit) return false
  return !compactKey(bankCategory).startsWith("LEVANTAMENTO")
}
