import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import { MobileBottomNav } from '@/src/components/mobile/MobileBottomNav';

export function PublicLayout() {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isMapWorkspace = location.pathname === '/find';
  const isAuthPage =
    location.pathname.startsWith('/auth') || location.pathname === '/admin/setup';

  const handleAnchorNav = (hash: string) => {
    if (location.pathname !== '/') {
      navigate(`/${hash}`);
      return;
    }
    const id = hash.replace('#', '');
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#111827]">
      {/* Desktop Header (>= 1024px) — preserved verbatim */}
      <header className="hidden lg:block sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-[#0B1220] whitespace-nowrap shrink-0"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
              <Zap className="h-4 w-4" />
            </span>
            <span>VoltPath</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-7 text-sm font-medium text-[#64748B]"
          >
            <Link
              to="/find"
              className={`hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 ${
                location.pathname === '/find' ? 'text-[#2563EB] font-semibold' : ''
              }`}
            >
              Find Chargers
            </Link>
            <button
              type="button"
              onClick={() => handleAnchorNav('#how-it-works')}
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => handleAnchorNav('#networks')}
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Charging Networks
            </button>
            <button
              type="button"
              onClick={() => handleAnchorNav('#about')}
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              About
            </button>
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            {isAuthenticated ? (
              <Link
                to={user?.role === 'admin' ? '/admin' : '/dashboard'}
                className="inline-flex items-center justify-center h-9 px-4 rounded-[10px] bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
              >
                {user?.role === 'admin' ? 'Admin Console' : 'Dashboard'}
              </Link>
            ) : (
              <>
                <Link
                  to="/auth/sign-in"
                  className="text-sm font-medium text-[#64748B] hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  to="/auth/register"
                  className="inline-flex items-center justify-center h-9 px-4 rounded-[10px] bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Compact Mobile Header only for Auth pages (Home, Explore, and Station Details have bespoke mobile headers) */}
      {isAuthPage && (
        <header className="lg:hidden sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md pt-safe">
          <div className="px-4 h-14 flex items-center justify-between">
            <Link
              to="/"
              className="inline-flex items-center gap-2 font-display text-base font-bold text-[#0B1220]"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2563EB] text-white">
                <Zap className="h-4 w-4" />
              </span>
              <span>VoltPath</span>
            </Link>
            <Link
              to="/find"
              className="min-h-[44px] inline-flex items-center text-xs font-semibold text-[#2563EB]"
            >
              Explore Map
            </Link>
          </div>
        </header>
      )}

      <main className="flex-1 flex flex-col">
        <Outlet />
      </main>

      {/* Desktop Footer (>= 1024px) — preserved verbatim */}
      {!isMapWorkspace && (
        <footer className="hidden lg:block border-t border-[#E2E8F0] bg-white">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              <div>
                <Link
                  to="/"
                  className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#0B1220]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2563EB] text-white">
                    <Zap className="h-4 w-4" />
                  </span>
                  VoltPath
                </Link>
                <p className="mt-3 text-sm text-[#64748B] leading-relaxed">
                  EV Charging Infrastructure Discovery, Availability, and Slot Booking for India.
                </p>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-[#111827]">Platform</h4>
                <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
                  <li>
                    <Link to="/find" className="hover:text-[#2563EB]">
                      Find Charging Stations
                    </Link>
                  </li>
                  <li>
                    <Link to="/dashboard" className="hover:text-[#2563EB]">
                      Driver Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link to="/vehicles" className="hover:text-[#2563EB]">
                      Manage Vehicles
                    </Link>
                  </li>
                  <li>
                    <Link to="/bookings" className="hover:text-[#2563EB]">
                      Slot Bookings
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-[#111827]">Account</h4>
                <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
                  <li>
                    <Link to="/auth/sign-in" className="hover:text-[#2563EB]">
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link to="/auth/register" className="hover:text-[#2563EB]">
                      Create Account
                    </Link>
                  </li>
                  <li>
                    <Link to="/auth/forgot-password" className="hover:text-[#2563EB]">
                      Reset Password
                    </Link>
                  </li>
                  <li>
                    <Link to="/admin" className="hover:text-[#2563EB]">
                      Admin Console
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-[#111827]">Data Transparency</h4>
                <p className="mt-3 text-xs text-[#64748B] leading-relaxed">
                  VoltPath distinguishes verified partner slots from public third-party registries. Live connector status is shown only when supplied by an integrated operator or slot controller.
                </p>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-[#F1F5F9] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
              <p>© {new Date().getFullYear()} VoltPath India. All rights reserved.</p>
              <p>Map services powered by Google Maps Platform.</p>
            </div>
          </div>
        </footer>
      )}

      {/* Fixed 4-Tab Mobile & Tablet Bottom Bar (<= 1023px) */}
      <MobileBottomNav />
    </div>
  );
}
