import React from 'react';

interface BrandMarkProps {
  size?: number;
  alt?: string;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 36, alt = '', className = '' }) => (
  <img
    className={`brand-mark ${className}`.trim()}
    src="/equilibra-mark.svg"
    alt={alt}
    width={size}
    height={size}
    style={{ width: size, height: size, objectFit: 'contain' }}
    draggable={false}
  />
);
