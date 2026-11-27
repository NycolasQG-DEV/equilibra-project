import React from 'react';

interface GuidedStep {
  label: string;
}

interface GuidedEmptyStateProps {
  icon: string;
  title: string;
  description: string;
  steps?: GuidedStep[];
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
  steps = [],
  primaryAction,
  secondaryAction,
}) => {
  return (
    <div className="guided-empty">
      <div className="guided-empty-head">
        <div className="guided-empty-icon" aria-hidden="true">
          <i className={`fa-solid ${icon}`} />
        </div>
        <h3 className="guided-empty-title">{title}</h3>
        <p className="guided-empty-desc">{description}</p>
      </div>

      {steps.length > 0 && (
        <div className="guided-empty-steps">
          {steps.map((step, idx) => (
            <div key={idx} className="guided-empty-step">
              <span className="guided-empty-num">{String(idx + 1).padStart(2, '0')}</span>
              <p className="guided-empty-step-text">{step.label}</p>
            </div>
          ))}
        </div>
      )}

      {(primaryAction || secondaryAction) && (
        <div className="guided-empty-actions">
          {primaryAction && (
            <button type="button" className="btn btn-primary btn-sm" onClick={primaryAction.onClick}>
              {primaryAction.icon && <i className={`fa-solid ${primaryAction.icon}`} aria-hidden="true" />}
              <span>{primaryAction.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
