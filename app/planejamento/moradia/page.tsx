import type { Metadata } from "next";
import { OrganizzeApp } from "@/features/finance";

export const metadata: Metadata = {
  title: "Planejar moradia — Organizze",
  description: "Planeje seu próximo imóvel, mudança e custos de moradia.",
};

export default function HomePlanningPage() {
  return <OrganizzeApp view="planning" planningSection="home"/>;
}
