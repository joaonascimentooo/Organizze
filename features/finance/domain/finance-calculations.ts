import { Category, emptyMonth, IncomeChange, MonthData, PlannedPurchase, RecurringExpense, SavingsGoal } from "@/features/finance/types";

export function installmentAmounts(total: number, count: number) {
  const totalInCents = Math.round(total * 100);
  const base = Math.floor(totalInCents / count);
  const remainder = totalInCents % count;
  return Array.from({ length: count }, (_, index) => (base + (index < remainder ? 1 : 0)) / 100);
}

export function effectiveIncome(history: IncomeChange[], month: string) {
  return history.reduce((value, item) => item.effectiveFrom <= month ? item.value : value, 0);
}

export function monthDataFor(history: Record<string, MonthData>, selectedMonth: string, selectedData: MonthData, targetMonth: string) {
  return targetMonth === selectedMonth ? selectedData : history[targetMonth] || emptyMonth();
}

export function monthSalary(data: MonthData, history: IncomeChange[], targetMonth: string) {
  return data.salaryOverride ?? (data.salary > 0 ? data.salary : effectiveIncome(history, targetMonth));
}

export function monthMealAllowance(data: MonthData, history: IncomeChange[], targetMonth: string) {
  return data.mealAllowanceOverride ?? (data.mealAllowance > 0 ? data.mealAllowance : effectiveIncome(history, targetMonth));
}

export function spentFromSalary(data: MonthData) {
  return data.expenses.filter((item) => item.source !== "meal").reduce((total, item) => total + item.amount, 0);
}

export function spentTotal(data: MonthData) {
  return data.expenses.reduce((total, item) => total + item.amount, 0);
}

export function categoryTotal(data: MonthData, category: Category) {
  return data.expenses.filter((item) => item.category === category).reduce((total, item) => total + item.amount, 0);
}

export function recurringExpensesForMonth(items: RecurringExpense[], month: string) {
  return items.filter((item) => item.startsInMonth <= month && !item.skippedMonths?.includes(month));
}

export function recurringExpenseTotal(items: RecurringExpense[], month: string, source?: "salary" | "meal") {
  return recurringExpensesForMonth(items, month)
    .filter((item) => !source || (item.source ?? "salary") === source)
    .reduce((total, item) => total + item.amount, 0);
}

export function recurringCategoryTotal(items: RecurringExpense[], month: string, category: Category) {
  return recurringExpensesForMonth(items, month)
    .filter((item) => item.category === category)
    .reduce((total, item) => total + item.amount, 0);
}

export function savingsGoalsForMonth(items: SavingsGoal[], month: string) {
  return items.filter((item) => item.startsInMonth <= month && !item.pausedMonths?.includes(month));
}

export function savingsReserveTotal(items: SavingsGoal[], month: string) {
  return savingsGoalsForMonth(items, month).reduce((total, item) => total + item.monthlyAmount, 0);
}

export function plannedReserve(items: PlannedPurchase[]) {
  return items
    .filter((item) => item.timing !== "future")
    .reduce((total, item) => total + (item.amount / Math.max(item.installments || 1, 1)), 0);
}
