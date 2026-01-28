/**
 * Vitest Test Setup
 */

import '@testing-library/jest-dom';

// Mock IndexedDB for tests
import 'fake-indexeddb/auto';

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

// Mock crypto.subtle for tests
Object.defineProperty(global, 'crypto', {
  value: {
    subtle: {
      digest: async (_algorithm: string, data: ArrayBuffer) => {
        // Simple hash mock for testing
        const view = new Uint8Array(data);
        let hash = 0;
        for (let i = 0; i < view.length; i++) {
          hash = ((hash << 5) - hash + view[i]) | 0;
        }
        const result = new Uint8Array(32);
        for (let i = 0; i < 32; i++) {
          result[i] = (hash >> (i % 4) * 8) & 0xff;
        }
        return result.buffer;
      },
    },
    getRandomValues: (arr: Uint8Array) => {
      for (let i = 0; i < arr.length; i++) {
        arr[i] = Math.floor(Math.random() * 256);
      }
      return arr;
    },
  },
});
