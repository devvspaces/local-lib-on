// Mobile web build: occlusion cards are made on the desktop; this keeps PdfReader's import working.
import { create } from "zustand";
export const useOcclusion = create<{ req: { png: string; w: number; h: number; page: number; bookId: number; title: string } | null }>(() => ({ req: null }));
export function OcclusionEditor() { return null; }
