import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { ChevronRight, Cpu, LayoutDashboard, LogOut, Menu, ScrollText, Users, Warehouse } from "lucide-react";
import { useAuth } from "../app/AuthContext";
import BrandMark from "./BrandMark";
import NotificationBell from "./NotificationBell";
import PublicMobileNav from "./PublicMobileNav";

const adminLinks = [
  { to: "/admin/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { to: "/admin/users", label: "Residents", Icon: Users },
  { to: "/admin/logs", label: "Logs", Icon: ScrollText },
  { to: "/admin/hardware", label: "Hardware", Icon: Cpu },
  { to: "/admin/storage", label: "Storage", Icon: Warehouse },
];

const userLinks = [
  { to: "/user/home", label: "Home", icon: "home" },
  { to: "/user/redeem", label: "Redeem", icon: "rice_bowl" },
  { to: "/user/history", label: "History", icon: "history" },
  { to: "/user/account", label: "Account", icon: "person" },
];

// The admin sidebar can be collapsed to an icon rail; the choice is kept per browser.
const SIDEBAR_KEY = "ecorice.adminSidebar";
const readCollapsed = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false;
  }
};

const initialsOf = (name) =>
  String(name || "Admin")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

export default function AppLayout({ title, children }) {
  const { currentUser, logout } = useAuth();
  const isUser = currentUser?.role === "user";
  const [collapsed, setCollapsed] = useState(readCollapsed);

  const toggleSidebar = () => {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(SIDEBAR_KEY, value ? "expanded" : "collapsed");
      } catch {
        // Private windows can refuse storage; the toggle still works for this visit.
      }
      return !value;
    });
  };

  useEffect(() => {
    if (currentUser?.role !== "admin" || !title) return undefined;
    const previous = document.title;
    document.title = `${title} | EcoRice Admin`;
    return () => {
      document.title = previous;
    };
  }, [currentUser?.role, title]);

  if (isUser) {
    return (
      <div className="household-shell eco-user-shell">
        <header className="eco-user-nav">
          <Link className="eco-user-nav__brand" to="/user/home">
            <BrandMark />
            <span>EcoRice</span>
          </Link>

          <nav className="eco-user-nav__links" aria-label="Resident navigation">
            {userLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  isActive ? "eco-user-nav__link is-active" : "eco-user-nav__link"
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main className="household-main eco-user-main">{children}</main>
        <PublicMobileNav links={userLinks} label="Resident navigation" sliding />
      </div>
    );
  }

  const name = currentUser?.name || "Admin";

  return (
    <div className={`app-shell${collapsed ? " is-collapsed" : ""}`}>
      <aside className="adm-sidebar" id="adm-sidebar">
        <div className="adm-sidebar__header">
          <Link to="/admin/dashboard" className="adm-brand" title={collapsed ? "EcoRice admin console" : undefined}>
            <span className="adm-brand__mark">
              <BrandMark size={16} className="adm-brand__leaf" />
            </span>
            <span className="adm-brand__text">
              <strong>EcoRice</strong>
              <span>Admin console</span>
            </span>
          </Link>
          <button
            type="button"
            className="adm-btn adm-btn--ghost adm-btn--icon adm-sidebar__toggle"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            aria-controls="adm-sidebar"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <Menu />
          </button>
        </div>

        <p className="adm-sidebar__label">Manage</p>
        <nav className="adm-sidebar__nav" aria-label="Admin">
          {adminLinks.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => (isActive ? "adm-nav-link adm-nav-link--active" : "adm-nav-link")}
              title={collapsed ? label : undefined}
            >
              <Icon />
              <span className="adm-nav-link__label">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="adm-sidebar__footer">
          <span className="adm-avatar" aria-hidden="true">
            {initialsOf(name)}
          </span>
          <span className="adm-user">
            <strong>{name}</strong>
            <span>{currentUser?.email || "Administrator"}</span>
          </span>
          <button type="button" className="adm-btn adm-btn--ghost adm-btn--icon" onClick={logout} aria-label="Log out" title="Log out">
            <LogOut />
          </button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-header">
          <div className="adm-header__title">
            <span className="adm-header__mark" aria-hidden="true">
              <BrandMark size={14} className="adm-brand__leaf" />
            </span>
            <span className="adm-header__crumb">Admin</span>
            <ChevronRight />
            <h1>{title}</h1>
          </div>
          <div className="adm-header__actions">
            <NotificationBell />
            <button
              type="button"
              className="adm-btn adm-btn--ghost adm-btn--icon adm-header__logout"
              onClick={logout}
              aria-label="Log out"
            >
              <LogOut />
            </button>
          </div>
        </header>

        <main className="adm-content">{children}</main>
      </div>

      <nav className="adm-tabbar" aria-label="Admin">
        {adminLinks.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => (isActive ? "adm-tabbar__link is-active" : "adm-tabbar__link")}
          >
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
