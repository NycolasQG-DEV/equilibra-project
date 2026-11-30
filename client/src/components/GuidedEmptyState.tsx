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
    <div
      className="animate-fade-up"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        minHeight: 340,
        padding: '64px 32px',
        textAlign: 'center',
        backgroundColor: 'var(--color-surface)',
        border: '1px dashed var(--color-border-strong)',
        borderRadius: 'var(--radius-xl)',
        boxShadow: 'var(--shadow-xs)',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: 56,
          height: 56,
          borderRadius: 'var(--radius-xl)',
          backgroundColor: 'var(--color-primary-subtle)',
          color: 'var(--color-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 22,
          marginBottom: 20,
        }}
      >
        <i className={`fa-solid ${icon}`} />
      </div>

      <h3
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 18,
          fontWeight: 700,
          color: 'var(--color-text-primary)',
          letterSpacing: '-0.015em',
          margin: '0 0 8px',
        }}
      >
        {title}
      </h3>
      <p
        style={{
          fontSize: 14,
          lineHeight: 1.6,
          color: 'var(--color-text-secondary)',
          margin: 0,
          maxWidth: 460,
        }}
      >
        {description}
      </p>

      {hint && (
        <p
          style={{
            fontSize: 13,
            lineHeight: 1.5,
            color: 'var(--color-text-muted)',
            margin: '10px 0 0',
            maxWidth: 420,
          }}
        >
          {hint}
        </p>
      )}

      {(primaryAction || secondaryAction) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            marginTop: 28,
            width: '100%',
          }}
        >
          {primaryAction && (
            <button type="button" className="btn btn-primary" onClick={primaryAction.onClick}>
              {primaryAction.icon && <i className={`fa-solid ${primaryAction.icon}`} aria-hidden="true" />}
              <span>{primaryAction.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button type="button" className="btn btn-secondary" onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
