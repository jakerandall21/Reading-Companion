/**
 * Theodore State Management
 * Zustand store for application state
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  AppStore,
  HighlightEvent,
  StillnessConfig,
  Theme,
  UIState,
} from '../types';
import { loadDocument as loadPDFDocument } from '../core/document-indexer';
import { createSearchOrchestrator } from '../core/search-orchestrator';
import { defaultStillnessConfig } from '../core/highlight-detector';
import * as storage from '../services/storage-service';

const searchOrchestrator = createSearchOrchestrator();

/**
 * Default UI state
 */
const defaultUIState: UIState = {
  theme: 'system',
  sidePaneWidth: 30,
  sidePaneCollapsed: false,
  activeThreadId: null,
  stillnessConfig: defaultStillnessConfig,
};

/**
 * Main application store
 */
export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      // Initial state
      currentDocument: null,
      threads: [],
      ui: defaultUIState,
      isLoading: false,
      error: null,

      // Document actions
      loadDocument: async (file: File) => {
        set({ isLoading: true, error: null });

        try {
          const document = await loadPDFDocument(file, (progress) => {
            // Could expose progress to UI if needed
            console.log('Loading progress:', progress);
          });

          // Check for existing document with same hash
          const existingDoc = await storage.getDocumentByHash(document.fileHash);

          if (existingDoc) {
            // Update access time and use existing threads
            await storage.updateDocumentAccess(existingDoc.id);
            const threads = await storage.getThreadsByDocument(existingDoc.id);

            set({
              currentDocument: { ...existingDoc, fileData: document.fileData },
              threads,
              isLoading: false,
            });
          } else {
            // Save new document
            await storage.saveDocument(document);

            set({
              currentDocument: document,
              threads: [],
              isLoading: false,
            });
          }
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : 'Failed to load document',
            isLoading: false,
          });
        }
      },

      closeDocument: () => {
        set({
          currentDocument: null,
          threads: [],
          ui: { ...get().ui, activeThreadId: null },
        });
      },

      // Thread actions
      createThread: async (highlight: HighlightEvent) => {
        const { currentDocument, threads } = get();

        if (!currentDocument) {
          throw new Error('No document loaded');
        }

        set({ isLoading: true, error: null });

        try {
          const thread = await searchOrchestrator.initiateSearch(
            currentDocument,
            highlight,
            (updatedThread) => {
              // Update thread in state
              set((state) => ({
                threads: state.threads.some((t) => t.id === updatedThread.id)
                  ? state.threads.map((t) =>
                      t.id === updatedThread.id ? updatedThread : t
                    )
                  : [...state.threads, updatedThread],
              }));
            },
            (chunk) => {
              // Streaming chunks can be handled by UI components
              if (chunk.type === 'error') {
                set({ error: chunk.error || 'An error occurred' });
              }
            }
          );

          // Save thread to storage
          await storage.saveThread(thread);

          set({
            threads: [...threads, thread],
            ui: { ...get().ui, activeThreadId: thread.id },
            isLoading: false,
          });

          return thread;
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : 'Failed to create thread',
            isLoading: false,
          });
          throw error;
        }
      },

      addMessage: async (threadId: string, content: string) => {
        const { currentDocument, threads } = get();
        const thread = threads.find((t) => t.id === threadId);

        if (!currentDocument || !thread) {
          throw new Error('Thread or document not found');
        }

        set({ isLoading: true, error: null });

        try {
          const updatedThread = await searchOrchestrator.continueConversation(
            thread,
            currentDocument,
            content,
            (updated) => {
              set((state) => ({
                threads: state.threads.map((t) =>
                  t.id === updated.id ? updated : t
                ),
              }));
            },
            (chunk) => {
              if (chunk.type === 'error') {
                set({ error: chunk.error || 'An error occurred' });
              }
            }
          );

          // Save updated thread
          await storage.saveThread(updatedThread);

          set({ isLoading: false });
        } catch (error) {
          set({
            error: error instanceof Error ? error.message : 'Failed to send message',
            isLoading: false,
          });
        }
      },

      setActiveThread: (threadId: string | null) => {
        set((state) => ({
          ui: { ...state.ui, activeThreadId: threadId },
        }));
      },

      archiveThread: (threadId: string) => {
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId ? { ...t, status: 'archived' as const } : t
          ),
        }));

        // Update in storage
        const thread = get().threads.find((t) => t.id === threadId);
        if (thread) {
          storage.saveThread(thread);
        }
      },

      // UI actions
      setTheme: (theme: Theme) => {
        set((state) => ({
          ui: { ...state.ui, theme },
        }));
      },

      setSidePaneWidth: (width: number) => {
        const clampedWidth = Math.min(50, Math.max(20, width));
        set((state) => ({
          ui: { ...state.ui, sidePaneWidth: clampedWidth },
        }));
      },

      toggleSidePane: () => {
        set((state) => ({
          ui: { ...state.ui, sidePaneCollapsed: !state.ui.sidePaneCollapsed },
        }));
      },

      updateStillnessConfig: (config: Partial<StillnessConfig>) => {
        set((state) => ({
          ui: {
            ...state.ui,
            stillnessConfig: { ...state.ui.stillnessConfig, ...config },
          },
        }));
      },
    }),
    {
      name: 'theodore-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        ui: state.ui,
      }),
    }
  )
);

/**
 * Selector hooks for specific state slices
 */
export const useCurrentDocument = () => useAppStore((state) => state.currentDocument);
export const useThreads = () => useAppStore((state) => state.threads);
export const useActiveThread = () => {
  const threads = useAppStore((state) => state.threads);
  const activeThreadId = useAppStore((state) => state.ui.activeThreadId);
  return threads.find((t) => t.id === activeThreadId) || null;
};
export const useUIState = () => useAppStore((state) => state.ui);
export const useIsLoading = () => useAppStore((state) => state.isLoading);
export const useError = () => useAppStore((state) => state.error);
export const useTheme = () => useAppStore((state) => state.ui.theme);
