"use client";

import { useState } from "react";
import Link from "next/link";
import { CardFace } from "./card-face";
import { labelMonth } from "./domain/months";
import type { CardDashboardData } from "./domain/card-dashboard";
import type { ExpenseListItem } from "./expenses-page";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
type Props = {
  month: string; salary: number; spent: number; salarySpent: number; available: number; mealAllowance: number; mealSpent: number; planned: number; reserved: number;
  budget: { id: string; label: string; amount: number; color: string }[];
  entries: ExpenseListItem[];
  cards: CardDashboardData;
  alerts: { id: string; tone: string; label: string; title: string; detail: string; amount?: number }[];
  history: { monthSummaries: { month: string; spent: number; available: number; hasData: boolean }[]; previousHasData: boolean; previousMonth: string; spentDelta: number; spentDeltaPercent: number | null; averageAvailable: number; plannedUpcoming: number; categoryGrowth?: { name: string; delta: number } };
  report: { weekBuckets: { label: string; amount: number; isCurrent: boolean }[]; monthlyAverageSpent: number; bestMonthLabel: string | null; worstMonthLabel: string | null; projectedBalance: number };
  onExpense: () => void; onPlan: () => void; onGoal: () => void; onSalary: () => void; onMeal: () => void; onExport: () => void; onMonth: (month: string) => void;
};

export function OverviewPage({ month, salary, spent, salarySpent, available, mealAllowance, mealSpent, planned, reserved, budget, entries, cards, alerts, history, report, onExpense, onPlan, onGoal, onSalary, onMeal, onExport, onMonth }: Props) {
  const [allAlerts, setAllAlerts] = useState(false);
  const commitment = salarySpent + planned + reserved;
  const commitmentPercent = salary > 0 ? commitment / salary * 100 : 0;
  const chartMax = Math.max(...history.monthSummaries.map((item) => item.spent), 1);
  const weekMax = Math.max(...report.weekBuckets.map((item) => item.amount), 1);
  const budgetTotal = budget.reduce((sum, item) => sum + item.amount, 0);
  const recent = [...entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const warnings = alerts.filter((alert) => alert.tone !== "success");
  const comparison = !history.previousHasData ? "Registre mais meses para comparar" : history.spentDelta === 0 ? "Mesmo valor do mês anterior" : `${history.spentDelta > 0 ? "+" : "−"} ${money.format(Math.abs(history.spentDelta))} vs. mês anterior`;

  return <div className="overview-workspace cards-workspace">
    <section className={`overview-hero ${available < 0 ? "is-negative" : ""}`} aria-label="Saldo e ações do mês">
      <div className="overview-hero-balance"><span className="eyebrow">SEU MÊS, EM PERSPECTIVA</span><span>Saldo livre · {labelMonth(month)}</span><strong>{money.format(available)}</strong><p>{salary === 0 ? "Informe seu salário para acompanhar o orçamento." : available < 0 ? "Os gastos, planos e reservas ultrapassaram seu salário." : "O que sobra do salário após gastos, planos e reservas."}</p><div className="overview-hero-actions"><button onClick={onExpense}>+ Registrar gasto</button><button onClick={onPlan}>Planejar compra</button><button onClick={onGoal}>Criar reserva</button></div></div>
      <div className="overview-hero-budget"><div><span>Salário comprometido</span><strong>{salary > 0 ? `${Math.round(commitmentPercent)}%` : "Sem salário"}</strong></div><div className="overview-commitment-track"><i style={{ width: `${Math.min(commitmentPercent, 100)}%` }}/></div><small>{money.format(commitment)} em gastos, planos e reservas</small><dl><div><dt>Salário do mês</dt><dd>{money.format(salary)} <button onClick={onSalary} aria-label="Editar salário">Editar</button></dd></div><div><dt>Vale disponível</dt><dd>{money.format(mealAllowance - mealSpent)} <button onClick={onMeal} aria-label="Editar vale-alimentação">Editar</button></dd></div></dl><p>O vale-alimentação é acompanhado separadamente.</p></div>
    </section>

    <section className="overview-kpis" aria-label="Indicadores do mês"><Link href="/gastos"><span>Gastos realizados <i>↗</i></span><strong>{money.format(spent)}</strong><small>{entries.length} lançamentos · inclui vale</small></Link><Link href="/planejamento"><span>Compras planejadas <i>↗</i></span><strong>{money.format(planned)}</strong><small>Valor reservado para este mês</small></Link><Link href="/planejamento"><span>Reservas e objetivos <i>↗</i></span><strong>{money.format(reserved)}</strong><small>Separados do saldo livre</small></Link><article><span>Variação dos gastos</span><strong>{history.previousHasData && history.spentDeltaPercent !== null ? `${history.spentDeltaPercent > 0 ? "+" : ""}${history.spentDeltaPercent.toFixed(1).replace(".", ",")}%` : "Sem base"}</strong><small>{comparison}</small></article></section>

    <div className="overview-primary-grid">
      <article className="overview-surface overview-history"><div className="overview-section-heading"><div><h2>Seu ritmo de gastos</h2><p>Últimos seis meses · salário e vale</p></div><button className="text-button" onClick={onExport}>Exportar CSV ↓</button></div><div className="overview-chart-note"><span>Média dos meses com dados</span><strong>{money.format(report.monthlyAverageSpent)}</strong></div>
        <div className="overview-spend-chart">{history.monthSummaries.map((item) => <button key={item.month} className={item.month === month ? "current" : ""} onClick={() => onMonth(item.month)} aria-label={`${labelMonth(item.month)}: ${item.hasData ? money.format(item.spent) : "sem dados"}. Abrir mês.`} aria-pressed={item.month === month}><span className="overview-chart-value">{item.hasData ? money.format(item.spent) : "Sem dados"}</span><span className="overview-chart-column"><i style={{ height: `${item.spent / chartMax * 100}%` }}/></span><span className="overview-chart-month">{labelMonth(item.month).slice(0, 3)}</span></button>)}</div><p className="overview-chart-caption">Selecione uma barra para explorar o mês.</p>
      </article>
      <article className="overview-surface overview-attention"><div className="overview-section-heading"><div><h2>Vale sua atenção</h2><p>{warnings.length ? `${warnings.length} pontos para acompanhar` : "Um olhar sobre o seu orçamento"}</p></div><span className="overview-count">{warnings.length}</span></div><div className="overview-notices">{(allAlerts ? alerts : alerts.slice(0, 3)).map((alert) => <div key={alert.id} className={`overview-notice ${alert.tone}`}><span className="overview-notice-dot"/><div><small>{alert.label}</small><strong>{alert.title}</strong><p>{alert.detail}</p>{alert.amount !== undefined && <b>{money.format(alert.amount)}</b>}</div></div>)}</div>{alerts.length > 3 && <button className="text-button" onClick={() => setAllAlerts(!allAlerts)}>{allAlerts ? "Mostrar menos" : `Ver todos os ${alerts.length} avisos`}</button>}</article>
    </div>

    <div className="overview-secondary-grid">
      <article className="overview-surface"><div className="overview-section-heading"><div><h2>Destino do salário</h2><p>Gastos, planos, reservas e saldo livre</p></div></div><div className="overview-allocation-track" aria-hidden="true">{budget.map((item) => <i key={item.id} style={{ width: `${budgetTotal ? item.amount / budgetTotal * 100 : 0}%`, background: item.color }}/>)}</div>{budget.length === 0 ? <p className="overview-empty">Cadastre sua renda e seus primeiros gastos para visualizar a distribuição.</p> : <div className="overview-budget-list">{budget.map((item) => <div key={item.id}><span><i style={{ background: item.color }}/>{item.label}</span><strong>{money.format(item.amount)}</strong></div>)}</div>}{available < 0 && <p className="overview-budget-warning">{money.format(Math.abs(available))} acima do salário disponível.</p>}<Link className="text-button" href="/gastos">Explorar meus gastos →</Link></article>
      <article className="overview-surface"><div className="overview-section-heading"><div><h2>Últimos lançamentos</h2><p>Movimentações do mês selecionado</p></div><Link className="text-button" href="/gastos">Ver todos →</Link></div>{recent.length === 0 ? <div className="overview-empty"><p>Seu primeiro gasto aparece aqui.</p><button className="text-button" onClick={onExpense}>Registrar gasto</button></div> : recent.map((entry) => <div className="overview-recent-row" key={`${entry.kind}-${entry.id}`}><span>{date.format(new Date(`${entry.date}T00:00:00Z`))}</span><div><strong>{entry.description}</strong><small>{entry.kind === "recurring" ? "Gasto fixo" : "Gasto avulso"} · {entry.source === "meal" ? "Vale-alimentação" : "Salário / conta"}</small></div><b>− {money.format(entry.amount)}</b></div>)}</article>
    </div>

    <section className="overview-surface overview-wallet"><div className="overview-section-heading"><div><h2>Sua carteira</h2><p>Os cartões com maior gasto neste mês</p></div><Link className="text-button" href="/cartoes">Gerenciar cartões →</Link></div>{cards.cards.length === 0 ? <p className="overview-empty">Cadastre seus cartões para acompanhar cada compra na sua carteira.</p> : <div className="overview-wallet-grid">{cards.cards.slice(0, 3).map((card) => <Link href="/cartoes" key={card.method.id} aria-label={`Ver ${card.method.name} na carteira`}><CardFace method={card.method}/><div><span>Gasto no mês</span><strong>{money.format(card.total)}</strong></div></Link>)}</div>}</section>

    <details className="overview-more"><summary><span>Mais detalhes do mês<small>Semanas, histórico e compromissos futuros</small></span><span aria-hidden="true">⌄</span></summary><div className="overview-more-content"><section><h3>Gastos por período</h3><p>Intervalos de sete dias dentro do mês selecionado.</p>{report.weekBuckets.map((week) => <div className="overview-week-row" key={week.label}><span>{week.label}</span><span><i style={{ width: `${week.amount / weekMax * 100}%` }}/></span><strong>{money.format(week.amount)}</strong></div>)}</section><section><h3>Histórico e planejamento</h3><dl className="overview-detail-values"><div><dt>Saldo livre médio · seis meses</dt><dd>{money.format(history.averageAvailable)}</dd></div><div><dt>Melhor saldo registrado</dt><dd>{report.bestMonthLabel || "Sem histórico"}</dd></div><div><dt>Menor saldo registrado</dt><dd>{report.worstMonthLabel || "Sem histórico"}</dd></div><div><dt>Categoria com maior aumento</dt><dd>{history.previousHasData ? history.categoryGrowth?.name || "Sem aumento" : "Sem base anterior"}</dd></div><div><dt>Planos e parcelas futuras</dt><dd>{money.format(history.plannedUpcoming)}</dd></div><div><dt>Saldo atual menos planos futuros</dt><dd>{money.format(report.projectedBalance)}</dd></div></dl><p>Simulação com os planos cadastrados, sem somar salários futuros.</p></section></div></details>
  </div>;
}
