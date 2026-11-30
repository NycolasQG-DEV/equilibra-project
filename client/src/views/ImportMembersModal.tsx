import React, { useRef, useState } from 'react';
import { downloadFile, post } from '../core/api';

interface PreviewRow {
  line: number;
  name: string;
  phone: string;
  email: string;
  group: string;
  errors: string[];
}

interface ImportPreview {
  rows: PreviewRow[];
  valid: number;
  invalid: number;
}

interface ImportMembersModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (summary: { imported: number; groupsCreated: number }) => void;
}

const MAX_FILE_BYTES = 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

export const ImportMembersModal: React.FC<ImportMembersModalProps> = ({ open, onClose, onImported }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [base64, setBase64] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const reset = () => {
    setFileName('');
    setBase64('');
    setPreview(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleClose = () => {
    if (importing) return;
    reset();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    setError(null);
    try {
      setDownloading(true);
      await downloadFile('/members/template', 'equilibra-pessoas.xlsx');
    } catch (err: any) {
      setError(err?.message || 'Não foi possível baixar o modelo de planilha.');
    } finally {
      setDownloading(false);
    }
  };

  const processFile = async (file: File) => {
    setError(null);
    setPreview(null);

    if (!/\.(xlsx|csv)$/i.test(file.name)) {
      setError('Envie um arquivo no formato .xlsx ou .csv.');
      return;
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setError('O arquivo deve ter entre 1 byte e 1 MB.');
      return;
    }

    try {
      setLoadingPreview(true);
      const encoded = await readFileAsBase64(file);
      const result = await post<ImportPreview>('/members/import/preview', {
        fileName: file.name,
        base64: encoded,
      });
      setFileName(file.name);
      setBase64(encoded);
      setPreview(result);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível validar a planilha.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || preview.invalid > 0 || preview.valid === 0 || !base64) return;
    setError(null);
    try {
      setImporting(true);
      const result = await post<{ imported: number; groupsCreated: number }>('/members/import', {
        fileName,
        base64,
      });
      reset();
      onImported(result);
    } catch (err: any) {
      setError(err?.message || 'Erro ao importar colaboradores.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="import-modal-title">
      <div className="dialog-box dialog-box-lg max-h-[90vh] flex flex-col" data-tour="import-modal-box">
        <div className="dialog-header">
          <div>
            <h2 id="import-modal-title" className="dialog-title">Importar Colaboradores por Planilha</h2>
            <p className="text-xs color-text-secondary m-0 mt-0.5">
              Envie um arquivo <strong>.xlsx</strong> ou <strong>.csv</strong> com as colunas Nome, Telefone, Email e Grupo.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm"
            onClick={handleClose}
            aria-label="Fechar modal"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="dialog-body space-y-4">
          {/* Passo 1: Modelo */}
          <div className="p-3.5 rounded-lg bg-surface-subtle border border-border flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs color-text-secondary">
              <strong className="color-text-primary block mb-0.5">1. Use o modelo padrão</strong>
              <span>Colunas esperadas: <code>Nome</code>, <code>Telefone</code>, <code>Email</code>, <code>Grupo</code> (até 1.000 linhas / 1 MB).</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleDownloadTemplate}
              disabled={downloading}
            >
              <i className={`fa-solid ${downloading ? 'fa-spinner fa-spin' : 'fa-download'}`} aria-hidden="true" />
              <span>{downloading ? 'Baixando...' : 'Baixar modelo .xlsx'}</span>
            </button>
          </div>

          {/* Passo 2: Upload */}
          <div>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void processFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void processFile(file);
              }}
              className={`w-full p-6 rounded-xl border text-center transition-colors ${
                dragActive
                  ? 'border-primary bg-primary-subtle'
                  : 'border-border-strong bg-surface hover:bg-surface-subtle'
              }`}
              style={{ borderStyle: 'dashed' }}
            >
              <i
                className={`fa-solid ${loadingPreview ? 'fa-spinner fa-spin' : 'fa-file-arrow-up'} text-2xl text-primary mb-2 block`}
                aria-hidden="true"
              />
              <span className="text-sm font-semibold color-text-primary block">
                {loadingPreview
                  ? 'Validando planilha...'
                  : fileName
                  ? `Arquivo selecionado: ${fileName}`
                  : 'Clique para selecionar ou arraste sua planilha (.xlsx / .csv)'}
              </span>
              <span className="text-xs color-text-muted mt-1 block">
                Setores não cadastrados serão criados automaticamente durante a importação.
              </span>
            </button>
          </div>

          {error && (
            <div className="alert alert-danger text-xs p-3 rounded-lg flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation flex-shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Passo 3: Pré-visualização */}
          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="badge badge-neutral">{preview.rows.length} linha(s)</span>
                  <span className="badge badge-success">{preview.valid} válida(s)</span>
                  {preview.invalid > 0 && (
                    <span className="badge badge-danger">{preview.invalid} com erro</span>
                  )}
                </div>
                <button type="button" className="btn btn-ghost btn-xs" onClick={reset}>
                  Limpar arquivo
                </button>
              </div>

              {preview.invalid > 0 && (
                <div className="p-3 rounded-lg bg-danger-subtle border border-danger text-xs text-danger">
                  Corrija as linhas destacadas abaixo na sua planilha e envie o arquivo novamente.
                </div>
              )}

              <div className="border border-border rounded-lg overflow-hidden">
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-surface-subtle sticky top-0 border-b border-border">
                      <tr>
                        <th className="p-2.5 font-semibold color-text-secondary">Linha</th>
                        <th className="p-2.5 font-semibold color-text-secondary">Nome</th>
                        <th className="p-2.5 font-semibold color-text-secondary">E-mail</th>
                        <th className="p-2.5 font-semibold color-text-secondary">Telefone</th>
                        <th className="p-2.5 font-semibold color-text-secondary">Grupo</th>
                        <th className="p-2.5 font-semibold color-text-secondary">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {preview.rows.map((row) => {
                        const hasErrors = row.errors.length > 0;
                        return (
                          <tr key={row.line} className={hasErrors ? 'bg-danger-subtle' : ''}>
                            <td className="p-2.5 color-text-muted num">{row.line}</td>
                            <td className="p-2.5 font-medium color-text-primary">{row.name || '—'}</td>
                            <td className="p-2.5 color-text-secondary">{row.email || '—'}</td>
                            <td className="p-2.5 color-text-secondary">{row.phone || '—'}</td>
                            <td className="p-2.5">
                              <span className="badge badge-neutral">{row.group || 'Geral'}</span>
                            </td>
                            <td className="p-2.5">
                              {hasErrors ? (
                                <span className="text-danger font-medium">{row.errors.join(', ')}</span>
                              ) : (
                                <span className="text-success font-medium">
                                  <i className="fa-solid fa-check mr-1" aria-hidden="true" />OK
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClose} disabled={importing}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!preview || preview.invalid > 0 || preview.valid === 0 || importing}
            onClick={handleConfirmImport}
          >
            <i className={`fa-solid ${importing ? 'fa-spinner fa-spin' : 'fa-file-import'}`} aria-hidden="true" />
            <span>
              {importing
                ? 'Importando...'
                : preview && preview.valid > 0
                ? `Importar ${preview.valid} colaborador(es)`
                : 'Importar colaboradores'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
