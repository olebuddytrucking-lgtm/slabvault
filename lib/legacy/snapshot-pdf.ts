// Legacy snapshot PDF (plan section 16). US Letter landscape, dark ink on white with a
// gold rule, built with the same pdf-lib helpers as the insurance report.
// No "server-only" import so tests can render it; only the API route calls it.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { BASIS_LEGEND, fitText, formatMoney, pdfSafe } from "@/lib/insurance-format";
import { SNAPSHOT_FOOTER, SNAPSHOT_PRIVATE_LABEL, type SnapshotData, type SnapshotRow } from "@/lib/legacy/snapshot";

export const SNAPSHOT_OPERATOR_LINE = "SlabVault is operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company.";

const PAGE_W = 792;
const PAGE_H = 612;
const M = 40;
const INK = rgb(0.06, 0.09, 0.16);
const MUTED = rgb(0.4, 0.45, 0.52);
const RULE = rgb(0.85, 0.87, 0.9);
const GOLD = rgb(0.85, 0.62, 0.15);
const FS = 8;
const LINE = 10;
const BOTTOM = M + 34;

const COLS: { key: keyof SnapshotRow | "n"; label: string; width: number; align: "left" | "right"; wrap?: boolean }[] = [
  { key: "cert", label: "Cert #", width: 66, align: "left" },
  { key: "grade", label: "Grade", width: 46, align: "left" },
  { key: "title", label: "Card", width: 150, align: "left", wrap: true },
  { key: "location", label: "Where it is", width: 140, align: "left", wrap: true },
  { key: "value", label: "Est. value", width: 62, align: "right" },
  { key: "basis", label: "Basis", width: 28, align: "left" },
  { key: "heir", label: "Who gets it", width: 66, align: "left" },
  { key: "decision", label: "Keep/Sell", width: 60, align: "left" },
  { key: "note", label: "Note", width: 94, align: "left", wrap: true },
];

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(" ").filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  // A single word wider than the column: shorten it.
  return lines.map((l) => fitText(l, maxWidth, (t) => font.widthOfTextAtSize(t, size)));
}

export async function renderLegacySnapshot(data: SnapshotData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(data.title);
  doc.setAuthor(pdfSafe(data.ownerName));
  doc.setCreator("SlabVault");
  doc.setProducer("SlabVault");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages: PDFPage[] = [];
  const W = PAGE_W - 2 * M;

  const text = (page: PDFPage, s: string, x: number, y: number, size: number, f: PDFFont = font, color = INK) =>
    page.drawText(pdfSafe(s), { x, y, size, font: f, color });
  const newPage = () => {
    const p = doc.addPage([PAGE_W, PAGE_H]);
    pages.push(p);
    return p;
  };

  let page = newPage();
  let y = PAGE_H - M - 6;
  const ensure = (h: number) => {
    if (y - h < BOTTOM) {
      page = newPage();
      y = PAGE_H - M - 6;
      return true;
    }
    return false;
  };
  const para = (raw: string, size = 9.5, f = font, color = INK, indent = 0) => {
    for (const p of raw.split(/\r?\n/)) {
      const lines = wrap(pdfSafe(p), f, size, W - indent);
      if (!lines.length) y -= size * 0.6;
      for (const l of lines) {
        ensure(size + 3);
        text(page, l, M + indent, y, size, f, color);
        y -= size + 3;
      }
    }
  };

  // ── Page 1 ──
  text(page, "SlabVault", M, y, 11, bold, GOLD);
  y -= 22;
  text(page, data.title, M, y, 18, bold);
  y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: PAGE_W - M, y }, thickness: 1.5, color: GOLD });
  y -= 18;
  text(page, `Owner: ${data.ownerName}`, M, y, 10.5);
  text(page, `Date: ${data.dateLabel}`, M + 260, y, 10.5);
  text(page, `Slabs: ${data.count}`, M + 460, y, 10.5);
  text(page, `Total estimated value: ${formatMoney(data.totalValue)}`, M + 540, y, 10.5, bold);
  y -= 18;
  if (data.includePrivate) {
    text(page, "This copy includes slabs marked private. Keep it somewhere safe and don't share it.", M, y, 9, font, MUTED);
    y -= 18;
  }

  text(page, "If you're my family, start here", M, y, 12, bold);
  y -= 15;
  para(data.instructions?.trim() || "(No instructions written yet.)");
  y -= 8;
  ensure(40);
  text(page, "Estate attorney or executor", M, y, 12, bold);
  y -= 15;
  para(data.attorney ? [data.attorney.name, data.attorney.contact].filter(Boolean).join(" - ") : "(None added yet.)");
  y -= 8;
  ensure(40);
  text(page, "Who gets what", M, y, 12, bold);
  y -= 15;
  for (const h of data.heirs) {
    ensure(14);
    const label = `${h.name}${h.relationship ? ` (${h.relationship})` : ""}`;
    text(page, fitText(pdfSafe(label), 300, (t) => font.widthOfTextAtSize(t, 9.5)), M + 8, y, 9.5);
    text(page, `${h.count} slab${h.count === 1 ? "" : "s"}`, M + 330, y, 9.5, font, MUTED);
    const v = formatMoney(h.total);
    text(page, v, M + 480 - bold.widthOfTextAtSize(v, 9.5), y, 9.5, bold);
    y -= 13;
  }
  if (!data.heirs.length) para("(No one added yet.)");
  y -= 14;

  // ── Table ──
  const header = () => {
    page.drawRectangle({ x: M, y: y - 5, width: W, height: 18, color: rgb(0.97, 0.95, 0.9) });
    let x = M;
    for (const c of COLS) {
      const w = bold.widthOfTextAtSize(c.label, 8.5);
      text(page, c.label, c.align === "right" ? x + c.width - w - 4 : x + 4, y, 8.5, bold, MUTED);
      x += c.width;
    }
    y -= 18;
  };
  if (ensure(60)) {
    /* fresh page */
  }
  header();
  data.rows.forEach((r, i) => {
    const cells: Record<string, string[]> = {};
    for (const c of COLS) {
      let raw = c.key === "value" ? formatMoney(r.value) : String(r[c.key as keyof SnapshotRow] ?? "");
      if (c.key === "note" && r.isPrivate) raw = `${SNAPSHOT_PRIVATE_LABEL}.${raw ? ` ${raw}` : ""}`;
      const s = pdfSafe(raw);
      cells[c.key] = c.wrap ? wrap(s, font, FS, c.width - 8).slice(0, 4) : [fitText(s, c.width - 8, (t) => font.widthOfTextAtSize(t, FS))];
      if (c.wrap && wrap(s, font, FS, c.width - 8).length > 4) {
        const last = cells[c.key]!;
        last[3] = fitText(`${last[3]} ...`, c.width - 8, (t) => font.widthOfTextAtSize(t, FS));
      }
    }
    const lines = Math.max(1, ...Object.values(cells).map((l) => l.length));
    const h = lines * LINE + 4;
    if (y - h < BOTTOM) {
      page = newPage();
      y = PAGE_H - M - 6;
      header();
    }
    if (i % 2 === 1) page.drawRectangle({ x: M, y: y - h + LINE - 1, width: W, height: h, color: rgb(0.985, 0.985, 0.985) });
    let x = M;
    for (const c of COLS) {
      (cells[c.key] ?? []).forEach((l, k) => {
        const w = font.widthOfTextAtSize(l, FS);
        const f = c.key === "note" && r.isPrivate && k === 0 ? bold : font;
        text(page, l, c.align === "right" ? x + c.width - w - 4 : x + 4, y - k * LINE, FS, f);
      });
      x += c.width;
    }
    y -= h;
  });
  if (!data.rows.length) {
    text(page, "No slabs in this snapshot.", M + 4, y, 9, font, MUTED);
    y -= 14;
  }
  y -= 8;
  ensure(30);
  text(page, BASIS_LEGEND, M, y, 8, font, MUTED);

  // ── Footer on every page ──
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M + 22 }, end: { x: PAGE_W - M, y: M + 22 }, thickness: 0.75, color: GOLD });
    text(p, SNAPSHOT_FOOTER, M, M + 10, 8, bold, INK);
    text(p, SNAPSHOT_OPERATOR_LINE, M, M, 7, font, MUTED);
    const label = `Page ${i + 1} of ${pages.length}`;
    text(p, label, PAGE_W - M - font.widthOfTextAtSize(label, 8), M + 10, 8, font, MUTED);
  });

  return doc.save();
}
