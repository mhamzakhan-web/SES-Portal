import React, { useState } from 'react';

interface SesCrestProps {
  className?: string;
}

export const SesCrest: React.FC<SesCrestProps> = ({ className = 'w-10 h-10' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        viewBox="0 0 64 64"
        className={className}
        aria-label="Skyline Education System Crest"
      >
        <path
          d="M32 4 L56 14 V32 C56 47 44 56 32 60 C20 56 8 47 8 32 V14 Z"
          fill="#0B1930"
          stroke="#CA8A04"
          strokeWidth="3"
        />
        <path d="M18 40 L26 24 L32 34 L38 22 L46 40 Z" fill="#CA8A04" />
        <text
          x="32"
          y="50"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="10"
          fontWeight="700"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          SES
        </text>
      </svg>
    );
  }

  return (
    <img
      src="/ses-crest.png"
      alt="Skyline Education System Crest"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-contain rounded-md bg-white/95 p-0.5`}
    />
  );
};
