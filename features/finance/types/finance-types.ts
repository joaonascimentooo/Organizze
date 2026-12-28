export type Category = string;

export type CategoryDefinition = {
  id: Category;
  name: string;
  color: string;
  icon: string;
};

export type Expense = {
  id: string;
  description: string;
  amount: number;
  category: Category;
  date: string;
  source?: "salary" | "meal";
  paymentMethodId?: string;
  purchaseId?: string;
  installmentNumber?: number;
  installmentCount?: number;
};

export type RecurringExpense = {
  id: string;
  description: string;
  amount: number;
  category: Category;
  source?: "salary" | "meal";
  paymentMethodId?: string;
  day: number;
  startsInMonth: string;
  skippedMonths?: string[];
};

export type SavingsGoal = {
  id: string;
  name: string;
  monthlyAmount: number;
  targetAmount?: number;
  startsInMonth: string;
  pausedMonths?: string[];
};

export type PlannedPurchase = {
  id: string;
  description: string;
  amount: number;
  category: Category;
  purchased: boolean;
  productUrl?: string;
  imageUrl?: string;
  imageId?: string;
  installments?: number;
  timing?: "current" | "future";
  startsInMonth?: string;
};

export type MonthData = {
  salary: number;
  mealAllowance: number;
  salaryOverride?: number;
  mealAllowanceOverride?: number;
  expenses: Expense[];
  planned: PlannedPurchase[];
};

export type FuturePlanningData = {
  planned: PlannedPurchase[];
};

export type IncomeChange = {
  effectiveFrom: string;
  value: number;
};

export type IncomePreferences = {
  salary: IncomeChange[];
  mealAllowance: IncomeChange[];
};

export type RecurringExpensesData = {
  items: RecurringExpense[];
};

export type SavingsGoalsData = {
  items: SavingsGoal[];
};

export type CategoriesData = {
  items: CategoryDefinition[];
};

export type PaymentMethod = {
  id: string;
  name: string;
  type: "credit" | "debit" | "pix" | "cash" | "meal";
  lastFour?: string;
  creditLimit?: number;
  closingDay?: number;
  dueDay?: number;
  color?: string;
  logoColor?: string;
  logoDataUrl?: string;
};

export type PaymentMethodsData = {
  items: PaymentMethod[];
};

export const emptyMonth = (): MonthData => ({ salary: 0, mealAllowance: 0, expenses: [], planned: [] });

export const defaultCategories: CategoryDefinition[] = [
  { id: "Casa", name: "Casa", color: "#2e6951", icon: "home" },
  { id: "Alimenta\u00e7\u00e3o", name: "Alimenta\u00e7\u00e3o", color: "#ef9d5c", icon: "meal" },
  { id: "Transporte", name: "Transporte", color: "#6f96d4", icon: "car" },
  { id: "Lazer", name: "Lazer", color: "#967be5", icon: "sparkle" },
  { id: "Sa\u00fade", name: "Sa\u00fade", color: "#df7188", icon: "heart" },
  { id: "Outros", name: "Outros", color: "#8e9991", icon: "tag" },
];

export const categories: Category[] = defaultCategories.map((category) => category.id);
