/**
 * PDF Viewer Component
 * Renders PDF documents with text layer for selection
 */

import React, { useEffect, useRef, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Document, PDFViewerRef, HighlightEvent, StillnessConfig } from '../types';
import { createHighlightDetector } from '../core/highlight-detector';
import { SearchIndicator } from './SearchIndicator';

// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface PDFViewerProps {
  document: Document;
  stillnessConfig: StillnessConfig;
  onHighlight: (event: HighlightEvent) => void;
}

interface PageState {
  pageNumber: number;
  rendered: boolean;
}

export const PDFViewer = forwardRef<PDFViewerRef, PDFViewerProps>(
  ({ document, stillnessConfig, onHighlight }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
    const [pages, setPages] = useState<PageState[]>([]);
    const [scale, setScale] = useState(1.2);
    const [currentPage, setCurrentPage] = useState(1);
    const [isPending, setIsPending] = useState(false);
    const [indicatorPosition, setIndicatorPosition] = useState<{ x: number; y: number } | null>(null);

    // Expose ref methods
    useImperativeHandle(ref, () => ({
      scrollToPage: (pageNumber: number) => {
        const pageElement = containerRef.current?.querySelector(
          `[data-page-number="${pageNumber}"]`
        );
        pageElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      getCurrentPage: () => currentPage,
      getSelectedText: () => window.getSelection()?.toString() || null,
    }));

    // Load PDF document
    useEffect(() => {
      if (!document.fileData) return;

      const loadPdf = async () => {
        const pdf = await pdfjsLib.getDocument({
          data: document.fileData,
          useSystemFonts: true,
        }).promise;

        setPdfDoc(pdf);
        setPages(
          Array.from({ length: pdf.numPages }, (_, i) => ({
            pageNumber: i + 1,
            rendered: false,
          }))
        );
      };

      loadPdf();

      return () => {
        pdfDoc?.destroy();
      };
    }, [document.fileData]);

    // Set up highlight detection
    useEffect(() => {
      if (!containerRef.current) return;

      const handleHighlight = (event: HighlightEvent) => {
        setIsPending(false);
        setIndicatorPosition(null);
        onHighlight(event);
      };

      const handlePending = () => {
        setIsPending(true);
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const rect = selection.getRangeAt(0).getBoundingClientRect();
          setIndicatorPosition({
            x: rect.right + 10,
            y: rect.top + rect.height / 2,
          });
        }
      };

      const handleCancel = () => {
        setIsPending(false);
        setIndicatorPosition(null);
      };

      const cleanup = createHighlightDetector({
        container: containerRef.current,
        config: stillnessConfig,
        onHighlight: handleHighlight,
        onPending: handlePending,
        onCancel: handleCancel,
      });

      return cleanup;
    }, [stillnessConfig, onHighlight]);

    // Track current page on scroll
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const handleScroll = () => {
        const pageElements = container.querySelectorAll('[data-page-number]');
        const containerRect = container.getBoundingClientRect();

        for (const element of pageElements) {
          const rect = element.getBoundingClientRect();
          if (rect.top <= containerRect.top + 100 && rect.bottom > containerRect.top) {
            const pageNum = parseInt(element.getAttribute('data-page-number') || '1', 10);
            setCurrentPage(pageNum);
            break;
          }
        }
      };

      container.addEventListener('scroll', handleScroll);
      return () => container.removeEventListener('scroll', handleScroll);
    }, []);

    // Zoom controls
    const handleZoomIn = useCallback(() => {
      setScale((s) => Math.min(3, s + 0.2));
    }, []);

    const handleZoomOut = useCallback(() => {
      setScale((s) => Math.max(0.5, s - 0.2));
    }, []);

    return (
      <div className="pdf-viewer-container">
        <div className="pdf-toolbar">
          <span className="page-info">
            Page {currentPage} of {document.pageCount}
          </span>
          <div className="zoom-controls">
            <button
              onClick={handleZoomOut}
              aria-label="Zoom out"
              className="zoom-btn"
            >
              −
            </button>
            <span className="zoom-level">{Math.round(scale * 100)}%</span>
            <button
              onClick={handleZoomIn}
              aria-label="Zoom in"
              className="zoom-btn"
            >
              +
            </button>
          </div>
        </div>

        <div ref={containerRef} className="pdf-pages-container">
          {pages.map((page) => (
            <PDFPage
              key={page.pageNumber}
              pdfDoc={pdfDoc}
              pageNumber={page.pageNumber}
              scale={scale}
            />
          ))}
        </div>

        {isPending && indicatorPosition && (
          <SearchIndicator x={indicatorPosition.x} y={indicatorPosition.y} />
        )}
      </div>
    );
  }
);

PDFViewer.displayName = 'PDFViewer';

/**
 * Individual PDF page component
 */
interface PDFPageProps {
  pdfDoc: PDFDocumentProxy | null;
  pageNumber: number;
  scale: number;
}

const PDFPage: React.FC<PDFPageProps> = ({ pdfDoc, pageNumber, scale }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;

    let cancelled = false;

    const renderPage = async () => {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current!;
      const context = canvas.getContext('2d')!;

      // Set canvas dimensions
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      setDimensions({ width: viewport.width, height: viewport.height });

      // Render PDF page
      await page.render({
        canvasContext: context,
        viewport,
      }).promise;

      if (cancelled) return;

      // Render text layer for selection
      const textContent = await page.getTextContent();
      const textLayerDiv = textLayerRef.current!;

      // Clear existing text layer
      textLayerDiv.innerHTML = '';

      // Create text layer items
      for (const item of textContent.items) {
        if (!('str' in item) || !item.str) continue;

        const tx = pdfjsLib.Util.transform(
          viewport.transform,
          item.transform
        );

        const div = window.document.createElement('span');
        div.textContent = item.str;
        div.style.position = 'absolute';
        div.style.left = `${tx[4]}px`;
        div.style.top = `${tx[5] - item.height * scale}px`;
        div.style.fontSize = `${item.height * scale}px`;
        div.style.fontFamily = 'sans-serif';
        div.style.color = 'transparent';
        div.style.whiteSpace = 'pre';

        textLayerDiv.appendChild(div);
      }
    };

    renderPage();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div
      className="pdf-page"
      data-page-number={pageNumber}
      style={{ width: dimensions.width, height: dimensions.height }}
    >
      <canvas ref={canvasRef} className="pdf-canvas" />
      <div ref={textLayerRef} className="pdf-text-layer" />
    </div>
  );
};
