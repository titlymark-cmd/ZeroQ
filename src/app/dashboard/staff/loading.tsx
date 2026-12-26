import "./dashboard.css";

export default function StaffDashboardLoading() {
  return <main className="zeroq-dashboard role-platform min-h-screen text-white">
    <div className="dashboard-shell mx-auto">
      <header className="dashboard-topbar"><div className="topbar-brand"><span className="zeroq-wordmark">Zero<span>Q</span></span><span className="admin-chip">SUPER ADMIN</span></div><div className="topbar-actions"><span className="zq-skeleton zq-avatar-skeleton"/><span className="zq-skeleton zq-avatar-skeleton"/></div></header>
      <div className="dashboard-heading"><div><span className="zq-skeleton zq-line-sm"/><span className="zq-skeleton zq-line-lg"/></div></div>
      <section className="home-workspace">
        <div className="home-greeting"><div><span className="zq-skeleton zq-line-sm"/><span className="zq-skeleton zq-line-lg"/><span className="zq-skeleton zq-line-md"/></div></div>
        <div className="kpi-grid">{[1,2,3,4].map(item=><div className="kpi-card" key={item}><span className="zq-skeleton zq-line-sm"/><span className="zq-skeleton zq-number"/><span className="zq-skeleton zq-line-md"/></div>)}</div>
        <div className="attention-card"><span className="zq-skeleton zq-avatar-skeleton"/><span className="zq-skeleton zq-line-md"/></div>
        <div className="quick-actions"><span className="zq-skeleton zq-line-md"/><div className="quick-action-grid">{[1,2,3,4].map(item=><span className="zq-skeleton zq-action-skeleton" key={item}/>)}</div></div>
        <div className="recent-schools"><span className="zq-skeleton zq-line-md"/>{[1,2,3].map(item=><div className="recent-school-row" key={item}><span className="zq-skeleton zq-avatar-skeleton"/><span className="zq-skeleton zq-line-md"/></div>)}</div>
      </section>
    </div>
  </main>;
}
