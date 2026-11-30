import React, { useState } from 'react';
import { post } from '../core/api';

const STEPS = [
  { title: 'Identificação', description: 'Como identificamos esta empresa?', icon: 'fa-building' },
  { title: 'Atividade', description: 'Entenda o trabalho realizado', icon: 'fa-industry' },
  { title: 'Rotina', description: 'Como o trabalho acontece no dia a dia?', icon: 'fa-clock' },
  { title: 'Estrutura', description: 'Organize os grupos das pesquisas', icon: 'fa-sitemap' },
  { title: 'Revisão', description: 'Confira antes de salvar', icon: 'fa-circle-check' },
];
const SECTORS = ['Agricultura', 'Comércio', 'Construção', 'Educação', 'Indústria', 'Logística', 'Saúde', 'Serviços', 'Tecnologia', 'Outro'];
const RANGES = [
  ['1-19', '1 a 19 pessoas'], ['20-99', '20 a 99 pessoas'], ['100-499', '100 a 499 pessoas'],
  ['500-999', '500 a 999 pessoas'], ['1000+', '1.000 ou mais'], ['unknown', 'Ainda não sei'],
];
const SHIFT_OPTIONS = ['Comercial', 'Turnos diurnos', 'Turnos noturnos', 'Revezamento', 'Escala variável'];
const PRACTICES = ['CIPA atuante', 'Canal de escuta', 'Ações de saúde', 'Avaliação de riscos', 'Treinamento de lideranças'];

type Context = {
  sector: string; mainActivity: string; employeeRange: string; workModel: string;
  shifts: string[]; seasonality: string; recentChanges: string; preventionPractices: string[];
};
const initialContext: Context = {
  sector: '', mainActivity: '', employeeRange: '', workModel: '', shifts: [],
  seasonality: '', recentChanges: '', preventionPractices: [],
};

interface OnboardingViewProps { onComplete: () => void; onSkip?: () => void; initialCompanyName?: string }

export const OnboardingView: React.FC<OnboardingViewProps> = ({ onComplete, onSkip, initialCompanyName = '' }) => {
  const [step, setStep] = useState(0);
  const [companyName, setCompanyName] = useState(initialCompanyName);
  const [cnpj, setCnpj] = useState('');
  const [context, setContext] = useState<Context>(initialContext);
  const [groups, setGroups] = useState<string[]>([]);
  const [newGroup, setNewGroup] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const update = (key: keyof Context, value: string | string[]) => setContext((current) => ({ ...current, [key]: value }));
  const toggle = (key: 'shifts' | 'preventionPractices', value: string) => {
    const current = context[key];
    update(key, current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  };
  const addGroup = () => {
    const value = newGroup.trim();
    if (value && !groups.some((group) => group.toLocaleLowerCase('pt-BR') === value.toLocaleLowerCase('pt-BR'))) {
      setGroups((current) => [...current, value]);
      setNewGroup('');
    }
  };

  const next = () => {
    setError('');
    if (step === 0 && !companyName.trim()) return setError('Informe o nome da empresa.');
    if (step === 1 && (!context.sector || context.mainActivity.trim().length < 20 || !context.employeeRange)) {
      return setError('Escolha o ramo, a faixa de pessoas e descreva a atividade com pelo menos 20 caracteres.');
    }
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  const finish = async () => {
    setSaving(true); setError('');
    try {
      await post('/onboarding', { companyName: companyName.trim(), cnpj, context, groups: groups.length ? groups : ['Geral'] });
      onComplete();
    } catch (cause: any) {
      setError(cause?.message || 'Não foi possível salvar o cadastro. Confira os dados e tente novamente.');
    } finally { setSaving(false); }
  };

  const choice = (label: string, selected: boolean, onClick: () => void) => (
    <button key={label} type="button" className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`} onClick={onClick} aria-pressed={selected}>
      {selected && <i className="fa-solid fa-check mr-1" aria-hidden="true" />}{label}
    </button>
  );

  return (
    <main className="min-h-screen bg-surface-subtle flex items-center justify-center px-4 py-8">
      <section className="w-full max-w-2xl space-y-6" aria-labelledby="onboarding-title">
        <header className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-primary text-white text-xl mb-3"><i className="fa-solid fa-scale-balanced" aria-hidden="true" /></div>
          <h1 id="onboarding-title" className="text-2xl font-bold color-text-primary tracking-tight m-0">Conheça sua empresa</h1>
          <p className="text-sm color-text-secondary mt-2">Estas informações dão contexto às pesquisas e ajudam a interpretar os resultados.</p>
        </header>

        <nav aria-label="Etapas do cadastro" className="flex items-center gap-2">
          {STEPS.map((item, index) => <React.Fragment key={item.title}>
            <button type="button" onClick={() => index < step && setStep(index)} className={`w-8 h-8 shrink-0 rounded-full border flex items-center justify-center leading-none text-xs font-semibold transition-colors ${index <= step ? 'bg-primary border-primary text-white' : 'bg-surface border-border color-text-muted'}`} aria-label={`${index + 1}. ${item.title}`} aria-current={index === step ? 'step' : undefined}>
              {index < step ? <i className="fa-solid fa-check" aria-hidden="true" /> : index + 1}
            </button>
            {index < STEPS.length - 1 && <div className={`h-0.5 flex-1 ${index < step ? 'bg-primary' : 'bg-border'}`} />}
          </React.Fragment>)}
        </nav>

        <section className="card p-5 sm:p-7 bg-surface border border-border shadow-sm space-y-5" aria-live="polite">
          <header className="flex items-center gap-3 pb-4 border-b border-border">
            <div className="w-10 h-10 rounded-xl bg-primary-subtle flex items-center justify-center text-primary"><i className={`fa-solid ${STEPS[step].icon}`} aria-hidden="true" /></div>
            <div><p className="text-[11px] color-text-muted m-0">ETAPA {step + 1} DE {STEPS.length}</p><h2 className="text-base font-bold color-text-primary m-0">{STEPS[step].title}</h2><p className="text-xs color-text-secondary m-0">{STEPS[step].description}</p></div>
          </header>
          {error && <div role="alert" className="p-3 bg-danger-subtle border border-danger rounded-lg text-sm text-danger">{error}</div>}

          {step === 0 && <div className="space-y-4">
            <label className="block"><span className="label text-sm font-semibold block mb-1.5">Nome da empresa *</span><input className="input w-full" autoFocus value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="Ex.: Metalúrgica Horizonte" /></label>
            <label className="block"><span className="label text-sm font-semibold block mb-1.5">CNPJ <span className="font-normal color-text-muted">(opcional)</span></span><input className="input w-full" autoCapitalize="characters" value={cnpj} onChange={(event) => setCnpj(event.target.value)} placeholder="00.000.000/0001-00 ou alfanumérico" /></label>
            <p className="text-xs color-text-muted m-0">O CNPJ serve para identificar a empresa. Ele não aparece nos relatórios das pesquisas.</p>
          </div>}

          {step === 1 && <div className="space-y-5">
            <fieldset><legend className="label text-sm font-semibold mb-2">Ramo de atuação *</legend><div className="flex flex-wrap gap-2">{SECTORS.map((item) => choice(item, context.sector === item, () => update('sector', item)))}</div></fieldset>
            <label className="block"><span className="label text-sm font-semibold block mb-1.5">O que a empresa faz no dia a dia? *</span><textarea className="input w-full min-h-24" maxLength={2000} value={context.mainActivity} onChange={(event) => update('mainActivity', event.target.value)} placeholder="Descreva os principais serviços, produtos ou atividades das equipes." /><span className="text-xs color-text-muted">{context.mainActivity.length}/2000 · mínimo 20 caracteres</span></label>
            <fieldset><legend className="label text-sm font-semibold mb-2">Pessoas que trabalham na empresa *</legend><div className="flex flex-wrap gap-2">{RANGES.map(([value, label]) => choice(label, context.employeeRange === value, () => update('employeeRange', value)))}</div></fieldset>
          </div>}

          {step === 2 && <div className="space-y-5">
            <label className="block"><span className="label text-sm font-semibold block mb-1.5">Como o trabalho é organizado?</span><select className="input w-full" value={context.workModel} onChange={(event) => update('workModel', event.target.value)}><option value="">Selecione, se souber</option>{['Presencial', 'Híbrido', 'Remoto', 'Operação externa', 'Misto entre equipes'].map((item) => <option key={item}>{item}</option>)}</select></label>
            <fieldset><legend className="label text-sm font-semibold mb-2">Horários e turnos</legend><div className="flex flex-wrap gap-2">{SHIFT_OPTIONS.map((item) => choice(item, context.shifts.includes(item), () => toggle('shifts', item)))}</div></fieldset>
            <label className="block"><span className="label text-sm font-semibold block mb-1.5">Há épocas de maior movimento?</span><textarea className="input w-full min-h-20" maxLength={2000} value={context.seasonality} onChange={(event) => update('seasonality', event.target.value)} placeholder="Ex.: datas comerciais, safra, fechamento mensal. Se não houver, deixe em branco." /><span className="text-xs color-text-muted">{context.seasonality.length}/2000</span></label>
            <label className="block"><span className="label text-sm font-semibold block mb-1.5">Mudanças recentes no trabalho</span><textarea className="input w-full min-h-20" maxLength={2000} value={context.recentChanges} onChange={(event) => update('recentChanges', event.target.value)} placeholder="Ex.: mudança de liderança, equipe, processo ou horário. Campo opcional." /><span className="text-xs color-text-muted">{context.recentChanges.length}/2000</span></label>
            <fieldset><legend className="label text-sm font-semibold mb-2">Práticas que já existem</legend><div className="flex flex-wrap gap-2">{PRACTICES.map((item) => choice(item, context.preventionPractices.includes(item), () => toggle('preventionPractices', item)))}</div></fieldset>
          </div>}

          {step === 3 && <div className="space-y-4">
            <p className="text-sm color-text-secondary m-0">Separe pessoas que fazem trabalhos parecidos. Isso ajuda a comparar resultados com contexto justo. Os relatórios exigem pelo menos 5 respostas por recorte.</p>
            <div className="flex gap-2"><input className="input flex-1" value={newGroup} onChange={(event) => setNewGroup(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && (event.preventDefault(), addGroup())} placeholder="Ex.: Atendimento, Produção, Motoristas" aria-label="Nome do setor ou grupo" /><button type="button" className="btn btn-secondary" onClick={addGroup}><i className="fa-solid fa-plus mr-1" aria-hidden="true" />Adicionar</button></div>
            {groups.length > 0 ? <ul className="flex flex-wrap gap-2 p-0 m-0 list-none">{groups.map((name) => <li key={name}><span className="badge badge-primary">{name}</span><button type="button" className="btn btn-ghost btn-xs ml-1" onClick={() => setGroups((current) => current.filter((group) => group !== name))} aria-label={`Remover ${name}`}><i className="fa-solid fa-xmark" aria-hidden="true" /></button></li>)}</ul> : <div className="p-4 rounded-lg border border-border bg-surface-subtle text-sm color-text-secondary">Sem grupos agora? Um grupo “Geral” será criado. Você pode organizar equipes depois.</div>}
          </div>}

          {step === 4 && <div className="space-y-4">
            <div className="rounded-xl border border-border p-4"><p className="font-semibold color-text-primary m-0">{companyName}</p><p className="text-sm color-text-secondary mt-1 mb-0">{context.sector} · {RANGES.find(([value]) => value === context.employeeRange)?.[1]}</p><p className="text-sm color-text-primary mt-3 mb-0">{context.mainActivity}</p></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><div className="rounded-xl border border-border p-4"><p className="text-xs font-semibold color-text-muted uppercase m-0">Rotina</p><p className="text-sm color-text-primary mt-2 mb-0">{[context.workModel, ...context.shifts].filter(Boolean).join(' · ') || 'Sem detalhes informados'}</p></div><div className="rounded-xl border border-border p-4"><p className="text-xs font-semibold color-text-muted uppercase m-0">Grupos iniciais</p><p className="text-sm color-text-primary mt-2 mb-0">{groups.join(', ') || 'Geral'}</p></div></div>
            <p className="text-xs color-text-muted m-0">O contexto ajuda a interpretar as respostas. Ele não altera as perguntas nem identifica colaboradores nos resultados.</p>
          </div>}
        </section>

        <footer className="flex items-center justify-between gap-3">
          <div>{step === 0 && onSkip && <button type="button" className="btn btn-ghost btn-sm color-text-muted" onClick={onSkip}>Preencher depois</button>}{step > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(''); setStep((current) => current - 1); }}><i className="fa-solid fa-arrow-left mr-1" aria-hidden="true" />Voltar</button>}</div>
          {step < STEPS.length - 1 ? <button type="button" className="btn btn-primary" onClick={next}>Continuar <i className="fa-solid fa-arrow-right ml-1" aria-hidden="true" /></button> : <button type="button" className="btn btn-primary" onClick={finish} disabled={saving}>{saving ? <><i className="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true" />Salvando empresa…</> : <>Salvar e continuar <i className="fa-solid fa-check ml-1" aria-hidden="true" /></>}</button>}
        </footer>
      </section>
    </main>
  );
};
