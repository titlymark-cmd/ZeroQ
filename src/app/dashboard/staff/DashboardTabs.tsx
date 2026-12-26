"use client";

import { useEffect, useState } from "react";

type Tab = { id: string; label: string };

export default function DashboardTabs({
  tabs,
  activeTab,
  isPlatformAdmin,
}: {
  tabs: Tab[];
  activeTab: string;
  isPlatformAdmin: boolean;
}) {
  const [current, setCurrent] = useState(activeTab);

  useEffect(() => {
    const activate = (tab: string, updateUrl = true) => {
      const navTab = tabs.some((item) => item.id === tab) ? tab : "more";
      setCurrent(navTab);
      document.querySelectorAll<HTMLElement>("[data-dashboard-tab-panel]").forEach((panel) => {
        const selected = panel.dataset.dashboardTabPanel === tab;
        panel.hidden = !selected;
        panel.classList.toggle("hidden", !selected);
      });
      document.querySelectorAll<HTMLElement>("[data-dashboard-tab]").forEach((control) => {
        const selected = control.dataset.dashboardTab === navTab;
        control.setAttribute("aria-current", selected ? "page" : "false");
        if (control.tagName === "BUTTON") {
          control.classList.toggle("bg-emerald-300", selected);
          control.classList.toggle("text-[#07100d]", selected);
          control.classList.toggle("text-white/60", !selected);
        }
      });
      if (updateUrl) {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", tab);
        window.history.pushState({}, "", url);
      }
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const control = target?.closest<HTMLElement>("[data-dashboard-tab]");
      const tab = control?.dataset.dashboardTab;
      if (!tab) return;
      event.preventDefault();
      activate(tab);
    };
    const handlePopState = () => {
      const tab = new URL(window.location.href).searchParams.get("tab") || "overview";
      activate(tab, false);
    };
    document.addEventListener("click", handleClick);
    window.addEventListener("popstate", handlePopState);
    return () => {
      document.removeEventListener("click", handleClick);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  return (
    <nav aria-label="Dashboard sections" className={`dashboard-nav fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#07100d]/90 px-2 py-2 backdrop-blur-2xl ${isPlatformAdmin ? "platform-admin-nav" : ""}`}>
      <div className="mx-auto flex max-w-3xl items-center justify-around gap-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-dashboard-tab={tab.id}
            aria-current={current === tab.id ? "page" : "false"}
            className={`rounded-xl px-2.5 py-2.5 text-xs font-semibold transition ${current === tab.id ? "bg-emerald-300 text-[#07100d]" : "text-white/60 hover:bg-white/10"}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </nav>
  );
}
