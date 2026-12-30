import React from 'react';
import {
  Compass,
  LayoutGrid,
  Route,
  Stamp as StampIcon,
  User,
  Users,
} from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { UserAvatar } from './UserAvatar';

interface SlimTopHeaderProps {
  isAuthenticated: boolean;
  onOpenAuthModal: () => void;
}

export const SlimTopHeader: React.FC<SlimTopHeaderProps> = ({
  isAuthenticated,
  onOpenAuthModal,
}) => {
  const location = useLocation();
  const isItineraries = location.pathname.startsWith('/itineraries');

  return (
    <header className="sticky top-0 z-40 w-full bg-[#fef8f4]/80 backdrop-blur-xl border-b border-[#e0c0b1]/30 no-print">
      <div
        className={
          isItineraries
            ? 'w-full px-4 h-[44px] flex items-center justify-between gap-4'
            : 'max-w-6xl mx-auto px-5 md:px-6 h-14 flex items-center justify-between gap-4'
        }
      >
        <Link
          to="/destinations"
          className="flex items-center gap-2 text-left whitespace-nowrap shrink-0"
        >
          <span
            className={`${
              isItineraries ? 'w-7 h-7' : 'w-8 h-8'
            } rounded-full bg-[#ff7a1a] flex items-center justify-center text-white shadow-sm`}
          >
            <Compass className="w-4 h-4" strokeWidth={2.25} />
          </span>
          <span
            className={`font-display font-extrabold tracking-tight text-[#1d1b19] ${
              isItineraries ? 'text-[17px] leading-none' : 'text-lg md:text-xl'
            }`}
          >
            Karvaan
          </span>
        </Link>

        {!isAuthenticated && (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className={`rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold whitespace-nowrap shrink-0 spring-tap shadow-sm cursor-pointer ${
              isItineraries
                ? 'h-[44px] min-[900px]:h-[30px] px-3 text-[13px]'
                : 'px-4 py-1.5 text-xs sm:text-sm'
            }`}
          >
            Sign In
          </button>
        )}
      </div>
    </header>
  );
};

interface LiquidGlassBottomNavProps {
  isAuthenticated: boolean;
  userName?: string;
  userPhotoURL?: string;
  unreadNotificationsCount?: number;
  onProtectedNavigate: (targetPath: string) => void;
}

interface NavItemConfig {
  to: string;
  label: string;
  protected?: boolean;
  Icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
}

const DOCK_ITEMS: NavItemConfig[] = [
  { to: '/destinations', label: 'Destinations', Icon: Compass },
  { to: '/discover', label: 'Discover', Icon: LayoutGrid },
  { to: '/itineraries', label: 'Itineraries', Icon: Route },
  { to: '/passport', label: 'Passport', Icon: StampIcon },
  { to: '/tribes', label: 'Tribes', protected: true, Icon: Users },
  { to: '/profile', label: 'Profile', protected: true, Icon: User },
];

export const LiquidGlassBottomNav: React.FC<LiquidGlassBottomNavProps> = ({
  isAuthenticated,
  userName,
  userPhotoURL,
  unreadNotificationsCount = 0,
  onProtectedNavigate,
}) => {
  const location = useLocation();

  const activeIndex = React.useMemo(() => {
    const path = location.pathname;
    if (path.startsWith('/destinations')) return 0;
    if (path.startsWith('/discover')) return 1;
    if (path.startsWith('/itineraries')) return 2;
    if (path.startsWith('/passport')) return 3;
    if (path.startsWith('/tribes')) return 4;
    if (path.startsWith('/profile')) return 5;
    return -1;
  }, [location.pathname]);

  const isDarkSurface = location.pathname.startsWith('/profile');

  return (
    <nav
      aria-label="Primary navigation"
      className={`karvaan-liquid-dock no-print ${
        isDarkSurface ? 'karvaan-liquid-dock-dark' : ''
      }`}
    >
      <div className="relative grid grid-cols-6 w-full h-full items-center">
        {activeIndex >= 0 && (
          <div
            aria-hidden="true"
            className="karvaan-liquid-pill pointer-events-none absolute top-0 bottom-0 left-0"
            style={{
              width: '16.6667%',
              transform: `translateX(${activeIndex * 100}%)`,
            }}
          />
        )}

        {DOCK_ITEMS.map((item, idx) => {
          const isMatched = activeIndex === idx;
          const IconComponent = item.Icon;
          const inactiveColor = isDarkSurface ? '#f3ede9' : '#3e2d24';
          const activeColor = isDarkSurface ? '#ff9b52' : '#c2410c';

          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={(e) => {
                if (item.protected && !isAuthenticated) {
                  e.preventDefault();
                  onProtectedNavigate(item.to);
                }
              }}
              aria-current={isMatched ? 'page' : undefined}
              className={() =>
                `karvaan-dock-item relative z-10 flex flex-col items-center justify-center h-full px-1 py-1 select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${
                  isMatched ? '' : 'karvaan-dock-item-inactive'
                }`
              }
              style={{
                color: isMatched ? activeColor : inactiveColor,
              }}
            >
              {item.to === '/profile' && isAuthenticated ? (
                <span
                  className={`inline-flex items-center justify-center w-[18px] h-[18px] rounded-full overflow-hidden ring-1 transition-colors ${
                    isMatched ? 'ring-[#EA580C]' : 'ring-white/70'
                  }`}
                >
                  <UserAvatar
                    name={userName}
                    photoURL={userPhotoURL}
                    sizeClass="w-[18px] h-[18px]"
                    textClass="text-[8px]"
                  />
                </span>
              ) : (
                <span className="relative inline-flex items-center justify-center">
                  <IconComponent
                    size={17}
                    strokeWidth={isMatched ? 2.25 : 1.85}
                    className="shrink-0"
                  />
                  {item.to === '/tribes' &&
                    isAuthenticated &&
                    unreadNotificationsCount > 0 && (
                      <span
                        aria-label={`${unreadNotificationsCount} unread notifications`}
                        className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[#ff7a1a] text-white text-[8px] font-bold leading-none inline-flex items-center justify-center shadow-xs"
                      >
                        {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                      </span>
                    )}
                </span>
              )}

              <span
                className="mt-0.5 leading-none whitespace-nowrap"
                style={{
                  fontSize: '9px',
                  fontWeight: 500,
                  textShadow: isDarkSurface
                    ? '0 1px 2px rgba(0, 0, 0, 0.5)'
                    : isMatched
                      ? '0 1px 1px rgba(255, 255, 255, 0.35)'
                      : '0 1px 2px rgba(255, 255, 255, 0.45)',
                }}
              >
                {item.label}
              </span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
};
