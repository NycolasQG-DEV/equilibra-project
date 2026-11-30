import React from 'react';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Spinner de 3 quadrados deslizando em cadeia no sentido horário (grid 2x2).
 */
export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ size = 'md', className = '' }) => {
  return (
    <span
      className={`equi-square-spinner equi-square-spinner--${size}${className ? ` ${className}` : ''}`}
      aria-hidden="true"
    >
      <span className="equi-square-spinner__item equi-square-spinner__item--1" />
      <span className="equi-square-spinner__item equi-square-spinner__item--2" />
      <span className="equi-square-spinner__item equi-square-spinner__item--3" />
    </span>
  );
};
