/**
 * RFC 4180 CSV: comma-separated, fields in double quotes may contain commas,
 * line breaks and doubled quotes (""). Line endings: \n or \r\n.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((value) => value.trim() !== ""));
}

/**
 * The rows as objects keyed by column name. The header is the first row that
 * has the `key` column: some LinkedIn files start with a few lines of notes.
 */
export function records(text: string | undefined, key: string): Record<string, string>[] {
  if (!text) return [];
  const rows = parseCsv(text);
  const headerIndex = rows.findIndex((r) => r.some((value) => value.trim() === key));
  if (headerIndex < 0) return [];
  const header = rows[headerIndex].map((value) => value.trim());
  return rows.slice(headerIndex + 1).map((r) => {
    const record: Record<string, string> = {};
    header.forEach((name, i) => {
      record[name] = (r[i] ?? "").trim();
    });
    return record;
  });
}
