/**
 * Theodore - Intelligent PDF Reading Assistant
 * Core Type Definitions
 */

/** Represents a text highlight event from the PDF viewer */
export interface HighlightEvent {
  text: string;
  pageNumber: number;
  boundingRect: DOMRect;
  surroundingContext: string; // ±500 chars around selection
  timestamp: number;
  characterOffset: number;
}

/** Source tier for search results */
export type SourceTier = 'academic' | 'institutional' | 'news' | 'general';

/** Individual search result from external sources */
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: SourceTier;
  relevanceScore: number;
}

/** Citation reference in chat messages */
export interface Citation {
  id: string;
  type: 'document' | 'external';
  pageNumber?: number; // For document citations
  url?: string; // For external citations
  text: string; // The cited text or description
}

/** Chat message within a search thread */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  timestamp: Date;
}

/** Thread status */
export type ThreadStatus = 'pending' | 'active' | 'archived';

/** A conversation thread initiated by a highlight */
export interface SearchThread {
  id: string;
  documentId: string;
  highlight: HighlightEvent;
  searchQuery: string;
  searchResults: SearchResult[];
  messages: ChatMessage[];
  status: ThreadStatus;
  createdAt: Date;
  updatedAt: Date;
}

/** Document metadata */
export interface DocumentMetadata {
  author?: string;
  created?: Date;
  modified?: Date;
  keywords?: string[];
  subject?: string;
  title?: string;
}

/** Represents a loaded PDF document */
export interface Document {
  id: string;
  title: string;
  fileHash: string; // SHA-256 for deduplication
  pageCount: number;
  textContent: string[]; // Per-page extracted text
  metadata: DocumentMetadata;
  createdAt: Date;
  lastAccessedAt: Date;
  fileData?: ArrayBuffer; // Raw PDF data for rendering
}

/** Stillness detection configuration */
export interface StillnessConfig {
  threshold: number; // Milliseconds of stillness required (default: 800)
  minSelectionLength: number; // Minimum characters to trigger (default: 2)
  enabled: boolean;
}

/** Application theme */
export type Theme = 'light' | 'dark' | 'sepia' | 'system';

/** UI state */
export interface UIState {
  theme: Theme;
  sidePaneWidth: number; // Percentage (default: 30)
  sidePaneCollapsed: boolean;
  activeThreadId: string | null;
  stillnessConfig: StillnessConfig;
}

/** App-wide state */
export interface AppState {
  currentDocument: Document | null;
  threads: SearchThread[];
  ui: UIState;
  isLoading: boolean;
  error: string | null;
}

/** Actions for state management */
export interface AppActions {
  loadDocument: (file: File) => Promise<void>;
  closeDocument: () => void;
  createThread: (highlight: HighlightEvent) => Promise<SearchThread>;
  addMessage: (threadId: string, content: string) => Promise<void>;
  setActiveThread: (threadId: string | null) => void;
  archiveThread: (threadId: string) => void;
  setTheme: (theme: Theme) => void;
  setSidePaneWidth: (width: number) => void;
  toggleSidePane: () => void;
  updateStillnessConfig: (config: Partial<StillnessConfig>) => void;
}

/** Combined store type */
export type AppStore = AppState & AppActions;

/** PDF viewer ref interface */
export interface PDFViewerRef {
  scrollToPage: (pageNumber: number) => void;
  getCurrentPage: () => number;
  getSelectedText: () => string | null;
}

/** Search request to Claude */
export interface SearchRequest {
  highlightedText: string;
  surroundingContext: string;
  documentTitle: string;
  pageNumber: number;
}

/** Streaming response chunk */
export interface StreamChunk {
  type: 'text' | 'citation' | 'done' | 'error';
  content?: string;
  citation?: Citation;
  error?: string;
}
