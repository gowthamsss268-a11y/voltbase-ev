import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  MapPin,
  Car,
  CalendarClock,
  Heart,
  Settings,
  LogOut,
  Shield,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import { MobileBottomNav } from '@/src/components/mobile/MobileBottomNav';

const navItems = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/find', label: 'Find Chargers', icon: MapPin },
  { to: '/vehicles', label: 'My Vehicles', icon: Car },
  { to: '/bookings', label: 'Bookings', icon: CalendarClock },
  { to: '/favourites', label: 'Favourites', icon: Heart },
  { to: '/profile', label: 'Profile & Settings', icon: Settings },
];

export function UserLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isMobileCustomHeaderRoute =
    location.pathname === '/dashboard' || location.pathname.startsWith('/book/');

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#111827]">
      {/* Desktop Sidebar (>= 1024px) — preserved verbatim */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#E2E8F0] bg-white">
        <div className="h-16 px-6 flex items-center border-b border-[#E2E8F0]">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#0B1220]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
              <Zap className="h-4 w-4" />
            </span>
            VoltPath
          </Link>
        </div>

        <nav aria-label="User navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#EFF6FF] text-[#2563EB]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#111827]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          {user?.role === 'admin' && (
            <div className="pt-4 mt-4 border-t border-[#E2E8F0]">
              <NavLink
                to="/admin"
                className="flex items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-sm font-medium text-[#0B1220] hover:bg-[#F1F5F9]"
              >
                <Shield className="h-4 w-4 text-[#2563EB] shrink-0" />
                <span>Admin Console</span>
              </NavLink>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-[#E2E8F0]">
          <div className="mb-3 px-2">
            <p className="text-sm font-semibold text-[#111827] truncate">{user?.name}</p>
            <p className="text-xs text-[#64748B] truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm font-medium text-[#64748B] hover:bg-red-50 hover:text-[#DC2626] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Desktop Header always shown >= 1024px; Mobile Header hidden on bespoke full-bleed routes */}
        <header
          className={`sticky top-0 z-30 h-16 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 lg:px-8 items-center justify-between gap-4 pt-safe ${
            isMobileCustomHeaderRoute ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex items-center gap-3">
            <Link
              to="/dashboard"
              className="lg:hidden inline-flex items-center gap-2 font-display text-base font-bold text-[#0B1220]"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2563EB] text-white">
                <Zap className="h-4 w-4" />
              </span>
              VoltPath
            </Link>
            <span className="hidden lg:inline text-sm text-[#64748B]">Driver Workspace</span>
          </div>

          <div className="flex items-center gap-2">
            {user?.role === 'admin' && (
              <Link
                to="/admin"
                className="lg:hidden inline-flex items-center gap-1 rounded-xl bg-[#0B1220] px-3 min-h-[40px] text-xs font-semibold text-white"
              >
                <Shield className="h-3.5 w-3.5 text-[#60A5FA]" />
                Admin
              </Link>
            )}
            <Link
              to="/find"
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#2563EB] px-3.5 py-2 min-h-[40px] lg:min-h-0 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
            >
              <MapPin className="h-3.5 w-3.5" />
              Find Chargers
            </Link>
          </div>
        </header>

        <main
          className={
            isMobileCustomHeaderRoute
              ? 'flex-1 lg:p-8 lg:max-w-[1280px] w-full mx-auto'
              : 'flex-1 p-4 sm:p-6 lg:p-8 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8 max-w-[1280px] w-full mx-auto'
          }
        >
          <Outlet />
        </main>
      </div>

      {/* Unified 4-Tab iOS Mobile & Tablet Navigation */}
      <MobileBottomNav />
    </div>
  );
}
