import React, { useEffect, useState, useCallback } from 'react';
import { get, post } from '../core/api';

interface Plan {
  id: string;
  name: string;
  amountCents: number;
  members: number;
  groups: number;
  users: number;
  organizations: number;
}

interface Subscription {
  id: string;
  plan: Plan;
  status: string;
  providerId?: string;
  checkoutUrl?: string;
  paidUntil?: string;
  createdAt?: string;
  syncedAt?: string;
}

interface BillingState {
  configured: boolean;
  mode: string;
  enforced: boolean;
  plans: Plan[];
  subscriptions: Subscription[];
}

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const BillingView: React.FC = () => {
  const [data, setData] = useState<BillingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await get<BillingState>('/management/billing');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar planos e assinaturas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const handleCheckout = async (planId: string) => {
    try {
      setBusyId(planId);
      setError(null);
      setNotice(null);
      const res = await post<{ url: string }>('/management/billing/checkout', { planId });
      if (res?.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
        setNotice('Checkout do Mercado Pago aberto em nova aba. Após pagar, clique em "Sincronizar Status".');
        await loadBilling();
      }
    } catch (err: any) {
      setError(err?.message || 'Não foi possível iniciar o checkout no Mercado Pago.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSync = async (subId: string) => {
    try {
      setBusyId(subId);
      setError(null);
      await post(`/management/billing/${subId}/sync`, {});
      setNotice('Status da assinatura sincronizado com o Mercado Pago.');
      await loadBilling();
    } catch (err: any) {
      setError(err?.message || 'Falha ao sincronizar assinatura.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (subId: string) => {
    if (!window.confirm('Tem certeza que deseja cancelar esta assinatura no Mercado Pago?')) return;
    try {
      setBusyId(subId);
      setError(null);
      await post(`/management/billing/${subId}/cancel`, {});
      setNotice('Assinatura cancelada.');
      await loadBilling();
    } catch (err: any) {
      setError(err?.message || 'Falha ao cancelar assinatura.');
    } finally {
      setBusyId(null);
    }
  };

  const activeSub = data?.subscriptions?.find((s) => s.paidUntil && Date.parse(s.paidUntil) > Date.now());

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Planos & Assinatura</h1>
          <p className="page-subtitle">Gerencie seu plano de consultoria ou empresa via Mercado Pago.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadBilling} disabled={loading}>
          <i className="fa-solid fa-rotate mr-1" aria-hidden="true" /> Atualizar
        </button>
      </div>

      {error && (
        <div className="notice-box notice-box--danger text-xs">
          <i className="fa-solid fa-triangle-exclamation notice-icon" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="notice-box notice-box--success text-xs">
          <i className="fa-solid fa-circle-check notice-icon" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {data && !data.enforced && (
        <div className="notice-box notice-box--info text-xs">
          <i className="fa-solid fa-circle-info notice-icon" aria-hidden="true" />
          <span>
            Ambiente em modo de prévia local (<code>BILLING_ENFORCE=false</code>). Configure as variáveis do Mercado Pago para cobrança real em produção.
          </span>
        </div>
      )}

      {data && !data.configured && (
        <div className="notice-box notice-box--warning text-xs">
          <i className="fa-solid fa-key notice-icon" aria-hidden="true" />
          <span>
            Mercado Pago ainda não configurado no servidor (<code>MERCADOPAGO_ACCESS_TOKEN</code>, <code>MERCADOPAGO_WEBHOOK_SECRET</code>, <code>APP_URL</code>).
          </span>
        </div>
      )}

      {loading && (
        <div className="skeleton h-24 rounded-xl" aria-hidden="true" />
      )}
      {!loading && activeSub && (
        <div className="card p-5 bg-surface border border-success-border flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="badge badge-success text-[10px]">Assinatura Ativa</span>
            <h2 className="text-base font-bold m-0">{activeSub.plan.name}</h2>
            <p className="text-xs color-text-secondary m-0">
              Válida até {new Date(activeSub.paidUntil!).toLocaleDateString('pt-BR')} • Status: {activeSub.status}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleSync(activeSub.id)}
              disabled={busyId === activeSub.id}
            >
              Sincronizar
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm color-danger"
              onClick={() => handleCancel(activeSub.id)}
              disabled={busyId === activeSub.id}
            >
              Cancelar Assinatura
            </button>
          </div>
        </div>
      )}

      {/* Grid de Planos */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6" role="status" aria-label="Carregando planos">
          {[1, 2, 3].map((index) => <div key={index} className="skeleton h-64 rounded-xl" />)}
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {(data?.plans || []).map((plan) => {
          const isCurrent = activeSub?.plan?.id === plan.id;
          return (
            <div
              key={plan.id}
              className={`card p-5 bg-surface flex flex-col justify-between space-y-5 ${
                plan.id === 'popular' ? 'border-2 border-primary' : 'border border-border'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base m-0">{plan.name}</h3>
                  {isCurrent && <span className="badge badge-success text-[10px]">Atual</span>}
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-bold">{formatBRL(plan.amountCents)}</span>
                  <span className="text-xs color-text-muted">/mês</span>
                </div>
                <ul className="space-y-1.5 text-xs color-text-secondary list-none p-0 m-0">
                  <li><i className="fa-solid fa-building mr-2 text-primary" aria-hidden="true" />Até {plan.organizations} {plan.organizations === 1 ? 'empresa' : 'empresas'}</li>
                  <li><i className="fa-solid fa-users mr-2 text-primary" aria-hidden="true" />Até {plan.members} colaboradores</li>
                  <li><i className="fa-solid fa-layer-group mr-2 text-primary" aria-hidden="true" />Até {plan.groups} GHEs / grupos</li>
                  <li><i className="fa-solid fa-user-shield mr-2 text-primary" aria-hidden="true" />Até {plan.users} usuários gestores</li>
                </ul>
              </div>

              <button
                type="button"
                className={`btn w-full btn-sm font-semibold ${isCurrent ? 'btn-secondary' : 'btn-primary'}`}
                disabled={busyId === plan.id || isCurrent}
                onClick={() => handleCheckout(plan.id)}
              >
                {busyId === plan.id ? 'Abrindo Mercado Pago...' : isCurrent ? 'Plano Ativo' : 'Assinar com Mercado Pago'}
              </button>
            </div>
          );
        })}
      </div>
      )}

      {/* Histórico de Assinaturas / Checkouts */}
      {!loading && (data?.subscriptions || []).length > 0 && (
        <div className="card p-5 bg-surface border border-border space-y-3">
          <h3 className="font-semibold text-sm m-0">Histórico de Assinaturas & Checkouts</h3>
          <div className="space-y-2">
            {data!.subscriptions.map((sub) => (
              <div key={sub.id} className="p-3 bg-surface-subtle rounded-lg border border-border flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <strong className="color-text-primary">{sub.plan?.name}</strong>
                  <span className="ml-2 badge badge-neutral text-[10px]">{sub.status}</span>
                  {sub.paidUntil && (
                    <span className="ml-2 color-text-muted">Até {new Date(sub.paidUntil).toLocaleDateString('pt-BR')}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {sub.checkoutUrl && sub.status === 'pending' && (
                    <a href={sub.checkoutUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-xs no-underline">
                      Pagar no Mercado Pago
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    disabled={busyId === sub.id}
                    onClick={() => handleSync(sub.id)}
                  >
                    Sincronizar
                  </button>
                  {['pending', 'authorized'].includes(sub.status) && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs color-danger"
                      disabled={busyId === sub.id}
                      onClick={() => handleCancel(sub.id)}
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
