import type { CategoryDefinition, MonthData, PaymentMethod, RecurringExpense } from "../types";
import { installmentDate, shiftMonth } from "./months";

export type CardTransaction = { id: string; description: string; amount: number; date: string; category: string; paymentMethodId?: string; recurring: boolean };

function transactions(data: MonthData | undefined, recurring: RecurringExpense[], month: string, categories: CategoryDefinition[]): CardTransaction[] {
  const categoryName = (id: string) => categories.find((category) => category.id === id)?.name || id;
  return [
    ...(data?.expenses || []).map((expense) => ({ id: `expense-${expense.id}`, description: expense.description, amount: expense.amount, date: expense.date, category: categoryName(expense.category), paymentMethodId: expense.paymentMethodId, recurring: false })),
    ...recurring.filter((expense) => expense.startsInMonth <= month && !expense.skippedMonths?.includes(month)).map((expense) => ({ id: `recurring-${expense.id}`, description: expense.description, amount: expense.amount, date: installmentDate(month, expense.day), category: categoryName(expense.category), paymentMethodId: expense.paymentMethodId, recurring: true })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

export function buildCardDashboard(methods: PaymentMethod[], data: MonthData, history: Record<string, MonthData>, recurring: RecurringExpense[], month: string, categories: CategoryDefinition[]) {
  const previousMonth = shiftMonth(month, -1);
  const current = transactions(data, recurring, month, categories);
  const previous = transactions(history[previousMonth], recurring, previousMonth, categories);
  const cards = methods.filter((method) => ["credit", "debit", "meal"].includes(method.type)).map((method) => {
    const entries = current.filter((entry) => entry.paymentMethodId === method.id);
    const previousEntries = previous.filter((entry) => entry.paymentMethodId === method.id);
    return { method, entries, total: entries.reduce((sum, item) => sum + item.amount, 0), previousTotal: previousEntries.reduce((sum, item) => sum + item.amount, 0) };
  }).sort((a, b) => b.total - a.total || a.method.name.localeCompare(b.method.name));
  return { cards, month, previousMonth, hasPrevious: Boolean(history[previousMonth]) || previous.length > 0, unassignedTotal: current.filter((entry) => !entry.paymentMethodId).reduce((sum, entry) => sum + entry.amount, 0) };
}

export type CardDashboardData = ReturnType<typeof buildCardDashboard>;
