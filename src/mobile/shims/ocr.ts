// Mobile web build: OCR is a desktop feature. Same exports as src/lib/ocr.ts, doing nothing.
import { create } from "zustand";
export type OcrWord = [number, number, number, number, string];
export interface OcrPage { page: number; words: OcrWord[]; text: string }
export const ocrApi = { save: async (_b: number, _p: OcrPage) => {}, pages: async (_b: number): Promise<OcrPage[]> => [] };
export const useOcrJob = create<{ bookId: number | null; done: number; total: number; running: boolean }>(() => ({ bookId: null, done: 0, total: 0, running: false }));
export const cancelOcr = () => {};
export const scannedRatio = async (..._a: unknown[]) => 0;
export const ocrBook = async (..._a: unknown[]) => {};
