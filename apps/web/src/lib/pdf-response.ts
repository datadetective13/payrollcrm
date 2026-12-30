import "server-only";

/** A PDF download. Payslips hold personal data: never cache them anywhere. */
export function pdfResponse(pdf: Uint8Array, fileName: string) {
  return download(new Uint8Array(pdf), "application/pdf", fileName);
}

/** A CSV download, same rules. */
export function csvResponse(csv: string, fileName: string) {
  return download(csv, "text/csv; charset=utf-8", fileName);
}

function download(body: BodyInit, type: string, fileName: string) {
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
