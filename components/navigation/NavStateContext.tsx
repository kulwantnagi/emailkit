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

const COLLAPSED_KEY = 'sidebar-collapsed';

export function NavStateProvider({ children }: { children: React.ReactNode }) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const pathname = usePathname();

  // Open by default; a collapse is remembered in this browser.
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(COLLAPSED_KEY) === '1') setIsDesktopCollapsed(true);
    } catch {}
  }, []);

  const toggleDesktopCollapse = () =>
    setIsDesktopCollapsed((prev) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, prev ? '0' : '1');
      } catch {}
      return !prev;
    });

  // Close the mobile drawer on route change.
  useEffect(() => {
    setIsMobileOpen(false);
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
        toggleDesktopCollapse,
      }}
    >
      {children}
    </NavStateContext.Provider>
  );
}

export function useNavState() {
  return useContext(NavStateContext);
}
