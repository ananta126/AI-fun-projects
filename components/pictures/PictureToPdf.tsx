"use client";

import { buildPicturePdf, type FitMode, type Orientation, type PageBackground, type PageSizeId } from "@/lib/pictures-pdf";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Picture = {
  id: string;
  file: File;
  name: string;
  url: string;
  width: number;
  height: number;
  size: number;
};

const MAX_EDGE = 2400;

const PAGE_SIZE_OPTIONS: { id: PageSizeId; label: string }[] = [
  { id: "a4", label: "A4" },
  { id: "letter", label: "US Letter" },
  { id: "legal", label: "US Legal" },
  { id: "fit", label: "Match each picture" },
];

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isPictureFile(file: File) {
  return file.type.startsWith("image/") && file.type !== "image/svg+xml";
}

async function fileToJpeg(file: File, quality: number, background: PageBackground) {
  const bitmap = await createImageBitmap(file);
  try {
    const edge = Math.max(bitmap.width, bitmap.height);
    const scale = edge > MAX_EDGE ? MAX_EDGE / edge : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare this picture.");
    context.fillStyle = background === "black" ? "#000000" : "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Could not encode this picture."))),
        "image/jpeg",
        quality,
      );
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.toLowerCase().endsWith(".pdf") ? filename : `${filename}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PictureToPdf() {
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeId>("a4");
  const [orientation, setOrientation] = useState<Orientation>("auto");
  const [fit, setFit] = useState<FitMode>("contain");
  const [marginMm, setMarginMm] = useState(10);
  const [background, setBackground] = useState<PageBackground>("white");
  const [quality, setQuality] = useState(0.85);
  const [filename, setFilename] = useState("pictures.pdf");
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [fileDrag, setFileDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const dragId = useRef<string | null>(null);
  const picturesRef = useRef(pictures);

  useEffect(() => {
    picturesRef.current = pictures;
  }, [pictures]);

  useEffect(() => {
    return () => {
      for (const picture of picturesRef.current) URL.revokeObjectURL(picture.url);
    };
  }, []);

  const addFiles = useCallback(async (files: File[]) => {
    const skipped: string[] = [];
    const failed: string[] = [];
    const added: Picture[] = [];

    for (const file of files) {
      if (!isPictureFile(file)) {
        skipped.push(file.name || "A file");
        continue;
      }
      const url = URL.createObjectURL(file);
      try {
        const bitmap = await createImageBitmap(file);
        const picture = {
          id: crypto.randomUUID(),
          file,
          name: file.name || "Picture",
          url,
          width: bitmap.width,
          height: bitmap.height,
          size: file.size,
        };
        bitmap.close();
        added.push(picture);
      } catch {
        URL.revokeObjectURL(url);
        failed.push(file.name || "A picture");
      }
    }

    if (added.length) {
      setPictures((current) => [...current, ...added]);
      setStatus(null);
    }

    const notes = [
      skipped.length ? `${skipped.length} file${skipped.length === 1 ? "" : "s"} skipped (use JPG, PNG, WebP, or GIF).` : "",
      failed.length ? `Couldn't read ${failed.join(", ")}.` : "",
    ].filter(Boolean);
    setError(notes.length ? notes.join(" ") : null);
  }, []);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes("Files");

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setFileDrag(true);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setFileDrag(false);
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length) void addFiles(files);
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget) return;
      setFileDrag(false);
    };

    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragleave", onDragLeave);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragleave", onDragLeave);
    };
  }, [addFiles]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!files.length) return;
      event.preventDefault();
      void addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  function removePicture(id: string) {
    setPictures((current) => {
      const picture = current.find((item) => item.id === id);
      if (picture) URL.revokeObjectURL(picture.url);
      return current.filter((item) => item.id !== id);
    });
  }

  function movePicture(id: string, direction: -1 | 1) {
    setPictures((current) => {
      const index = current.findIndex((item) => item.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = current.slice();
      const [picture] = next.splice(index, 1);
      next.splice(target, 0, picture);
      return next;
    });
  }

  function dropOn(targetId: string) {
    const sourceId = dragId.current;
    dragId.current = null;
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;
    setPictures((current) => {
      const from = current.findIndex((item) => item.id === sourceId);
      const to = current.findIndex((item) => item.id === targetId);
      if (from < 0 || to < 0) return current;
      const next = current.slice();
      const [picture] = next.splice(from, 1);
      next.splice(to, 0, picture);
      return next;
    });
  }

  function clearPictures() {
    for (const picture of pictures) URL.revokeObjectURL(picture.url);
    setPictures([]);
    setError(null);
    setStatus(null);
  }

  async function makePdf() {
    if (!pictures.length || busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const pages: { bytes: Uint8Array; format: "jpg" }[] = [];
      const failed: string[] = [];
      for (const picture of pictures) {
        try {
          pages.push({ bytes: await fileToJpeg(picture.file, quality, background), format: "jpg" });
        } catch {
          failed.push(picture.name);
        }
      }
      if (!pages.length) {
        setError("None of the pictures could be added to the PDF.");
        return;
      }
      const bytes = await buildPicturePdf(pages, {
        pageSize,
        orientation,
        fit,
        marginMm,
        background,
        title: filename.replace(/\.pdf$/i, ""),
      });
      downloadBytes(bytes, filename.trim() || "pictures.pdf");
      const pageLabel = pages.length === 1 ? "1 page" : `${pages.length} pages`;
      setStatus(
        failed.length
          ? `Downloaded ${pageLabel}. Skipped ${failed.join(", ")}.`
          : `Downloaded ${pageLabel}.`,
      );
    } catch {
      setError("The PDF could not be created. Try fewer pictures, or a different file.");
    } finally {
      setBusy(false);
    }
  }

  const fitToPicture = pageSize === "fit";

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-8 px-4 py-8 md:px-6 md:py-12">
      <header className="flex flex-col gap-4">
        <Link href="/" className="w-fit text-sm text-muted hover:text-text">
          ← QuestBank
        </Link>
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-teal">In the browser</p>
          <h1 className="mt-2 font-serif text-4xl leading-tight md:text-5xl">Pictures to PDF</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted">
            Add photos, put them in order, and download one PDF. Each picture becomes its own page.
            Files stay on this device.
          </p>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="flex flex-col gap-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-bg-card/60 px-6 py-10 text-center hover:border-teal/60">
            <span className="font-medium">Drop pictures here, or click to choose</span>
            <span className="text-sm text-muted">JPG, PNG, WebP, and GIF. You can also paste a copied image.</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif"
              multiple
              className="sr-only"
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                if (files.length) void addFiles(files);
              }}
            />
          </label>

          {pictures.length > 0 ? (
            <ol className="flex flex-col gap-2">
              {pictures.map((picture, index) => (
                <li
                  key={picture.id}
                  draggable
                  onDragStart={() => {
                    dragId.current = picture.id;
                  }}
                  onDragOver={(event) => {
                    if (dragId.current) event.preventDefault();
                    setDragOverId(picture.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    dropOn(picture.id);
                  }}
                  onDragEnd={() => setDragOverId(null)}
                  className={`flex items-center gap-3 rounded-xl border bg-bg-card/80 p-2 ${
                    dragOverId === picture.id ? "border-teal" : "border-line"
                  }`}
                >
                  {/* Blob previews are created locally and revoked when the picture is removed. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={picture.url}
                    alt=""
                    className="h-16 w-16 shrink-0 rounded-lg bg-bg object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{picture.name}</div>
                    <div className="mt-1 font-mono text-xs text-muted">
                      Page {index + 1} · {picture.width}×{picture.height} · {formatFileSize(picture.size)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-sm text-muted hover:text-text disabled:opacity-30"
                      aria-label={`Move ${picture.name} up`}
                      disabled={index === 0}
                      onClick={() => movePicture(picture.id, -1)}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-sm text-muted hover:text-text disabled:opacity-30"
                      aria-label={`Move ${picture.name} down`}
                      disabled={index === pictures.length - 1}
                      onClick={() => movePicture(picture.id, 1)}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-sm text-danger hover:brightness-110"
                      aria-label={`Remove ${picture.name}`}
                      onClick={() => removePicture(picture.id)}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No pictures yet. The first one you add becomes page 1.</p>
          )}
        </section>

        <aside className="flex max-h-[calc(100vh-3rem)] flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-bg-card/80 p-4 lg:sticky lg:top-6">
          <h2 className="text-sm font-semibold tracking-wide">PDF settings</h2>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Page size</span>
            <select
              value={pageSize}
              onChange={(event) => setPageSize(event.target.value as PageSizeId)}
              className="rounded-md border border-line bg-bg px-3 py-2"
            >
              {PAGE_SIZE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Orientation</span>
            <select
              value={orientation}
              disabled={fitToPicture}
              onChange={(event) => setOrientation(event.target.value as Orientation)}
              className="rounded-md border border-line bg-bg px-3 py-2 disabled:opacity-50"
            >
              <option value="auto">Match the picture</option>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>

          <fieldset className="flex flex-col gap-2 text-sm" disabled={fitToPicture}>
            <legend className="text-muted">Fit</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="fit"
                checked={fit === "contain"}
                onChange={() => setFit("contain")}
              />
              Whole picture, with space around it if needed
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="fit" checked={fit === "cover"} onChange={() => setFit("cover")} />
              Fill the page, cropping the edges
            </label>
          </fieldset>

          <label className="flex flex-col gap-1 text-sm">
            <span className="flex justify-between text-muted">
              <span>Margin</span>
              <span className="font-mono">{marginMm} mm</span>
            </span>
            <input
              type="range"
              min={0}
              max={25}
              value={marginMm}
              onChange={(event) => setMarginMm(Number(event.target.value))}
            />
          </label>

          <div className="flex flex-col gap-2 text-sm">
            <span className="text-muted">Page background</span>
            <div className="grid grid-cols-2 gap-2">
              {(["white", "black"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setBackground(value)}
                  className={`rounded-md border px-3 py-2 capitalize ${
                    background === value ? "border-teal text-text" : "border-line text-muted"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            <span className="flex justify-between text-muted">
              <span>Quality</span>
              <span className="font-mono">{Math.round(quality * 100)}%</span>
            </span>
            <input
              type="range"
              min={50}
              max={95}
              value={Math.round(quality * 100)}
              onChange={(event) => setQuality(Number(event.target.value) / 100)}
            />
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">File name</span>
            <input
              value={filename}
              onChange={(event) => setFilename(event.target.value)}
              className="rounded-md border border-line bg-bg px-3 py-2"
            />
          </label>

          <button
            type="button"
            onClick={() => void makePdf()}
            disabled={!pictures.length || busy}
            className="rounded-md bg-gold px-4 py-2.5 text-sm font-semibold text-bg hover:brightness-110 disabled:opacity-40"
          >
            {busy ? "Making PDF…" : pictures.length ? `Download ${pictures.length === 1 ? "1 page" : `${pictures.length} pages`}` : "Add pictures first"}
          </button>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {status ? (
            <p className="text-sm text-ok" role="status">
              {status}
            </p>
          ) : null}
          <button
            type="button"
            onClick={clearPictures}
            disabled={!pictures.length || busy}
            className="rounded-md border border-line px-4 py-2 text-sm text-muted hover:text-text disabled:opacity-40"
          >
            Clear pictures
          </button>
          <p className="text-xs leading-5 text-muted">
            Long edges are kept under {MAX_EDGE} pixels so the file stays easy to share. Drag a row to
            change the page order.
          </p>
        </aside>
      </div>

      {fileDrag ? (
        <div className="pointer-events-none fixed inset-0 z-20 grid place-items-center bg-bg/80 p-6">
          <div className="rounded-2xl border border-dashed border-teal px-8 py-6 text-lg">Drop to add pictures</div>
        </div>
      ) : null}
    </div>
  );
}
