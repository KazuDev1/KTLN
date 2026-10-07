"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import { getSettingsSection, saveSettingsSection } from '../services/settings-api';
export function useSettingsSection<T extends Record<string, unknown>>(section: string, onLoaded: (value: T) => void) {
 const { accessToken } = useAuth();
 const [status, setStatus] = useState<'LOADING' | 'LOADED' | 'ERROR'>('LOADING');
 const [error, setError] = useState<string | null>(null);
 const [attempt, setAttempt] = useState(0);
 const saving = useRef(false);
 const retry = useCallback(() => setAttempt((value) => value + 1), []);
 useEffect(() => {
  let cancelled = false;
  void Promise.resolve().then(async () => {
   if (cancelled || !accessToken) return;
   setStatus('LOADING'); setError(null);
   try {
    const response = await getSettingsSection(accessToken, section);
    if (cancelled) return;
    if (response.value && Object.keys(response.value).length) onLoaded(response.value as T);
    setStatus('LOADED');
   } catch (caught) {
    if (!cancelled) { setStatus('ERROR'); setError(caught instanceof Error ? caught.message : 'Không tải được cấu hình.'); }
   }
  });
  return () => { cancelled = true; };
 }, [accessToken, section, onLoaded, attempt]);
 const save = useCallback(async (values: T) => {
  if (!accessToken || status !== 'LOADED') throw new Error('Cấu hình chưa tải thành công. Hãy thử lại trước khi lưu.');
  if (saving.current) throw new Error('Đang lưu cấu hình.');
  saving.current = true;
  try { await saveSettingsSection(accessToken, section, values); } finally { saving.current = false; }
 }, [accessToken, section, status]);
 return { save, status, error, retry };
}
