/**
 * Main Application Component
 * Split-pane layout with PDF viewer and chat panel
 */

import React, { useCallback, useRef, useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PDFViewer } from './PDFViewer';
import { ChatPane } from './ChatPane';
import { FileUpload } from './FileUpload';
import {
  useAppStore,
  useCurrentDocument,
  useThreads,
  useActiveThread,
  useUIState,
  useIsLoading,
  useTheme,
} from '../store';
import type { HighlightEvent, PDFViewerRef, Theme } from '../types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
    },
  },
});

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <TheodoreApp />
    </QueryClientProvider>
  );
};

const TheodoreApp: React.FC = () => {
  const currentDocument = useCurrentDocument();
  const threads = useThreads();
  const activeThread = useActiveThread();
  const ui = useUIState();
  const isLoading = useIsLoading();
  const theme = useTheme();

  const {
    loadDocument,
    createThread,
    addMessage,
    setActiveThread,
    archiveThread,
    setSidePaneWidth,
    toggleSidePane,
    setTheme,
  } = useAppStore();

  const pdfViewerRef = useRef<PDFViewerRef>(null);
  const [isResizing, setIsResizing] = useState(false);

  // Apply theme
  useEffect(() => {
    const root = document.documentElement;
    const effectiveTheme = theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : theme;

    root.setAttribute('data-theme', effectiveTheme);
  }, [theme]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd/Ctrl + K: Toggle history
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        // Could toggle history panel
      }

      // Cmd/Ctrl + /: Toggle side pane
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        toggleSidePane();
      }

      // Cmd/Ctrl + D: Toggle dark mode
      if ((e.metaKey || e.ctrlKey) && e.key === 'd') {
        e.preventDefault();
        const themes: Theme[] = ['light', 'dark', 'sepia'];
        const currentIndex = themes.indexOf(theme === 'system' ? 'light' : theme);
        const nextTheme = themes[(currentIndex + 1) % themes.length];
        setTheme(nextTheme);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [theme, toggleSidePane, setTheme]);

  const handleFileSelect = useCallback(
    async (file: File) => {
      await loadDocument(file);
    },
    [loadDocument]
  );

  const handleHighlight = useCallback(
    async (event: HighlightEvent) => {
      try {
        await createThread(event);
      } catch (error) {
        console.error('Failed to create thread:', error);
      }
    },
    [createThread]
  );

  const handleSendMessage = useCallback(
    async (message: string) => {
      if (activeThread) {
        await addMessage(activeThread.id, message);
      }
    },
    [activeThread, addMessage]
  );

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const containerWidth = window.innerWidth;
      const newWidth = ((containerWidth - e.clientX) / containerWidth) * 100;
      setSidePaneWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, setSidePaneWidth]);

  // Calculate pane widths
  const sidePaneWidth = ui.sidePaneCollapsed ? 0 : ui.sidePaneWidth;
  const mainPaneWidth = 100 - sidePaneWidth;

  if (!currentDocument) {
    return (
      <div className="app welcome-screen">
        <header className="app-header">
          <h1>Theodore</h1>
          <p className="tagline">Intelligent PDF Reading Assistant</p>
        </header>
        <FileUpload onFileSelect={handleFileSelect} isLoading={isLoading} />
        <footer className="app-footer">
          <div className="keyboard-hints">
            <span><kbd>⌘</kbd>+<kbd>/</kbd> Toggle panel</span>
            <span><kbd>⌘</kbd>+<kbd>D</kbd> Switch theme</span>
            <span><kbd>Esc</kbd> Cancel search</span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className={`app ${isResizing ? 'resizing' : ''}`}>
      <header className="app-header compact">
        <div className="header-left">
          <button
            className="back-button"
            onClick={() => useAppStore.getState().closeDocument()}
            aria-label="Close document"
          >
            ←
          </button>
          <h1 className="document-title">{currentDocument.title}</h1>
        </div>
        <div className="header-right">
          <button
            className="theme-button"
            onClick={() => {
              const themes: Theme[] = ['light', 'dark', 'sepia'];
              const currentIndex = themes.indexOf(theme === 'system' ? 'light' : theme);
              setTheme(themes[(currentIndex + 1) % themes.length]);
            }}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? '🌙' : theme === 'sepia' ? '📜' : '☀️'}
          </button>
          <button
            className="toggle-pane-button"
            onClick={toggleSidePane}
            aria-label={ui.sidePaneCollapsed ? 'Show chat panel' : 'Hide chat panel'}
          >
            {ui.sidePaneCollapsed ? '←' : '→'}
          </button>
        </div>
      </header>

      <main className="app-main">
        <div
          className="main-pane"
          style={{ width: `${mainPaneWidth}%` }}
        >
          <PDFViewer
            ref={pdfViewerRef}
            document={currentDocument}
            stillnessConfig={ui.stillnessConfig}
            onHighlight={handleHighlight}
          />
        </div>

        {!ui.sidePaneCollapsed && (
          <>
            <div
              className="resize-handle"
              onMouseDown={handleResizeStart}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize panel"
            />
            <div
              className="side-pane"
              style={{ width: `${sidePaneWidth}%` }}
            >
              <ChatPane
                threads={threads.filter((t) => t.documentId === currentDocument.id)}
                activeThread={activeThread}
                documentTitle={currentDocument.title}
                isLoading={isLoading}
                onSelectThread={setActiveThread}
                onSendMessage={handleSendMessage}
                onArchiveThread={archiveThread}
              />
            </div>
          </>
        )}
      </main>
    </div>
  );
};
