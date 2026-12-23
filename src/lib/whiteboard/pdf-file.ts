/**
 * A PDF made of pictures, one to a page: enough for a board or its frames
 * as slides, without a PDF library. Each page is as wide or as tall as an
 * A4 sheet (whichever side of the picture is longer) and the shape of its
 * picture, which fills it.
 */

export interface PdfPage {
  /** The picture, as a JPEG file's bytes (a PDF holds one as it is). */
  jpeg: Uint8Array;
  /** Its size, px. */
  width: number;
  height: number;
}

/** A4's long side, in points. */
const LONG_SIDE_PT = 842;

const round = (n: number) => Math.round(n * 100) / 100;

/** A string in a PDF, any language: UTF-16 in hex, so nothing in it is syntax. */
function pdfText(s: string): string {
  let hex = "FEFF";
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, "0");
  return `<${hex.toUpperCase()}>`;
}

export function pdfOfImages(pages: readonly PdfPage[], title = ""): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const put = (part: string | Uint8Array) => {
    // ASCII only (pdfText): one byte a character.
    const bytes =
      typeof part === "string" ? Uint8Array.from(part, (c) => c.charCodeAt(0) & 0xff) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, ...body: (string | Uint8Array)[]) => {
    offsets[id] = length;
    put(`${id} 0 obj\n`);
    body.forEach(put);
    put("\nendobj\n");
  };
  // 1 the catalog, 2 the pages, 3 the title; then three to a page.
  const pageId = (i: number) => 4 + i * 3;

  put("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(
    2,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`
  );
  object(3, `<< /Title ${pdfText(title)} >>`);
  pages.forEach(({ jpeg, width, height }, i) => {
    const id = pageId(i);
    const scale = LONG_SIDE_PT / Math.max(width, height, 1);
    const w = round(width * scale);
    const h = round(height * scale);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im Do Q`;
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${id + 1} 0 R /Resources << /XObject << /Im ${id + 2} 0 R >> >> >>`
    );
    object(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      jpeg,
      "\nendstream"
    );
  });
  const xref = length;
  const count = 4 + pages.length * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) put(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const file = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
}
