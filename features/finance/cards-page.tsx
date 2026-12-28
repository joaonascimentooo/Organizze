"use client";

import { useState } from "react";
import { CardDashboard } from "./card-dashboard";
import type { CardDashboardData } from "./domain/card-dashboard";
import { CardFace } from "./card-face";
import type { PaymentMethod } from "./types";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const typeNames = { credit: "Crédito", debit: "Débito", meal: "Alimentação", pix: "Pix", cash: "Dinheiro" };
const isCard = (method: PaymentMethod) => ["credit", "debit", "meal"].includes(method.type);

function CardSymbol() {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>;
}

type Props = {
  spending: { method: PaymentMethod; total: number }[];
  monthLabel: string;
  dashboard: CardDashboardData;
  onAdd: () => void;
  onEdit: (method: PaymentMethod) => void;
  onExpense: (method: PaymentMethod) => void;
  onRemove: (method: PaymentMethod) => void;
};

export function CardsPage({ spending, monthLabel, dashboard, onAdd, onEdit, onExpense, onRemove }: Props) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const visible = spending.filter(({ method }) => (filter === "all" || (filter === "other" ? !isCard(method) : method.type === filter))
    && `${method.name} ${method.lastFour || ""}`.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));

  return <div className="cards-workspace">
    <section id="my-card-collection" className="cards-collection" aria-label="Cartões e contas cadastrados">
      <div className="cards-collection-controls"><label className="cards-search"><span>Buscar cartão</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome ou últimos 4 dígitos"/></label><button type="button" className="primary-button" onClick={onAdd}>+ Novo cartão</button></div>
      <div className="cards-filters" aria-label="Filtrar meios de pagamento">{[{ id: "all", label: "Todos" }, { id: "credit", label: "Crédito" }, { id: "debit", label: "Débito" }, { id: "meal", label: "Alimentação" }, { id: "other", label: "Outros" }].map((item) => <button type="button" key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}</div>

      {spending.length === 0 ? <div className="cards-empty"><CardSymbol/><h3>Sua carteira começa aqui</h3><p>Adicione seu primeiro cartão e saiba para onde vai cada compra.</p><button className="primary-button" onClick={onAdd}>Cadastrar meu primeiro cartão</button></div> : visible.length === 0 ? <div className="cards-empty"><h3>Nenhum cartão encontrado</h3><p>Tente outro nome ou tipo de pagamento.</p><button className="text-button" onClick={() => { setFilter("all"); setSearch(""); }}>Limpar filtros</button></div> : <div className="cards-collection-grid">{visible.map(({ method, total: used }) => {
        const hasLimit = method.type === "credit" && Boolean(method.creditLimit && method.creditLimit > 0);
        const percentage = hasLimit ? Math.min(used / method.creditLimit! * 100, 100) : 0;
        return <article className="payment-tile" key={method.id}>
          <CardFace method={method}/>
          <div className="payment-tile-body"><div className="payment-tile-spent"><span>Gasto no mês</span><strong>{money.format(used)}</strong></div>
            {method.type === "credit" ? <>
              <div className="payment-tile-limit"><span>Limite cadastrado</span><strong>{hasLimit ? money.format(method.creditLimit!) : "Não informado"}</strong></div>
              {hasLimit && <><div className={`payment-tile-track ${used > method.creditLimit! ? "over-limit" : ""}`} role="meter" aria-label={`Gastos do mês em relação ao limite de ${method.name}`} aria-valuenow={Math.round(percentage)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percentage}%` }}/></div><small className="payment-tile-limit-note">{used > method.creditLimit! ? `${money.format(used - method.creditLimit!)} acima do limite nos lançamentos do mês` : `${Math.round(percentage)}% do limite em gastos neste mês`}</small></>}
              <div className="payment-tile-dates"><span>Fechamento<strong>{method.closingDay ? `Dia ${method.closingDay}` : "Não informado"}</strong></span><span>Vencimento<strong>{method.dueDay ? `Dia ${method.dueDay}` : "Não informado"}</strong></span></div>
            </> : <p className="payment-tile-note">{typeNames[method.type]} · total dos lançamentos de {monthLabel}.</p>}
          </div>
          <div className="payment-tile-actions"><button type="button" className="payment-tile-add" onClick={() => onExpense(method)} aria-label={`Registrar gasto em ${method.name}`}>+ Registrar gasto</button><button type="button" onClick={() => onEdit(method)} aria-label={`Editar ${method.name}`}>Editar</button><button type="button" className="payment-tile-remove" onClick={() => onRemove(method)} aria-label={`Excluir ${method.name}`} title="Excluir"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></div>
        </article>;
      })}</div>}
      <p className="cards-footnote">Os valores acompanham os lançamentos do mês selecionado. Não representam a fatura ou o limite disponível informado pelo banco.</p>
    </section>
    <CardDashboard data={dashboard}/>
  </div>;
}
