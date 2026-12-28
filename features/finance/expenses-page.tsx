"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { CategoryDefinition, Expense, PaymentMethod, RecurringExpense } from "./types";
import { CardDashboard } from "./card-dashboard";
import type { CardDashboardData } from "./domain/card-dashboard";
import { defaultCardColor, logoBackground } from "./domain/card-appearance";

export type ExpenseListItem = ({ kind: "manual" } & Expense) | ({ kind: "recurring"; date: string } & RecurringExpense);
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateLabel = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
type Filters = { search: string; category: string; payment: string; kind: string; sort: string };

export function filterExpenses(entries: ExpenseListItem[], categories: CategoryDefinition[], methods: PaymentMethod[], filters: Filters) {
  const search = normalize(filters.search.trim());
  return entries.filter((item) => {
    const category = categories.find((category) => category.id === item.category);
    const method = methods.find((method) => method.id === item.paymentMethodId);
    return (filters.category === "all" || item.category === filters.category)
      && (filters.payment === "all" || (filters.payment === "unassigned" ? !item.paymentMethodId : item.paymentMethodId === filters.payment))
      && (filters.kind === "all" || item.kind === filters.kind)
      && (!search || normalize(`${item.description} ${category?.name || item.category} ${method?.name || ""} ${method?.lastFour || ""}`).includes(search));
  }).sort((a, b) => filters.sort === "highest" ? b.amount - a.amount : filters.sort === "lowest" ? a.amount - b.amount : b.date.localeCompare(a.date));
}

function ActionIcon({ remove = false }: { remove?: boolean }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{remove ? <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/> : <><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14v6Z"/></>}</svg>;
}

type Props = {
  entries: ExpenseListItem[];
  categories: CategoryDefinition[];
  methods: PaymentMethod[];
  available: number;
  monthLabel: string;
  dashboard: CardDashboardData;
  onAdd: () => void;
  onEdit: (item: ExpenseListItem) => void;
  onRemove: (item: ExpenseListItem) => void;
};

const initialFilters: Filters = { search: "", category: "all", payment: "all", kind: "all", sort: "recent" };

export function ExpensesPage({ entries, categories, methods, available, monthLabel, dashboard, onAdd, onEdit, onRemove }: Props) {
  const [filters, setFilters] = useState(initialFilters);
  const visible = useMemo(() => filterExpenses(entries, categories, methods, filters), [entries, categories, methods, filters]);
  const setFilter = (field: keyof Filters, value: string) => setFilters((current) => ({ ...current, [field]: value }));
  const total = entries.reduce((sum, item) => sum + item.amount, 0);
  const fixed = entries.filter((item) => item.kind === "recurring").reduce((sum, item) => sum + item.amount, 0);
  const meal = entries.filter((item) => item.source === "meal").reduce((sum, item) => sum + item.amount, 0);
  const filteredTotal = visible.reduce((sum, item) => sum + item.amount, 0);
  const hasFilters = filters.search || filters.category !== "all" || filters.payment !== "all" || filters.kind !== "all";
  const distribution = categories.map((category) => ({ ...category, total: entries.filter((item) => item.category === category.id).reduce((sum, item) => sum + item.amount, 0) })).filter((item) => item.total > 0).sort((a, b) => b.total - a.total);

  return <div className="expenses-workspace cards-workspace">
    <section className="expenses-metrics" aria-label="Resumo dos gastos do mês">
      <article className="expenses-metric-total"><span>Total gasto no mês</span><strong>{money.format(total)}</strong><small>{entries.length} lançamentos · {monthLabel}</small></article>
      <article><span>Gastos fixos</span><strong>{money.format(fixed)}</strong><small>Contas recorrentes ativas no mês</small></article>
      <article><span>Vale-alimentação utilizado</span><strong>{money.format(meal)}</strong><small>Separado dos gastos do salário</small></article>
      <article className={available < 0 ? "expenses-metric-negative" : ""}><span>Saldo livre</span><strong>{money.format(available)}</strong><small>Após gastos, planos e reservas</small></article>
    </section>

    <div className="expenses-main-grid">
      <section className="expenses-ledger" aria-labelledby="expenses-ledger-title">
        <div className="expenses-ledger-heading"><div><h2 id="expenses-ledger-title">Lançamentos</h2><p>Encontre, confira e organize suas saídas.</p></div><button className="primary-button" onClick={onAdd}>+ Novo gasto</button></div>
        <div className="expenses-search-row"><label className="expenses-search"><span>Buscar gasto</span><input type="search" value={filters.search} onChange={(event) => setFilter("search", event.target.value)} placeholder="Descrição, categoria ou cartão"/></label><label><span>Ordenar</span><select value={filters.sort} onChange={(event) => setFilter("sort", event.target.value)}><option value="recent">Mais recentes</option><option value="highest">Maior valor</option><option value="lowest">Menor valor</option></select></label></div>
        <div className="expenses-filter-row"><label><span>Categoria</span><select value={filters.category} onChange={(event) => setFilter("category", event.target.value)}><option value="all">Todas as categorias</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label><label><span>Pagamento</span><select value={filters.payment} onChange={(event) => setFilter("payment", event.target.value)}><option value="all">Todos os pagamentos</option><option value="unassigned">Sem cartão / conta informado</option>{methods.map((method) => <option value={method.id} key={method.id}>{method.name}{method.lastFour ? ` · ${method.lastFour}` : ""}</option>)}</select></label><label><span>Tipo</span><select value={filters.kind} onChange={(event) => setFilter("kind", event.target.value)}><option value="all">Todos os gastos</option><option value="manual">Avulsos</option><option value="recurring">Fixos</option></select></label></div>
        <div className="expenses-results" aria-live="polite"><span>{visible.length} {visible.length === 1 ? "lançamento" : "lançamentos"}<b>{money.format(filteredTotal)}</b></span>{hasFilters && <button className="text-button" onClick={() => setFilters(initialFilters)}>Limpar filtros</button>}</div>
        {visible.length === 0 ? <div className="expenses-empty"><span aria-hidden="true">↗</span><h3>{entries.length === 0 ? "Seu mês começa aqui" : "Nenhum gasto encontrado"}</h3><p>{entries.length === 0 ? "Registre seu primeiro gasto para acompanhar suas saídas." : "Tente outra busca ou ajuste os filtros acima."}</p><button className="text-button" onClick={entries.length === 0 ? onAdd : () => setFilters(initialFilters)}>{entries.length === 0 ? "Registrar primeiro gasto" : "Limpar filtros"}</button></div> :
          <table className="expenses-table"><thead><tr><th scope="col">Descrição</th><th scope="col">Pagamento</th><th scope="col">Valor</th><th scope="col"><span className="expenses-sr-only">Ações</span></th></tr></thead><tbody>{visible.map((item) => {
            const category = categories.find((category) => category.id === item.category);
            const method = methods.find((method) => method.id === item.paymentMethodId);
            return <tr key={`${item.kind}-${item.id}`}>
              <td className="expenses-description"><div className="expenses-description-content"><span className="expenses-category-dot" style={{ background: category?.color || "#8e9991" }}/><div><strong>{item.description}</strong><small>{dateLabel.format(new Date(`${item.date}T00:00:00Z`))} · {category?.name || item.category}{item.kind === "recurring" && <em>Fixo</em>}</small></div></div></td>
              <td className="expenses-payment"><div>{method && <span className="expenses-payment-mark" style={{ background: method.logoDataUrl ? logoBackground(method.logoColor) : method.color || method.logoColor || defaultCardColor(method.id) }}>{method.logoDataUrl && <Image src={method.logoDataUrl} alt="" width={22} height={22} unoptimized/>}</span>}<span>{method?.name || (item.source === "meal" ? "Vale-alimentação" : "Salário / conta")}{method?.lastFour && <small>Final {method.lastFour}</small>}</span></div></td>
              <td className="expenses-amount">− {money.format(item.amount)}</td>
              <td className="expenses-actions"><div><button type="button" onClick={() => onEdit(item)} aria-label={`Editar ${item.description}`} title="Editar gasto"><ActionIcon/></button><button type="button" onClick={() => onRemove(item)} aria-label={`${item.kind === "recurring" ? "Pular neste mês" : "Excluir"}: ${item.description}`} title={item.kind === "recurring" ? "Pular neste mês" : "Excluir gasto"}>{item.kind === "recurring" ? <span aria-hidden="true">↷</span> : <ActionIcon remove/>}</button></div></td>
            </tr>;
          })}</tbody></table>}
      </section>

      <aside className="expenses-insights" aria-label="Análise do mês">
        <section className="expenses-categories"><span className="eyebrow">PANORAMA DO MÊS</span><h2>Onde você gastou</h2><p>Participação de cada categoria no total.</p><div className="expenses-category-strip" aria-hidden="true">{distribution.map((item) => <i key={item.id} style={{ width: `${total ? item.total / total * 100 : 0}%`, background: item.color }}/>)}</div>{distribution.length === 0 ? <p>As categorias aparecem ao registrar um gasto.</p> : distribution.map((item) => <button type="button" className="expenses-category-item" key={item.id} onClick={() => setFilter("category", filters.category === item.id ? "all" : item.id)} aria-pressed={filters.category === item.id}><span><i style={{ background: item.color }}/>{item.name}</span><strong>{money.format(item.total)}<small>{total ? Math.round(item.total / total * 100) : 0}% do mês</small></strong></button>)}<small className="expenses-insight-note">Toque em uma categoria para filtrar a lista.</small></section>
        <Link className="expenses-wallet-link" href="/cartoes"><span>MINHA CARTEIRA</span><strong>Seus cartões, em detalhe <span aria-hidden="true">↗</span></strong><p>Confira limites, personalize as artes e compare seus cartões.</p></Link>
      </aside>
    </div>
    <details className="expenses-card-analysis"><summary><span>Análise dos cartões<small>Distribuição, comparação mensal e lançamentos por cartão</small></span><span className="expenses-details-chevron" aria-hidden="true">⌄</span></summary><CardDashboard data={dashboard}/></details>
  </div>;
}
