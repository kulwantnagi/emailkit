'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';

interface NavStateContextType {
  isMobileOpen: boolean;
  setIsMobileOpen: (open: boolean) => void;
  toggleMobile: () => void;
  closeMobile: () => void;
  isDesktopCollapsed: boolean;
  setIsDesktopCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  toggleDesktopCollapse: () => void;
}

const NavStateContext = createContext<NavStateContextType>({
  isMobileOpen: false,
  setIsMobileOpen: () => {},
  toggleMobile: () => {},
  closeMobile: () => {},
  isDesktopCollapsed: false,
  setIsDesktopCollapsed: () => {},
  toggleDesktopCollapse: () => {},
});

function shouldCollapseByDefault(path: string | null): boolean {
  if (!path) return false;
  // Campaign creation
  if (path === '/campaigns/create' || path.startsWith('/campaigns/create')) {
    return true;
  }
  // Specific drip sequence view/editor (e.g. /sequences/[id]), but not the sequence list /sequences
  if (path.startsWith('/sequences/') && path !== '/sequences') {
    return true;
  }
  return false;
}

export function NavStateProvider({ children }: { children: React.ReactNode }) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const pathname = usePathname();

  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(() => shouldCollapseByDefault(pathname));

  // Close mobile drawer on route change and collapse sidebar on default-collapsed routes
  useEffect(() => {
    setIsMobileOpen(false);
    setIsDesktopCollapsed(shouldCollapseByDefault(pathname));
  }, [pathname]);

  return (
    <NavStateContext.Provider
      value={{
        isMobileOpen,
        setIsMobileOpen,
        toggleMobile: () => setIsMobileOpen((prev) => !prev),
        closeMobile: () => setIsMobileOpen(false),
        isDesktopCollapsed,
        setIsDesktopCollapsed,
        toggleDesktopCollapse: () => setIsDesktopCollapsed((prev) => !prev),
      }}
    >
      {children}
    </NavStateContext.Provider>
  );
}

export function useNavState() {
  return useContext(NavStateContext);
}
