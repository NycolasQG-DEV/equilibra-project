/**
 * useTourReadiness — consulta a API em tempo real durante o tutorial
 * e expõe quantas pessoas/setores existem, se atende o quórum mínimo (5/setor),
 * e se já há pesquisa ativa.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { get } from '../core/api';

export const MIN_MEMBERS_PER_SECTOR = 5; // quórum mínimo de privacidade NR-1

export interface TourReadiness {
  memberCount: number;
  sectorCount: number;
  activeSurveyCount: number;
  missingMembers: number;        // quanto falta para o mínimo (1 setor × 5)
  hasEnoughMembers: boolean;
  hasSectors: boolean;
  isLoading: boolean;
  refresh: () => void;
}

export function useTourReadiness(active: boolean): TourReadiness {
  const [memberCount, setMemberCount] = useState(0);
  const [sectorCount, setSectorCount] = useState(0);
  const [activeSurveyCount, setActiveSurveyCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetch_ = useCallback(async () => {
    if (!active) return;
    setIsLoading(true);
    try {
      const [members, groups, surveys] = await Promise.allSettled([
        get<unknown[]>('/members'),
        get<unknown[]>('/groups'),
        get<{ status?: string }[]>('/surveys'),
      ]);

      const mArr = members.status === 'fulfilled' && Array.isArray(members.value) ? members.value : [];
      const gArr = groups.status === 'fulfilled' && Array.isArray(groups.value) ? groups.value : [];
      const sArr = surveys.status === 'fulfilled' && Array.isArray(surveys.value) ? surveys.value : [];

      setMemberCount(mArr.length);
      setSectorCount(gArr.length);
      setActiveSurveyCount(
        sArr.filter((s) => s?.status === 'open' || s?.status === 'draft').length,
      );
    } catch {
      // silencia — tour não pode travar por falha de rede
    } finally {
      setIsLoading(false);
    }
  }, [active]);

  // Fetch inicial + poll a cada 3s enquanto tour está ativo
  useEffect(() => {
    if (!active) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    fetch_();
    intervalRef.current = setInterval(fetch_, 3000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [active, fetch_]);

  const needed = Math.max(0, MIN_MEMBERS_PER_SECTOR - memberCount);

  return {
    memberCount,
    sectorCount,
    activeSurveyCount,
    missingMembers: needed,
    hasEnoughMembers: memberCount >= MIN_MEMBERS_PER_SECTOR,
    hasSectors: sectorCount > 0,
    isLoading,
    refresh: fetch_,
  };
}
