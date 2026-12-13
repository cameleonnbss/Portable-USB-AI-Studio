/*
 * Tests for scripts/server/pdf-text.cjs. The fixtures are small but valid PDF
 * files: plain text, Flate-compressed text, a ToUnicode font map, and an
 * image-only scan with no text layer.
 */

"use strict";

const test = require("node:test");
const assert = require("node:assert");
const zlib = require("zlib");

const { extractPdfText } = require("../server/pdf-text.cjs");

function buildPdf({ content, extraObjects = "", compress = false }) {
  const contentBytes = Buffer.from(content, "latin1");
  const stream = compress ? zlib.deflateSync(contentBytes) : contentBytes;
  const filter = compress ? "/Filter /FlateDecode " : "";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} ${filter}>>\nstream\n${stream.toString("latin1")}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    extraObjects,
  ].filter(Boolean);

  let pdf = "%PDF-1.4\n";
  objects.forEach((body, index) => {
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  pdf += "trailer\n<< /Root 1 0 R >>\n%%EOF\n";
  return Buffer.from(pdf, "latin1");
}

test("extracts plain text from a PDF content stream", () => {
  const pdf = buildPdf({
    content: "BT /F1 12 Tf 72 720 Td (Quarterly revenue is 42,000 dollars.) Tj ET",
  });
  const result = extractPdfText(pdf);
  assert.strictEqual(result.hasText, true);
  assert.match(result.text, /Quarterly revenue is 42,000 dollars\./);
  assert.strictEqual(result.pages, 1);
});

test("extracts Flate-compressed text", () => {
  const pdf = buildPdf({
    content: "BT /F1 12 Tf 72 720 Td (The launch code is BLUE-42.) Tj ET",
    compress: true,
  });
  const result = extractPdfText(pdf);
  assert.strictEqual(result.hasText, true);
  assert.match(result.text, /BLUE-42/);
});

test("uses a ToUnicode map for a CID font", () => {
  const cmap = [
    "/CIDInit /ProcSet findresource begin",
    "begincmap",
    "1 beginbfchar",
    "<0001> <0048>",
    "endbfchar",
    "1 beginbfchar",
    "<0002> <0069>",
    "endbfchar",
    "endcmap",
  ].join("\n");
  const cmapStream = `<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`;
  const pdf = buildPdf({
    content: "BT /F1 12 Tf 72 720 Td <00010002> Tj ET",
    extraObjects: cmapStream,
  });
  const result = extractPdfText(pdf);
  assert.strictEqual(result.hasText, true);
  assert.match(result.text, /Hi/);
});

test("keeps text-matrix table cells on one line and rows apart", () => {
  const pdf = buildPdf({
    content: [
      "BT /F1 16 Tf 1 0 0 1 70 700 Tm (Supplier) Tj ET",
      "BT /F1 16 Tf 1 0 0 1 278 700 Tm (Northwind Robotics) Tj ET",
      "BT /F1 16 Tf 1 0 0 1 70 670 Tm (Delivery date) Tj ET",
      "BT /F1 16 Tf 1 0 0 1 278 670 Tm (18 April 2026) Tj ET",
    ].join("\n"),
  });
  const result = extractPdfText(pdf);
  assert.match(result.text, /Supplier Northwind Robotics\nDelivery date 18 April 2026/);
});

test("reports an image-only PDF as having no text", () => {
  const pdf = buildPdf({
    content: "q 500 0 0 700 40 40 cm /Im1 Do Q",
  });
  const result = extractPdfText(pdf);
  assert.strictEqual(result.hasText, false);
  assert.strictEqual(result.text, "");
  assert.match(result.reason, /no extractable text|scan/i);
});

test("rejects an encrypted PDF clearly", () => {
  const pdf = buildPdf({
    content: "BT /F1 12 Tf 72 720 Td (secret) Tj ET",
    extraObjects: "<< /Filter /Standard /V 2 /R 3 >>",
  });
  const withEncrypt = Buffer.from(
    pdf.toString("latin1").replace("/Root 1 0 R", "/Root 1 0 R /Encrypt 7 0 R"),
    "latin1"
  );
  assert.throws(() => extractPdfText(withEncrypt), /encrypted/i);
});

test("rejects a non-PDF buffer", () => {
  assert.throws(() => extractPdfText(Buffer.from("hello")), /not a PDF/i);
});
