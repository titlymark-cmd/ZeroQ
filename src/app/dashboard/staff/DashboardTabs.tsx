"use client";

import { useEffect, useState } from "react";
import { Building2, CalendarDays, ChevronRight, ClipboardList, Home, KeyRound, MoreHorizontal, ShieldCheck, Users, Wallet } from "lucide-react";

type Tab = { id: string; label: string };

export default function DashboardTabs({ tabs, activeTab, isPlatformAdmin, isSchoolAdmin = false }: { tabs: Tab[]; activeTab: string; isPlatformAdmin: boolean; isSchoolAdmin?: boolean }) {
  const [current, setCurrent] = useState(activeTab);
  const [moreOpen, setMoreOpen] = useState(activeTab === "more" || ["learners","intake","access","finance","applications","staff"].includes(activeTab));

  useEffect(() => {
    const activate = (tab: string, updateUrl = true) => {
      const nested = isPlatformAdmin && ["learners","intake","access","finance","applications"].includes(tab);
      const navTab = nested ? "more" : (tabs.some(item => item.id === tab) ? tab : "more");
      setCurrent(navTab);
      if (nested) setMoreOpen(true);
      document.querySelectorAll<HTMLElement>("[data-dashboard-tab-panel]").forEach(panel => {
        const selected = panel.dataset.dashboardTabPanel === tab;
        panel.hidden = !selected;
        panel.classList.toggle("hidden", !selected);
      });
      document.querySelectorAll<HTMLElement>("[data-dashboard-tab]").forEach(control => {
        const selected = control.dataset.dashboardTab === navTab;
        control.setAttribute("aria-current", selected ? "page" : "false");
        control.classList.toggle("is-active", selected);
      });
      const titles: Record<string,string> = {overview:"Overview",schools:"Schools",verification:"Verification Rules",applications:"Applications",learners:"Learners",finance:"Finance",more:"More",intake:"Intake periods",access:"Access & invitations",schedule:"Reporting schedule",staff:"Invite teacher",gate:"Gate verification"};
      const heading = document.querySelector<HTMLElement>("[data-dashboard-title]");
      if (heading) heading.textContent = titles[tab] ?? "Overview";
      if (updateUrl) {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", tab);
        window.history.pushState({}, "", url);
      }
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const filter = target.closest<HTMLElement>("[data-school-filter]");
      if (filter) {
        const value = filter.dataset.schoolFilter || "all";
        document.querySelectorAll<HTMLElement>("[data-school-filter]").forEach(item => item.classList.toggle("is-selected", item === filter));
        document.querySelectorAll<HTMLElement>("[data-school-card]").forEach(card => {
          const verified = card.dataset.verified === "true";
          const missing = card.dataset.countyMissing === "true";
          card.hidden = value === "verified" ? !verified : value === "pending" ? verified : value === "missing" ? !missing : false;
        });
        return;
      }
      const control = target.closest<HTMLElement>("[data-dashboard-tab]");
      const tab = control?.dataset.dashboardTab;
      if (!tab) return;
      event.preventDefault();
      if (tab === "more" && control?.hasAttribute("data-more-toggle")) {
        setMoreOpen(value => !value);
        activate("more");
        return;
      }
      setMoreOpen(["learners","intake","access","finance","applications","staff"].includes(tab));
      activate(tab);
      if (control?.hasAttribute("data-open-add-school")) {
        window.setTimeout(() => {
          const details = document.querySelector<HTMLDetailsElement>("[data-add-school-details]");
          if (details) details.open = true;
        }, 0);
      }
    };
    const onInput = (event: Event) => {
      const target = event.target as HTMLInputElement | null;
      if (!target?.matches("[data-school-search]")) return;
      const query = target.value.trim().toLowerCase();
      document.querySelectorAll<HTMLElement>("[data-school-card]").forEach(card => {
        const text = (card.dataset.searchText || "").toLowerCase();
        card.hidden = !!query && !text.includes(query);
      });
    };
    const onPopState = () => {
      const tab = new URL(window.location.href).searchParams.get("tab") || "overview";
      setMoreOpen(["learners","intake","access","finance","applications"].includes(tab) || tab === "more");
      activate(tab, false);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("input", onInput);
    window.addEventListener("popstate", onPopState);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("input", onInput);
      window.removeEventListener("popstate", onPopState);
    };
  }, [tabs]);

  if (!isPlatformAdmin) {
    const schoolPrimary = isSchoolAdmin ? [
      {id:"overview",label:"Home",Icon:Home},
        {id:"learners",label:"Learners",Icon:Users},
      {id:"verification",label:"Verify",Icon:ShieldCheck},
      {id:"schedule",label:"Schedule",Icon:CalendarDays},
      {id:"gate",label:"Gate",Icon:KeyRound},
      {id:"staff",label:"Staff",Icon:Users},
    ] : [
      {id:"gate",label:"Scan",Icon:KeyRound},
    ];
    return <nav className={`dashboard-nav ${isSchoolAdmin ? "school-admin-nav" : ""}`} aria-label="Dashboard sections">
      {(isSchoolAdmin ? schoolPrimary : tabs.slice(0,5).map(tab=>({...tab,Icon:ClipboardList}))).map(({id,label,Icon}) => <button key={id} type="button" data-dashboard-tab={id} className={current===id?"is-active":""}>
        <Icon size={18} strokeWidth={1.9}/><span>{label}</span>
      </button>)}
    </nav>;
  }

  const primary = [
    {id:"overview",label:"Home",Icon:Home},
    {id:"schools",label:"Schools",Icon:Building2},
    {id:"verification",label:"Verify",Icon:ShieldCheck},
    {id:"more",label:"More",Icon:MoreHorizontal},
  ];
  const secondary = [
    {id:"applications",label:"Applications",description:"Review and manage school applications",Icon:ClipboardList},
    {id:"learners",label:"Learners",description:"All learner registrations",Icon:Users},
    {id:"intake",label:"Intake",description:"Admissions periods and dates",Icon:CalendarDays},
    {id:"access",label:"Access",description:"Invitations and staff roles",Icon:KeyRound},
    {id:"finance",label:"Finance",description:"Admission fees and allocations",Icon:Wallet},
  ];
  return <>
    {moreOpen && <div className="more-menu-backdrop" onClick={() => setMoreOpen(false)} />}
    {moreOpen && <section className="more-menu-panel" aria-label="More dashboard sections">
      <div className="more-menu-heading"><div><span>WORKSPACE</span><h3>More sections</h3></div><button type="button" aria-label="Close menu" onClick={() => setMoreOpen(false)}>×</button></div>
      {secondary.map(({id,label,description,Icon})=><button type="button" key={id} data-dashboard-tab={id} className="more-menu-item">
        <span className="more-menu-icon"><Icon size={18}/></span><span className="more-menu-copy"><b>{label}</b><small>{description}</small></span><ChevronRight size={17} className="more-menu-chevron"/>
      </button>)}
    </section>}
    <nav className="dashboard-nav platform-admin-nav" aria-label="Dashboard sections">
      {primary.map(({id,label,Icon})=><button key={id} type="button" data-dashboard-tab={id} data-more-toggle={id==="more" ? "" : undefined} aria-current={current===id?"page":"false"} className={current===id?"is-active":""}>
        <Icon size={19} strokeWidth={1.9}/><span>{label}</span>
      </button>)}
    </nav>
  </>;
}
