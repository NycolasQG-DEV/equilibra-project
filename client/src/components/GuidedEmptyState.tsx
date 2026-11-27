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
    <div className="card p-8 md:p-10 text-center bg-surface border border-border space-y-5">
      <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary-subtle text-primary text-2xl mx-auto">
        <i className={`fa-solid ${icon}`} aria-hidden="true" />
      </div>

      <div className="max-w-lg mx-auto space-y-1.5">
        <h3 className="font-bold text-base color-text-primary m-0">{title}</h3>
        <p className="text-xs color-text-secondary m-0 leading-relaxed">{description}</p>
      </div>

      {steps.length > 0 && (
        <div className="max-w-2xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left pt-1">
          {steps.map((step, idx) => (
            <div
              key={idx}
              className="p-3 rounded-xl bg-surface-subtle border border-border flex items-start gap-2.5"
            >
              <span className="w-5 h-5 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <span className="text-[11px] color-text-secondary leading-snug">{step.label}</span>
            </div>
          ))}
        </div>
      )}

      {(primaryAction || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {primaryAction && (
            <button type="button" className="btn btn-primary btn-sm" onClick={primaryAction.onClick}>
              {primaryAction.icon && <i className={`fa-solid ${primaryAction.icon} mr-1.5`} aria-hidden="true" />}
              {primaryAction.label}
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
