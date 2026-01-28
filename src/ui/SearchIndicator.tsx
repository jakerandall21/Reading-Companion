/**
 * Search Indicator Component
 * Shows pulsing indicator during stillness detection
 */

import React from 'react';

interface SearchIndicatorProps {
  x: number;
  y: number;
}

export const SearchIndicator: React.FC<SearchIndicatorProps> = ({ x, y }) => {
  return (
    <div
      className="search-indicator"
      style={{
        position: 'fixed',
        left: x,
        top: y,
        transform: 'translate(-50%, -50%)',
        zIndex: 1000,
      }}
      role="status"
      aria-label="Preparing search..."
    >
      <div className="search-indicator-dot" />
      <span className="search-indicator-text">Searching...</span>
    </div>
  );
};
