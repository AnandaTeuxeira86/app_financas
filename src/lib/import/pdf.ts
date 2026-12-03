"use client"

import type { TextItem } from "./statement"

/**
 * Extrai o texto (com posição) de cada página de um PDF, direto no navegador:
 * o arquivo do extrato não é enviado a nenhum servidor.
 */
export async function extractPdfText(file: File): Promise<TextItem[][]> {
  // Carregado só quando necessário (a biblioteca é grande).
  const pdfjs = await import("pdfjs-dist")

  // Um worker novo a cada leitura, encerrado no fim (nada fica rodando em segundo plano).
  const webWorker = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), {
    type: "module",
  })
  const worker = pdfjs.PDFWorker.create({ port: webWorker })
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), worker })
  try {
    const doc = await task.promise
    const pages: TextItem[][] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      pages.push(
        content.items.flatMap((item) =>
          "str" in item ? [{ str: item.str, x: item.transform[4], y: item.transform[5] }] : []
        )
      )
    }
    return pages
  } finally {
    await task.destroy()
    worker.destroy()
    webWorker.terminate()
  }
}
