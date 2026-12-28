import type { Metadata } from "next";
import { OrganizzeApp } from "@/features/finance";

export const metadata: Metadata = {
  title: "Planejar viagem — Organizze",
  description: "Planeje sua próxima viagem e acompanhe cada parte do orçamento.",
};

export default function TripPlanningPage() {
  return <OrganizzeApp view="planning" planningSection="trip"/>;
}
