"use client";

import { useState } from "react";
import { uploadApplicationDocument } from "@/app/dashboard/actions";

type Props = {
  applicationId: string;
  title?: string;
  buttonLabel?: string;
  compact?: boolean;
};

type ScanState = "idle" | "scanning" | "scanned" | "manual_review";

async function scanDocument(file: File): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    if (file.type === "application/pdf") {
      const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const pageCount = Math.min(pdf.numPages, 3);
      const pages: string[] = [];
      const confidences: number[] = [];
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1.8 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Your browser could not prepare this PDF page.");
        await page.render({ canvasContext: context, viewport }).promise;
        const result = await worker.recognize(canvas);
        pages.push(result.data.text);
        confidences.push(result.data.confidence);
      }
      return {
        text: pages.join("\n").slice(0, 30000),
        confidence: confidences.length ? confidences.reduce((sum, value) => sum + value, 0) / confidences.length : 0,
      };
    }
    const result = await worker.recognize(file);
    return { text: String(result.data.text ?? "").slice(0, 30000), confidence: Number(result.data.confidence ?? 0) };
  } finally {
    await worker.terminate();
  }
}

export default function DocumentUploadForm({ applicationId, title, buttonLabel = "Upload scanned document", compact = false }: Props) {
  const [documentType, setDocumentType] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [ocrText, setOcrText] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [message, setMessage] = useState("");

  async function runScan() {
    if (!file) {
      setMessage("Choose a PDF, JPG or PNG first.");
      return;
    }
    setScanState("scanning");
    setMessage("Scanning on this device. Large files may take a little longer.");
    try {
      const result = await scanDocument(file);
      setOcrText(result.text);
      setConfidence(result.confidence);
      if (result.text.trim().length < 20 || result.confidence < 35) {
        setScanState("manual_review");
        setMessage("The scan is unclear. You can still upload it, but a school officer will need to review the original.");
      } else {
        setScanState("scanned");
        setMessage(`Scan complete · ${Math.round(result.confidence)}% OCR confidence · first 3 PDF pages maximum`);
      }
    } catch (error) {
      setScanState("manual_review");
      setOcrText("");
      setConfidence(0);
      setMessage(error instanceof Error ? error.message : "Scanning could not finish. You can still upload for manual review.");
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("applicationId", applicationId);
    data.set("ocrText", ocrText);
    data.set("ocrConfidence", String(confidence));
    data.set("ocrStatus", scanState === "scanned" ? "scanned" : "manual_review");
    await uploadApplicationDocument(data);
  }

  const body = (
    <form onSubmit={submit} className="space-y-2">
      {title && <b className="block text-xs text-amber-200">{title}</b>}
      <input type="hidden" name="applicationId" value={applicationId} />
      <input required name="documentType" value={documentType} onChange={event => setDocumentType(event.target.value)} placeholder="Document type e.g. Birth Certificate" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white" />
      <input required type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={event => { setFile(event.target.files?.[0] ?? null); setScanState("idle"); setOcrText(""); setConfidence(0); setMessage(""); }} className="w-full text-xs text-white/60" />
      <button type="button" onClick={runScan} disabled={!file || scanState === "scanning"} className="w-full rounded-lg border border-emerald-300/30 px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-40">
        {scanState === "scanning" ? "Scanning document…" : scanState === "scanned" ? "Scan again" : "Scan document"}
      </button>
      {message && <p role="status" className="text-[11px] leading-5 text-white/55">{message}</p>}
      {scanState === "scanned" && <p className="rounded-lg bg-emerald-300/10 p-2 text-[11px] text-emerald-100">Text detected: {ocrText.trim().slice(0, 180)}{ocrText.length > 180 ? "…" : ""}</p>}
      <button type="submit" disabled={!file || !documentType.trim() || scanState === "scanning"} className={compact ? "w-full rounded-lg bg-emerald-300 px-3 py-2.5 text-xs font-semibold text-[#07100d] disabled:opacity-40" : "rounded-lg border border-white/15 px-3 py-2 text-xs hover:border-emerald-300 disabled:opacity-40"}>
        {buttonLabel}
      </button>
      <p className="text-[10px] leading-4 text-white/35">OCR runs in your browser. Extracted text is used for preliminary matching and is not stored. Original documents remain private in ZeroQ. OCR is not a final authenticity check.</p>
    </form>
  );

  return compact ? <div className="rounded-lg border border-amber-300/20 bg-amber-300/[0.04] p-3">{body}</div> : body;
}
