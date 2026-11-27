import React from 'react';

interface GuidedEmptyStateProps {
  icon: string;
  title: string;
  description: string;
  hint?: string;
  primaryAction?: {
    label: string;
    icon?: string;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export const GuidedEmptyState: React.FC<GuidedEmptyStateProps> = ({
  icon,
  title,
  description,
  hint,
  primaryAction,
  secondaryAction,
}) => {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '48px 24px',
      textAlign: 'center',
      gap: 0,
    }}>
      {/* Ícone simples, sem círculo exagerado */}
      <i
        className={`fa-solid ${icon}`}
        aria-hidden="true"
        style={{ fontSize: 28, color: 'var(--color-text-muted)', marginBottom: 16 }}
      />

      <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)', margin: '0 0 6px' }}>
        {title}
      </h3>
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0, maxWidth: 340 }}>
        {description}
      </p>

      {hint && (
        <p style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 8, maxWidth: 300 }}>
          {hint}
        </p>
      )}

      {(primaryAction || secondaryAction) && (
        <div style={{ display: 'flex', gap: 8, marginTop: 24, alignItems: 'center' }}>
          {primaryAction && (
            <button type="button" className="btn btn-primary btn-sm" onClick={primaryAction.onClick}>
              {primaryAction.icon && <i className={`fa-solid ${primaryAction.icon} mr-1.5`} aria-hidden="true" />}
              {primaryAction.label}
            </button>
          )}
          {secondaryAction && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--color-text-muted)' }} onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
