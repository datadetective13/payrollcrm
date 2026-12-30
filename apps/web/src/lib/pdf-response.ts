import "server-only";

/** A PDF download. Payslips hold personal data: never cache them anywhere. */
export function pdfResponse(pdf: Uint8Array, fileName: string) {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
