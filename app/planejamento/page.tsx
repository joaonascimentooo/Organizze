import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Planejamento — Organizze",
  description: "Planeje suas próximas compras e proteja seu orçamento.",
};

export default function PlanningPage() {
  redirect("/planejamento/viagem");
}
