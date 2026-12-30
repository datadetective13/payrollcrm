import "server-only";
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { alignRight, cellText, type ColumnKind, type ReportTable } from "./report-format";
import type { Report } from "./reports";

// Same look as the payslips: Helvetica, boxed tables, grey header row, pale yellow totals.
const C = { ink: "#0f172a", muted: "#64748b", line: "#cbd5e1", head: "#e2e8f0", total: "#fffbeb", brand: "#047857" };
const s = StyleSheet.create({
  page: { paddingTop: 30, paddingBottom: 40, paddingHorizontal: 28, fontFamily: "Helvetica", color: C.ink },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 2, borderColor: C.brand, paddingBottom: 4, marginBottom: 6 },
  app: { fontSize: 8, color: C.muted },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  company: { fontSize: 10, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  line: { fontSize: 8.5, marginBottom: 1 },
  note: { fontSize: 7.5, color: C.muted, marginTop: 2 },
  tableTitle: { fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: 10, marginBottom: 3 },
  table: { borderWidth: 1, borderColor: C.line, marginTop: 8 },
  th: { flexDirection: "row", backgroundColor: C.head, fontFamily: "Helvetica-Bold" },
  tr: { flexDirection: "row", borderTopWidth: 1, borderColor: C.line },
  total: { backgroundColor: C.total, fontFamily: "Helvetica-Bold" },
  cell: { paddingVertical: 2.5, paddingHorizontal: 2.5 },
  footer: { position: "absolute", bottom: 18, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: C.muted, borderTopWidth: 1, borderColor: C.line, paddingTop: 3 },
});

/** Names get the room; numbers share the rest. */
const flex = (c: { kind: ColumnKind; width?: number }, i: number, wide: boolean) =>
  c.width ?? (i === 0 ? 1.6 : c.kind === "count" ? (wide ? 0.45 : 0.6) : c.kind === "hours" ? 0.8 : c.kind === "text" ? 0.9 : 1.05);
/** Tables this short move to the next page whole rather than leave their heading behind. */
const KEEP_TOGETHER = 20;
/** Past this many columns a landscape page can't fit "$1,234,567.89" in bold: print plain numbers. */
const WIDE = 12;

function Table({ t, lang, size }: { t: ReportTable; lang: string; size: number }) {
  const plain = t.columns.length > WIDE;
  const text = (j: number, v: string | null) => cellText(t.columns[j]!.kind, v, lang, plain);
  const col = (i: number) => [s.cell, { flex: flex(t.columns[i]!, i, t.columns.length > WIDE), textAlign: alignRight(t.columns[i]!.kind) ? ("right" as const) : ("left" as const) }];
  return (
    <View wrap={t.rows.length > KEEP_TOGETHER}>
      {t.title && <Text style={s.tableTitle} minPresenceAhead={40}>{t.title}</Text>}
      <View style={[s.table, { fontSize: size }, t.title ? { marginTop: 0 } : {}]}>
        {/* The header repeats on every page the table runs onto. */}
        <View style={s.th} fixed>{t.columns.map((c, i) => <Text key={i} style={col(i)}>{c.label}</Text>)}</View>
        {t.rows.map((r, i) => (
          <View key={i} style={s.tr} wrap={false}>{r.map((v, j) => <Text key={j} style={col(j)}>{text(j, v)}</Text>)}</View>
        ))}
        {t.total && (
          <View style={[s.tr, s.total]} wrap={false}>{t.total.map((v, j) => <Text key={j} style={col(j)}>{j === 0 ? v ?? "" : text(j, v)}</Text>)}</View>
        )}
      </View>
    </View>
  );
}

export async function renderReportPdf(r: Report, lang: string, labels: { app: string; generated: string; page: string; amountsCad: string }) {
  const widest = Math.max(...r.tables.map((t) => t.columns.length), 0);
  const landscape = widest > 8;
  const size = widest > 14 ? 6.5 : widest > 8 ? 7.5 : 8.5;
  const doc = (
    <Document title={`${r.title} · ${r.company}`} author={r.company} creator={labels.app}>
      <Page size="LETTER" orientation={landscape ? "landscape" : "portrait"} style={s.page}>
        <View style={s.top}><Text style={s.app}>{labels.app}</Text><Text style={s.title}>{r.title}</Text></View>
        <Text style={s.company}>{r.company}</Text>
        {r.lines.map((l, i) => <Text key={i} style={s.line}>{l}</Text>)}
        {r.notes.map((n, i) => <Text key={i} style={s.note}>{n}</Text>)}
        {widest > WIDE && <Text style={s.note}>{labels.amountsCad}</Text>}
        {r.error ? <Text style={[s.line, { marginTop: 10 }]}>{r.error}</Text> : r.tables.map((t, i) => <Table key={i} t={t} lang={lang} size={size} />)}
        <View style={s.footer} fixed>
          <Text>{r.company} · {labels.generated}</Text>
          <Text render={({ pageNumber, totalPages }) => labels.page.replace("{n}", String(pageNumber)).replace("{total}", String(totalPages))} />
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
