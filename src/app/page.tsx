"use client";

import { useState } from "react";
import { AppShell, type NavTabId } from "@/components/AppShell";
import { AccountsView } from "@/components/accounts/AccountsView";
import { AnalyticsSyncView } from "@/components/analytics/AnalyticsSyncView";
import { BudgetsView } from "@/components/budgets/BudgetsView";
import { DashboardView } from "@/components/dashboard/DashboardView";
import { MonthlyPnlView } from "@/components/pnl/MonthlyPnlView";

export default function Home() {
  const [activeTab, setActiveTab] = useState<NavTabId>("dashboard");

  return (
    <AppShell activeTab={activeTab} onTabChange={setActiveTab}>
      {activeTab === "dashboard" && (
        <DashboardView onNavigate={setActiveTab} />
      )}
      {activeTab === "accounts" && <AccountsView />}
      {activeTab === "grid" && <BudgetsView />}
      {activeTab === "pnl" && <MonthlyPnlView />}
      {activeTab === "analytics" && <AnalyticsSyncView />}
    </AppShell>
  );
}
