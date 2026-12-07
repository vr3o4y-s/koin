// Browser-only OCR with Tesseract.js. Loaded on demand so it doesn't slow down the page.
// Tesseract downloads its engine and English language data (a few MB) the first time.

export async function readReceiptText(image: File, onProgress?: (pct: number) => void): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", undefined, {
    logger: (m) => {
      if (m.status === "recognizing text") onProgress?.(Math.round(m.progress * 100));
    },
  });
  try {
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
