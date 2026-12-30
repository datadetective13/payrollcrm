import "server-only";
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { PayslipModel, Table } from "./payslip";

// Same layout as the on-screen payslip: banner, address blocks, boxed tables. Built-in Helvetica
// covers English and French text.
const C = { ink: "#0f172a", muted: "#64748b", line: "#cbd5e1", head: "#e2e8f0", total: "#fffbeb", brand: "#047857" };
const s = StyleSheet.create({
  page: { padding: 36, fontSize: 8.5, fontFamily: "Helvetica", color: C.ink },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 8 },
  app: { fontSize: 9, color: C.muted },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  banner: { backgroundColor: C.brand, color: "white", fontFamily: "Helvetica-Bold", padding: 6, fontSize: 9.5 },
  parties: { flexDirection: "row", borderWidth: 1, borderColor: C.line, borderTopWidth: 0, padding: 8, marginBottom: 10 },
  col: { flex: 1, paddingRight: 8 },
  bold: { fontFamily: "Helvetica-Bold" },
  detail: { flexDirection: "row", marginTop: 1.5 },
  detailKey: { width: 88, color: C.muted },
  table: { borderWidth: 1, borderColor: C.line, marginBottom: 8 },
  tr: { flexDirection: "row", borderTopWidth: 1, borderColor: C.line },
  th: { flexDirection: "row", backgroundColor: C.head },
  cell: { paddingVertical: 3, paddingHorizontal: 5 },
  strong: { backgroundColor: C.total, fontFamily: "Helvetica-Bold" },
  boxTitle: { backgroundColor: C.head, fontFamily: "Helvetica-Bold", paddingVertical: 3, paddingHorizontal: 5 },
  grid: { flexDirection: "row" },
  gridCell: { flex: 1, padding: 5, borderLeftWidth: 1, borderColor: C.line },
  note: { color: C.muted, fontSize: 7.5, marginBottom: 4 },
  words: { borderWidth: 1, borderStyle: "dashed", borderColor: C.line, padding: 6, marginBottom: 8 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, borderTopWidth: 1, borderColor: C.line, paddingTop: 4, color: C.muted, fontSize: 7 },
});

/** First column takes the space; numbers get fixed widths. */
function widths(t: Table) {
  return t.head.map((_, i) => (i === 0 ? { flex: 1 } : { width: t.head.length > 4 ? 66 : 92 }));
}

function BoxTable({ table }: { table: Table }) {
  const w = widths(table);
  const align = (i: number) => ({ textAlign: table.align[i] === "right" ? ("right" as const) : ("left" as const) });
  return (
    <View wrap={false}>
      {table.title !== table.head[0] && <Text style={[s.bold, { marginBottom: 2 }]}>{table.title}</Text>}
      <View style={s.table}>
      <View style={s.th}>{table.head.map((h, i) => <Text key={i} style={[s.cell, s.bold, w[i]!, align(i)]}>{h}</Text>)}</View>
      {table.rows.map((r, i) => (
        <View key={i} style={r.strong ? [s.tr, s.strong] : s.tr}>
          {r.cells.map((c, j) => <Text key={j} style={[s.cell, w[j]!, align(j)]}>{c}</Text>)}
        </View>
      ))}
      </View>
    </View>
  );
}

function Payslip({ p, app, vacationTitle, inWords }: { p: PayslipModel; app: string; vacationTitle: string; inWords: string }) {
  return (
    <Page size="LETTER" style={s.page}>
      <View style={s.top}><Text style={s.app}>{app}</Text><Text style={s.title}>{p.title}</Text></View>
      <Text style={s.banner}>{p.banner}</Text>
      <View style={s.parties}>
        <View style={s.col}>{p.employer.map((l, i) => <Text key={i} style={i === 0 ? s.bold : {}}>{l}</Text>)}</View>
        <View style={s.col}>
          {p.employee.map((l, i) => <Text key={i} style={i === 0 ? s.bold : {}}>{l}</Text>)}
          <View style={{ marginTop: 6 }}>
            {p.details.map(([k, v]) => <View key={k} style={s.detail}><Text style={s.detailKey}>{k}</Text><Text>{v}</Text></View>)}
          </View>
        </View>
      </View>
      {p.taxData && <BoxTable table={p.taxData} />}
      <BoxTable table={p.earnings} />
      {p.deductions ? <BoxTable table={p.deductions} /> : <Text style={[s.words]}>{p.notes[0]}</Text>}
      <View style={[s.table, s.grid, s.strong]}>
        <Text style={[s.cell, { flex: 1 }]}>{p.net.cells[0]}</Text>
        <Text style={[s.cell, { width: 92, textAlign: "right" }]}>{p.net.cells[1]}</Text>
        <Text style={[s.cell, { width: 92, textAlign: "right" }]}>{p.net.cells[2]}</Text>
      </View>
      {p.vacation && (
        <View style={s.table} wrap={false}>
          <Text style={s.boxTitle}>{vacationTitle}</Text>
          <View style={[s.grid, { borderTopWidth: 1, borderColor: C.line }]}>
            {p.vacation.map(([k, v], i) => (
              <View key={k} style={i === 0 ? [s.gridCell, { borderLeftWidth: 0 }] : s.gridCell}><Text style={{ color: C.muted, fontSize: 7 }}>{k}</Text><Text>{v}</Text></View>
            ))}
          </View>
        </View>
      )}
      <BoxTable table={p.summary} />
      <BoxTable table={p.distribution} />
      {p.amountInWords && <Text style={s.words}>{inWords}: {p.amountInWords}</Text>}
      {!p.contractor && <Text style={s.note}>{p.notes[0]}</Text>}
      <Text style={s.footer} fixed>{p.footer}</Text>
    </Page>
  );
}

/** One PDF with a page per payslip. */
export function renderPayslipsPdf(slips: PayslipModel[], labels: { app: string; vacationTitle: string; inWords: string; title: string }) {
  return renderToBuffer(
    <Document title={labels.title} author={labels.app} creator={labels.app} producer={labels.app}>
      {slips.map((p, i) => <Payslip key={i} p={p} app={labels.app} vacationTitle={labels.vacationTitle} inWords={labels.inWords} />)}
    </Document>,
  );
}
