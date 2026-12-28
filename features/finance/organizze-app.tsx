"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { categoryTotal, installmentAmounts, monthDataFor, monthMealAllowance, monthSalary, plannedReserve, recurringCategoryTotal, recurringExpensesForMonth, recurringExpenseTotal, savingsGoalsForMonth, savingsReserveTotal, spentFromSalary, spentTotal } from "@/features/finance/domain/finance-calculations";
import { installmentDate, labelMonth, monthKey, shiftMonth } from "@/features/finance/domain/months";
import { CardAppearanceEditor } from "./card-appearance-editor";
import { OverviewPage } from "./overview-page";
import { ExpensesPage, type ExpenseListItem } from "./expenses-page";
import { buildCardDashboard } from "./domain/card-dashboard";
import { CardsPage } from "./cards-page";
import { useFinances } from "@/features/finance/hooks/use-finances";
import { Category, CategoryDefinition, defaultCategories, emptyMonth, Expense, PaymentMethod, PlannedPurchase, RecurringExpense, SavingsGoal } from "@/features/finance/types";
import { deleteProductImage, loadProductImages, optimizeProductImage, saveProductImage, validateProductImage } from "@/features/planning";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const selectedMonthKey = "organizze:selected-month";
const selectedThemeKey = "organizze:theme";
const onboardingKey = "organizze:onboarding-complete";
const planningProfilesKey = "organizze:planning-profiles";
type ThemeMode = "light" | "dark";
type PlanningTab = "trip" | "home" | "car";
type PlanningProfile = {
  name: string;
  detail: string;
  targetAmount: number;
  savedAmount: number;
  monthlyAmount: number;
  costs: [number, number, number];
  notes: string;
};
type OnboardingStep = "income" | "fixed" | "categories" | "reserve";
type ReportWeekBucket = {
  label: string;
  amount: number;
  isCurrent: boolean;
};

type FinanceReport = {
  weekBuckets: ReportWeekBucket[];
  currentWeekAmount: number;
  previousWeekAmount: number;
  weeklyDelta: number;
  weeklyDeltaPercent: number | null;
  monthlyAverageSpent: number;
  bestMonthLabel: string | null;
  worstMonthLabel: string | null;
  projectedBalance: number;
};

type HelpfulAlert = {
  id: string;
  tone: "critical" | "warning" | "info" | "success";
  icon: string;
  label: string;
  title: string;
  detail: string;
  amount?: number;
};

function csvMoney(value: number) {
  return money.format(value);
}

function htmlCell(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? "" : String(value);
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const onboardingSteps: Array<{ id: OnboardingStep; label: string }> = [
  { id: "income", label: "Renda" },
  { id: "fixed", label: "Fixos" },
  { id: "categories", label: "Categorias" },
  { id: "reserve", label: "Reserva" },
];

const onboardingCategoryPresets: CategoryDefinition[] = [
  { id: "custom-mercado", name: "Mercado", color: "#e6a43a", icon: "meal" },
  { id: "custom-assinaturas", name: "Assinaturas", color: "#9d87e8", icon: "sparkle" },
  { id: "custom-estudos", name: "Estudos", color: "#6f96d4", icon: "tag" },
  { id: "custom-pets", name: "Pets", color: "#df7188", icon: "heart" },
  { id: "custom-viagens", name: "Viagens", color: "#2d674f", icon: "car" },
];

function initialSelectedMonth() {
  if (typeof window === "undefined") return monthKey();
  const savedMonth = window.localStorage.getItem(selectedMonthKey);
  return savedMonth && /^\d{4}-\d{2}$/.test(savedMonth) ? savedMonth : monthKey();
}

function initialSelectedTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  const savedTheme = window.localStorage.getItem(selectedThemeKey);
  return savedTheme === "light" || savedTheme === "dark" ? savedTheme : "dark";
}

const emptyPlanningProfiles = (): Record<PlanningTab, PlanningProfile> => ({
  trip: { name: "", detail: "", targetAmount: 0, savedAmount: 0, monthlyAmount: 0, costs: [0, 0, 0], notes: "" },
  home: { name: "", detail: "", targetAmount: 0, savedAmount: 0, monthlyAmount: 0, costs: [0, 0, 0], notes: "" },
  car: { name: "", detail: "", targetAmount: 0, savedAmount: 0, monthlyAmount: 0, costs: [0, 0, 0], notes: "" },
});

function initialPlanningProfiles() {
  if (typeof window === "undefined") return emptyPlanningProfiles();
  try {
    const saved = JSON.parse(window.localStorage.getItem(planningProfilesKey) || "{}") as Partial<Record<PlanningTab, Partial<PlanningProfile>>>;
    const empty = emptyPlanningProfiles();
    return (Object.keys(empty) as PlanningTab[]).reduce((result, key) => {
      const profile = saved[key];
      result[key] = { ...empty[key], ...profile, costs: Array.isArray(profile?.costs) && profile.costs.length === 3 ? profile.costs.map(Number) as [number, number, number] : empty[key].costs };
      return result;
    }, empty);
  } catch {
    return emptyPlanningProfiles();
  }
}

function storeName(value?: string) {
  if (!value) return "Produto planejado";
  try {
    const host = new URL(value).hostname.replace(/^www\./, "");
    if (host.includes("shopee")) return "Shopee";
    if (host.includes("shein")) return "Shein";
    if (host.includes("amazon")) return "Amazon";
    if (host.includes("mercadolivre")) return "Mercado Livre";
    if (host.includes("magazineluiza")) return "Magalu";
    if (host.includes("kabum")) return "KaBuM!";
    if (host.includes("aliexpress")) return "AliExpress";
    return host;
  } catch {
    return "Loja online";
  }
}

function safeImageUrl(value?: string) {
  if (!value) return "";
  if (/^data:image\/(?:webp|png|jpeg);base64,/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function safeProductUrl(value?: string) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    wallet: <><path d="M20 7V6a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v10H5a3 3 0 0 1-3-3V7"/><path d="M16 14h2"/></>,
    meal: <><path d="M4 11h16a8 8 0 0 1-16 0Z"/><path d="M7 19h10M8 7c0-1 1-1.5 1-2.5M12 7c0-1 1-1.5 1-2.5M16 7c0-1 1-1.5 1-2.5"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 9 19.37a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15 1.7 1.7 0 0 0 3.08 14H3v-4h.08A1.7 1.7 0 0 0 4.63 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.63h.01A1.7 1.7 0 0 0 10 3.08V3h4v.08A1.7 1.7 0 0 0 15 4.63a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 9v.01A1.7 1.7 0 0 0 20.92 10H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    chevronLeft: <path d="m15 18-6-6 6-6"/>,
    chevronRight: <path d="m9 18 6-6-6-6"/>,
    arrowUp: <><path d="m18 15-6-6-6 6"/><path d="M12 9v10"/></>,
    cart: <><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M3 4h2l2.4 10.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.7L21 7H6"/></>,
    pencil: <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    cloud: <><path d="M17.5 19H7a5 5 0 1 1 1.3-9.8A7 7 0 0 1 21 13a4 4 0 0 1-3.5 6Z"/><path d="m9 14 2 2 4-4"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
    moon: <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a7 7 0 1 0 11 11Z"/>,
    logout: <><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/></>,
    home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></>,
    car: <><path d="M5 17h14l-1.5-6.5A2 2 0 0 0 15.6 9H8.4a2 2 0 0 0-1.9 1.5Z"/><path d="M7 17v2M17 17v2M7.5 13h9"/></>,
    plane: <><path d="M22 2 9.8 14.2"/><path d="m22 2-7.8 20-4.4-7.8L2 9.8Z"/></>,
    heart: <path d="M20.8 4.6a5.2 5.2 0 0 0-7.4 0L12 6l-1.4-1.4a5.2 5.2 0 1 0-7.4 7.4L12 20.8l8.8-8.8a5.2 5.2 0 0 0 0-7.4Z"/>,
    sparkle: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/></>,
    tag: <><path d="M20 12 12 20 4 12V4h8Z"/><path d="M8.5 8.5h.01"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{paths[name]}</svg>;
}

function Modal({ title, subtitle, children, onClose }: { title: string; subtitle: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <button className="modal-close" onClick={onClose} aria-label="Fechar">×</button>
        <span className="eyebrow">ORGANIZZE</span>
        <h2>{title}</h2>
        <p>{subtitle}</p>
        {children}
      </section>
    </div>
  );
}

function CategorySelect({ categories, defaultValue = "Outros" }: { categories: CategoryDefinition[]; defaultValue?: Category }) {
  return (
    <label>Categoria
      <select name="category" defaultValue={defaultValue}>
        {categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}
      </select>
    </label>
  );
}

function categoryFallback(category: Category): CategoryDefinition {
  return { id: category, name: category, color: "#8e9991", icon: "tag" };
}

function CategoryMark({ category, size = 18 }: { category: CategoryDefinition; size?: number }) {
  return <span className="category-icon" style={{ color: category.color, backgroundColor: `${category.color}1f` }}><Icon name={category.icon} size={size}/></span>;
}

export type OrganizzeView = "overview" | "expenses" | "planning" | "settings" | "cards";

export function OrganizzeApp({ view = "overview", planningSection = "trip" }: { view?: OrganizzeView; planningSection?: PlanningTab }) {
  const reduceMotion = useReducedMotion();
  const [month, setMonth] = useState(initialSelectedMonth);
  const [theme, setTheme] = useState<ThemeMode>(initialSelectedTheme);
  const planningTab = planningSection;
  const [planningProfiles, setPlanningProfiles] = useState(initialPlanningProfiles);
  const [modal, setModal] = useState<"salary" | "meal" | "expense" | "planned" | "recurringExpense" | "savingsGoal" | "paymentMethod" | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expensePaymentPreset, setExpensePaymentPreset] = useState("");
  const [addingExpenseCard, setAddingExpenseCard] = useState(false);
  const [editingPlanned, setEditingPlanned] = useState<PlannedPurchase | null>(null);
  const [editingRecurringExpense, setEditingRecurringExpense] = useState<RecurringExpense | null>(null);
  const [editingSavingsGoal, setEditingSavingsGoal] = useState<SavingsGoal | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [editingCategory, setEditingCategory] = useState<CategoryDefinition | null>(null);
  const [editingPaymentMethod, setEditingPaymentMethod] = useState<PaymentMethod | null>(null);
  const [productLink, setProductLink] = useState("");
  const [productName, setProductName] = useState("");
  const [productAmount, setProductAmount] = useState("");
  const [productInstallments, setProductInstallments] = useState(1);
  const [productTiming, setProductTiming] = useState<"current" | "future">("current");
  const [productCategory, setProductCategory] = useState<Category>("Outros");
  const [productImage, setProductImage] = useState<File | null>(null);
  const [manualImagePreview, setManualImagePreview] = useState("");
  const [removePlannedImage, setRemovePlannedImage] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [planError, setPlanError] = useState("");
  const [savingProfilePhoto, setSavingProfilePhoto] = useState(false);
  const [profilePhotoError, setProfilePhotoError] = useState("");
  const [storedProductImages, setStoredProductImages] = useState<Record<string, string>>({});
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>("income");
  const [productPreview, setProductPreview] = useState<{ imageUrl: string; loading: boolean; message: string }>({ imageUrl: "", loading: false, message: "" });
  const { data, monthlyHistory, futurePlanned, incomePreferences, recurringSalary, recurringMealAllowance, recurringExpenses, savingsGoals, categoryDefinitions, paymentMethods, profilePhoto, update, updateFuturePlanned, updateRecurringIncome, updateRecurringExpenses, updateSavingsGoals, updateCategoryDefinitions, updatePaymentMethods, addExpensesToMonths, updateProfilePhoto, loading, cloudEnabled, user, authReady, authError, signInWithGoogle, signOut } = useFinances(month);

  useEffect(() => {
    window.localStorage.setItem(selectedMonthKey, month);
  }, [month]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(selectedThemeKey, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(planningProfilesKey, JSON.stringify(planningProfiles));
  }, [planningProfiles]);

  const plannedPurchases = useMemo(() => {
    const currentIds = new Set(data.planned.map((item) => item.id));
    return [
      ...futurePlanned.filter((item) => (!item.startsInMonth || item.startsInMonth <= month) && !currentIds.has(item.id)),
      ...data.planned,
    ];
  }, [data.planned, futurePlanned, month]);
  const categoryOptions = useMemo(() => {
    const used = new Set<Category>([
      ...data.expenses.map((item) => item.category),
      ...data.planned.map((item) => item.category),
      ...futurePlanned.map((item) => item.category),
      ...recurringExpenses.map((item) => item.category),
      ...Object.values(monthlyHistory).flatMap((item) => [
        ...item.expenses.map((expense) => expense.category),
        ...item.planned.map((plannedItem) => plannedItem.category),
      ]),
    ].filter(Boolean));
    const merged = new Map(categoryDefinitions.map((category) => [category.id, category]));
    used.forEach((category) => {
      if (!merged.has(category)) merged.set(category, categoryFallback(category));
    });
    return Array.from(merged.values());
  }, [categoryDefinitions, data.expenses, data.planned, futurePlanned, monthlyHistory, recurringExpenses]);
  const categoryById = useMemo(() => new Map(categoryOptions.map((category) => [category.id, category])), [categoryOptions]);
  const categoryName = (category: Category) => categoryById.get(category)?.name ?? category;
  const categoryDetails = (category: Category) => categoryById.get(category) ?? categoryFallback(category);
  const paymentMethodById = useMemo(() => new Map(paymentMethods.map((item) => [item.id, item])), [paymentMethods]);
  const paymentTypeLabel = (type: PaymentMethod["type"]) => ({ credit: "Crédito", debit: "Débito", pix: "Pix", cash: "Dinheiro", meal: "Vale-alimentação" })[type];
  const filteredSettingsCategories = useMemo(() => {
    const search = categorySearch.trim().toLocaleLowerCase("pt-BR");
    return search ? categoryOptions.filter((category) => category.name.toLocaleLowerCase("pt-BR").includes(search)) : categoryOptions;
  }, [categoryOptions, categorySearch]);

  const salary = data.salaryOverride ?? (data.salary > 0 ? data.salary : recurringSalary);
  const mealAllowance = data.mealAllowanceOverride ?? (data.mealAllowance > 0 ? data.mealAllowance : recurringMealAllowance);

  useEffect(() => {
    if (loading || (cloudEnabled && !authReady)) return;
    const alreadyCompleted = window.localStorage.getItem(onboardingKey) === "done";
    const hasSetup = salary > 0 || mealAllowance > 0 || recurringExpenses.length > 0 || savingsGoals.length > 0 || data.expenses.length > 0 || data.planned.length > 0;
    if (alreadyCompleted || hasSetup) return;
    const timer = window.setTimeout(() => setOnboardingOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [authReady, cloudEnabled, data.expenses.length, data.planned.length, loading, mealAllowance, recurringExpenses.length, salary, savingsGoals.length]);

  const activeRecurringExpenses = useMemo(() => recurringExpensesForMonth(recurringExpenses, month), [month, recurringExpenses]);
  const recurringSpent = useMemo(() => recurringExpenseTotal(recurringExpenses, month), [month, recurringExpenses]);
  const recurringSalarySpent = useMemo(() => recurringExpenseTotal(recurringExpenses, month, "salary"), [month, recurringExpenses]);
  const recurringMealSpent = useMemo(() => recurringExpenseTotal(recurringExpenses, month, "meal"), [month, recurringExpenses]);
  const manualSpent = useMemo(() => data.expenses.reduce((total, item) => total + item.amount, 0), [data.expenses]);
  const spent = manualSpent + recurringSpent;
  const salarySpent = useMemo(() => data.expenses.filter((item) => item.source !== "meal").reduce((total, item) => total + item.amount, 0), [data.expenses]) + recurringSalarySpent;
  const mealSpent = useMemo(() => data.expenses.filter((item) => item.source === "meal").reduce((total, item) => total + item.amount, 0), [data.expenses]) + recurringMealSpent;
  const planned = useMemo(() => plannedPurchases.reduce((total, item) => total + item.amount, 0), [plannedPurchases]);
  const plannedThisMonth = useMemo(() => plannedPurchases
    .filter((item) => item.timing !== "future")
    .reduce((total, item) => total + (item.amount / Math.max(item.installments || 1, 1)), 0), [plannedPurchases]);
  const activeSavingsGoals = useMemo(() => savingsGoalsForMonth(savingsGoals, month), [month, savingsGoals]);
  const reservedForGoals = useMemo(() => savingsReserveTotal(savingsGoals, month), [month, savingsGoals]);
  const savingsTargetTotal = useMemo(() => savingsGoals.reduce((total, item) => total + (item.targetAmount || 0), 0), [savingsGoals]);
  const available = salary - salarySpent - plannedThisMonth - reservedForGoals;
  const committedPercent = salary > 0 ? Math.min(((salarySpent + plannedThisMonth + reservedForGoals) / salary) * 100, 100) : 0;
  const overviewCategoryItems = useMemo(() => categoryOptions
    .map((category) => ({
      id: category.id,
      label: category.name,
      color: category.color,
      icon: category.icon,
      amount: data.expenses
        .filter((item) => item.category === category.id && item.source !== "meal")
        .reduce((sum, item) => sum + item.amount, 0) + recurringCategoryTotal(
          recurringExpenses.filter((item) => (item.source ?? "salary") !== "meal"),
          month,
          category.id,
        ),
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount), [categoryOptions, data.expenses, month, recurringExpenses]);
  const overviewLegendItems = useMemo(() => [
    ...(Math.max(available, 0) > 0 ? [{ id: "free", label: "Saldo livre", color: "#dfff75", icon: "wallet", amount: Math.max(available, 0) }] : []),
    ...overviewCategoryItems,
    ...(plannedThisMonth > 0 ? [{ id: "planned", label: "Compras", color: "#9d87e8", icon: "cart", amount: plannedThisMonth }] : []),
    ...(reservedForGoals > 0 ? [{ id: "savings", label: "Reservas", color: "#6f96d4", icon: "target", amount: reservedForGoals }] : []),
  ], [available, overviewCategoryItems, plannedThisMonth, reservedForGoals]);
  const monthlyDashboard = useMemo(() => {
    const previousMonth = shiftMonth(month, -1);
    const previousData = monthDataFor(monthlyHistory, month, data, previousMonth);
    const previousRecurringSpent = recurringExpenseTotal(recurringExpenses, previousMonth);
    const currentRecurringSpent = recurringExpenseTotal(recurringExpenses, month);
    const previousSpent = spentTotal(previousData) + previousRecurringSpent;
    const currentSpent = spentTotal(data) + currentRecurringSpent;
    const spentDelta = currentSpent - previousSpent;
    const previousSalary = monthSalary(previousData, incomePreferences.salary, previousMonth);
    const previousMeal = monthMealAllowance(previousData, incomePreferences.mealAllowance, previousMonth);
    const previousHasData = previousData.expenses.length > 0 || previousData.planned.length > 0 || previousRecurringSpent > 0 || previousSalary > 0 || previousMeal > 0;
    const categoryGrowth = categoryOptions
      .map((category) => ({
        category: category.id,
        name: category.name,
        current: categoryTotal(data, category.id) + recurringCategoryTotal(recurringExpenses, month, category.id),
        previous: categoryTotal(previousData, category.id) + recurringCategoryTotal(recurringExpenses, previousMonth, category.id),
      }))
      .map((item) => ({ ...item, delta: item.current - item.previous }))
      .filter((item) => item.delta > 0)
      .sort((a, b) => b.delta - a.delta)[0];
    const trackedMonths = Array.from({ length: 6 }, (_, index) => shiftMonth(month, index - 5));
    const monthSummaries = trackedMonths.map((itemMonth) => {
      const monthData = monthDataFor(monthlyHistory, month, data, itemMonth);
      const baseSalary = monthSalary(monthData, incomePreferences.salary, itemMonth);
      const baseMeal = monthMealAllowance(monthData, incomePreferences.mealAllowance, itemMonth);
      const monthRecurringSpent = recurringExpenseTotal(recurringExpenses, itemMonth);
      const monthSpent = spentTotal(monthData) + monthRecurringSpent;
      const monthSalarySpent = spentFromSalary(monthData) + recurringExpenseTotal(recurringExpenses, itemMonth, "salary");
      const monthPlanned = plannedReserve(monthData.planned);
      const monthSavings = savingsReserveTotal(savingsGoals, itemMonth);
      const monthAvailable = baseSalary - monthSalarySpent - monthPlanned - monthSavings;
      const hasData = monthSpent > 0 || monthData.planned.length > 0 || monthSavings > 0 || baseSalary > 0 || baseMeal > 0;
      return { month: itemMonth, spent: monthSpent, available: monthAvailable, hasData };
    });
    const activeMonths = monthSummaries.filter((item) => item.hasData);
    const averageAvailable = activeMonths.length > 0
      ? activeMonths.reduce((total, item) => total + item.available, 0) / activeMonths.length
      : 0;
    const upcomingInstallments = data.planned.reduce((total, item) => {
      const installments = Math.max(item.installments || 1, 1);
      return total + (item.amount / installments) * Math.min(Math.max(installments - 1, 0), 3);
    }, 0);
    const upcomingLimitMonth = shiftMonth(month, 3);
    const futurePlansTotal = futurePlanned
      .filter((item) => !item.startsInMonth || item.startsInMonth <= upcomingLimitMonth)
      .reduce((total, item) => total + item.amount, 0);
    const chartMax = Math.max(...monthSummaries.map((item) => Math.max(item.spent, Math.abs(item.available))), 1);
    return {
      previousMonth,
      previousHasData,
      spentDelta,
      spentDeltaPercent: previousSpent > 0 ? (spentDelta / previousSpent) * 100 : null,
      categoryGrowth,
      averageAvailable,
      plannedUpcoming: upcomingInstallments + futurePlansTotal,
      monthSummaries,
      chartMax,
    };
  }, [categoryOptions, data, futurePlanned, incomePreferences, month, monthlyHistory, recurringExpenses, savingsGoals]);
  const financeReport = useMemo<FinanceReport>(() => {
    const monthDate = new Date(`${month}-01T00:00:00Z`);
    const daysInMonth = new Date(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0).getDate();
    const weekCount = Math.max(Math.ceil(daysInMonth / 7), 4);
    const buckets = Array.from({ length: weekCount }, (_, index) => ({
      label: `Sem ${index + 1}`,
      amount: 0,
      isCurrent: false,
    }));
    const currentMonthMovements = [
      ...data.expenses.map((item) => ({ date: item.date, amount: item.amount, source: item.source })),
      ...recurringExpensesForMonth(recurringExpenses, month).map((item) => ({ date: installmentDate(month, item.day), amount: item.amount, source: item.source })),
    ];
    for (const movement of currentMonthMovements) {
      const day = Number(movement.date.slice(-2)) || 1;
      const bucketIndex = Math.min(Math.max(Math.ceil(day / 7), 1), weekCount) - 1;
      buckets[bucketIndex].amount += movement.amount;
    }
    const selectedBucketIndex = month === monthKey()
      ? Math.min(Math.max(Math.ceil(new Date().getDate() / 7), 1), weekCount) - 1
      : weekCount - 1;
    buckets[selectedBucketIndex].isCurrent = true;
    const currentWeekAmount = buckets[selectedBucketIndex]?.amount ?? 0;
    const previousWeekAmount = buckets[Math.max(selectedBucketIndex - 1, 0)]?.amount ?? 0;
    const weeklyDelta = currentWeekAmount - previousWeekAmount;
    const weeklyDeltaPercent = previousWeekAmount > 0 ? (weeklyDelta / previousWeekAmount) * 100 : null;
    const activeMonths = monthlyDashboard.monthSummaries.filter((item) => item.hasData);
    const monthlyAverageSpent = activeMonths.length > 0
      ? activeMonths.reduce((total, item) => total + item.spent, 0) / activeMonths.length
      : 0;
    const sortedByBalance = [...activeMonths].sort((a, b) => b.available - a.available);
    const bestMonthLabel = sortedByBalance[0] ? labelMonth(sortedByBalance[0].month) : null;
    const worstMonthLabel = sortedByBalance.at(-1) ? labelMonth(sortedByBalance.at(-1)!.month) : null;
    const projectedBalance = available - monthlyDashboard.plannedUpcoming;
    return {
      weekBuckets: buckets,
      currentWeekAmount,
      previousWeekAmount,
      weeklyDelta,
      weeklyDeltaPercent,
      monthlyAverageSpent,
      bestMonthLabel,
      worstMonthLabel,
      projectedBalance,
    };
  }, [available, data.expenses, month, monthlyDashboard, recurringExpenses]);
  const helpfulAlerts = useMemo<HelpfulAlert[]>(() => {
    const alerts: HelpfulAlert[] = [];
    const currentMonthKey = monthKey();
    const today = new Date();

    if (salary > 0 && (available < 0 || committedPercent >= 90)) {
      alerts.push({
        id: "limit",
        tone: available < 0 ? "critical" : "warning",
        icon: "wallet",
        label: available < 0 ? "Limite estourado" : "Limite perto",
        title: available < 0 ? "O mês passou do limite" : "O mês está quase no limite",
        detail: available < 0
          ? `Compromissos passam do salário em ${money.format(Math.abs(available))}.`
          : `${Math.round(committedPercent)}% do salário já está comprometido.`,
        amount: available < 0 ? Math.abs(available) : salary - salarySpent - reservedForGoals,
      });
    }

    if (month === currentMonthKey) {
      const overdueBills = activeRecurringExpenses
        .filter((item) => (item.source ?? "salary") !== "meal" && item.day < today.getDate())
        .sort((a, b) => b.amount - a.amount);
      const overdueTotal = overdueBills.reduce((total, item) => total + item.amount, 0);
      if (overdueBills.length > 0) {
        const topBill = overdueBills[0];
        alerts.push({
          id: "overdue",
          tone: "warning",
          icon: "home",
          label: `${overdueBills.length} conta${overdueBills.length > 1 ? "s" : ""}`,
          title: `${topBill.description} pode estar atrasada`,
          detail: overdueBills.length > 1
            ? `${overdueBills.length} contas fixas venceram neste mês. Confira se já foram pagas.`
            : `Venceu no dia ${topBill.day}. Confira se já foi paga.`,
          amount: overdueTotal,
        });
      }
    }

    const unusualCategory = categoryOptions
      .map((category) => {
        const current = categoryTotal(data, category.id) + recurringCategoryTotal(recurringExpenses, month, category.id);
        const previousMonths = Array.from({ length: 5 }, (_, index) => shiftMonth(month, -(index + 1)))
          .map((itemMonth) => {
            const monthData = monthDataFor(monthlyHistory, month, data, itemMonth);
            return categoryTotal(monthData, category.id) + recurringCategoryTotal(recurringExpenses, itemMonth, category.id);
          })
          .filter((value) => value > 0);
        const average = previousMonths.length > 0
          ? previousMonths.reduce((total, value) => total + value, 0) / previousMonths.length
          : 0;
        return { category, current, average, delta: current - average };
      })
      .filter((item) => item.average > 0 && item.current >= item.average * 1.35 && item.delta >= 100)
      .sort((a, b) => b.delta - a.delta)[0];
    if (unusualCategory) {
      alerts.push({
        id: "unusual",
        tone: "info",
        icon: unusualCategory.category.icon,
        label: "Fora do padrão",
        title: `${unusualCategory.category.name} subiu acima do normal`,
        detail: `Está ${money.format(unusualCategory.delta)} acima da média recente da categoria.`,
        amount: unusualCategory.current,
      });
    }

    const plannedRisk = plannedPurchases
      .map((item) => {
        const installment = item.amount / Math.max(item.installments || 1, 1);
        const balanceWithoutThisPlan = item.timing === "future" ? available : available + installment;
        return { item, installment, balanceAfter: balanceWithoutThisPlan - installment };
      })
      .filter(({ item, installment, balanceAfter }) => item.timing === "future"
        ? balanceAfter < 0 || (salary > 0 && installment / salary >= .18)
        : balanceAfter < 0)
      .sort((a, b) => a.balanceAfter - b.balanceAfter)[0];
    if (plannedRisk) {
      alerts.push({
        id: "planned-risk",
        tone: plannedRisk.balanceAfter < 0 ? "critical" : "warning",
        icon: "cart",
        label: plannedRisk.item.timing === "future" ? "Plano futuro" : "Compra planejada",
        title: `${plannedRisk.item.description} pode comprometer o mês`,
        detail: plannedRisk.balanceAfter < 0
          ? `A parcela de ${money.format(plannedRisk.installment)} deixaria o saldo em ${money.format(plannedRisk.balanceAfter)}.`
          : `A parcela de ${money.format(plannedRisk.installment)} pesa no salário deste mês.`,
        amount: plannedRisk.installment,
      });
    }

    if (alerts.length === 0) {
      alerts.push({
        id: "ok",
        tone: "success",
        icon: "check",
        label: "Tudo sob controle",
        title: "Nenhum alerta importante agora",
        detail: "Limites, contas fixas, gastos e compras planejadas estão dentro do esperado.",
      });
    }

    return alerts.slice(0, 4);
  }, [activeRecurringExpenses, available, categoryOptions, committedPercent, data, month, monthlyHistory, plannedPurchases, recurringExpenses, reservedForGoals, salary, salarySpent]);

  function downloadReportsCsv() {
    const reportRows = [
      ["Resumo", month, "Semana atual", csvMoney(financeReport.currentWeekAmount), financeReport.weeklyDelta >= 0 ? `+${csvMoney(financeReport.weeklyDelta)}` : csvMoney(financeReport.weeklyDelta)],
      ["Resumo", month, "Evolução do mês", csvMoney(monthlyDashboard.spentDelta), monthlyDashboard.previousHasData ? `${Math.round(monthlyDashboard.spentDeltaPercent ?? 0)}% vs. mês anterior` : "Sem base"],
      ["Resumo", month, "Saldo projetado", csvMoney(financeReport.projectedBalance), monthlyDashboard.plannedUpcoming > 0 ? `Inclui ${csvMoney(monthlyDashboard.plannedUpcoming)} em compromissos futuros` : "Sem compromissos futuros relevantes"],
      ["Resumo", month, "Histórico de comportamento", financeReport.bestMonthLabel || "Sem histórico", financeReport.worstMonthLabel || "Sem histórico"],
      ...financeReport.weekBuckets.map((bucket) => ["Semanal", month, bucket.label, csvMoney(bucket.amount), bucket.isCurrent ? "Semana em destaque" : ""]),
      ...monthlyDashboard.monthSummaries.map((item) => ["Mensal", item.month, labelMonth(item.month), csvMoney(item.spent), csvMoney(item.available)]),
    ];

    const html = `
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            body { font-family: Arial, sans-serif; margin: 24px; color: #1f2a24; background: #f5f7f2; }
            .sheet { max-width: 1120px; margin: 0 auto; background: #fff; border: 1px solid #dfe6dc; border-radius: 18px; overflow: hidden; box-shadow: 0 18px 40px rgba(31, 55, 42, 0.08); }
            .header { padding: 22px 24px 18px; background: linear-gradient(135deg, #1f4d3c, #2d674f); color: #fff; }
            .header h1 { margin: 0; font-size: 24px; letter-spacing: -0.8px; }
            .header p { margin: 6px 0 0; opacity: 0.85; font-size: 13px; }
            .meta { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; padding: 18px 24px 8px; background: #fbfcfa; }
            .meta-card { padding: 14px 15px; border: 1px solid #e3e7e0; border-radius: 14px; background: #fff; }
            .meta-card span { display: block; color: #6e7a72; font-size: 11px; text-transform: uppercase; letter-spacing: .6px; font-weight: 700; }
            .meta-card strong { display: block; margin-top: 6px; font-size: 18px; color: #183f31; }
            table { width: 100%; border-collapse: collapse; table-layout: fixed; }
            thead th { position: sticky; top: 0; background: #183f31; color: #fff; font-size: 12px; text-align: left; padding: 13px 14px; }
            tbody td { padding: 11px 14px; border-top: 1px solid #edf1eb; font-size: 12px; vertical-align: top; }
            tbody tr:nth-child(even) { background: #fafcf8; }
            tbody tr:hover { background: #f0f7ed; }
            .type { font-weight: 700; color: #2d674f; width: 92px; }
            .period { width: 96px; color: #5d6961; }
            .indicator { width: 260px; }
            .value { width: 150px; font-variant-numeric: tabular-nums; white-space: nowrap; }
            .note { color: #5f6c64; }
            .footer { padding: 14px 24px 22px; color: #7c8780; font-size: 11px; background: #fbfcfa; }
          </style>
        </head>
        <body>
          <div class="sheet">
            <div class="header">
              <h1>Relatório financeiro ${htmlCell(labelMonth(month))}</h1>
              <p>Resumo semanal, mensal, comparação e histórico para leitura rápida no Excel.</p>
            </div>
            <div class="meta">
              <div class="meta-card"><span>Semana atual</span><strong>${htmlCell(csvMoney(financeReport.currentWeekAmount))}</strong></div>
              <div class="meta-card"><span>Saldo projetado</span><strong>${htmlCell(csvMoney(financeReport.projectedBalance))}</strong></div>
              <div class="meta-card"><span>Média mensal</span><strong>${htmlCell(csvMoney(financeReport.monthlyAverageSpent))}</strong></div>
              <div class="meta-card"><span>Melhor mês</span><strong>${htmlCell(financeReport.bestMonthLabel || "Sem histórico")}</strong></div>
            </div>
            <table>
              <thead>
                <tr>
                  <th class="type">Tipo</th>
                  <th class="period">Período</th>
                  <th class="indicator">Indicador</th>
                  <th class="value">Valor</th>
                  <th class="note">Observação</th>
                </tr>
              </thead>
              <tbody>
                ${reportRows.map((row) => `
                  <tr>
                    <td class="type">${htmlCell(row[0])}</td>
                    <td class="period">${htmlCell(row[1])}</td>
                    <td class="indicator">${htmlCell(row[2])}</td>
                    <td class="value">${htmlCell(row[3])}</td>
                    <td class="note">${htmlCell(row[4])}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
            <div class="footer">Arquivo gerado pelo Organizze. Abra no Excel para editar ou imprimir.</div>
          </div>
        </body>
      </html>`;

    const blob = new Blob([`\uFEFF${html}`], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `organizze-relatorio-${month}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const paymentSpending = useMemo(() => {
    const expenses = [...data.expenses, ...activeRecurringExpenses];
    return paymentMethods.map((method) => ({
      method,
      total: expenses.filter((expense) => expense.paymentMethodId === method.id)
        .reduce((sum, expense) => sum + expense.amount, 0),
    })).sort((a, b) => b.total - a.total || a.method.name.localeCompare(b.method.name));
  }, [data.expenses, activeRecurringExpenses, paymentMethods]);
  const cardDashboard = useMemo(() => buildCardDashboard(paymentMethods, data, monthlyHistory, recurringExpenses, month, categoryDefinitions), [paymentMethods, data, monthlyHistory, recurringExpenses, month, categoryDefinitions]);

  const expenseEntries = useMemo<ExpenseListItem[]>(() => [
    ...data.expenses.map((item) => ({ ...item, kind: "manual" as const })),
    ...activeRecurringExpenses.map((item) => ({ ...item, kind: "recurring" as const, date: installmentDate(month, item.day) })),
  ], [data.expenses, activeRecurringExpenses, month]);

  useEffect(() => {
    const imageIds = plannedPurchases.flatMap((item) => item.imageId ? [item.imageId] : []);
    let cancelled = false;
    void loadProductImages(user?.uid ?? null, imageIds).then((images) => {
      if (!cancelled) setStoredProductImages(images);
    });
    return () => { cancelled = true; };
  }, [plannedPurchases, user?.uid]);

  useEffect(() => {
    if (!modal && !onboardingOpen) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
    };
  }, [modal, onboardingOpen]);
  const pageHeading = {
    overview: { eyebrow: "PAINEL FINANCEIRO", title: "Visão geral", description: "Seu dinheiro fica mais leve quando cada real tem um lugar." },
    expenses: { eyebrow: "MEUS GASTOS", title: "Meus gastos", description: "Acompanhe cada gasto do mês e mantenha seu saldo sob controle." },
    planning: { eyebrow: "PLANEJAMENTO", title: "Planeje antes de comprar", description: "Reserve o valor das próximas compras e veja o impacto no seu salário." },
    cards: { eyebrow: "MINHA CARTEIRA", title: "Meus cartões", description: "Cada cartão no seu lugar. Cada gasto sob controle." },
    settings: { eyebrow: "CONFIGURAÇÕES", title: "Seu Organizze, do seu jeito", description: "Ajuste os valores mensais, confira sua conta e gerencie seus dados." },
  }[view];

  function saveSalary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = Number(form.get("salary")) || 0;
    if (form.get("scope") === "month") {
      update((current) => ({ ...current, salaryOverride: value }));
    } else {
      updateRecurringIncome("salary", value, month);
      update((current) => {
        const next = { ...current, salary: 0 };
        delete next.salaryOverride;
        return next;
      });
    }
    setModal(null);
  }

  function saveMealAllowance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = Number(form.get("mealAllowance")) || 0;
    if (form.get("scope") === "month") {
      update((current) => ({ ...current, mealAllowanceOverride: value }));
    } else {
      updateRecurringIncome("mealAllowance", value, month);
      update((current) => {
        const next = { ...current, mealAllowance: 0 };
        delete next.mealAllowanceOverride;
        return next;
      });
    }
    setModal(null);
  }

  function saveMonthlySettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextSalary = Number(form.get("salary")) || 0;
    const nextMealAllowance = Number(form.get("mealAllowance")) || 0;
    if (form.get("scope") === "month") {
      update((current) => ({ ...current, salaryOverride: nextSalary, mealAllowanceOverride: nextMealAllowance }));
      return;
    }
    updateRecurringIncome("salary", nextSalary, month);
    updateRecurringIncome("mealAllowance", nextMealAllowance, month);
    update((current) => {
      const next = { ...current, salary: 0, mealAllowance: 0 };
      delete next.salaryOverride;
      delete next.mealAllowanceOverride;
      return next;
    });
  }

  function openOnboarding() {
    setOnboardingStep("income");
    setOnboardingOpen(true);
  }

  function closeOnboarding(complete = false) {
    if (complete) window.localStorage.setItem(onboardingKey, "done");
    setOnboardingOpen(false);
    setOnboardingStep("income");
  }

  function goToNextOnboardingStep() {
    const index = onboardingSteps.findIndex((step) => step.id === onboardingStep);
    const nextStep = onboardingSteps[index + 1]?.id;
    if (nextStep) setOnboardingStep(nextStep);
    else closeOnboarding(true);
  }

  function saveOnboardingIncome(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextSalary = Number(form.get("salary")) || 0;
    const nextMealAllowance = Number(form.get("mealAllowance")) || 0;
    updateRecurringIncome("salary", nextSalary, month);
    updateRecurringIncome("mealAllowance", nextMealAllowance, month);
    update((current) => {
      const next = { ...current, salary: 0, mealAllowance: 0 };
      delete next.salaryOverride;
      delete next.mealAllowanceOverride;
      return next;
    });
    goToNextOnboardingStep();
  }

  function saveOnboardingFixed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const entries = [1, 2].map((index): RecurringExpense | null => {
      const description = String(form.get(`fixed-${index}-description`) || "").trim();
      const amount = Number(form.get(`fixed-${index}-amount`)) || 0;
      if (!description || amount <= 0) return null;
      return {
        id: crypto.randomUUID(),
        description,
        amount,
        category: String(form.get(`fixed-${index}-category`) || "Casa") as Category,
        source: form.get(`fixed-${index}-source`) === "meal" ? "meal" as const : "salary" as const,
        day: Math.min(Math.max(Number(form.get(`fixed-${index}-day`)) || 1, 1), 31),
        startsInMonth: month,
        skippedMonths: [],
      };
    }).filter((item): item is RecurringExpense => Boolean(item));
    if (entries.length > 0) updateRecurringExpenses((current) => [...entries, ...current]);
    goToNextOnboardingStep();
  }

  function saveOnboardingCategories(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = new Set(new FormData(event.currentTarget).getAll("categoryPreset").map(String));
    if (selected.size > 0) {
      updateCategoryDefinitions((current) => {
        const existingNames = new Set(current.map((category) => category.name.toLocaleLowerCase("pt-BR")));
        const nextPresets = onboardingCategoryPresets.filter((category) => selected.has(category.id) && !existingNames.has(category.name.toLocaleLowerCase("pt-BR")));
        return [...nextPresets, ...current];
      });
    }
    goToNextOnboardingStep();
  }

  function saveOnboardingReserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("reserveName") || "").trim();
    const monthlyAmount = Number(form.get("reserveAmount")) || 0;
    const targetAmount = Number(form.get("reserveTarget")) || 0;
    if (name && monthlyAmount > 0) {
      const goal: SavingsGoal = {
        id: crypto.randomUUID(),
        name,
        monthlyAmount,
        startsInMonth: month,
        pausedMonths: [],
      };
      if (targetAmount > 0) goal.targetAmount = targetAmount;
      updateSavingsGoals((current) => [goal, ...current]);
    }
    closeOnboarding(true);
  }

  function clearCurrentMonth() {
    const confirmed = window.confirm(`Apagar gastos manuais, planejamentos e ajustes exclusivos de ${labelMonth(month)}? A renda, os gastos recorrentes e as reservas continuarão ativos.`);
    if (!confirmed) return;
    for (const item of data.planned) void deleteProductImage(user?.uid ?? null, item.imageId);
    update(() => emptyMonth());
  }

  function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    if (!name) return;
    const color = String(form.get("color") || "#8e9991");
    const icon = String(form.get("icon") || "tag");
    const id = editingCategory?.id ?? `custom-${crypto.randomUUID()}`;
    updateCategoryDefinitions((current) => {
      const nextCategory = { id, name: name.slice(0, 36), color, icon };
      if (editingCategory) return current.map((category) => category.id === editingCategory.id ? nextCategory : category);
      return [nextCategory, ...current];
    });
    setEditingCategory(null);
    event.currentTarget.reset();
  }

  function removeCategory(category: CategoryDefinition) {
    const inUse = [
      ...data.expenses,
      ...data.planned,
      ...futurePlanned,
      ...recurringExpenses,
      ...Object.values(monthlyHistory).flatMap((item) => [...item.expenses, ...item.planned]),
    ].some((item) => item.category === category.id);
    if (inUse) {
      window.alert("Essa categoria ja tem movimentos vinculados. Renomeie para manter o historico organizado.");
      return;
    }
    updateCategoryDefinitions((current) => current.filter((item) => item.id !== category.id));
    if (editingCategory?.id === category.id) setEditingCategory(null);
  }

  function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const paymentMethodId = String(form.get("paymentMethodId") || "");
    let paymentMethod = paymentMethodById.get(paymentMethodId);
    if (paymentMethodId === "new-card") {
      const name = String(form.get("cardName") || "").trim();
      if (!name) return;
      paymentMethod = {
        id: crypto.randomUUID(),
        name,
        type: form.get("cardType") === "debit" ? "debit" : "credit",
        lastFour: String(form.get("cardLastFour") || "") || undefined,
      };
      const newCard = paymentMethod;
      updatePaymentMethods((current) => [...current, newCard]);
    }
    const expense: Expense = {
      id: editingExpense?.id ?? crypto.randomUUID(),
      description: String(form.get("description")),
      amount: Number(form.get("amount")),
      category: form.get("category") as Category,
      date: String(form.get("date")),
      source: paymentMethod?.type === "meal" || paymentMethodId === "legacy-meal" ? "meal" : "salary",
      paymentMethodId: paymentMethod ? paymentMethod.id : undefined,
      purchaseId: editingExpense?.purchaseId,
      installmentNumber: editingExpense?.installmentNumber,
      installmentCount: editingExpense?.installmentCount,
    };
    update((current) => {
      if (!editingExpense) return { ...current, expenses: [expense, ...current.expenses] };
      return { ...current, expenses: current.expenses.map((entry) => entry.id === editingExpense.id ? expense : entry) };
    });
    closeExpenseModal();
  }

  function openExpenseModal() {
    setEditingExpense(null);
    setExpensePaymentPreset("");
    setModal("expense");
  }

  function openEditExpenseModal(expense: Expense) {
    setEditingExpense(expense);
    setModal("expense");
  }

  function closeExpenseModal() {
    setAddingExpenseCard(false);
    setModal(null);
    setEditingExpense(null);
    setExpensePaymentPreset("");
  }

  function saveRecurringExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const paymentMethodId = String(form.get("paymentMethodId") || "");
    const paymentMethod = paymentMethodById.get(paymentMethodId);
    const item: RecurringExpense = {
      id: editingRecurringExpense?.id ?? crypto.randomUUID(),
      description: String(form.get("description")),
      amount: Number(form.get("amount")) || 0,
      category: form.get("category") as Category,
      source: paymentMethod?.type === "meal" || paymentMethodId === "legacy-meal" ? "meal" : "salary",
      paymentMethodId: paymentMethod ? paymentMethod.id : undefined,
      day: Math.min(Math.max(Number(form.get("day")) || 1, 1), 31),
      startsInMonth: String(form.get("startsIn") || month),
      skippedMonths: editingRecurringExpense?.skippedMonths ?? [],
    };
    updateRecurringExpenses((current) => {
      if (!editingRecurringExpense) return [item, ...current];
      return current.map((entry) => entry.id === item.id ? item : entry);
    });
    closeRecurringExpenseModal();
  }

  function openRecurringExpenseModal() {
    setEditingRecurringExpense(null);
    setModal("recurringExpense");
  }

  function openEditRecurringExpenseModal(item: RecurringExpense) {
    setEditingRecurringExpense(item);
    setModal("recurringExpense");
  }

  function closeRecurringExpenseModal() {
    setModal(null);
    setEditingRecurringExpense(null);
  }

  function removeRecurringExpense(item: RecurringExpense) {
    updateRecurringExpenses((current) => current.filter((entry) => entry.id !== item.id));
  }

  function savePaymentMethod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("logoProcessing") === "true") return;
    const type = String(form.get("type")) as PaymentMethod["type"];
    const item: PaymentMethod = {
      id: editingPaymentMethod?.id ?? crypto.randomUUID(),
      name: String(form.get("name")).trim(),
      color: String(form.get("cardColor") || "") || undefined,
      logoColor: String(form.get("logoColor") || "") || undefined,
      logoDataUrl: String(form.get("logoDataUrl") || "") || undefined,
      type,
      lastFour: String(form.get("lastFour") || "") || undefined,
      creditLimit: type === "credit" ? Number(form.get("creditLimit")) || undefined : undefined,
      closingDay: type === "credit" ? Number(form.get("closingDay")) || 1 : undefined,
      dueDay: type === "credit" ? Number(form.get("dueDay")) || 1 : undefined,
    };
    updatePaymentMethods((current) => editingPaymentMethod
      ? current.map((entry) => entry.id === item.id ? item : entry)
      : [item, ...current]);
    setEditingPaymentMethod(null);
    setModal(null);
  }

  function removePaymentMethod(item: PaymentMethod) {
    const inUse = [...data.expenses, ...recurringExpenses, ...Object.values(monthlyHistory).flatMap((entry) => entry.expenses)]
      .some((expense) => expense.paymentMethodId === item.id);
    if (inUse) {
      window.alert("Este meio de pagamento está vinculado a gastos. Edite-o para preservar o histórico.");
      return;
    }
    updatePaymentMethods((current) => current.filter((entry) => entry.id !== item.id));
  }

  function toggleRecurringExpenseMonth(item: RecurringExpense) {
    updateRecurringExpenses((current) => current.map((entry) => {
      if (entry.id !== item.id) return entry;
      const skippedMonths = new Set(entry.skippedMonths ?? []);
      if (skippedMonths.has(month)) skippedMonths.delete(month);
      else skippedMonths.add(month);
      return { ...entry, skippedMonths: Array.from(skippedMonths).sort() };
    }));
  }

  function saveSavingsGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const targetAmount = Number(form.get("targetAmount")) || 0;
    const item: SavingsGoal = {
      id: editingSavingsGoal?.id ?? crypto.randomUUID(),
      name: String(form.get("name") || "").trim(),
      monthlyAmount: Number(form.get("monthlyAmount")) || 0,
      startsInMonth: String(form.get("startsIn") || month),
      pausedMonths: editingSavingsGoal?.pausedMonths ?? [],
    };
    if (targetAmount > 0) item.targetAmount = targetAmount;
    updateSavingsGoals((current) => {
      if (!editingSavingsGoal) return [item, ...current];
      return current.map((entry) => entry.id === item.id ? item : entry);
    });
    closeSavingsGoalModal();
  }

  function openSavingsGoalModal() {
    setEditingSavingsGoal(null);
    setModal("savingsGoal");
  }

  function openEditSavingsGoalModal(item: SavingsGoal) {
    setEditingSavingsGoal(item);
    setModal("savingsGoal");
  }

  function closeSavingsGoalModal() {
    setModal(null);
    setEditingSavingsGoal(null);
  }

  function removeSavingsGoal(item: SavingsGoal) {
    updateSavingsGoals((current) => current.filter((entry) => entry.id !== item.id));
  }

  function toggleSavingsGoalMonth(item: SavingsGoal) {
    updateSavingsGoals((current) => current.map((entry) => {
      if (entry.id !== item.id) return entry;
      const pausedMonths = new Set(entry.pausedMonths ?? []);
      if (pausedMonths.has(month)) pausedMonths.delete(month);
      else pausedMonths.add(month);
      return { ...entry, pausedMonths: Array.from(pausedMonths).sort() };
    }));
  }

  async function savePlanned(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const isEditing = Boolean(editingPlanned);
    const productId = editingPlanned?.id ?? crypto.randomUUID();
    setSavingPlan(true);
    setPlanError("");
    let imageUrl = removePlannedImage ? undefined : editingPlanned?.imageUrl || productPreview.imageUrl || undefined;
    let imageId: string | undefined = removePlannedImage ? undefined : editingPlanned?.imageId;
    const previousImageId = editingPlanned?.imageId;

    try {
      if (productImage) {
        const optimizedImage = await optimizeProductImage(productImage);
        const savedImage = await saveProductImage(user?.uid ?? null, productId, optimizedImage);
        imageId = savedImage.imageId;
        imageUrl = undefined;
        setStoredProductImages((current) => ({ ...current, [savedImage.imageId]: savedImage.dataUrl }));
      }
    const item: PlannedPurchase = {
      id: productId,
      description: String(form.get("description")),
      amount: Number(form.get("amount")),
      category: productCategory,
      purchased: editingPlanned?.purchased ?? false,
      installments: Number(form.get("installments")) || 1,
      timing: productTiming,
    };
    if (item.timing === "future") item.startsInMonth = editingPlanned?.startsInMonth || month;
    const productUrl = safeProductUrl(String(form.get("productUrl") || ""));
    if (productUrl) item.productUrl = productUrl;
    if (imageUrl) item.imageUrl = imageUrl;
    if (imageId) item.imageId = imageId;
    if (isEditing) {
      update((current) => {
        const existingIndex = current.planned.findIndex((entry) => entry.id === item.id);
        const planned = current.planned.filter((entry) => entry.id !== item.id);
        if (item.timing !== "future") planned.splice(existingIndex >= 0 ? existingIndex : 0, 0, item);
        return { ...current, planned };
      });
      updateFuturePlanned((current) => {
        const existingIndex = current.findIndex((entry) => entry.id === item.id);
        const planned = current.filter((entry) => entry.id !== item.id);
        if (item.timing === "future") planned.splice(existingIndex >= 0 ? existingIndex : 0, 0, item);
        return planned;
      });
      if ((removePlannedImage || productImage) && previousImageId && previousImageId !== imageId) {
        void deleteProductImage(user?.uid ?? null, previousImageId);
        setStoredProductImages((current) => {
          const next = { ...current };
          delete next[previousImageId];
          return next;
        });
      }
    } else if (item.timing === "future") {
      updateFuturePlanned((current) => [item, ...current]);
    } else {
      update((current) => ({ ...current, planned: [item, ...current.planned] }));
    }
    closePlannedModal();
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : "Não foi possível salvar a imagem.");
    } finally {
      setSavingPlan(false);
    }
  }

  function openPlannedModal() {
    setEditingPlanned(null);
    setProductLink("");
    setProductName("");
    setProductAmount("");
    setProductInstallments(1);
    setProductTiming("current");
    setProductCategory("Outros");
    setProductImage(null);
    setManualImagePreview("");
    setRemovePlannedImage(false);
    setPlanError("");
    setProductPreview({ imageUrl: "", loading: false, message: "" });
    setModal("planned");
  }

  function openEditPlannedModal(item: PlannedPurchase) {
    const image = safeImageUrl((item.imageId && storedProductImages[item.imageId]) || item.imageUrl);
    setEditingPlanned(item);
    setProductLink(item.productUrl || "");
    setProductName(item.description);
    setProductAmount(String(item.amount));
    setProductInstallments(Math.max(item.installments || 1, 1));
    setProductTiming(item.timing === "future" ? "future" : "current");
    setProductCategory(item.category);
    setProductImage(null);
    setManualImagePreview("");
    setRemovePlannedImage(false);
    setPlanError("");
    setProductPreview({ imageUrl: image, loading: false, message: image ? "Imagem atual do produto." : "" });
    setModal("planned");
  }

  function closePlannedModal() {
    setModal(null);
    setEditingPlanned(null);
    setProductImage(null);
    setManualImagePreview("");
    setRemovePlannedImage(false);
    setPlanError("");
  }

  async function loadProductPreview() {
    const link = productLink.trim();
    if (!link) {
      setProductPreview({ imageUrl: "", loading: false, message: "Cole o link do produto primeiro." });
      return;
    }
    setProductPreview((current) => ({ ...current, loading: true, message: "" }));
    try {
      const response = await fetch(`/api/product-preview?url=${encodeURIComponent(link)}`);
      const result = await response.json() as { title?: string; imageUrl?: string; productUrl?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar a prévia.");
      if (result.productUrl) setProductLink(result.productUrl);
      if (result.title && !productName) setProductName(result.title.slice(0, 120));
      setProductPreview({ imageUrl: result.imageUrl || "", loading: false, message: result.imageUrl ? "Imagem encontrada automaticamente." : "Produto encontrado sem imagem." });
    } catch (error) {
      setProductPreview({ imageUrl: "", loading: false, message: error instanceof Error ? error.message : "Não foi possível carregar a prévia." });
    }
  }

  function chooseProductImage(file?: File) {
    if (!file) return;
    try {
      validateProductImage(file);
      setPlanError("");
      setProductImage(file);
      setRemovePlannedImage(false);
      const reader = new FileReader();
      reader.onload = () => setManualImagePreview(String(reader.result));
      reader.onerror = () => setPlanError("Não foi possível visualizar a imagem.");
      reader.readAsDataURL(file);
    } catch (error) {
      setProductImage(null);
      setManualImagePreview("");
      setPlanError(error instanceof Error ? error.message : "Imagem inválida.");
    }
  }

  async function chooseProfilePhoto(file?: File) {
    if (!file) return;
    setSavingProfilePhoto(true);
    setProfilePhotoError("");
    try {
      const optimizedImage = await optimizeProductImage(file);
      await updateProfilePhoto(optimizedImage);
    } catch (error) {
      setProfilePhotoError(error instanceof Error ? error.message : "Não foi possível salvar a foto.");
    } finally {
      setSavingProfilePhoto(false);
    }
  }

  async function removeProfilePhoto() {
    setSavingProfilePhoto(true);
    setProfilePhotoError("");
    try {
      await updateProfilePhoto(null);
    } catch {
      setProfilePhotoError("Não foi possível remover a foto.");
    } finally {
      setSavingProfilePhoto(false);
    }
  }

  function makePurchase(item: PlannedPurchase) {
    const installments = Math.max(item.installments || 1, 1);
    const preferredDay = new Date().getDate();
    const expenses = installmentAmounts(item.amount, installments).map((amount, index) => {
      const installmentMonth = shiftMonth(month, index);
      return {
        month: installmentMonth,
        expense: {
          id: `${item.id}:installment:${index + 1}`,
          description: installments > 1 ? `${item.description} · parcela ${index + 1}/${installments}` : item.description,
          amount,
          category: item.category,
          date: installmentDate(installmentMonth, preferredDay),
          source: "salary" as const,
          purchaseId: item.id,
          installmentNumber: index + 1,
          installmentCount: installments,
        },
      };
    });
    const firstExpense = expenses[0].expense;
    update((current) => ({
      ...current,
      planned: current.planned.filter((entry) => entry.id !== item.id),
      expenses: current.expenses.some((expense) => expense.id === firstExpense.id)
        ? current.expenses
        : [firstExpense, ...current.expenses],
    }));
    addExpensesToMonths(expenses.slice(1));
    void deleteProductImage(user?.uid ?? null, item.imageId);
  }

  function removePlanned(item: PlannedPurchase) {
    if (item.timing === "future") {
      updateFuturePlanned((current) => current.filter((entry) => entry.id !== item.id));
    } else {
      update((current) => ({ ...current, planned: current.planned.filter((entry) => entry.id !== item.id) }));
    }
    void deleteProductImage(user?.uid ?? null, item.imageId);
  }

  function togglePlanningTiming(item: PlannedPurchase) {
    if (item.timing === "future") {
      updateFuturePlanned((current) => current.filter((entry) => entry.id !== item.id));
      update((current) => ({ ...current, planned: [{ ...item, timing: "current" }, ...current.planned] }));
    } else {
      update((current) => ({ ...current, planned: current.planned.filter((entry) => entry.id !== item.id) }));
      updateFuturePlanned((current) => [{ ...item, timing: "future", startsInMonth: month }, ...current]);
    }
  }

  const userName = user?.displayName?.split(" ")[0] || "Você";
  const initials = user?.displayName
    ? user.displayName.split(" ").slice(0, 2).map((part) => part[0]).join("").toUpperCase()
    : "VO";
  const profileAvatar = safeImageUrl(profilePhoto || user?.photoURL || "");
  const nextTheme = theme === "dark" ? "light" : "dark";
  const onboardingIndex = onboardingSteps.findIndex((step) => step.id === onboardingStep);
  const planningTabs: Array<{ id: PlanningTab; label: string; icon: string }> = [
    { id: "trip", label: "Viagem", icon: "plane" },
    { id: "home", label: "Moradia", icon: "home" },
    { id: "car", label: "Carro", icon: "car" },
  ];
  const planningContext = {
    trip: { eyebrow: "MINHA VIAGEM", emptyTitle: "Qual é a viagem dos seus sonhos?", nameLabel: "Destino", namePlaceholder: "Ex.: Lisboa, Portugal", detailLabel: "Quando e com quem?", detailPlaceholder: "Ex.: Setembro de 2027 · 2 pessoas", costLabels: ["Passagens", "Hospedagem", "Passeios e alimentação"], accent: "trip" },
    home: { eyebrow: "MINHA MORADIA", emptyTitle: "Como é o imóvel que você procura?", nameLabel: "Imóvel ou região", namePlaceholder: "Ex.: Apartamento na Vila Mariana", detailLabel: "Tipo e prazo", detailPlaceholder: "Ex.: 2 quartos · comprar até 2028", costLabels: ["Entrada", "Documentação e mudança", "Móveis e reforma"], accent: "home" },
    car: { eyebrow: "MEU CARRO", emptyTitle: "Qual carro você quer ter?", nameLabel: "Modelo desejado", namePlaceholder: "Ex.: Honda City Touring", detailLabel: "Ano e versão", detailPlaceholder: "Ex.: 2025 · automático", costLabels: ["Entrada", "Documentação e seguro", "Manutenção inicial"], accent: "car" },
  }[planningTab];
  const planningProfile = planningProfiles[planningTab];
  const estimatedPlanningCost = planningProfile.costs.reduce((total, value) => total + value, 0);
  const planningTarget = planningProfile.targetAmount || estimatedPlanningCost;
  const planningRemaining = Math.max(planningTarget - planningProfile.savedAmount, 0);
  const planningProgress = planningTarget > 0 ? Math.min(planningProfile.savedAmount / planningTarget * 100, 100) : 0;
  const planningMonths = planningProfile.monthlyAmount > 0 ? Math.ceil(planningRemaining / planningProfile.monthlyAmount) : null;

  function updatePlanningProfile(patch: Partial<PlanningProfile>) {
    setPlanningProfiles((current) => ({ ...current, [planningTab]: { ...current[planningTab], ...patch } }));
  }

  function toggleTheme() {
    setTheme((current) => current === "dark" ? "light" : "dark");
  }

  if (cloudEnabled && (!authReady || !user || user.isAnonymous)) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="auth-visual"><div className="brand auth-brand"><span className="brand-mark"><i/><i/><i/></span><span>organizze</span></div><div className="auth-orbit"><span>{money.format(2450)}</span><small>seu saldo, no seu ritmo</small></div></div>
          <div className="auth-content">
            <span className="eyebrow">BEM-VINDO AO ORGANIZZE</span>
            <h1>Suas finanças.<br/>Mais simples, mais suas.</h1>
            <p>Entre para manter salário, gastos e planos protegidos e sincronizados.</p>
            {!authReady ? <div className="auth-loading">Preparando seu espaço...</div> : <button className="google-button" onClick={signInWithGoogle}><GoogleMark/>Continuar com Google</button>}
            {authError && <p className="auth-error">{authError}</p>}
            <small className="auth-privacy">O Organizze acessa apenas seu nome, e-mail e foto de perfil para identificar sua conta.</small>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><i/><i/><i/></span><span>organizze</span></div>
        <nav>
          <Link className={view === "overview" ? "active" : ""} href="/"><Icon name="grid"/>Visão geral</Link>
          <Link className={view === "expenses" ? "active" : ""} href="/gastos"><Icon name="wallet"/>Meus gastos</Link>
          <Link className={view === "cards" ? "active" : ""} href="/cartoes"><Icon name="wallet"/>Meus cartões</Link>
          <div className={`nav-folder ${view === "planning" ? "open" : ""}`}>
            <Link className={view === "planning" ? "active" : ""} href="/planejamento/viagem"><Icon name="target"/>Planejamento<Icon name="chevronRight" size={15}/></Link>
            {view === "planning" && <div className="nav-submenu">
              <Link className={planningTab === "trip" ? "active" : ""} href="/planejamento/viagem"><Icon name="plane" size={16}/>Viagem</Link>
              <Link className={planningTab === "home" ? "active" : ""} href="/planejamento/moradia"><Icon name="home" size={16}/>Moradia</Link>
              <Link className={planningTab === "car" ? "active" : ""} href="/planejamento/carro"><Icon name="car" size={16}/>Carro</Link>
            </div>}
          </div>
        </nav>
        <div className="sidebar-bottom">
          <div className="small-note"><span><Icon name="cloud" size={17}/>{cloudEnabled && user ? "Sincronizado" : "Salvo neste navegador"}</span><small>{cloudEnabled && user ? `Conta de ${userName}` : "Conecte o Firebase quando quiser"}</small><button className="sidebar-guide-button" type="button" onClick={openOnboarding}><Icon name="target" size={15}/>Guia inicial</button></div>
          <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={`Trocar para tema ${nextTheme === "dark" ? "escuro" : "claro"}`}><Icon name={theme === "dark" ? "sun" : "moon"} size={17}/><span>{theme === "dark" ? "Tema claro" : "Tema escuro"}</span></button>
          <Link className={view === "settings" ? "active" : ""} href="/configuracoes"><Icon name="settings"/>Configurações</Link>
          <div className="profile"><span className={`profile-avatar ${profileAvatar ? "has-photo" : ""}`} style={profileAvatar ? { backgroundImage: `url(${JSON.stringify(profileAvatar)})` } : undefined}>{profileAvatar ? null : initials}</span><div><strong>{userName}</strong><small>{user?.email || "Modo local"}</small></div>{user && <button onClick={signOut} aria-label="Sair da conta" title="Sair"><Icon name="logout" size={17}/></button>}</div>
        </div>
      </aside>

      <motion.main
        className={`${view}-view`}
        initial={{ y: reduceMotion ? 0 : 7 }}
        animate={{ y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <header>
          <div><span className="eyebrow">{pageHeading.eyebrow}</span><h1>{pageHeading.title}</h1><p>{pageHeading.description}</p></div>
          <div className="header-actions"><button className="setup-button" type="button" onClick={openOnboarding}><Icon name="target" size={17}/><span>Guia inicial</span></button><div className="month-picker"><button onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior"><Icon name="chevronLeft"/></button><span>{labelMonth(month)}</span><button onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês"><Icon name="chevronRight"/></button></div><button className="mobile-theme-toggle" type="button" onClick={toggleTheme} aria-label={`Trocar para tema ${nextTheme === "dark" ? "escuro" : "claro"}`}><Icon name={theme === "dark" ? "sun" : "moon"} size={19}/></button></div>
        </header>

        {!cloudEnabled && <div className="local-banner"><span>Modo local</span> Seus dados já estão sendo salvos neste dispositivo. Adicione as credenciais do Firebase para sincronizá-los na nuvem.</div>}

        {view === "planning" && <section className={`summary-grid planning-summary ${loading ? "is-loading" : ""}`} id="inicio">

          <article className="summary-card salary-card">
            <div className="card-heading"><span className="card-icon lime"><Icon name="wallet"/></span><span>Salário do mês</span><button onClick={() => setModal("salary")} aria-label="Editar salário"><Icon name="pencil" size={17}/></button></div>
            <strong>{money.format(salary)}</strong><small>{data.salaryOverride !== undefined ? "Ajuste exclusivo deste mês" : "Valor recorrente registrado"}</small>
          </article>
          <Link className="summary-card summary-card-link" href="/planejamento">
            <div className="card-heading"><span className="card-icon purple"><Icon name="cart"/></span><span>Compras planejadas</span></div>
            <strong>{money.format(plannedThisMonth)}</strong><small>{planned > 0 ? `${money.format(planned)} em compras no total` : "Nenhum valor reservado neste mês"}</small>
          </Link>

          <article className={`summary-card available-card ${available < 0 ? "negative" : ""}`}>
            <div className="card-heading"><span>Saldo livre</span><span className="live-dot">AGORA</span></div>
            <strong>{money.format(available)}</strong><small>Depois dos gastos, planos e reservas</small>
          </article>
        </section>}

        <section className={`content-grid ${view === "expenses" ? "expense-content" : view !== "overview" ? "focused-content" : ""}`}>
          {view === "cards" && <CardsPage spending={paymentSpending} monthLabel={labelMonth(month)} dashboard={cardDashboard}
            onAdd={() => { setEditingPaymentMethod(null); setModal("paymentMethod"); }}
            onEdit={(item) => { setEditingPaymentMethod(item); setModal("paymentMethod"); }}
            onExpense={(item) => { setEditingExpense(null); setExpensePaymentPreset(item.id); setAddingExpenseCard(false); setModal("expense"); }}
            onRemove={removePaymentMethod}/>}
          {view === "overview" && <OverviewPage month={month} salary={salary} spent={spent} salarySpent={salarySpent} available={available} mealAllowance={mealAllowance} mealSpent={mealSpent} planned={plannedThisMonth} reserved={reservedForGoals}
            budget={overviewLegendItems} entries={expenseEntries} cards={cardDashboard} alerts={helpfulAlerts} history={monthlyDashboard} report={financeReport}
            onExpense={openExpenseModal} onPlan={openPlannedModal} onGoal={openSavingsGoalModal} onSalary={() => setModal("salary")} onMeal={() => setModal("meal")} onExport={downloadReportsCsv} onMonth={setMonth}/>}

          {view === "expenses" && <ExpensesPage entries={expenseEntries} categories={categoryOptions} methods={paymentMethods} available={available} monthLabel={labelMonth(month)} dashboard={cardDashboard}
            onAdd={openExpenseModal}
            onEdit={(item) => item.kind === "recurring" ? openEditRecurringExpenseModal(item) : openEditExpenseModal(item)}
            onRemove={(item) => item.kind === "recurring" ? toggleRecurringExpenseMonth(item) : update((current) => ({ ...current, expenses: current.expenses.filter((entry) => entry.id !== item.id) }))}/>}

          {view === "planning" && <>
          <section className="planning-workspace" aria-label="Tipos de planejamento">
            <div className="planning-tabs" role="tablist" aria-label="Escolha o que deseja planejar">
              {planningTabs.map((tab) => <Link key={tab.id} role="tab" aria-selected={planningTab === tab.id} className={planningTab === tab.id ? "active" : ""} href={`/planejamento/${tab.id === "trip" ? "viagem" : tab.id === "home" ? "moradia" : "carro"}`}><Icon name={tab.icon} size={18}/><span>{tab.label}</span></Link>)}
            </div>
            <motion.div className={`planning-page ${planningContext.accent}`} key={planningTab} initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : .24 }}>
              <section className="planning-profile-card">
                <div className="planning-profile-heading"><span className="planning-profile-icon"><Icon name={planningTabs.find((tab) => tab.id === planningTab)?.icon || "target"} size={23}/></span><div><span className="eyebrow">{planningContext.eyebrow}</span><h2>{planningProfile.name || planningContext.emptyTitle}</h2><p>{planningProfile.detail || "Preencha os dados ao lado para transformar essa ideia em um plano financeiro."}</p></div></div>
                <div className="planning-progress"><div><span>Progresso da meta</span><strong>{Math.round(planningProgress)}%</strong></div><div><i style={{ width: `${planningProgress}%` }}/></div><small>{money.format(planningProfile.savedAmount)} de {money.format(planningTarget)}</small></div>
                <div className="planning-profile-actions"><button type="button" className="primary-button" onClick={openSavingsGoalModal}><Icon name="plus" size={16}/>Criar reserva mensal</button><button type="button" className="secondary-button" onClick={openPlannedModal}><Icon name="cart" size={16}/>Adicionar item</button></div>
              </section>

              <section className="planning-widget planning-editor-widget">
                <div className="planning-widget-heading"><div><span className="eyebrow">O QUE VOCÊ QUER</span><h3>Detalhes do plano</h3></div><span className="autosave-label"><Icon name="cloud" size={14}/>Salvo automaticamente</span></div>
                <div className="planning-editor-fields"><label>{planningContext.nameLabel}<input value={planningProfile.name} onChange={(event) => updatePlanningProfile({ name: event.target.value })} placeholder={planningContext.namePlaceholder}/></label><label>{planningContext.detailLabel}<input value={planningProfile.detail} onChange={(event) => updatePlanningProfile({ detail: event.target.value })} placeholder={planningContext.detailPlaceholder}/></label></div>
                <label>Observações<textarea value={planningProfile.notes} onChange={(event) => updatePlanningProfile({ notes: event.target.value })} placeholder="Preferências, links, lugares ou qualquer detalhe importante..."/></label>
              </section>

              <section className="planning-metrics">
                <article className="planning-widget metric"><span>Valor da meta</span><strong>{money.format(planningTarget)}</strong><small>{estimatedPlanningCost > 0 && !planningProfile.targetAmount ? "calculado pelos custos" : "quanto você pretende investir"}</small></article>
                <article className="planning-widget metric"><span>Ainda falta</span><strong>{money.format(planningRemaining)}</strong><small>{planningProgress > 0 ? `${Math.round(planningProgress)}% do caminho concluído` : "adicione o que já guardou"}</small></article>
                <article className="planning-widget metric highlight"><span>Previsão</span><strong>{planningMonths === null ? "—" : `${planningMonths} ${planningMonths === 1 ? "mês" : "meses"}`}</strong><small>com o aporte mensal informado</small></article>
              </section>

              <section className="planning-widget planning-budget-widget">
                <div className="planning-widget-heading"><div><span className="eyebrow">ORÇAMENTO</span><h3>Monte a estimativa</h3></div><strong>{money.format(estimatedPlanningCost)}</strong></div>
                <div className="planning-cost-grid">{planningContext.costLabels.map((label, index) => <label key={label}><span>{label}</span><input type="number" min="0" step="0.01" value={planningProfile.costs[index] || ""} onChange={(event) => { const costs = [...planningProfile.costs] as [number, number, number]; costs[index] = Number(event.target.value) || 0; updatePlanningProfile({ costs }); }} placeholder="R$ 0,00"/></label>)}</div>
                <div className="planning-money-fields"><label>Meta total personalizada<input type="number" min="0" step="0.01" value={planningProfile.targetAmount || ""} onChange={(event) => updatePlanningProfile({ targetAmount: Number(event.target.value) || 0 })} placeholder={estimatedPlanningCost ? money.format(estimatedPlanningCost) : "R$ 0,00"}/></label><label>Já tenho guardado<input type="number" min="0" step="0.01" value={planningProfile.savedAmount || ""} onChange={(event) => updatePlanningProfile({ savedAmount: Number(event.target.value) || 0 })} placeholder="R$ 0,00"/></label><label>Consigo guardar por mês<input type="number" min="0" step="0.01" value={planningProfile.monthlyAmount || ""} onChange={(event) => updatePlanningProfile({ monthlyAmount: Number(event.target.value) || 0 })} placeholder="R$ 0,00"/></label></div>
              </section>
            </motion.div>
          </section>

          <article className="panel savings-panel" id="reservas">
            <div className="panel-heading"><div><span className="eyebrow">RESERVA/OBJETIVO</span><h2>Dinheiro que não fica livre</h2></div><button className="text-button add-plan-button" onClick={openSavingsGoalModal}><Icon name="plus" size={18}/>Adicionar objetivo</button></div>
            <p className="planning-intro">Defina quanto vai guardar por mês. A reserva continua nos próximos meses e sai do saldo livre junto com gastos e compras planejadas.</p>
            <div className="savings-overview">
              <div><span>Reservado em {labelMonth(month)}</span><strong>{money.format(reservedForGoals)}</strong><small>{activeSavingsGoals.length} {activeSavingsGoals.length === 1 ? "objetivo ativo" : "objetivos ativos"}</small></div>
              <div><span>Metas cadastradas</span><strong>{savingsTargetTotal > 0 ? money.format(savingsTargetTotal) : "Sem meta final"}</strong><small>{savingsGoals.length} no total</small></div>
            </div>
            {savingsGoals.length === 0 ? <Empty icon="target" title="Nenhuma reserva ainda" text="Crie uma reserva mensal para viagem, emergência ou qualquer objetivo." action="Adicionar objetivo" onClick={openSavingsGoalModal}/> :
              <div className="savings-list">{savingsGoals.map((item) => {
                const paused = item.pausedMonths?.includes(month);
                const active = item.startsInMonth <= month && !paused;
                const monthsToTarget = item.targetAmount ? Math.ceil(item.targetAmount / item.monthlyAmount) : null;
                return <div className={`savings-row ${!active ? "inactive" : ""}`} key={item.id}>
                  <span className="category-icon savings-icon"><Icon name="target" size={17}/></span>
                  <div><strong>{item.name}</strong><small>{money.format(item.monthlyAmount)} por mês{item.targetAmount ? ` - meta de ${money.format(item.targetAmount)}` : ""}{monthsToTarget ? ` - cerca de ${monthsToTarget} meses` : ""}{paused ? " - pausado neste mês" : item.startsInMonth > month ? ` - começa em ${labelMonth(item.startsInMonth)}` : " - continua nos próximos meses"}</small></div>
                  <b>{active ? `- ${money.format(item.monthlyAmount)}` : money.format(0)}</b>
                  <button className="icon-button" aria-label={paused ? "Ativar neste mês" : "Pausar neste mês"} title={paused ? "Ativar neste mês" : "Pausar neste mês"} onClick={() => toggleSavingsGoalMonth(item)} disabled={item.startsInMonth > month}><Icon name="check" size={16}/></button>
                  <button className="icon-button" aria-label="Editar objetivo" onClick={() => openEditSavingsGoalModal(item)}><Icon name="pencil" size={16}/></button>
                  <button className="icon-button" aria-label="Excluir objetivo" onClick={() => removeSavingsGoal(item)}><Icon name="trash" size={16}/></button>
                </div>;
              })}</div>}
          </article>

          <article className="panel planning-panel" id="planejados">
            <div className="panel-heading"><div><span className="eyebrow">LISTA DE DESEJOS</span><h2>O que você quer comprar</h2></div><button className="text-button add-plan-button" onClick={openPlannedModal}><Icon name="plus" size={18}/>Adicionar produto</button></div>
            <p className="planning-intro">Compare o impacto no orçamento antes de decidir. O valor parcelado é calculado automaticamente.</p>
            {plannedPurchases.length === 0 ? <Empty icon="target" title="Sua lista está esperando uma ideia" text="Cole o link de um produto para visualizar preço, imagem e parcelamento em um só lugar." action="Adicionar primeiro produto" onClick={openPlannedModal}/> :
              <div className="product-grid">{plannedPurchases.map((item) => {
                const installments = Math.max(item.installments || 1, 1);
                const image = safeImageUrl((item.imageId && storedProductImages[item.imageId]) || item.imageUrl);
                const productUrl = safeProductUrl(item.productUrl);
                return <article className="product-card" key={item.id}>
                  <div className={`product-media ${image ? "has-image" : ""}`}>
                    {image ? <Image className="product-image" src={image} alt={item.description} fill sizes="(max-width: 760px) 100vw, (max-width: 1100px) 50vw, 33vw" unoptimized/> : <span><Icon name="cart" size={30}/><small>Prévia indisponível</small></span>}
                    <b>{storeName(productUrl)}</b>
                    <span className={`product-timing-badge ${item.timing === "future" ? "future" : "current"}`}>{item.timing === "future" ? "Compra futura" : "Neste mês"}</span>
                  </div>
                  <div className="product-details">
                    <span className="product-category">{categoryName(item.category)}</span>
                    <h3>{item.description}</h3>
                    <strong className="product-price">{money.format(item.amount)}</strong>
                    <div className="installment-box"><span>{installments}x</span><div><strong>{money.format(item.amount / installments)}</strong><small>{installments === 1 ? "pagamento à vista" : `por ${installments} meses · até ${labelMonth(shiftMonth(month, installments - 1))}`}</small></div></div>
                    <button className={`timing-toggle ${item.timing === "future" ? "is-future" : ""}`} onClick={() => togglePlanningTiming(item)}><Icon name={item.timing === "future" ? "target" : "wallet"} size={17}/><span><strong>{item.timing === "future" ? "Não desconta do saldo" : `${money.format(item.amount / installments)} neste mês`}</strong><small>{item.timing === "future" ? "Clique para trazer para este mês" : "Somente a parcela atual fica reservada"}</small></span></button>
                    <div className="product-actions">
                      {productUrl && <a href={productUrl} target="_blank" rel="noopener noreferrer">Ver na loja</a>}
                      {item.timing !== "future" && <button className="buy-button" title="Marcar como comprado" onClick={() => makePurchase(item)}><Icon name="check" size={16}/><span>Comprei</span></button>}
                      <button className="icon-button" aria-label="Editar planejamento" onClick={() => openEditPlannedModal(item)}><Icon name="pencil" size={17}/></button>
                      <button className="icon-button" aria-label="Excluir planejamento" onClick={() => removePlanned(item)}><Icon name="trash" size={17}/></button>
                    </div>
                  </div>
                </article>;
              })}</div>}
          </article>
          </>}

          {view === "settings" && <div className="settings-grid">
            <article className="panel settings-panel settings-finance-panel">
              <div className="settings-heading"><span className="settings-icon"><Icon name="wallet"/></span><div><span className="eyebrow">RENDA RECORRENTE</span><h2>Base de {labelMonth(month)}</h2><p>Por padrão, os valores continuam automaticamente nos próximos meses.</p></div></div>
              <form className="settings-form" key={month} onSubmit={saveMonthlySettings}>
                <div className="settings-fields">
                  <label>Salário líquido<input name="salary" type="number" min="0" step="0.01" defaultValue={salary || ""} placeholder="R$ 0,00"/></label>
                  <label>Vale-alimentação<input name="mealAllowance" type="number" min="0" step="0.01" defaultValue={mealAllowance || ""} placeholder="R$ 0,00"/></label>
                </div>
                <label className="settings-scope">Aplicar alteração<select name="scope" defaultValue="forward"><option value="forward">Deste mês em diante</option><option value="month">Somente neste mês</option></select></label>
                <button className="primary-button" type="submit">Salvar valores</button>
              </form>
            </article>

            <article className="panel settings-panel"><div className="settings-heading"><span className="settings-icon"><Icon name="wallet"/></span><div><h2>Seus cartões ganharam um espaço próprio</h2><p>Acompanhe gastos e gerencie seus cartões na sua carteira.</p></div></div><Link href="/cartoes" className="text-button">Abrir meus cartões <Icon name="chevronRight" size={16}/></Link></article>

            <article className="panel settings-panel settings-recurring-panel">
              <div className="settings-heading"><span className="settings-icon"><Icon name="arrowUp"/></span><div><span className="eyebrow">GASTOS RECORRENTES</span><h2>Fixos de todo mês</h2><p>Aluguel, internet, academia, assinaturas e outras contas entram automaticamente no saldo.</p></div></div>
              <div className="recurring-toolbar">
                <div className="recurring-summary"><strong>{money.format(recurringSpent)}</strong><span>{activeRecurringExpenses.length} ativos em {labelMonth(month)}</span></div>
                <button className="secondary-button" type="button" onClick={openRecurringExpenseModal}><Icon name="plus" size={17}/>Adicionar gasto fixo</button>
              </div>
              {recurringExpenses.length === 0 ? <div className="settings-empty">Nenhum gasto fixo cadastrado.</div> :
                <div className="recurring-list">{recurringExpenses.map((item) => {
                  const skipped = item.skippedMonths?.includes(month);
                  const active = item.startsInMonth <= month && !skipped;
                  return <div className={`recurring-row ${!active ? "inactive" : ""}`} key={item.id}>
                    <CategoryMark category={categoryDetails(item.category)} size={17}/>
                    <div><strong>{item.description}</strong><small>{money.format(item.amount)} · dia {item.day} · {categoryName(item.category)}{skipped ? " · pulado neste mês" : item.startsInMonth > month ? ` · começa em ${labelMonth(item.startsInMonth)}` : ""}</small></div>
                    <button className="icon-button" aria-label={skipped ? "Cobrar neste mês" : "Pular neste mês"} title={skipped ? "Cobrar neste mês" : "Pular neste mês"} onClick={() => toggleRecurringExpenseMonth(item)} disabled={item.startsInMonth > month}><Icon name="check" size={16}/></button>
                    <button className="icon-button" aria-label="Editar gasto fixo" onClick={() => openEditRecurringExpenseModal(item)}><Icon name="pencil" size={16}/></button>
                    <button className="icon-button" aria-label="Excluir gasto fixo" onClick={() => removeRecurringExpense(item)}><Icon name="trash" size={16}/></button>
                  </div>;
                })}</div>}
            </article>

            <article className="panel settings-panel settings-categories-panel">
              <div className="settings-heading"><span className="settings-icon"><Icon name="tag"/></span><div><span className="eyebrow">CATEGORIAS</span><h2>Organize do seu jeito</h2><p>Crie categorias, escolha cor e icone, e encontre tudo mais rapido nos graficos.</p></div></div>
              <form className="category-form" key={editingCategory?.id || "new-category"} onSubmit={saveCategory}>
                <div className="category-form-preview">
                  <CategoryMark category={{ id: "preview", name: "", color: editingCategory?.color || "#8e9991", icon: editingCategory?.icon || "tag" }}/>
                  <strong>{editingCategory ? "Editar categoria" : "Nova categoria"}</strong>
                </div>
                <label>Nome<input name="name" placeholder="Ex.: Pets, Estudos, Viagens" defaultValue={editingCategory?.name || ""} required maxLength={36}/></label>
                <div className="category-style-row">
                  <label>Cor<input name="color" type="color" defaultValue={editingCategory?.color || "#8e9991"}/></label>
                  <label>Icone<select name="icon" defaultValue={editingCategory?.icon || "tag"}><option value="tag">Tag</option><option value="home">Casa</option><option value="meal">Comida</option><option value="car">Transporte</option><option value="heart">Saude</option><option value="sparkle">Lazer</option><option value="wallet">Carteira</option><option value="cart">Compra</option></select></label>
                </div>
                <div className="category-form-actions">
                  <button className="primary-button" type="submit">{editingCategory ? "Salvar categoria" : "Criar categoria"}</button>
                  {editingCategory && <button className="secondary-button" type="button" onClick={() => setEditingCategory(null)}>Cancelar</button>}
                </div>
              </form>
              <div className="category-search"><Icon name="grid" size={16}/><input value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)} placeholder="Pesquisar categoria"/></div>
              <div className="category-manager-list">
                {filteredSettingsCategories.map((category) => {
                  const isDefault = defaultCategories.some((item) => item.id === category.id);
                  return <div className="category-manager-row" key={category.id}>
                    <CategoryMark category={category} size={17}/>
                    <div><strong>{category.name}</strong><small>{isDefault ? "Padrao do Organizze" : "Personalizada"}</small></div>
                    <button className="icon-button" aria-label="Editar categoria" onClick={() => setEditingCategory(category)}><Icon name="pencil" size={16}/></button>
                    {!isDefault && <button className="icon-button" aria-label="Excluir categoria" onClick={() => removeCategory(category)}><Icon name="trash" size={16}/></button>}
                  </div>;
                })}
              </div>
            </article>

            <article className="panel settings-panel">
              <div className="account-profile">
                <span className={`account-avatar ${profileAvatar ? "has-photo" : ""}`} style={profileAvatar ? { backgroundImage: `url(${JSON.stringify(profileAvatar)})` } : undefined}>{profileAvatar ? null : initials}</span>
                <div>
                  <strong>{user?.displayName || "Modo local"}</strong>
                  <small>{savingProfilePhoto ? "Salvando foto..." : profilePhoto ? "Foto personalizada" : user?.photoURL ? "Foto do Google" : "Sem foto personalizada"}</small>
                  <div className="profile-photo-actions">
                    <label className="secondary-button profile-photo-button"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={savingProfilePhoto} onChange={(event) => { void chooseProfilePhoto(event.target.files?.[0]); event.currentTarget.value = ""; }}/><Icon name="plus" size={16}/>{profileAvatar ? "Trocar foto" : "Escolher foto"}</label>
                    {profilePhoto && <button className="secondary-button" type="button" onClick={removeProfilePhoto} disabled={savingProfilePhoto}>Remover foto</button>}
                  </div>
                </div>
              </div>
              {profilePhotoError && <div className="form-error profile-photo-error">{profilePhotoError}</div>}
              <div className="settings-heading"><span className="settings-icon"><Icon name="cloud"/></span><div><span className="eyebrow">CONTA E SINCRONIZAÇÃO</span><h2>{cloudEnabled ? "Dados protegidos na nuvem" : "Dados neste dispositivo"}</h2><p>{cloudEnabled ? "Suas alterações são sincronizadas automaticamente." : "O modo local mantém tudo salvo apenas neste navegador."}</p></div></div>
              <div className="account-details"><div><span>Perfil</span><strong>{user?.displayName || "Modo local"}</strong></div><div><span>E-mail</span><strong>{user?.email || "Não conectado"}</strong></div><div><span>Status</span><strong className="sync-status"><i/>{cloudEnabled ? "Sincronizado" : "Armazenamento local"}</strong></div></div>
              <div className="account-actions">
                <button className="secondary-button" type="button" onClick={toggleTheme}><Icon name={theme === "dark" ? "sun" : "moon"} size={17}/>{theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}</button>
                {user && <button className="secondary-button" onClick={signOut}><Icon name="logout" size={17}/>Sair da conta</button>}
              </div>
            </article>

            <article className="panel settings-panel settings-data-panel">
              <div className="settings-heading"><span className="settings-icon danger"><Icon name="trash"/></span><div><span className="eyebrow">DADOS DO MÊS</span><h2>Gerenciar {labelMonth(month)}</h2><p>A renda recorrente, os gastos fixos, reservas e compras futuras globais não serão removidos.</p></div></div>
              <div className="month-data-summary"><div><strong>{data.expenses.length}</strong><span>gastos manuais</span></div><div><strong>{activeRecurringExpenses.length}</strong><span>gastos fixos</span></div><div><strong>{activeSavingsGoals.length}</strong><span>reservas ativas</span></div><div><strong>{data.planned.length}</strong><span>planos deste mês</span></div><div><strong>{futurePlanned.length}</strong><span>compras futuras</span></div></div>
              <button className="danger-button" type="button" onClick={clearCurrentMonth} disabled={data.salary === 0 && data.mealAllowance === 0 && data.salaryOverride === undefined && data.mealAllowanceOverride === undefined && data.expenses.length === 0 && data.planned.length === 0}><Icon name="trash" size={17}/>Limpar dados deste mês</button>
            </article>
          </div>}
        </section>
      </motion.main>

      <nav className={`mobile-nav ${view === "cards" ? "has-cards-active" : ""}`}><Link className={view === "overview" ? "active" : ""} href="/"><Icon name="grid"/><small>Resumo</small></Link><Link className={view === "expenses" ? "active" : ""} href="/gastos"><Icon name="wallet"/><small>Gastos</small></Link><Link className={view === "cards" ? "active" : ""} href="/cartoes"><Icon name="wallet"/><small>Cartões</small></Link><button onClick={() => view === "planning" ? openPlannedModal() : openExpenseModal()}><Icon name="plus"/></button><Link className={view === "planning" ? "active" : ""} href="/planejamento/viagem"><Icon name="target"/><small>Planejar</small></Link><Link className={view === "settings" ? "active" : ""} href="/configuracoes"><Icon name="settings"/><small>Ajustes</small></Link></nav>

      {onboardingOpen && <div className="modal-backdrop onboarding-backdrop" role="presentation">
        <section className="modal onboarding-modal" role="dialog" aria-modal="true" aria-label="Guia inicial">
          <button className="modal-close" onClick={() => closeOnboarding(true)} aria-label="Fechar">×</button>
          <span className="eyebrow">PRIMEIRO USO</span>
          <h2>Configure seu mês em poucos passos</h2>
          <p>O Organizze fica mais esperto quando já sabe sua renda, contas fixas, categorias e primeira reserva.</p>
          <div className="onboarding-progress" aria-label={`Etapa ${onboardingIndex + 1} de ${onboardingSteps.length}`}>
            {onboardingSteps.map((step, index) => <span className={index <= onboardingIndex ? "active" : ""} key={step.id}>{step.label}</span>)}
          </div>

          {onboardingStep === "income" && <form onSubmit={saveOnboardingIncome}>
            <div className="onboarding-step-heading"><span className="settings-icon"><Icon name="wallet"/></span><div><strong>Renda base</strong><small>Esses valores continuam nos próximos meses automaticamente.</small></div></div>
            <div className="form-row">
              <label>Salário líquido<input name="salary" type="number" min="0" step="0.01" defaultValue={salary || ""} placeholder="R$ 0,00" autoFocus/></label>
              <label>Vale-alimentação<input name="mealAllowance" type="number" min="0" step="0.01" defaultValue={mealAllowance || ""} placeholder="R$ 0,00"/></label>
            </div>
            <div className="onboarding-actions"><button className="secondary-button" type="button" onClick={() => closeOnboarding(true)}>Pular guia</button><button className="primary-button" type="submit">Continuar</button></div>
          </form>}

          {onboardingStep === "fixed" && <form onSubmit={saveOnboardingFixed}>
            <div className="onboarding-step-heading"><span className="settings-icon"><Icon name="arrowUp"/></span><div><strong>Gastos fixos</strong><small>Aluguel, internet, academia e assinaturas entram todo mês no saldo.</small></div></div>
            {[1, 2].map((index) => <div className="onboarding-fixed-row" key={index}>
              <label>Descrição<input name={`fixed-${index}-description`} placeholder={index === 1 ? "Ex.: Internet" : "Ex.: Academia"}/></label>
              <div className="form-row">
                <label>Valor<input name={`fixed-${index}-amount`} type="number" min="0" step="0.01" placeholder="R$ 0,00"/></label>
                <label>Dia<input name={`fixed-${index}-day`} type="number" min="1" max="31" step="1" defaultValue={index === 1 ? 10 : 5}/></label>
              </div>
              <div className="form-row">
                <label>Pago com<select name={`fixed-${index}-source`} defaultValue="salary"><option value="salary">Salário</option><option value="meal">Vale-alimentação</option></select></label>
                <label>Categoria<select name={`fixed-${index}-category`} defaultValue="Casa">{categoryOptions.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
              </div>
            </div>)}
            <div className="onboarding-actions"><button className="secondary-button" type="button" onClick={goToNextOnboardingStep}>Deixar para depois</button><button className="primary-button" type="submit">Salvar fixos</button></div>
          </form>}

          {onboardingStep === "categories" && <form onSubmit={saveOnboardingCategories}>
            <div className="onboarding-step-heading"><span className="settings-icon"><Icon name="tag"/></span><div><strong>Categorias principais</strong><small>Escolha atalhos que combinam com seu dia a dia. As categorias padrão continuam existindo.</small></div></div>
            <div className="onboarding-category-grid">
              {onboardingCategoryPresets.map((category) => <label className="onboarding-category-option" key={category.id}>
                <input type="checkbox" name="categoryPreset" value={category.id}/>
                <CategoryMark category={category} size={17}/>
                <span>{category.name}</span>
              </label>)}
            </div>
            <div className="onboarding-actions"><button className="secondary-button" type="button" onClick={goToNextOnboardingStep}>Usar padrão</button><button className="primary-button" type="submit">Adicionar categorias</button></div>
          </form>}

          {onboardingStep === "reserve" && <form onSubmit={saveOnboardingReserve}>
            <div className="onboarding-step-heading"><span className="settings-icon"><Icon name="target"/></span><div><strong>Primeira reserva</strong><small>Separe uma quantia mensal para ela não aparecer como saldo livre.</small></div></div>
            <label>Nome da reserva<input name="reserveName" placeholder="Ex.: Reserva de emergência" autoFocus/></label>
            <div className="form-row">
              <label>Guardar por mês<input name="reserveAmount" type="number" min="0" step="0.01" placeholder="R$ 0,00"/></label>
              <label>Meta opcional<input name="reserveTarget" type="number" min="0" step="0.01" placeholder="R$ 0,00"/></label>
            </div>
            <div className="onboarding-finish-card"><strong>Pronto para usar</strong><small>Depois disso, o painel já mostra saldo livre considerando renda, contas fixas e reserva.</small></div>
            <div className="onboarding-actions"><button className="secondary-button" type="button" onClick={() => closeOnboarding(true)}>Concluir sem reserva</button><button className="primary-button" type="submit">Finalizar guia</button></div>
          </form>}
        </section>
      </div>}

      {modal === "salary" && <Modal title="Qual é o seu salário?" subtitle="O valor pode continuar nos próximos meses ou valer apenas para o mês selecionado." onClose={() => setModal(null)}><form onSubmit={saveSalary}><label>Salário líquido<input name="salary" type="number" min="0" step="0.01" defaultValue={salary || ""} placeholder="R$ 0,00" autoFocus required/></label><label>Aplicar alteração<select name="scope" defaultValue="forward"><option value="forward">Deste mês em diante</option><option value="month">Somente neste mês</option></select></label><button className="primary-button" type="submit">Salvar salário</button></form></Modal>}
      {modal === "meal" && <Modal title="Vale-alimentação" subtitle="O valor pode continuar nos próximos meses ou valer apenas para o mês selecionado." onClose={() => setModal(null)}><form onSubmit={saveMealAllowance}><label>Valor recebido<input name="mealAllowance" type="number" min="0" step="0.01" defaultValue={mealAllowance || ""} placeholder="R$ 0,00" autoFocus required/></label><label>Aplicar alteração<select name="scope" defaultValue="forward"><option value="forward">Deste mês em diante</option><option value="month">Somente neste mês</option></select></label><button className="primary-button" type="submit">Salvar vale-alimentação</button></form></Modal>}
      {modal === "expense" && <Modal title={editingExpense ? "Editar gasto" : "Registrar novo gasto"} subtitle="Anote agora para não precisar lembrar depois." onClose={closeExpenseModal}><form onSubmit={saveExpense}><label>Descrição<input name="description" placeholder="Ex.: Mercado da semana" defaultValue={editingExpense?.description || ""} autoFocus required/></label><div className="form-row"><label>Valor<input name="amount" type="number" min="0.01" step="0.01" defaultValue={editingExpense?.amount || ""} placeholder="R$ 0,00" required/></label><label>Data<input name="date" type="date" defaultValue={editingExpense?.date || new Date().toISOString().slice(0, 10)} required/></label></div><label>Cartão / forma de pagamento<select name="paymentMethodId" onChange={(event) => setAddingExpenseCard(event.target.value === "new-card")} defaultValue={editingExpense?.paymentMethodId || expensePaymentPreset || (editingExpense?.source === "meal" ? "legacy-meal" : "legacy-salary")}><option value="legacy-salary">Salário / conta corrente</option><option value="legacy-meal">Vale-alimentação</option>{paymentMethods.map((item) => <option value={item.id} key={item.id}>{item.name} · {paymentTypeLabel(item.type)}{item.lastFour ? ` · final ${item.lastFour}` : ""}</option>)}<option value="new-card">+ Cadastrar cartão agora</option></select></label>{addingExpenseCard ? <fieldset className="inline-card-fields"><legend>Qual cartão você usou?</legend><label>Nome do cartão<input name="cardName" placeholder="Ex.: Nubank, Itaú, C&amp;A" required maxLength={40} pattern=".*\S.*" title="Informe o nome do cartão"/></label><div className="form-row"><label>Tipo<select name="cardType" defaultValue="credit"><option value="credit">Crédito</option><option value="debit">Débito</option></select></label><label>Final do cartão (opcional)<input name="cardLastFour" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="1234"/></label></div><small className="form-hint">Ao salvar o gasto, este cartão fica cadastrado para as próximas compras.</small></fieldset> : <small className="form-hint">Selecione seu cartão ou escolha “+ Cadastrar cartão agora” na lista.</small>}<CategorySelect categories={categoryOptions} defaultValue={editingExpense?.category || "Outros"}/><button className="primary-button" type="submit">{editingExpense ? "Salvar alterações" : "Adicionar gasto"}</button></form></Modal>}
      {modal === "recurringExpense" && <Modal title={editingRecurringExpense ? "Editar gasto fixo" : "Novo gasto fixo"} subtitle="Use para contas que voltam todo mês, como aluguel, internet, academia ou assinaturas." onClose={closeRecurringExpenseModal}><form onSubmit={saveRecurringExpense}>
        <label>Descrição<input name="description" placeholder="Ex.: Internet" defaultValue={editingRecurringExpense?.description || ""} autoFocus required/></label>
        <div className="form-row"><label>Valor<input name="amount" type="number" min="0.01" step="0.01" defaultValue={editingRecurringExpense?.amount || ""} placeholder="R$ 0,00" required/></label><label>Dia de cobrança<input name="day" type="number" min="1" max="31" step="1" defaultValue={editingRecurringExpense?.day || 1} required/></label></div>
        <label>Pago com<select name="paymentMethodId" defaultValue={editingRecurringExpense?.paymentMethodId || (editingRecurringExpense?.source === "meal" ? "legacy-meal" : "legacy-salary")}><option value="legacy-salary">Salário / conta corrente</option><option value="legacy-meal">Vale-alimentação</option>{paymentMethods.map((item) => <option value={item.id} key={item.id}>{item.name} · {paymentTypeLabel(item.type)}</option>)}</select></label>
        <label>Começar<select name="startsIn" defaultValue={editingRecurringExpense?.startsInMonth || month}><option value={month}>Neste mês</option><option value={shiftMonth(month, 1)}>Próximo mês</option></select></label>
        <CategorySelect categories={categoryOptions} defaultValue={editingRecurringExpense?.category || "Casa"}/>
        <button className="primary-button" type="submit">{editingRecurringExpense ? "Salvar gasto fixo" : "Adicionar gasto fixo"}</button>
      </form></Modal>}
      {modal === "paymentMethod" && <Modal title={editingPaymentMethod ? "Editar meio de pagamento" : "Novo meio de pagamento"} subtitle="Dê um nome fácil de reconhecer, como Itaú Platinum ou Cartão C&A." onClose={() => { setEditingPaymentMethod(null); setModal(null); }}><form onSubmit={savePaymentMethod}>
        <label>Nome<input name="name" placeholder="Ex.: Itaú, C&A, Nubank" defaultValue={editingPaymentMethod?.name || ""} autoFocus required maxLength={40}/></label>
        <div className="form-row"><label>Tipo<select name="type" defaultValue={editingPaymentMethod?.type || "credit"}><option value="credit">Cartão de crédito</option><option value="debit">Cartão de débito</option><option value="pix">Pix</option><option value="cash">Dinheiro</option><option value="meal">Vale-alimentação</option></select></label><label>Últimos 4 dígitos<input name="lastFour" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="1234" defaultValue={editingPaymentMethod?.lastFour || ""}/></label></div>
        <div className="form-row"><label>Limite do cartão (opcional)<input name="creditLimit" type="number" min="0" step="0.01" placeholder="R$ 0,00" defaultValue={editingPaymentMethod?.creditLimit || ""}/></label><label>Dia de fechamento<input name="closingDay" type="number" min="1" max="31" defaultValue={editingPaymentMethod?.closingDay || 1}/></label></div>
        <label>Dia de vencimento<input name="dueDay" type="number" min="1" max="31" defaultValue={editingPaymentMethod?.dueDay || 1}/></label>
        <CardAppearanceEditor key={editingPaymentMethod?.id || "new"} method={editingPaymentMethod} submitLabel={editingPaymentMethod ? "Salvar alterações" : "Adicionar meio de pagamento"}/>
      </form></Modal>}
      {modal === "savingsGoal" && <Modal title={editingSavingsGoal ? "Editar objetivo" : "Nova reserva/objetivo"} subtitle="Separe uma quantia mensal para ela deixar de aparecer como saldo livre." onClose={closeSavingsGoalModal}><form onSubmit={saveSavingsGoal}>
        <label>Nome do objetivo<input name="name" placeholder="Ex.: Viagem, reserva de emergência" defaultValue={editingSavingsGoal?.name || ""} autoFocus required maxLength={80}/></label>
        <div className="form-row"><label>Guardar por mês<input name="monthlyAmount" type="number" min="0.01" step="0.01" defaultValue={editingSavingsGoal?.monthlyAmount || ""} placeholder="R$ 0,00" required/></label><label>Meta total opcional<input name="targetAmount" type="number" min="0" step="0.01" defaultValue={editingSavingsGoal?.targetAmount || ""} placeholder="R$ 0,00"/></label></div>
        <label>Começar<select name="startsIn" defaultValue={editingSavingsGoal?.startsInMonth || month}><option value={month}>Neste mês</option><option value={shiftMonth(month, 1)}>Próximo mês</option></select></label>
        <button className="primary-button" type="submit">{editingSavingsGoal ? "Salvar objetivo" : "Adicionar objetivo"}</button>
      </form></Modal>}
      {modal === "planned" && <Modal title={editingPlanned ? "Editar produto" : "Adicionar produto"} subtitle="Cole o link da loja e simule como essa compra cabe no seu orçamento." onClose={closePlannedModal}><form onSubmit={savePlanned}>
        <div className="product-link-field"><label>Link do produto<input name="productUrl" type="url" value={productLink} onChange={(event) => { setProductLink(event.target.value); setProductPreview({ imageUrl: "", loading: false, message: "" }); }} onBlur={() => productLink && void loadProductPreview()} placeholder="https://shopee.com.br/..." autoFocus/></label><button type="button" onClick={() => void loadProductPreview()} disabled={productPreview.loading}>{productPreview.loading ? "Buscando..." : "Buscar prévia"}</button></div>
        <div className="product-image-options">
          <label className="image-upload-button"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseProductImage(event.target.files?.[0])}/><span><Icon name="plus" size={17}/><strong>Escolher uma imagem</strong><small>JPG, PNG ou WebP · até 10 MB</small></span></label>
          {editingPlanned && (editingPlanned.imageId || editingPlanned.imageUrl) && !removePlannedImage && <button className="secondary-button" type="button" onClick={() => { setRemovePlannedImage(true); setProductImage(null); setManualImagePreview(""); }}>Remover imagem</button>}
          <small>A imagem escolhida por você substitui a prévia automática.</small>
        </div>
        {!removePlannedImage && (manualImagePreview || productPreview.imageUrl || productPreview.message) && <div className={`product-form-preview ${manualImagePreview || productPreview.imageUrl ? "with-image" : ""}`}><span style={manualImagePreview || productPreview.imageUrl ? { backgroundImage: `url(${JSON.stringify(manualImagePreview || productPreview.imageUrl)})` } : undefined}>{!manualImagePreview && !productPreview.imageUrl && <Icon name="cart"/>}</span><div><strong>{manualImagePreview ? "Sua imagem está pronta" : productPreview.imageUrl ? "Prévia encontrada" : "Sem imagem automática"}</strong><small>{manualImagePreview ? productImage?.name : productPreview.message}</small></div></div>}
        <label>Nome do produto<input name="description" value={productName} onChange={(event) => setProductName(event.target.value)} placeholder="Ex.: Fone de ouvido" required/></label>
        <div className="form-row"><label>Valor total<input name="amount" type="number" min="0.01" step="0.01" value={productAmount} onChange={(event) => setProductAmount(event.target.value)} placeholder="R$ 0,00" required/></label><label>Parcelamento<select name="installments" value={productInstallments} onChange={(event) => setProductInstallments(Number(event.target.value))}>{Array.from({ length: 24 }, (_, index) => index + 1).map((number) => <option value={number} key={number}>{number === 1 ? "À vista" : `${number} parcelas`}</option>)}</select></label></div>
        {Number(productAmount) > 0 && <div className="installment-simulation"><span>{productInstallments === 1 ? "Pagamento à vista" : `${productInstallments} parcelas de`}</span><strong>{money.format(Number(productAmount) / productInstallments)}</strong><small>{productInstallments === 1 ? "valor debitado deste mês" : `ao clicar em Comprei, as parcelas serão lançadas até ${labelMonth(shiftMonth(month, productInstallments - 1))} · total de ${money.format(Number(productAmount))}`}</small></div>}
        <label>Quando você pretende comprar?<select name="timing" value={productTiming} onChange={(event) => setProductTiming(event.target.value === "future" ? "future" : "current")}><option value="current">Neste mês — descontar do saldo</option><option value="future">No futuro — não descontar agora</option></select></label>
        {planError && <div className="form-error">{planError}</div>}
        <label>Categoria<select name="category" value={productCategory} onChange={(event) => setProductCategory(event.target.value as Category)}>{categoryOptions.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label><button className="primary-button" type="submit" disabled={savingPlan}>{savingPlan ? "Salvando imagem..." : editingPlanned ? "Salvar alterações" : "Adicionar ao planejamento"}</button>
      </form></Modal>}
    </div>
  );
}

function Empty({ icon, title, text, action, onClick }: { icon: string; title: string; text: string; action: string; onClick: () => void }) {
  return <div className="empty-state"><span><Icon name={icon} size={25}/></span><strong>{title}</strong><p>{text}</p><button onClick={onClick}>{action}</button></div>;
}

function GoogleMark() {
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.5-.2-2.2H12v4.3h5.4a4.7 4.7 0 0 1-2 3v2.8h3.3c1.9-1.8 2.9-4.4 2.9-7.9Z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.4l-3.3-2.8c-.9.6-2.1 1-3.4 1a5.9 5.9 0 0 1-5.6-4.1H3v2.9A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.4 13.7A6 6 0 0 1 6.1 12c0-.6.1-1.2.3-1.7v-3H3A10 10 0 0 0 2 12c0 1.7.4 3.2 1 4.6l3.4-2.9Z"/><path fill="#EA4335" d="M12 6.2c1.5 0 2.8.5 3.9 1.5l2.9-2.9A9.7 9.7 0 0 0 12 2a10 10 0 0 0-9 5.4l3.4 2.9A5.9 5.9 0 0 1 12 6.2Z"/></svg>;
}
