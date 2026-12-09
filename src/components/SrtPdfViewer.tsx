import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Lock, ZoomIn, ZoomOut, FileWarning } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface SrtPdfViewerProps {
  file: File | null;
  locked: boolean;
  durationMinutes?: number;
}

export function SrtPdfViewer({ file, locked, durationMinutes = 30 }: SrtPdfViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Immediately wipe canvases and destroy PDF document when locked
  const clearAndDestroy = () => {
    if (canvasWrapperRef.current) {
      const canvases = canvasWrapperRef.current.querySelectorAll('canvas');
      canvases.forEach((canvas) => {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        canvas.width = 0;
        canvas.height = 0;
      });
      canvasWrapperRef.current.innerHTML = '';
    }
    if (pdfDocRef.current) {
      pdfDocRef.current.cleanup().catch(() => {});
      pdfDocRef.current = null;
    }
    if (loadingTaskRef.current) {
      loadingTaskRef.current.destroy().catch(() => {});
      loadingTaskRef.current = null;
    }
    setNumPages(0);
  };

  useEffect(() => {
    if (locked || !file) {
      clearAndDestroy();
      return;
    }

    let cancelled = false;

    const loadPdf = async () => {
      setLoading(true);
      setError(null);
      try {
        const buffer = await file.arrayBuffer();
        if (cancelled) return;
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        loadingTaskRef.current = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          doc.cleanup().catch(() => {});
          loadingTask.destroy().catch(() => {});
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
      } catch {
        if (!cancelled) {
          setError('Unable to render this PDF file. Please verify it is a valid, unencrypted PDF booklet.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      clearAndDestroy();
    };
  }, [file, locked]);

  useEffect(() => {
    if (locked || !pdfDocRef.current || numPages === 0 || !canvasWrapperRef.current || !containerRef.current) {
      return;
    }

    let cancelled = false;
    const renderAllPages = async () => {
      const doc = pdfDocRef.current;
      const wrapper = canvasWrapperRef.current;
      const container = containerRef.current;
      if (!doc || !wrapper || !container) return;

      wrapper.innerHTML = '';
      const availableWidth = Math.max(280, container.clientWidth - 24);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
        if (cancelled) return;
        const page = await doc.getPage(pageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = (availableWidth / baseViewport.width) * zoom;
        const viewport = page.getViewport({ scale: fitScale });

        const pageShell = document.createElement('div');
        pageShell.className = 'mb-4 flex flex-col items-center';

        const pageLabel = document.createElement('div');
        pageLabel.className = 'self-start text-xs font-mono text-slate-400 mb-1.5 tabular-nums';
        pageLabel.textContent = `Page ${pageNum} of ${doc.numPages}`;
        pageShell.appendChild(pageLabel);

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        canvas.className = 'rounded-lg bg-white shadow-sm block max-w-none';

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        }

        if (cancelled) return;
        pageShell.appendChild(canvas);
        wrapper.appendChild(pageShell);
      }
    };

    renderAllPages().catch(() => {
      if (!cancelled) {
        setError('Error rendering booklet pages.');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [numPages, zoom, locked]);

  if (locked) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center tac-card-crimson">
        <div className="w-14 h-14 tac-btn bg-[#FF2A55]/15 border border-[#FF2A55]/45 flex items-center justify-center mb-4">
          <Lock className="w-7 h-7 text-[#FF2A55]" />
        </div>
        <h3 className="text-xl font-bold text-white mb-2">SRT Booklet Locked &amp; Cleared</h3>
        <p className="text-sm text-slate-400 max-w-md">
          The {durationMinutes}-minute SRT timer has expired. The PDF viewer has been strictly locked and cleared from active memory.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 tac-card overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-slate-800 bg-[#0E121B] shrink-0">
        <div className="text-xs text-slate-300 truncate">
          <span className="font-semibold text-white">{file?.name || 'SRT Booklet'}</span>
          {numPages > 0 && (
            <span className="text-[#00E5FF] font-mono tabular-nums"> · {numPages} pages</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center tac-btn bg-[#1B2230] text-slate-200 hover:bg-[#242E40]"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono text-slate-300 w-12 text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center tac-btn bg-[#1B2230] text-slate-200 hover:bg-[#242E40]"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 overflow-auto p-3 bg-[#0B0E14]">
        {loading && (
          <div className="h-full flex items-center justify-center py-12 text-sm text-slate-400">
            Rendering PDF booklet pages...
          </div>
        )}
        {error && (
          <div className="h-full flex flex-col items-center justify-center py-12 text-center px-4">
            <FileWarning className="w-8 h-8 text-[#00E5FF] mb-3" />
            <p className="text-sm text-slate-300 max-w-sm">{error}</p>
          </div>
        )}
        <div ref={canvasWrapperRef} className="w-full" />
      </div>
    </div>
  );
}
