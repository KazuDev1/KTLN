"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface BreadcrumbContextValue {
  currentLabel: string | null;
  setCurrentLabel: (label: string | null) => void;
}

const BreadcrumbContext = createContext<BreadcrumbContextValue | null>(null);

export function BreadcrumbProvider({ children }: { children: ReactNode }) {
  const [currentLabel, setCurrentLabel] = useState<string | null>(null);
  const value = useMemo(
    () => ({ currentLabel, setCurrentLabel }),
    [currentLabel],
  );

  return (
    <BreadcrumbContext.Provider value={value}>
      {children}
    </BreadcrumbContext.Provider>
  );
}

export function useCurrentBreadcrumbLabel() {
  return useContext(BreadcrumbContext)?.currentLabel ?? null;
}

export function useSetBreadcrumbLabel(label: string | null) {
  const setCurrentLabel = useContext(BreadcrumbContext)?.setCurrentLabel;

  useEffect(() => {
    setCurrentLabel?.(label);
    return () => setCurrentLabel?.(null);
  }, [label, setCurrentLabel]);
}
