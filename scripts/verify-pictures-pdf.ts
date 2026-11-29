import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { buildPicturePdf, layoutImage } from "../lib/pictures-pdf";

function close(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) < 0.05, `${label}: ${actual} ~= ${expected}`);
}

const squareOnA4 = layoutImage({
  imageWidth: 1000,
  imageHeight: 1000,
  pageSize: "a4",
  orientation: "portrait",
  fit: "contain",
  marginMm: 0,
});
close(squareOnA4.pageWidth, 595.28, "a4 width");
close(squareOnA4.pageHeight, 841.89, "a4 height");
close(squareOnA4.drawWidth, 595.28, "square draw width");
close(squareOnA4.drawHeight, 595.28, "square draw height");
close(squareOnA4.x, 0, "square x");
close(squareOnA4.y, (841.89 - 595.28) / 2, "square y");

const wideLetter = layoutImage({
  imageWidth: 2000,
  imageHeight: 1000,
  pageSize: "letter",
  orientation: "auto",
  fit: "contain",
  marginMm: 0,
});
close(wideLetter.pageWidth, 792, "letter landscape width");
close(wideLetter.pageHeight, 612, "letter landscape height");
close(wideLetter.drawWidth, 792, "wide draw width");
close(wideLetter.drawHeight, 396, "wide draw height");
close(wideLetter.y, (612 - 396) / 2, "wide y");

const covered = layoutImage({
  imageWidth: 2000,
  imageHeight: 1000,
  pageSize: "a4",
  orientation: "portrait",
  fit: "cover",
  marginMm: 0,
});
close(covered.drawHeight, 841.89, "cover height");
close(covered.drawWidth, 1683.78, "cover width");
assert.ok(covered.x < 0, "cover crops the sides");

const marginPt = (10 * 72) / 25.4;
const withMargin = layoutImage({
  imageWidth: 1000,
  imageHeight: 1000,
  pageSize: "a4",
  orientation: "portrait",
  fit: "contain",
  marginMm: 10,
});
close(withMargin.x, marginPt, "margin x");
close(withMargin.drawWidth, 595.28 - marginPt * 2, "margin draw width");

const fitted = layoutImage({
  imageWidth: 4000,
  imageHeight: 3000,
  pageSize: "fit",
  orientation: "portrait",
  fit: "cover",
  marginMm: 0,
});
close(fitted.pageWidth, 841.89, "fit long edge");
close(fitted.pageHeight, 841.89 * 0.75, "fit short edge");
close(fitted.drawWidth, fitted.pageWidth, "fit fills width");
close(fitted.drawHeight, fitted.pageHeight, "fit fills height");

function standaloneBytes(source: Buffer) {
  return Uint8Array.from(source);
}

const jpeg = Buffer.from(
  "ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda000c03010002110311003f00fdfca28a2803ffd9",
  "hex",
);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function main() {
  const pdfBytes = await buildPicturePdf(
    [
      { bytes: standaloneBytes(jpeg), format: "jpg" },
      { bytes: standaloneBytes(png), format: "png" },
    ],
    {
      pageSize: "a4",
      orientation: "portrait",
      fit: "contain",
      marginMm: 12,
      background: "white",
      title: "Test pictures",
    },
  );

  assert.equal(Buffer.from(pdfBytes).subarray(0, 5).toString("ascii"), "%PDF-");
  const loaded = await PDFDocument.load(pdfBytes);
  assert.equal(loaded.getPageCount(), 2);
  assert.equal(loaded.getTitle(), "Test pictures");
  const pageSize = loaded.getPage(0).getSize();
  close(pageSize.width, 595.28, "pdf page width");
  close(pageSize.height, 841.89, "pdf page height");

  console.log("pictures-pdf ok");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
