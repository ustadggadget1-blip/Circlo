import { useState } from "react";

type Section = "Home" | "Friends" | "Groups" | "Pages" | "Marketplace" | "Messages" | "Notifications";

const navItems: { label: Section; icon: string }[] = [
  { label: "Home", icon: "⌂" },
  { label: "Friends", icon: "♧" },
  { label: "Groups", icon: "◎" },
  { label: "Pages", icon: "▤" },
  { label: "Marketplace", icon: "▱" },
  { label: "Messages", icon: "✉" },
  { label: "Notifications", icon: "♢" }
];

function App() {
  const [active, setActive] = useState<Section>("Home");
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setActive("Home")} aria-label="Circlo home">
          <span className="brand-mark">c</span><span>circlo</span>
        </button>
        <div className="search-wrap">
          <span aria-hidden="true">⌕</span>
          <input aria-label="Search Circlo" placeholder="Search Circlo" />
        </div>
        <button className="avatar-button" aria-label="Open account menu" onClick={() => setMenuOpen(!menuOpen)}>U</button>
        {menuOpen && <div className="account-menu"><strong>Welcome to Circlo</strong><span>Your account menu will appear here after sign-in is implemented.</span></div>}
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="sidebar-heading">YOUR SPACE</div>
          {navItems.map((item) => (
            <button key={item.label} className={`nav-item ${active === item.label ? "selected" : ""}`} onClick={() => setActive(item.label)}>
              <span className="nav-icon">{item.icon}</span><span>{item.label}</span>
            </button>
          ))}
          <div className="sidebar-note">Your people. Your interests. Your Circlo.</div>
        </aside>

        <main className="main-content">
          <div className="welcome-row">
            <div><p className="eyebrow">YOUR COMMUNITY, CONNECTED</p><h1>{active === "Home" ? "Your world, in one circle." : active}</h1><p className="intro">A fresh space to connect, share and discover.</p></div>
            <span className="status-pill"><i /> New beginning</span>
          </div>

          {active === "Home" ? (
            <section className="feed-column">
              <div className="composer-card">
                <div className="composer-top"><div className="user-avatar">U</div><div><strong>Start a conversation</strong><p>Share something with your community.</p></div></div>
                <div className="composer-actions"><span>Photo or video</span><span>Feeling or activity</span><button disabled>Coming soon</button></div>
              </div>
              <div className="empty-feed">
                <div className="empty-art"><span>c</span><i /><b /></div>
                <h2>Your feed starts here</h2>
                <p>When people share posts, they’ll appear here. Friends, groups and pages will be connected as the platform is built.</p>
              </div>
            </section>
          ) : (
            <section className="empty-section">
              <div className="section-symbol">{navItems.find((item) => item.label === active)?.icon}</div>
              <h2>{active} is being built</h2>
              <p>This area is part of the Circlo foundation. Its features will be connected to the database and secured server APIs before release.</p>
              <button className="back-home" onClick={() => setActive("Home")}>Back to home</button>
            </section>
          )}
        </main>

        <aside className="right-rail">
          <div className="rail-card"><div className="rail-title">THE CIRCLO PLAN</div><h3>Built around community.</h3><p>Connect with friends, join groups, follow pages and discover what matters to you.</p><div className="rail-divider" /><div className="rail-foot">More features are coming in stages.</div></div>
        </aside>
      </div>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.slice(0, 5).map((item) => <button key={item.label} className={active === item.label ? "mobile-active" : ""} onClick={() => setActive(item.label)}><span>{item.icon}</span><small>{item.label}</small></button>)}
      </nav>
    </div>
  );
}

export default App;
