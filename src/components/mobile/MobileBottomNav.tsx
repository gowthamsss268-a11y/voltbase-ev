import { Link, useLocation } from 'react-router-dom';
import { Home, Compass, CalendarClock, User } from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';

export function MobileBottomNav() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const path = location.pathname;

  // Hide the bottom tab bar inside focused full-bleed subflows that have their own sticky CTA
  if (path.startsWith('/stations/') || path.startsWith('/book/')) {
    return null;
  }

  const tabs = [
    {
      key: 'home',
      label: 'Home',
      to: isAuthenticated ? '/dashboard' : '/',
      icon: Home,
      isActive: path === '/' || path === '/dashboard',
    },
    {
      key: 'explore',
      label: 'Explore',
      to: '/find',
      icon: Compass,
      isActive: path === '/find',
    },
    {
      key: 'bookings',
      label: 'Bookings',
      to: '/bookings',
      icon: CalendarClock,
      isActive: path === '/bookings',
    },
    {
      key: 'profile',
      label: 'Profile',
      to: isAuthenticated ? '/profile' : '/auth/sign-in',
      icon: User,
      isActive:
        path === '/profile' ||
        path === '/vehicles' ||
        path === '/favourites' ||
        path.startsWith('/auth') ||
        path.startsWith('/admin'),
    },
  ];

  return (
    <nav
      aria-label="Mobile primary navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-md pb-safe mobile-tap-clean shadow-[0_-4px_20px_rgba(11,18,32,0.04)]"
    >
      <div className="grid grid-cols-4 h-14 max-w-xl mx-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.key}
              to={tab.to}
              aria-current={tab.isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-[44px] transition-colors ${
                tab.isActive ? 'text-[#2563EB]' : 'text-[#64748B] active:text-[#111827]'
              }`}
            >
              <span
                className={`flex items-center justify-center h-7 w-12 rounded-xl transition-colors ${
                  tab.isActive ? 'bg-[#EFF6FF]' : 'bg-transparent'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" strokeWidth={tab.isActive ? 2.25 : 1.8} />
              </span>
              <span className={`text-[11px] leading-none ${tab.isActive ? 'font-semibold' : 'font-medium'}`}>
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
