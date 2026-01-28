/**
 * Document Indexer
 * Handles PDF loading, text extraction, and document processing
 */

import * as pdfjsLib from 'pdfjs-dist';
import type { Document, DocumentMetadata } from '../types';
import { v4 as uuidv4 } from 'uuid';

// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

/**
 * Computes SHA-256 hash of file data for deduplication
 */
async function computeFileHash(data: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Extracts metadata from PDF document
 */
async function extractMetadata(
  pdfDoc: pdfjsLib.PDFDocumentProxy
): Promise<DocumentMetadata> {
  const metadata = await pdfDoc.getMetadata();
  const info = metadata.info as Record<string, unknown>;

  return {
    title: typeof info?.Title === 'string' ? info.Title : undefined,
    author: typeof info?.Author === 'string' ? info.Author : undefined,
    subject: typeof info?.Subject === 'string' ? info.Subject : undefined,
    keywords: typeof info?.Keywords === 'string'
      ? info.Keywords.split(',').map((k: string) => k.trim())
      : undefined,
    created: info?.CreationDate ? parseDate(String(info.CreationDate)) : undefined,
    modified: info?.ModDate ? parseDate(String(info.ModDate)) : undefined,
  };
}

/**
 * Parses PDF date format (D:YYYYMMDDHHmmss)
 */
function parseDate(dateStr: string): Date | undefined {
  if (!dateStr) return undefined;

  // Remove 'D:' prefix if present
  const cleaned = dateStr.replace(/^D:/, '');

  // Extract date components
  const match = cleaned.match(/^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (!match) return undefined;

  const [, year, month = '01', day = '01', hour = '00', minute = '00', second = '00'] = match;

  return new Date(
    parseInt(year, 10),
    parseInt(month, 10) - 1,
    parseInt(day, 10),
    parseInt(hour, 10),
    parseInt(minute, 10),
    parseInt(second, 10)
  );
}

/** Text item from PDF content */
interface PDFTextItem {
  str: string;
  dir: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
}

/**
 * Extracts text content from a single PDF page
 */
async function extractPageText(page: pdfjsLib.PDFPageProxy): Promise<string> {
  const textContent = await page.getTextContent();
  const textItems = textContent.items
    .filter((item): item is PDFTextItem => 'str' in item)
    .map((item) => item.str);

  return textItems.join(' ');
}

/**
 * Progress callback type for document loading
 */
export type LoadProgress = {
  stage: 'loading' | 'extracting' | 'indexing';
  current: number;
  total: number;
};

export type ProgressCallback = (progress: LoadProgress) => void;

/**
 * Loads and indexes a PDF document
 */
export async function loadDocument(
  file: File,
  onProgress?: ProgressCallback
): Promise<Document> {
  // Read file data
  const arrayBuffer = await file.arrayBuffer();

  onProgress?.({ stage: 'loading', current: 0, total: 1 });

  // Compute file hash for deduplication
  const fileHash = await computeFileHash(arrayBuffer);

  // Load PDF document
  const pdfDoc = await pdfjsLib.getDocument({
    data: arrayBuffer,
    useSystemFonts: true,
  }).promise;

  const pageCount = pdfDoc.numPages;

  onProgress?.({ stage: 'loading', current: 1, total: 1 });

  // Extract metadata
  const metadata = await extractMetadata(pdfDoc);

  // Extract text from all pages
  const textContent: string[] = [];

  for (let i = 1; i <= pageCount; i++) {
    onProgress?.({ stage: 'extracting', current: i, total: pageCount });

    const page = await pdfDoc.getPage(i);
    const pageText = await extractPageText(page);
    textContent.push(pageText);
  }

  onProgress?.({ stage: 'indexing', current: 1, total: 1 });

  // Determine document title
  const title = metadata.title || file.name.replace(/\.pdf$/i, '');

  const document: Document = {
    id: uuidv4(),
    title,
    fileHash,
    pageCount,
    textContent,
    metadata,
    createdAt: new Date(),
    lastAccessedAt: new Date(),
    fileData: arrayBuffer,
  };

  return document;
}

/**
 * Searches for text within a document
 */
export function searchDocument(
  document: Document,
  query: string,
  options: { caseSensitive?: boolean; maxResults?: number } = {}
): Array<{ pageNumber: number; context: string; matchIndex: number }> {
  const { caseSensitive = false, maxResults = 10 } = options;
  const results: Array<{ pageNumber: number; context: string; matchIndex: number }> = [];

  const searchQuery = caseSensitive ? query : query.toLowerCase();

  for (let i = 0; i < document.textContent.length; i++) {
    const pageText = caseSensitive
      ? document.textContent[i]
      : document.textContent[i].toLowerCase();
    const originalText = document.textContent[i];

    let searchIndex = 0;
    let matchIndex = pageText.indexOf(searchQuery, searchIndex);

    while (matchIndex !== -1 && results.length < maxResults) {
      // Extract context around the match
      const contextStart = Math.max(0, matchIndex - 100);
      const contextEnd = Math.min(originalText.length, matchIndex + query.length + 100);
      const context = originalText.slice(contextStart, contextEnd);

      results.push({
        pageNumber: i + 1,
        context,
        matchIndex,
      });

      searchIndex = matchIndex + 1;
      matchIndex = pageText.indexOf(searchQuery, searchIndex);
    }

    if (results.length >= maxResults) break;
  }

  return results;
}

/**
 * Gets text for a specific page
 */
export function getPageText(document: Document, pageNumber: number): string | null {
  if (pageNumber < 1 || pageNumber > document.pageCount) {
    return null;
  }
  return document.textContent[pageNumber - 1];
}

/**
 * Gets surrounding context for a specific position in the document
 */
export function getContextAtPosition(
  document: Document,
  pageNumber: number,
  characterOffset: number,
  contextSize: number = 500
): string {
  const pageText = getPageText(document, pageNumber);
  if (!pageText) return '';

  const start = Math.max(0, characterOffset - contextSize);
  const end = Math.min(pageText.length, characterOffset + contextSize);

  return pageText.slice(start, end);
}
