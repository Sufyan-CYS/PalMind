import { useCallback, useMemo } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import type { BuildingKind } from './CityScene';

/** Names of the six game halls (must match GAME_SLOTS in backend/app/database/seed.py). */
const GAME_HALLS_AR = ['سباق الحساب', 'ذاكرة العلوم', 'ذاكرة الإنجليزية', 'حروف عربية', 'حروف إنجليزية', 'كلمات العلوم'];
const GAME_HALLS_EN = ['Math Race', 'Science Memory', 'English Memory', 'Arabic Letters', 'English Letters', 'Science Words'];

const ORDINAL_AR = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];

/** Localized names for the city's buildings. */
export function useCityLabels() {
  const { t, lang } = useI18n();
  const labels = useMemo<Record<BuildingKind, string>>(
    () => ({
      grade: t('yourGrade'),
      game: t('games'),
      hub: t('hub'),
      library: t('library'),
      lab: t('labBuilding'),
      arcade: t('arcade'),
      passport: t('passportOffice'),
      mentor: t('mentorTower'),
    }),
    [t],
  );
  const gradeLabel = useCallback((n: number) => (lang === 'ar' ? `الصف ${ORDINAL_AR[n - 1]}` : `Grade ${n}`), [lang]);
  const gameLabel = useCallback((slot: number) => (lang === 'ar' ? GAME_HALLS_AR : GAME_HALLS_EN)[slot - 1] ?? '', [lang]);
  return { labels, gradeLabel, gameLabel };
}
