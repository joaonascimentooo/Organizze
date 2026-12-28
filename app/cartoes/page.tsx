import type { Metadata } from "next";
import { OrganizzeApp } from "@/features/finance";

export const metadata: Metadata = {
  title: "Meus cartões — Organizze",
  description: "Acompanhe seus cartões, gastos e limites em um só lugar.",
};

export default function CardsRoute() {
  return <OrganizzeApp view="cards"/>;
}
