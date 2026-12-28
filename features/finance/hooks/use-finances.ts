"use client";

import { useCallback, useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { arrayUnion, collection, deleteField, doc, onSnapshot, setDoc } from "firebase/firestore";
import { effectiveIncome } from "@/features/finance/domain/finance-calculations";
import { monthKey } from "@/features/finance/domain/months";
import { CategoriesData, CategoryDefinition, defaultCategories, emptyMonth, Expense, FuturePlanningData, IncomeChange, IncomePreferences, MonthData, PaymentMethod, PaymentMethodsData, PlannedPurchase, RecurringExpense, RecurringExpensesData, SavingsGoal, SavingsGoalsData } from "@/features/finance/types";
import { auth, db, hasFirebaseConfig } from "@/shared/firebase";
import { blobToDataUrl } from "@/features/planning";

const localKey = (month: string) => `organizze:${month}`;
const localFutureKey = "organizze:planned:future";
const localIncomeKey = "organizze:preferences:income";
const localProfileKey = "organizze:preferences:profile";
const localRecurringExpensesKey = "organizze:preferences:recurring-expenses";
const localSavingsGoalsKey = "organizze:preferences:savings-goals";
const localCategoriesKey = "organizze:preferences:categories";
const localPaymentMethodsKey = "organizze:preferences:payment-methods";
const emptyIncomePreferences = (): IncomePreferences => ({ salary: [], mealAllowance: [] });
const monthKeyPattern = /^\d{4}-\d{2}$/;
const hexColorPattern = /^#[0-9a-f]{6}$/i;
let cachedProfilePhoto = "";

function firestoreSafe(data: MonthData): MonthData {
  return JSON.parse(JSON.stringify(data)) as MonthData;
}

function normalizeMonthData(data?: Partial<MonthData>): MonthData {
  return {
    salary: data?.salary ?? 0,
    mealAllowance: data?.mealAllowance ?? 0,
    salaryOverride: data?.salaryOverride,
    mealAllowanceOverride: data?.mealAllowanceOverride,
    expenses: data?.expenses ?? [],
    planned: data?.planned ?? [],
  };
}

function normalizeIncomePreferences(data?: Partial<IncomePreferences>): IncomePreferences {
  return {
    salary: Array.isArray(data?.salary) ? data.salary : [],
    mealAllowance: Array.isArray(data?.mealAllowance) ? data.mealAllowance : [],
  };
}

function normalizeRecurringExpenses(data?: Partial<RecurringExpensesData> | RecurringExpense[]): RecurringExpense[] {
  const items = Array.isArray(data) ? data : data?.items;
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && typeof item.id === "string" && typeof item.description === "string")
    .map((item) => ({
      id: item.id,
      description: item.description,
      amount: Number(item.amount) || 0,
      category: item.category,
      source: item.source === "meal" ? "meal" : "salary",
      paymentMethodId: typeof item.paymentMethodId === "string" ? item.paymentMethodId : undefined,
      day: Math.min(Math.max(Number(item.day) || 1, 1), 31),
      startsInMonth: monthKeyPattern.test(item.startsInMonth) ? item.startsInMonth : monthKey(),
      skippedMonths: Array.isArray(item.skippedMonths) ? item.skippedMonths.filter((month) => monthKeyPattern.test(month)) : [],
    }));
}

function normalizeSavingsGoals(data?: Partial<SavingsGoalsData> | SavingsGoal[]): SavingsGoal[] {
  const items = Array.isArray(data) ? data : data?.items;
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && typeof item.id === "string" && typeof item.name === "string")
    .map((item) => ({
      id: item.id,
      name: item.name.trim().slice(0, 80) || "Reserva",
      monthlyAmount: Math.max(Number(item.monthlyAmount) || 0, 0),
      targetAmount: Number(item.targetAmount) > 0 ? Number(item.targetAmount) : undefined,
      startsInMonth: monthKeyPattern.test(item.startsInMonth) ? item.startsInMonth : monthKey(),
      pausedMonths: Array.isArray(item.pausedMonths) ? item.pausedMonths.filter((month) => monthKeyPattern.test(month)) : [],
    }))
    .filter((item) => item.monthlyAmount > 0);
}

function normalizeCategoryDefinitions(data?: Partial<CategoriesData> | CategoryDefinition[]): CategoryDefinition[] {
  const items = Array.isArray(data) ? data : data?.items;
  const merged = new Map(defaultCategories.map((category) => [category.id, category]));
  if (Array.isArray(items)) {
    for (const item of items) {
      if (!item || typeof item.id !== "string") continue;
      const id = item.id.trim();
      const name = typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 36) : id;
      if (!id || !name) continue;
      merged.set(id, {
        id,
        name,
        color: typeof item.color === "string" && hexColorPattern.test(item.color) ? item.color : "#8e9991",
        icon: typeof item.icon === "string" && item.icon.trim() ? item.icon.trim() : "tag",
      });
    }
  }
  return Array.from(merged.values());
}

function normalizePaymentMethods(data?: Partial<PaymentMethodsData> | PaymentMethod[]): PaymentMethod[] {
  const items = Array.isArray(data) ? data : data?.items;
  if (!Array.isArray(items)) return [];
  return items.filter((item) => item && typeof item.id === "string" && typeof item.name === "string").map((item) => ({
    id: item.id,
    name: item.name.trim().slice(0, 40) || "Meio de pagamento",
    type: ["credit", "debit", "pix", "cash", "meal"].includes(item.type) ? item.type : "debit",
    lastFour: /^\d{4}$/.test(item.lastFour || "") ? item.lastFour : undefined,
    color: typeof item.color === "string" && hexColorPattern.test(item.color) ? item.color : undefined,
    logoColor: typeof item.logoColor === "string" && hexColorPattern.test(item.logoColor) ? item.logoColor : undefined,
    logoDataUrl: typeof item.logoDataUrl === "string" && item.logoDataUrl.length <= 16000 && /^data:image\/(png|webp|jpeg);base64,[a-z0-9+/=]+$/i.test(item.logoDataUrl) ? item.logoDataUrl : undefined,
    creditLimit: Number(item.creditLimit) > 0 ? Number(item.creditLimit) : undefined,
    closingDay: item.type === "credit" ? Math.min(Math.max(Number(item.closingDay) || 1, 1), 31) : undefined,
    dueDay: item.type === "credit" ? Math.min(Math.max(Number(item.dueDay) || 1, 1), 31) : undefined,
  }));
}

function loadLocalMonth(month: string) {
  const saved = localStorage.getItem(localKey(month));
  return saved ? normalizeMonthData(JSON.parse(saved) as Partial<MonthData>) : emptyMonth();
}

function upsertIncomeChange(history: IncomeChange[], change: IncomeChange) {
  return [...history.filter((item) => item.effectiveFrom !== change.effectiveFrom), change]
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}

function initialProfilePhoto() {
  if (cachedProfilePhoto) return cachedProfilePhoto;
  if (typeof window === "undefined") return "";
  try {
    const saved = JSON.parse(localStorage.getItem(localProfileKey) || "{}") as Partial<{ photoDataUrl: string }>;
    cachedProfilePhoto = typeof saved.photoDataUrl === "string" ? saved.photoDataUrl : "";
  } catch {
    cachedProfilePhoto = "";
  }
  return cachedProfilePhoto || auth?.currentUser?.photoURL || "";
}

function syncProfilePhoto(value: string) {
  cachedProfilePhoto = value;
}

export function useFinances(month: string) {
  const [data, setData] = useState<MonthData>(emptyMonth());
  const [monthlyHistory, setMonthlyHistory] = useState<Record<string, MonthData>>({});
  const [futurePlanned, setFuturePlanned] = useState<PlannedPurchase[]>([]);
  const [incomePreferences, setIncomePreferences] = useState<IncomePreferences>(emptyIncomePreferences());
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpense[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [categoryDefinitions, setCategoryDefinitions] = useState<CategoryDefinition[]>(defaultCategories);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [profilePhoto, setProfilePhoto] = useState(initialProfilePhoto);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(() => auth?.currentUser ?? null);
  const [authReady, setAuthReady] = useState(() => !hasFirebaseConfig || Boolean(auth?.currentUser));
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasFirebaseConfig || !auth || !db) {
      const timer = window.setTimeout(() => {
        const saved = localStorage.getItem(localKey(month));
        const savedMonth = saved ? normalizeMonthData(JSON.parse(saved) as Partial<MonthData>) : emptyMonth();
        const savedFuture = JSON.parse(localStorage.getItem(localFutureKey) || "[]") as PlannedPurchase[];
        const savedIncome = normalizeIncomePreferences(JSON.parse(localStorage.getItem(localIncomeKey) || "{}") as Partial<IncomePreferences>);
        const savedRecurringExpenses = normalizeRecurringExpenses(JSON.parse(localStorage.getItem(localRecurringExpensesKey) || "{}") as Partial<RecurringExpensesData>);
        const savedSavingsGoals = normalizeSavingsGoals(JSON.parse(localStorage.getItem(localSavingsGoalsKey) || "{}") as Partial<SavingsGoalsData>);
        const savedCategories = normalizeCategoryDefinitions(JSON.parse(localStorage.getItem(localCategoriesKey) || "{}") as Partial<CategoriesData>);
        const savedPaymentMethods = normalizePaymentMethods(JSON.parse(localStorage.getItem(localPaymentMethodsKey) || "{}") as Partial<PaymentMethodsData>);
        const savedProfile = JSON.parse(localStorage.getItem(localProfileKey) || "{}") as Partial<{ photoDataUrl: string }>;
        const legacyFuture = savedMonth.planned.filter((item) => item.timing === "future");
        const nextFuture = [...savedFuture, ...legacyFuture]
          .filter((item, index, items) => items.findIndex((candidate) => candidate.id === item.id) === index)
          .map((item) => ({ ...item, timing: "future" as const, startsInMonth: item.startsInMonth || month }));
        const nextMonth = { ...savedMonth, planned: savedMonth.planned.filter((item) => item.timing !== "future") };
        if (legacyFuture.length > 0) {
          localStorage.setItem(localKey(month), JSON.stringify(nextMonth));
          localStorage.setItem(localFutureKey, JSON.stringify(nextFuture));
        }
        setData(nextMonth);
        setMonthlyHistory(() => {
          const months: Record<string, MonthData> = {};
          for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (!key?.startsWith("organizze:")) continue;
            const monthKey = key.replace("organizze:", "");
            if (!monthKeyPattern.test(monthKey)) continue;
            months[monthKey] = loadLocalMonth(monthKey);
          }
          months[month] = nextMonth;
          return months;
        });
        setFuturePlanned(nextFuture);
        const nextIncome = {
          salary: savedIncome.salary.length === 0 && savedMonth.salary > 0
            ? [{ effectiveFrom: month, value: savedMonth.salary }]
            : savedIncome.salary,
          mealAllowance: savedIncome.mealAllowance.length === 0 && savedMonth.mealAllowance > 0
            ? [{ effectiveFrom: month, value: savedMonth.mealAllowance }]
            : savedIncome.mealAllowance,
        };
        if (JSON.stringify(nextIncome) !== JSON.stringify(savedIncome)) localStorage.setItem(localIncomeKey, JSON.stringify(nextIncome));
        setIncomePreferences(nextIncome);
        setRecurringExpenses(savedRecurringExpenses);
        setSavingsGoals(savedSavingsGoals);
        setCategoryDefinitions(savedCategories);
        setPaymentMethods(savedPaymentMethods);
        const nextProfilePhoto = typeof savedProfile.photoDataUrl === "string" ? savedProfile.photoDataUrl : "";
        syncProfilePhoto(nextProfilePhoto);
        setProfilePhoto(nextProfilePhoto);
        setLoading(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const currentAuth = auth;
    const unsubscribeAuth = onAuthStateChanged(currentAuth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setData(emptyMonth());
        setRecurringExpenses([]);
        setSavingsGoals([]);
        setCategoryDefinitions(defaultCategories);
        setPaymentMethods([]);
        syncProfilePhoto("");
        setProfilePhoto("");
        setLoading(false);
      }
    });

    return unsubscribeAuth;
  }, [month]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const currentDb = db;
    const reference = doc(currentDb, "users", user.uid, "months", month);
    return onSnapshot(reference, (snapshot) => {
      const savedMonth = snapshot.exists() ? normalizeMonthData(snapshot.data() as Partial<MonthData>) : emptyMonth();
      const legacyFuture = savedMonth.planned.filter((item) => item.timing === "future");
      const nextMonth = { ...savedMonth, planned: savedMonth.planned.filter((item) => item.timing !== "future") };
      setData(nextMonth);
      if (legacyFuture.length > 0) {
        const planningReference = doc(currentDb, "users", user.uid, "preferences", "planning");
        void setDoc(planningReference, { planned: arrayUnion(...legacyFuture.map((item) => ({ ...item, timing: "future", startsInMonth: item.startsInMonth || month }))) }, { merge: true });
        void setDoc(reference, firestoreSafe(nextMonth));
      }
      setLoading(false);
    });
  }, [month, user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const currentDb = db;
    const reference = collection(currentDb, "users", user.uid, "months");
    return onSnapshot(reference, (snapshot) => {
      const months: Record<string, MonthData> = {};
      snapshot.forEach((monthSnapshot) => {
        if (!monthKeyPattern.test(monthSnapshot.id)) return;
        months[monthSnapshot.id] = normalizeMonthData(monthSnapshot.data() as Partial<MonthData>);
      });
      setMonthlyHistory(months);
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const reference = doc(db, "users", user.uid, "preferences", "planning");
    return onSnapshot(reference, (snapshot) => {
      const saved = snapshot.exists() ? (snapshot.data() as FuturePlanningData).planned : [];
      setFuturePlanned((saved || []).map((item) => ({ ...item, timing: "future" })));
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const reference = doc(db, "users", user.uid, "preferences", "income");
    return onSnapshot(reference, (snapshot) => {
      const saved = snapshot.exists() ? normalizeIncomePreferences(snapshot.data() as Partial<IncomePreferences>) : emptyIncomePreferences();
      setIncomePreferences(saved);
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const reference = doc(db, "users", user.uid, "preferences", "recurringExpenses");
    return onSnapshot(reference, (snapshot) => {
      const saved = snapshot.exists() ? normalizeRecurringExpenses(snapshot.data() as Partial<RecurringExpensesData>) : [];
      setRecurringExpenses(saved);
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const reference = doc(db, "users", user.uid, "preferences", "savingsGoals");
    return onSnapshot(reference, (snapshot) => {
      const saved = snapshot.exists() ? normalizeSavingsGoals(snapshot.data() as Partial<SavingsGoalsData>) : [];
      setSavingsGoals(saved);
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const reference = doc(db, "users", user.uid, "preferences", "categories");
    return onSnapshot(reference, (snapshot) => {
      const saved = snapshot.exists() ? normalizeCategoryDefinitions(snapshot.data() as Partial<CategoriesData>) : defaultCategories;
      setCategoryDefinitions(saved);
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const reference = doc(db, "users", user.uid, "preferences", "paymentMethods");
    return onSnapshot(reference, (snapshot) => {
      const saved = snapshot.exists() ? normalizePaymentMethods(snapshot.data() as Partial<PaymentMethodsData>) : [];
      setPaymentMethods(saved);
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const reference = doc(db, "users", user.uid, "preferences", "profile");
    return onSnapshot(reference, (snapshot) => {
      const saved = snapshot.exists() ? snapshot.data() as Partial<{ photoDataUrl: string }> : {};
      const nextProfilePhoto = typeof saved.photoDataUrl === "string" ? saved.photoDataUrl : "";
      syncProfilePhoto(nextProfilePhoto);
      if (nextProfilePhoto) localStorage.setItem(localProfileKey, JSON.stringify({ photoDataUrl: nextProfilePhoto }));
      else localStorage.removeItem(localProfileKey);
      setProfilePhoto(nextProfilePhoto);
    });
  }, [user]);

  const update = useCallback((recipe: (current: MonthData) => MonthData) => {
    setData((current) => {
      const next = recipe(current);
      if (!hasFirebaseConfig) localStorage.setItem(localKey(month), JSON.stringify(next));
      if (hasFirebaseConfig && user && db) {
        void setDoc(doc(db, "users", user.uid, "months", month), firestoreSafe(next));
      }
      setMonthlyHistory((months) => ({ ...months, [month]: next }));
      return next;
    });
  }, [month, user]);

  const updateFuturePlanned = useCallback((recipe: (current: PlannedPurchase[]) => PlannedPurchase[]) => {
    setFuturePlanned((current) => {
      const next = recipe(current).map((item) => ({ ...item, timing: "future" as const }));
      if (!hasFirebaseConfig) localStorage.setItem(localFutureKey, JSON.stringify(next));
      if (hasFirebaseConfig && user && db) {
        void setDoc(doc(db, "users", user.uid, "preferences", "planning"), { planned: next });
      }
      return next;
    });
  }, [user]);

  const updateRecurringIncome = useCallback((field: keyof IncomePreferences, value: number, effectiveFrom: string) => {
    setIncomePreferences((current) => {
      const next = { ...current, [field]: upsertIncomeChange(current[field], { effectiveFrom, value }) };
      if (!hasFirebaseConfig) localStorage.setItem(localIncomeKey, JSON.stringify(next));
      if (hasFirebaseConfig && user && db) {
        void setDoc(doc(db, "users", user.uid, "preferences", "income"), next);
      }
      return next;
    });
  }, [user]);

  const updateRecurringExpenses = useCallback((recipe: (current: RecurringExpense[]) => RecurringExpense[]) => {
    setRecurringExpenses((current) => {
      const next = recipe(current);
      if (!hasFirebaseConfig) localStorage.setItem(localRecurringExpensesKey, JSON.stringify({ items: next }));
      if (hasFirebaseConfig && user && db) {
        void setDoc(doc(db, "users", user.uid, "preferences", "recurringExpenses"), { items: JSON.parse(JSON.stringify(next)) });
      }
      return next;
    });
  }, [user]);

  const updateSavingsGoals = useCallback((recipe: (current: SavingsGoal[]) => SavingsGoal[]) => {
    setSavingsGoals((current) => {
      const next = normalizeSavingsGoals(recipe(current));
      if (!hasFirebaseConfig) localStorage.setItem(localSavingsGoalsKey, JSON.stringify({ items: next }));
      if (hasFirebaseConfig && user && db) {
        void setDoc(doc(db, "users", user.uid, "preferences", "savingsGoals"), { items: next });
      }
      return next;
    });
  }, [user]);

  const updateCategoryDefinitions = useCallback((recipe: (current: CategoryDefinition[]) => CategoryDefinition[]) => {
    setCategoryDefinitions((current) => {
      const next = normalizeCategoryDefinitions(recipe(current));
      if (!hasFirebaseConfig) localStorage.setItem(localCategoriesKey, JSON.stringify({ items: next }));
      if (hasFirebaseConfig && user && db) {
        void setDoc(doc(db, "users", user.uid, "preferences", "categories"), { items: next });
      }
      return next;
    });
  }, [user]);

  const updatePaymentMethods = useCallback((recipe: (current: PaymentMethod[]) => PaymentMethod[]) => {
    setPaymentMethods((current) => {
      const next = normalizePaymentMethods(recipe(current));
      if (!hasFirebaseConfig) localStorage.setItem(localPaymentMethodsKey, JSON.stringify({ items: next }));
      if (hasFirebaseConfig && user && db) {
        void setDoc(doc(db, "users", user.uid, "preferences", "paymentMethods"), { items: JSON.parse(JSON.stringify(next)) });
      }
      return next;
    });
  }, [user]);

  useEffect(() => {
    if (!hasFirebaseConfig || !user || !db) return;
    const initialValues: Record<string, unknown> = {};
    if (incomePreferences.salary.length === 0 && data.salary > 0) {
      initialValues.salary = arrayUnion({ effectiveFrom: month, value: data.salary });
    }
    if (incomePreferences.mealAllowance.length === 0 && data.mealAllowance > 0) {
      initialValues.mealAllowance = arrayUnion({ effectiveFrom: month, value: data.mealAllowance });
    }
    if (Object.keys(initialValues).length > 0) {
      void setDoc(doc(db, "users", user.uid, "preferences", "income"), initialValues, { merge: true });
    }
  }, [data.mealAllowance, data.salary, incomePreferences, month, user]);

  const addExpensesToMonths = useCallback((entries: Array<{ month: string; expense: Expense }>) => {
    if (!hasFirebaseConfig) {
      const changedMonths: Record<string, MonthData> = {};
      for (const entry of entries) {
        const key = localKey(entry.month);
        const saved = localStorage.getItem(key);
        const current = saved ? normalizeMonthData(JSON.parse(saved) as Partial<MonthData>) : emptyMonth();
        if (current.expenses.some((expense) => expense.id === entry.expense.id)) continue;
        const next = { ...current, expenses: [entry.expense, ...current.expenses] };
        changedMonths[entry.month] = next;
        localStorage.setItem(key, JSON.stringify(next));
      }
      if (Object.keys(changedMonths).length > 0) setMonthlyHistory((months) => ({ ...months, ...changedMonths }));
      return;
    }

    if (user && db) {
      for (const entry of entries) {
        void setDoc(
          doc(db, "users", user.uid, "months", entry.month),
          { expenses: arrayUnion(entry.expense) },
          { merge: true },
        );
      }
    }
  }, [user]);

  const updateProfilePhoto = useCallback(async (blob: Blob | null) => {
    const photoDataUrl = blob ? await blobToDataUrl(blob) : "";
    syncProfilePhoto(photoDataUrl);
    setProfilePhoto(photoDataUrl);
    if (photoDataUrl) localStorage.setItem(localProfileKey, JSON.stringify({ photoDataUrl }));
    else localStorage.removeItem(localProfileKey);
    if (!hasFirebaseConfig) {
      return;
    }
    if (user && db) {
      await setDoc(
        doc(db, "users", user.uid, "preferences", "profile"),
        photoDataUrl ? { photoDataUrl } : { photoDataUrl: deleteField() },
        { merge: true },
      );
    }
  }, [user]);

  const signInWithGoogle = useCallback(async () => {
    if (!auth) {
      setAuthError("Configure o Firebase para habilitar o login com Google.");
      return;
    }
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      if (auth.currentUser?.isAnonymous) {
        await linkWithPopup(auth.currentUser, provider);
      } else {
        await signInWithPopup(auth, provider);
      }
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setAuthError(code === "auth/account-exists-with-different-credential"
          ? "Este e-mail já usa outra forma de login."
          : "Não foi possível entrar com o Google. Tente novamente.");
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    if (auth) await firebaseSignOut(auth);
  }, []);

  const recurringSalary = effectiveIncome(incomePreferences.salary, month);
  const recurringMealAllowance = effectiveIncome(incomePreferences.mealAllowance, month);

  return { data, monthlyHistory, futurePlanned, incomePreferences, recurringSalary, recurringMealAllowance, recurringExpenses, savingsGoals, categoryDefinitions, paymentMethods, profilePhoto, update, updateFuturePlanned, updateRecurringIncome, updateRecurringExpenses, updateSavingsGoals, updateCategoryDefinitions, updatePaymentMethods, addExpensesToMonths, updateProfilePhoto, loading, cloudEnabled: hasFirebaseConfig, user, authReady, authError, signInWithGoogle, signOut };
}
