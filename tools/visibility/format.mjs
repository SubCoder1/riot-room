// Writes the baked data readably: one mesh signature to a line, index lists
// wrapped in rows, anything short kept on its line. Run on its own it reformats
// the data file in place: node tools/visibility/format.mjs
/* global process, console */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const WIDTH = 100;
const NUMBERS_PER_ROW = 20;

const inline = (value) => {
  if (Array.isArray(value)) return `[${value.map(inline).join(", ")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${inline(v)}`);
    return entries.length ? `{ ${entries.join(", ")} }` : "{}";
  }
  return JSON.stringify(value);
};

const write = (value, indent, lead) => {
  if (!value || typeof value !== "object") return JSON.stringify(value);
  const short = inline(value);
  if (indent.length + lead + short.length <= WIDTH) return short;
  const deeper = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v === "number")) {
      const rows = [];
      for (let i = 0; i < value.length; i += NUMBERS_PER_ROW) rows.push(deeper + value.slice(i, i + NUMBERS_PER_ROW).join(", "));
      return `[\n${rows.join(",\n")}\n${indent}]`;
    }
    return `[\n${value.map((v) => deeper + write(v, deeper, 0)).join(",\n")}\n${indent}]`;
  }
  const entries = Object.entries(value).map(([k, v]) => {
    const key = `${JSON.stringify(k)}: `;
    return deeper + key + write(v, deeper, key.length);
  });
  return `{\n${entries.join(",\n")}\n${indent}}`;
};

export const formatData = (data) => `${write(data, "", 0)}\n`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = path.resolve("public/visibility/rooms.json");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const text = formatData(data);
  if (JSON.stringify(JSON.parse(text)) !== JSON.stringify(data)) throw new Error("formatting changed the data");
  fs.writeFileSync(file, text);
  console.log(`reformatted ${file}: ${text.split("\n").length - 1} lines, same data`);
}
