import type { Metadata } from "next";
import { OrganizzeApp } from "@/features/finance";

export const metadata: Metadata = {
  title: "Planejar carro — Organizze",
  description: "Planeje a compra do seu carro e todos os custos envolvidos.",
};

export default function CarPlanningPage() {
  return <OrganizzeApp view="planning" planningSection="car"/>;
}
