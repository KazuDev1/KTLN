"use client";

import { useCallback, useEffect } from "react";
import { useAuth } from "@/features/auth/auth-context";
import {
  getSettingsSection,
  saveSettingsSection,
} from "../services/settings-api";

/**
 * Loads a persisted settings section into the caller's form (via `onLoaded`,
 * usually the react-hook-form `reset`) and exposes `save` which persists the
 * whole section payload. A missing stored section keeps the form defaults.
 */
export function useSettingsSection<T extends Record<string, unknown>>(
  section: string,
  onLoaded: (value: T) => void,
) {
  const { accessToken } = useAuth();

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getSettingsSection(accessToken, section)
      .then((response) => {
        if (cancelled) return;
        if (response.value && Object.keys(response.value).length) {
          onLoaded(response.value as T);
        }
      })
      .catch(() => {
        // First run or transient failure: form keeps its defaults.
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, section, onLoaded]);

  const save = useCallback(
    async (values: T) => {
      if (!accessToken) throw new Error("MISSING_ACCESS_TOKEN");
      await saveSettingsSection(accessToken, section, values);
    },
    [accessToken, section],
  );

  return { save };
}
