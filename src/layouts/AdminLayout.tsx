import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  MapPin,
  Building2,
  PlugZap,
  Activity,
  CalendarCheck,
  Users,
  Database,
  FileDown,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Zap,
  ArrowLeft,
  Globe,
} from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';

const adminNav = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/coverage', label: 'India Coverage', icon: Globe },
  { to: '/admin/stations', label: 'Charging Stations', icon: MapPin },
  { to: '/admin/operators', label: 'Operators', icon: Building2 },
  { to: '/admin/connectors', label: 'Connectors', icon: PlugZap },
  { to: '/admin/availability', label: 'Availability Monitoring', icon: Activity },
  { to: '/admin/bookings', label: 'Bookings', icon: CalendarCheck },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/data-sources', label: 'Data Sources', icon: Database },
  { to: '/admin/import-jobs', label: 'Import Jobs', icon: FileDown },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#111827]">
      {/* Desktop Sidebar (>= 1024px) — preserved verbatim */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0B1220] text-white">
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/10">
          <Link to="/admin" className="inline-flex items-center gap-2 font-display text-lg font-bold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
              <Zap className="h-4 w-4" />
            </span>
            <span>VoltPath Admin</span>
          </Link>
        </div>

        <nav aria-label="Admin navigation" className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {adminNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#94A3B8] hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          <Link
            to="/dashboard"
            className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-medium text-[#94A3B8] hover:bg-white/5 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Driver Workspace
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-medium text-[#94A3B8] hover:bg-red-500/15 hover:text-red-300 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out ({user?.name})
          </button>
        </div>
      </aside>

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle admin menu"
              className="lg:hidden min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#111827] hover:bg-[#F1F5F9]"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <span className="text-sm font-semibold text-[#111827] truncate">
              Infrastructure & Operations Console
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#64748B] shrink-0">
            <span className="hidden sm:inline">{user?.email}</span>
            <Link
              to="/find"
              className="rounded-lg border border-[#E2E8F0] px-3 min-h-[38px] lg:min-h-0 lg:py-1.5 inline-flex items-center text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              View Public Map
            </Link>
          </div>
        </header>

        {/* Mobile/Tablet Touch Admin Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-[#E2E8F0] bg-[#0B1220] text-white p-3 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {adminNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2 rounded-xl px-3 min-h-[44px] text-xs font-medium ${
                        isActive ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:bg-white/5'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
            <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
              <Link
                to="/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1] bg-white/5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Driver Home
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium text-red-300 bg-red-500/15"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] lg:pb-8 max-w-[1400px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
