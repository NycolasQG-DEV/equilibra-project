import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { downloadFile, get } from '../core/api';
import { LoadingSpinner } from './LoadingSpinner';
import type { Survey } from '../../../types';

interface DistributionLinkItem {
  id: string;
  name: string;
  groupName: string;
  link: string;
}

interface DistributionLinksResponse {
  sharedLink: string;
  totalInvited: number;
  pendingCount: number;
  withEmailCount: number;
  links: DistributionLinkItem[];
}

interface SurveyDistributionPanelProps {
  survey: Survey;
  invited: number;
  answered: number;
  rate: number;
  detailLoading: boolean;
  detailActionBusy: boolean;
  canCloseEarly: boolean;
  closeEarlyReason?: string | null;
  onDispatchEmail: () => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

type DistTab = 'qr' | 'email' | 'sheet';
type QrMode = 'unique' | 'individual';

function triggerDownload(dataUrl: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const SurveyDistributionPanel: React.FC<SurveyDistributionPanelProps> = ({
  survey,
  invited,
  answered,
  rate,
  detailLoading,
  detailActionBusy,
  canCloseEarly,
  closeEarlyReason,
  onDispatchEmail,
  onFeedback,
  onError,
}) => {
  const [activeTab, setActiveTab] = useState<DistTab>('qr');
  const [qrMode, setQrMode] = useState<QrMode>('unique');
  const [sharedQrUrl, setSharedQrUrl] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [downloadingSheet, setDownloadingSheet] = useState(false);
  const [distData, setDistData] = useState<DistributionLinksResponse | null>(null);
  const [individualQrs, setIndividualQrs] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');

  const sharedLink = `${window.location.origin}/responder/${survey.id}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(sharedLink, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
      .then((url) => {
        if (active) setSharedQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sharedLink]);

  useEffect(() => {
    setDistData(null);
    setIndividualQrs({});
    setSearch('');
  }, [survey.id, answered]);

  useEffect(() => {
    const needsIndividualData = activeTab === 'email' || (activeTab === 'qr' && qrMode === 'individual');
    if (!needsIndividualData || distData) return;

    let active = true;
    setLoadingLinks(true);
    get<DistributionLinksResponse>(`/surveys/${survey.id}/distribution-links`)
      .then(async (data) => {
        if (!active || !data) return;
        setDistData(data);
        if (data.links.length > 0) {
          const entries = await Promise.all(
            data.links.map(async (item) => {
              const qr = await QRCode.toDataURL(item.link, {
                width: 180,
                margin: 1,
                color: { dark: '#0f172a', light: '#ffffff' },
              });
              return [item.id, qr] as const;
            }),
          );
          if (active) setIndividualQrs(Object.fromEntries(entries));
        }
      })
      .catch((err: any) => {
        if (active) onError(err?.message || 'Não foi possível carregar os links individuais.');
      })
      .finally(() => {
        if (active) setLoadingLinks(false);
      });

    return () => {
      active = false;
    };
  }, [activeTab, qrMode, survey.id, distData, onError]);

  const filteredLinks = useMemo(() => {
    if (!distData?.links) return [];
    const term = search.trim().toLowerCase();
    if (!term) return distData.links;
    return distData.links.filter(
      (item) => item.name.toLowerCase().includes(term) || item.groupName.toLowerCase().includes(term),
    );
  }, [distData, search]);

  const copyLink = (url: string, key: string, message: string) => {
    navigator.clipboard.writeText(url).then(() => {
      setCopiedId(key);
      onFeedback(message);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2500);
    });
  };

  const handleDownloadSheet = async () => {
    try {
      setDownloadingSheet(true);
      await downloadFile(`/surveys/${survey.id}/invitation-links/export`, `convites-${survey.id}.xlsx`);
      onFeedback('Planilha de convites baixada.');
    } catch (err: any) {
      onError(err?.message || 'Não foi possível baixar a planilha.');
    } finally {
      setDownloadingSheet(false);
    }
  };

  const handlePrintIndividualQrs = () => {
    if (!filteredLinks.length) return;
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      onError('Permita pop-ups para imprimir os QR Codes.');
      return;
    }
    const cards = filteredLinks
      .map((item) => {
        const qr = individualQrs[item.id] || '';
        return `
          <div class="qr-card">
            <img src="${qr}" alt="QR Code" />
            <strong>${escapeHtml(item.name)}</strong>
            <span>${escapeHtml(item.groupName)}</span>
          </div>`;
      })
      .join('');
    win.document.write(`<!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>QR Codes — ${escapeHtml(survey.title)}</title>
          <style>
            body { font-family: system-ui, sans-serif; margin: 24px; color: #0f172a; }
            h1 { font-size: 16px; margin: 0 0 16px; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
            .qr-card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; text-align: center; break-inside: avoid; }
            .qr-card img { width: 136px; height: 136px; display: block; margin: 0 auto 8px; }
            .qr-card strong { display: block; font-size: 12px; }
            .qr-card span { display: block; font-size: 11px; color: #64748b; margin-top: 2px; }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(survey.title)} · QR Codes Individuais</h1>
          <div class="grid">${cards}</div>
        </body>
      </html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <div className="space-y-5">
      {/* Adesão */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold color-text-primary">Adesão da coleta</span>
          <span className="color-text-secondary">
            {detailLoading ? 'Atualizando...' : `${answered} de ${invited} respostas (${rate}%)`}
          </span>
        </div>
        <div
          className="app-progress-track"
          role="progressbar"
          aria-label="Adesão da coleta"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rate}
        >
          <div className="app-progress-fill" style={{ width: `${rate}%` }} />
        </div>
      </div>

      {/* Canais de distribuição */}
      <div className="dist-panel">
        <div className="dist-tabs" role="tablist" aria-label="Canais de envio da pesquisa">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'qr'}
            className={`dist-tab ${activeTab === 'qr' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('qr')}
          >
            <i className="fa-solid fa-qrcode" aria-hidden="true" />
            <span>QR Code &amp; Link</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'email'}
            className={`dist-tab ${activeTab === 'email' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('email')}
          >
            <i className="fa-solid fa-envelope" aria-hidden="true" />
            <span>E-mail</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sheet'}
            className={`dist-tab ${activeTab === 'sheet' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('sheet')}
          >
            <i className="fa-solid fa-file-excel" aria-hidden="true" />
            <span>Planilha</span>
          </button>
        </div>

        {/* Tab 1: QR Code & Link */}
        {activeTab === 'qr' && (
          <div className="dist-body space-y-4">
            <div className="dist-mode-bar">
              <span className="text-xs font-medium color-text-secondary">Tipo de acesso</span>
              <div className="dist-segmented" role="group" aria-label="Tipo de QR Code">
                <button
                  type="button"
                  className={`dist-segmented-btn ${qrMode === 'unique' ? 'is-active' : ''}`}
                  onClick={() => setQrMode('unique')}
                >
                  Único para todos
                </button>
                <button
                  type="button"
                  className={`dist-segmented-btn ${qrMode === 'individual' ? 'is-active' : ''}`}
                  onClick={() => setQrMode('individual')}
                >
                  Individual
                </button>
              </div>
            </div>

            {qrMode === 'unique' ? (
              <div className="dist-unique-box">
                <div className="dist-qr-frame">
                  {sharedQrUrl ? (
                    <img src={sharedQrUrl} alt="QR Code único da pesquisa" width={164} height={164} />
                  ) : (
                    <LoadingSpinner size="sm" />
                  )}
                </div>

                <div className="dist-unique-info">
                  <div className="dist-link-row">
                    <input
                      type="text"
                      className="input text-xs flex-1"
                      value={sharedLink}
                      readOnly
                      aria-label="Link único da pesquisa"
                      onClick={(e) => (e.target as HTMLInputElement).select()}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => copyLink(sharedLink, 'shared', 'Link único copiado.')}
                    >
                      <i className={`fa-solid ${copiedId === 'shared' ? 'fa-check' : 'fa-copy'}`} aria-hidden="true" />
                      <span>{copiedId === 'shared' ? 'Copiado' : 'Copiar link'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] color-text-muted">
                      Acesso compartilhado com limite de 1 resposta por navegador (anônima).
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={!sharedQrUrl}
                      onClick={() => triggerDownload(sharedQrUrl, `qrcode-${survey.id}.png`)}
                    >
                      <i className="fa-solid fa-download" aria-hidden="true" />
                      <span>Baixar QR (PNG)</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {loadingLinks ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs color-text-muted">
                    <LoadingSpinner size="sm" />
                    <span>Gerando QR Codes individuais...</span>
                  </div>
                ) : !distData || distData.links.length === 0 ? (
                  <div className="p-4 rounded-lg bg-surface-subtle text-center text-xs color-text-secondary">
                    Todos os colaboradores convidados já responderam.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {distData.links.length > 6 ? (
                        <input
                          type="text"
                          className="input input-sm flex-1 min-w-[180px]"
                          placeholder="Filtrar colaborador ou setor..."
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      ) : (
                        <span className="text-[11px] color-text-muted">
                          {distData.links.length} {distData.links.length === 1 ? 'convite pendente' : 'convites pendentes'}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={handlePrintIndividualQrs}
                      >
                        <i className="fa-solid fa-print" aria-hidden="true" />
                        <span>Imprimir / PDF</span>
                      </button>
                    </div>

                    <div className="dist-qr-list">
                      {filteredLinks.map((item) => (
                        <div key={item.id} className="dist-qr-item">
                          {individualQrs[item.id] ? (
                            <img
                              src={individualQrs[item.id]}
                              alt={`QR de ${item.name}`}
                              className="dist-qr-thumb"
                              width={44}
                              height={44}
                            />
                          ) : (
                            <div className="dist-qr-thumb" />
                          )}
                          <div className="dist-qr-meta">
                            <strong>{item.name}</strong>
                            <span>{item.groupName}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              title="Copiar link individual"
                              onClick={() => copyLink(item.link, item.id, `Link de ${item.name} copiado.`)}
                            >
                              <i
                                className={`fa-solid ${copiedId === item.id ? 'fa-check text-success' : 'fa-copy'}`}
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              title="Baixar QR Code PNG"
                              disabled={!individualQrs[item.id]}
                              onClick={() =>
                                triggerDownload(
                                  individualQrs[item.id],
                                  `qr-${item.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.png`,
                                )
                              }
                            >
                              <i className="fa-solid fa-download" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: E-mail */}
        {activeTab === 'email' && (
          <div className="dist-body dist-action-row">
            <div>
              <strong className="text-xs color-text-primary block">Envio automático por e-mail</strong>
              <p className="text-[11px] color-text-muted m-0 mt-0.5">
                {distData
                  ? `${distData.withEmailCount} de ${distData.pendingCount} pendentes possuem e-mail cadastrado.`
                  : 'Envia o link individual anônimo para os colaboradores com e-mail.'}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={detailActionBusy}
              onClick={onDispatchEmail}
            >
              <i className="fa-solid fa-paper-plane" aria-hidden="true" />
              <span>{detailActionBusy ? 'Enviando...' : 'Disparar por E-mail'}</span>
            </button>
          </div>
        )}

        {/* Tab 3: Planilha */}
        {activeTab === 'sheet' && (
          <div className="dist-body dist-action-row">
            <div>
              <strong className="text-xs color-text-primary block">Planilha de links individuais (.xlsx)</strong>
              <p className="text-[11px] color-text-muted m-0 mt-0.5">
                Baixe os links individuais para distribuir internamente sem exposição das respostas.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={downloadingSheet}
              onClick={handleDownloadSheet}
            >
              <i className="fa-solid fa-file-excel" aria-hidden="true" />
              <span>{downloadingSheet ? 'Gerando...' : 'Baixar Planilha (.xlsx)'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="survey-close-readiness" role="status">
        <i className={`fa-solid ${canCloseEarly ? 'fa-circle-check text-success' : 'fa-clock color-text-muted'}`} aria-hidden="true" />
        <span>{canCloseEarly ? 'A coleta pode ser encerrada antecipadamente.' : closeEarlyReason || 'A coleta segue até atingir os critérios de encerramento.'}</span>
      </div>
    </div>
  );
};
