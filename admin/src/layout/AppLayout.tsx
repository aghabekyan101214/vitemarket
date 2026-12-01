import { NavLink, Outlet } from "react-router";
import { useWebsites } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { cx } from "@/components/ui";
import { flag } from "@/lib/locale";

const ROLE_LABEL = { admin: "Admin", catalog_manager: "Catalog manager", site_editor: "Site editor" } as const;

function navClass({ isActive }: { isActive: boolean }) {
  return cx(
    "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium",
    isActive ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800/60 hover:text-white",
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

export function AppLayout() {
  const { me, can, logout } = useAuth();
  const websites = useWebsites();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-slate-900 lg:flex">
        <div className="flex h-14 items-center gap-2 px-4">
          <div className="flex size-7 items-center justify-center rounded-md bg-indigo-500 text-sm font-bold text-white">M</div>
          <span className="text-sm font-semibold text-white">Showcase Admin</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Main">
          <NavLink to="/" end className={navClass}>
            <Icon d="M3 12 12 4l9 8M5 10v10h14V10" /> Dashboard
          </NavLink>
          <NavLink to="/products" className={navClass}>
            <Icon d="M20 7 12 3 4 7m16 0-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /> Products
          </NavLink>
          {can.isAdmin ? (
            <>
              <NavLink to="/users" className={navClass}>
                <Icon d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1m14-10a3 3 0 1 0 0-.01M22 19v-1a4 4 0 0 0-3-3.87M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /> Users
              </NavLink>
              <NavLink to="/activity" className={navClass}>
                <Icon d="M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /> Activity
              </NavLink>
            </>
          ) : null}
          <div className="px-2.5 pt-5 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Websites</div>
          {websites.data?.map((w) => (
            <NavLink key={w.id} to={`/websites/${w.id}`} className={navClass} title={w.key}>
              <span aria-hidden="true">{flag(w.country_code)}</span>
              <span className="truncate">{w.name}</span>
            </NavLink>
          ))}
          {can.isAdmin ? (
            <NavLink to="/websites/new" className={navClass}>
              <Icon d="M12 5v14M5 12h14" /> New website
            </NavLink>
          ) : null}
        </nav>
        <div className="border-t border-slate-800 px-4 py-3">
          <div className="truncate text-sm text-white" title={me.email}>{me.email}</div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">{ROLE_LABEL[me.role]}</span>
            <button type="button" onClick={logout} className="text-xs font-medium text-slate-300 hover:text-white">
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact top bar below the lg breakpoint. */}
        <header className="flex h-14 items-center gap-4 overflow-x-auto bg-slate-900 px-4 lg:hidden">
          <span className="text-sm font-semibold text-white">Admin</span>
          <NavLink to="/" end className={navClass}>Dashboard</NavLink>
          <NavLink to="/products" className={navClass}>Products</NavLink>
          {can.isAdmin ? <NavLink to="/users" className={navClass}>Users</NavLink> : null}
          <button type="button" onClick={logout} className="ml-auto text-xs text-slate-300">Sign out</button>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
