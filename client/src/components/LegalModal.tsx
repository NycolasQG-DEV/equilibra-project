import React, { useEffect, useState } from 'react';

interface LegalModalProps {
  isOpen: boolean;
  initialTab?: 'terms' | 'privacy';
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  initialTab = 'terms',
  onClose,
}) => {
  const [tab, setTab] = useState<'terms' | 'privacy'>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-surface border border-border rounded-xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 id="legal-modal-title" className="text-base font-bold color-text-primary m-0">
            Documentos Legais &amp; Conformidade LGPD
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onClose}
            aria-label="Fechar janela"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="flex border-b border-border px-6 gap-4 bg-surface-subtle">
          <button
            type="button"
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'terms'
                ? 'border-primary text-primary'
                : 'border-transparent color-text-secondary hover:color-text-primary'
            }`}
            onClick={() => setTab('terms')}
          >
            Termos de Uso
          </button>
          <button
            type="button"
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'privacy'
                ? 'border-primary text-primary'
                : 'border-transparent color-text-secondary hover:color-text-primary'
            }`}
            onClick={() => setTab('privacy')}
          >
            Política de Privacidade (LGPD)
          </button>
        </div>

        <div className="p-6 overflow-y-auto text-xs color-text-secondary space-y-4 leading-relaxed">
          {tab === 'terms' ? (
            <>
              <p className="m-0">
                <strong>1. Objeto e Natureza da Plataforma:</strong> O Equilibra é uma ferramenta SaaS
                de apoio à escuta organizacional e à gestão de fatores de risco psicossociais no
                âmbito da NR-1 (GRO/PGR) e NR-17. Os relatórios, matrizes e sugestões geradas têm
                caráter exclusivamente consultivo.
              </p>
              <p className="m-0">
                <strong>2. Responsabilidade Técnica:</strong> A interpretação dos resultados, a
                validação das medidas de controle (5W2H), a elaboração formal do PGR/AEP e eventuais
                decisões trabalhistas ou médicas são de responsabilidade exclusiva da organização
                contratante e de seu Responsável Técnico habilitado (CREA, CRM ou CRP). A plataforma
                não emite diagnóstico clínico individual nem laudo pericial automático.
              </p>
              <p className="m-0">
                <strong>3. Uso Adequado e Sigilo:</strong> É vedado ao contratante tentar identificar
                respondentes individuais ou contornar as regras de quórum mínimo (N &ge; 5) e
                supressão estatística da plataforma.
              </p>
              <p className="m-0">
                <strong>4. Assinaturas e Cancelamento:</strong> O acesso às funcionalidades pagas
                segue os limites do plano contratado (colaboradores, grupos, empresas e usuários).
                O cancelamento pode ser solicitado a qualquer momento, mantendo-se o acesso de
                consulta e exportação dos relatórios históricos durante o período vigente.
              </p>
            </>
          ) : (
            <>
              <p className="m-0">
                <strong>1. Base Legal e Papéis (Lei nº 13.709/2018 — LGPD):</strong> A organização
                contratante atua como Controladora dos dados de seus colaboradores e gestores; o
                Equilibra atua como Operador, tratando os dados estritamente para viabilizar as
                pesquisas de clima e fatores psicossociais.
              </p>
              <p className="m-0">
                <strong>2. Dados Coletados e Criptografia:</strong> Armazenamos dados cadastrais de
                gestores (nome, e-mail, senha derivada com scrypt) e lista de colaboradores para
                envio de convites (nome, e-mail e telefone criptografado com AES-256-GCM).
              </p>
              <p className="m-0">
                <strong>3. Anonimato por Desenho nas Respostas:</strong> As respostas submetidas não
                são vinculadas ao identificador do colaborador. A ordem de gravação é embaralhada e
                nenhum recorte com menos de 5 respondentes ou sobreposição inferior a 5 pessoas entre
                ciclos é divulgado.
              </p>
              <p className="m-0">
                <strong>4. Retenção, Expurgo e Direitos do Titular:</strong> O administrador pode
                configurar o prazo de retenção e executar o expurgo de respostas individuais brutas a
                qualquer tempo em Configurações &rarr; LGPD, preservando apenas os relatórios
                agregados anônimos. Solicitações de acesso, correção ou exclusão de conta podem ser
                feitas diretamente pelo titular ou administrador.
              </p>
            </>
          )}
        </div>

        <div className="px-6 py-3 border-t border-border bg-surface-subtle flex justify-end">
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
};
