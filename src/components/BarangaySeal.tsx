import React, { useEffect, useState } from 'react';

interface BarangaySealProps {
  src?: string;
  alt?: string;
  className?: string;
}

/**
 * Renders the Barangay Batong Malake official circular seal image with a crisp,
 * valid inline SVG circular emblem fallback whenever no image is uploaded or loading fails.
 */
export const BarangaySeal: React.FC<BarangaySealProps> = ({
  src,
  alt = 'Barangay Batong Malake Official Seal',
  className = 'h-full w-full rounded-full object-contain',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={className}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label={alt}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <path id="bmTopArc" d="M 18,60 A 42,42 0 1,1 102,60" />
        <path id="bmBottomArc" d="M 104,64 A 44,44 0 0,1 16,64" />
      </defs>
      <circle cx="60" cy="60" r="57" fill="#FFFFFF" stroke="#0C3268" strokeWidth="3.5" />
      <circle cx="60" cy="60" r="51" fill="#FFFFFF" stroke="#0C3268" strokeWidth="1.2" />
      <circle cx="60" cy="60" r="35" fill="#FCD116" stroke="#0C3268" strokeWidth="2" />
      <circle cx="60" cy="60" r="24" fill="#0B7A3B" stroke="#FFFFFF" strokeWidth="2" />
      <path
        d="M48 66 L60 44 L72 66 Z"
        fill="#FFFFFF"
        stroke="#0C3268"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="60" cy="59" r="4" fill="#FCD116" />
      <text
        fill="#0C3268"
        fontSize="8.5"
        fontWeight="700"
        fontFamily="Montserrat, Arial, sans-serif"
        letterSpacing="0.8"
      >
        <textPath href="#bmTopArc" startOffset="50%" textAnchor="middle">
          BATONG MALAKE
        </textPath>
      </text>
      <text
        fill="#0C3268"
        fontSize="7.4"
        fontWeight="700"
        fontFamily="Georgia, serif"
      >
        <textPath href="#bmBottomArc" startOffset="50%" textAnchor="middle">
          Los Baños, Laguna
        </textPath>
      </text>
      <circle cx="15" cy="61" r="2.2" fill="#0C3268" />
      <circle cx="105" cy="61" r="2.2" fill="#0C3268" />
    </svg>
  );
};
