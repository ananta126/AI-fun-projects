import { PDFDocument, rgb } from "pdf-lib";

/** PDF points. 1pt = 1/72 inch. */
const MM_TO_PT = 72 / 25.4;

export const PAPER = {
  a4: { width: 595.28, height: 841.89, label: "A4" },
  letter: { width: 612, height: 792, label: "US Letter" },
  legal: { width: 612, height: 1008, label: "US Legal" },
} as const;

/** Long edge used when each page is sized to its picture. Matches A4's long edge. */
export const FIT_LONG_EDGE_PT = PAPER.a4.height;

export type PaperId = keyof typeof PAPER;
export type PageSizeId = PaperId | "fit";
export type Orientation = "auto" | "portrait" | "landscape";
export type FitMode = "contain" | "cover";
export type PageBackground = "white" | "black";

export type ImagePlacement = {
  pageWidth: number;
  pageHeight: number;
  x: number;
  y: number;
  drawWidth: number;
  drawHeight: number;
};

export type PicturePdfOptions = {
  pageSize: PageSizeId;
  orientation: Orientation;
  fit: FitMode;
  marginMm: number;
  background: PageBackground;
  title?: string;
};

export type PicturePdfPage = {
  bytes: Uint8Array;
  format: "jpg" | "png";
};

function paperPoints(
  pageSize: PageSizeId,
  imageWidth: number,
  imageHeight: number,
  orientation: Orientation,
  marginPt: number,
): { width: number; height: number } {
  if (pageSize === "fit") {
    const longEdge = Math.max(imageWidth, imageHeight);
    const scale = FIT_LONG_EDGE_PT / longEdge;
    return {
      width: imageWidth * scale + marginPt * 2,
      height: imageHeight * scale + marginPt * 2,
    };
  }

  let width: number = PAPER[pageSize].width;
  let height: number = PAPER[pageSize].height;
  const landscape =
    orientation === "landscape" || (orientation === "auto" && imageWidth > imageHeight);
  if (landscape !== width > height) {
    [width, height] = [height, width];
  }
  return { width, height };
}

export function layoutImage(options: {
  imageWidth: number;
  imageHeight: number;
  pageSize: PageSizeId;
  orientation: Orientation;
  fit: FitMode;
  marginMm: number;
}): ImagePlacement {
  const imageWidth = Math.max(1, options.imageWidth);
  const imageHeight = Math.max(1, options.imageHeight);
  const requestedMargin = Math.max(0, options.marginMm) * MM_TO_PT;
  const paper = paperPoints(
    options.pageSize,
    imageWidth,
    imageHeight,
    options.orientation,
    requestedMargin,
  );
  const marginPt = Math.min(requestedMargin, Math.max(0, Math.min(paper.width, paper.height) / 2 - 1));
  const boxWidth = paper.width - marginPt * 2;
  const boxHeight = paper.height - marginPt * 2;
  const scale =
    options.pageSize === "fit" || options.fit === "contain"
      ? Math.min(boxWidth / imageWidth, boxHeight / imageHeight)
      : Math.max(boxWidth / imageWidth, boxHeight / imageHeight);
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;

  return {
    pageWidth: paper.width,
    pageHeight: paper.height,
    x: marginPt + (boxWidth - drawWidth) / 2,
    y: marginPt + (boxHeight - drawHeight) / 2,
    drawWidth,
    drawHeight,
  };
}

function asPdfBytes(bytes: Uint8Array) {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) return bytes;
  return new Uint8Array(bytes);
}

export async function buildPicturePdf(
  pages: PicturePdfPage[],
  options: PicturePdfOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const color = options.background === "black" ? rgb(0, 0, 0) : rgb(1, 1, 1);

  for (const page of pages) {
    const bytes = asPdfBytes(page.bytes);
    const image = page.format === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    const placement = layoutImage({
      imageWidth: image.width,
      imageHeight: image.height,
      pageSize: options.pageSize,
      orientation: options.orientation,
      fit: options.fit,
      marginMm: options.marginMm,
    });
    const pdfPage = doc.addPage([placement.pageWidth, placement.pageHeight]);
    pdfPage.drawRectangle({
      x: 0,
      y: 0,
      width: placement.pageWidth,
      height: placement.pageHeight,
      color,
    });
    pdfPage.drawImage(image, {
      x: placement.x,
      y: placement.y,
      width: placement.drawWidth,
      height: placement.drawHeight,
    });
  }

  doc.setTitle(options.title?.trim() || "Pictures");
  doc.setCreator("Pictures to PDF");
  return doc.save();
}
