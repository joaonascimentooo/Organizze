"use client";

import { useState } from "react";
import { CardFace } from "./card-face";
import { defaultCardColor } from "./domain/card-appearance";
import type { CardDashboardData } from "./domain/card-dashboard";
import { labelMonth } from "./domain/months";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const colorOf = (card: CardDashboardData["cards"][number]) => card.method.color || card.method.logoColor || defaultCardColor(card.method.id);

export function CardDashboard({ data }: { data: CardDashboardData }) {
  const [selectedId, setSelectedId] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const selected = data.cards.find((card) => card.method.id === selectedId);
  const scope = selected ? [selected] : data.cards;
  const total = data.cards.reduce((sum, card) => sum + card.total, 0);
  const scopedTotal = scope.reduce((sum, card) => sum + card.total, 0);
  const previousTotal = scope.reduce((sum, card) => sum + card.previousTotal, 0);
  const entries = scope.flatMap((card) => card.entries.map((entry) => ({ ...entry, method: card.method }))).sort((a, b) => b.date.localeCompare(a.date));
  const fixedTotal = entries.filter((entry) => entry.recurring).reduce((sum, entry) => sum + entry.amount, 0);
  const featured = selected || data.cards.find((card) => card.total > 0) || data.cards[0];
  const categories = new Map<string, number>();
  for (const entry of entries) categories.set(entry.category, (categories.get(entry.category) || 0) + entry.amount);
  const categoryRanking = [...categories.entries()].sort((a, b) => b[1] - a[1]);
  let position = 0;
  const segments = data.cards.filter((card) => card.total > 0).map((card) => {
    const start = position;
    position += card.total / total * 100;
    return `${colorOf(card)} ${start}% ${position}%`;
  });
  const difference = scopedTotal - previousTotal;
  const comparison = !data.hasPrevious ? "Sem histórico do mês anterior" : previousTotal > 0 ? `${difference > 0 ? "+" : ""}${percent.format(difference / previousTotal * 100)}% em relação ao mês anterior` : scopedTotal > 0 ? "Sem gastos nos cartões no mês anterior" : "Nenhum gasto nos dois meses";

  return <section className="card-dashboard" aria-label="Dashboard de gastos nos cartões">
    <div className="card-dashboard-heading"><div><span className="eyebrow">RAIO-X DA CARTEIRA</span><h2>Gastos por cartão</h2><p>{labelMonth(data.month)} · seus cartões, suas cores, seus números.</p></div><label>Explorar cartão<select value={selected?.method.id || "all"} onChange={(event) => { setSelectedId(event.target.value); setShowAll(false); }}><option value="all">Todos os cartões</option>{data.cards.map((card) => <option key={card.method.id} value={card.method.id}>{card.method.name}{card.method.lastFour ? ` · ${card.method.lastFour}` : ""}</option>)}</select></label></div>
    <div className="card-dashboard-metrics" aria-live="polite">
      <article className="card-metric-primary"><span>{selected ? "Gastos neste cartão" : "Total nos cartões"}</span><strong>{money.format(scopedTotal)}</strong><small>{comparison}</small></article>
      <article><span>Lançamentos</span><strong>{entries.length}</strong><small>{scope.filter((card) => card.entries.length > 0).length} cartões com movimento</small></article>
      <article><span>Valor médio por lançamento</span><strong>{money.format(entries.length ? scopedTotal / entries.length : 0)}</strong><small>Inclui gastos avulsos e fixos</small></article>
      <article><span>Gastos fixos</span><strong>{money.format(fixedTotal)}</strong><small>{scopedTotal ? percent.format(fixedTotal / scopedTotal * 100) : 0}% do total selecionado</small></article>
    </div>

    <div className="card-dashboard-analysis">
      <article className="card-distribution"><div className="card-section-title"><div><h3>Onde você mais gasta</h3><p>Participação no total de todos os cartões</p></div><span>{data.cards.length} cartões</span></div>
        <div className="card-distribution-body"><div className="card-distribution-ring" role="img" aria-label={`Distribuição de ${money.format(total)} entre os cartões. Valores detalhados na lista.`} style={{ background: total > 0 ? `conic-gradient(${segments.join(",")})` : "var(--card-border)" }}><div><small>Total do mês</small><strong>{money.format(total)}</strong></div></div>
          <div className="card-ranking">{data.cards.length === 0 ? <p className="card-dashboard-empty">Cadastre seu primeiro cartão abaixo para começar.</p> : data.cards.map((card, index) => <button type="button" key={card.method.id} className={`card-ranking-row ${selected?.method.id === card.method.id ? "selected" : ""}`} aria-pressed={selected?.method.id === card.method.id} onClick={() => { setSelectedId(card.method.id); setShowAll(false); }}>
            <span className="card-ranking-position">{String(index + 1).padStart(2, "0")}</span><span className="card-ranking-art" aria-hidden="true"><CardFace method={card.method}/></span><span className="card-ranking-info"><strong>{card.method.name}</strong><small>{card.method.lastFour ? `Final ${card.method.lastFour} · ` : ""}{card.entries.length} lançamentos</small><span className="card-ranking-track"><i style={{ width: `${total ? card.total / total * 100 : 0}%`, background: colorOf(card) }}/></span></span><span className="card-ranking-amount"><strong>{money.format(card.total)}</strong><small>{total ? percent.format(card.total / total * 100) : 0}%</small></span>
          </button>)}</div></div>
        {selected && <button className="text-button" type="button" onClick={() => { setSelectedId("all"); setShowAll(false); }}>Voltar ao resumo de todos os cartões</button>}
      </article>

      <article className="card-spotlight"><div className="card-section-title"><div><h3>{selected ? "Seu cartão em detalhe" : "Destaque do mês"}</h3><p>{selected ? "Acompanhe os lançamentos selecionados" : total > 0 ? "O cartão com maior valor registrado" : "Pronto para suas próximas compras"}</p></div></div>
        {featured ? <><CardFace method={featured.method}/><div className="card-spotlight-values"><div><span>{labelMonth(data.month)}</span><strong>{money.format(featured.total)}</strong></div><div><span>{labelMonth(data.previousMonth)}</span><strong>{data.hasPrevious ? money.format(featured.previousTotal) : "Sem histórico"}</strong></div></div><p className="card-spotlight-share">{total ? percent.format(featured.total / total * 100) : 0}% dos gastos nos cartões neste mês</p></> : <p className="card-dashboard-empty">As cores e a logo que você escolher vão aparecer aqui.</p>}
      </article>
    </div>

    <div className="card-dashboard-details">
      <article className="card-transactions"><div className="card-section-title"><div><h3>{selected ? `Lançamentos · ${selected.method.name}` : "Últimos lançamentos"}</h3><p>{selected ? "Gastos deste cartão no mês selecionado" : "Movimentações dos seus cartões no mês"}</p></div><span>{entries.length} registros</span></div>
        {entries.length === 0 ? <p className="card-dashboard-empty">Nenhum gasto neste período. Registre uma compra para acompanhar os detalhes.</p> : <><div className="card-transactions-list">{(showAll ? entries : entries.slice(0, 6)).map((entry) => <div className="card-transaction" key={entry.id}><span className="card-transaction-date">{date.format(new Date(`${entry.date}T00:00:00Z`))}</span><div><strong>{entry.description}</strong><small>{entry.method.name} · {entry.category}{entry.recurring ? " · Fixo" : ""}</small></div><b>{money.format(entry.amount)}</b></div>)}</div>{entries.length > 6 && <button className="text-button" type="button" onClick={() => setShowAll(!showAll)}>{showAll ? "Mostrar menos" : `Ver todos os ${entries.length} lançamentos`}</button>}</>}
      </article>
      <article className="card-category-analysis"><div className="card-section-title"><div><h3>Gastos por categoria</h3><p>{selected ? selected.method.name : "Todos os cartões"}</p></div></div>{categoryRanking.length === 0 ? <p className="card-dashboard-empty">As categorias aparecem com os primeiros gastos.</p> : categoryRanking.slice(0, 5).map(([name, amount]) => <div className="card-category-row" key={name}><div><span>{name}</span><strong>{money.format(amount)}</strong></div><div className="card-ranking-track"><i style={{ width: `${scopedTotal ? amount / scopedTotal * 100 : 0}%`, background: selected ? colorOf(selected) : "#85aa92" }}/></div><small>{scopedTotal ? percent.format(amount / scopedTotal * 100) : 0}% do total</small></div>)}</article>
    </div>
    <p className="cards-footnote">Somente lançamentos vinculados a cartões de crédito, débito ou alimentação, incluindo fixos ativos. {data.unassignedTotal > 0 && `${money.format(data.unassignedTotal)} sem cartão ou conta informados ficam fora deste comparativo. `}Os valores representam os registros do mês, não a fatura bancária.</p>
  </section>;
}
