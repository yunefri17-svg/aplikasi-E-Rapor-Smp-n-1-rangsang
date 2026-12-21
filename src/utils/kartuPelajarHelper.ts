import { Classroom, Student } from '../types/erapor';
import { compareClassrooms } from './classroomSort';
import { normalizeDateToIso } from './dateFormat';
import { sortStudentsAlphabetically } from './studentSort';

export type KartuPelajarFilterMode = 'selected' | 'class' | 'all';

export interface KartuPelajarTheme {
  primaryColor: string;
  accentColor: string;
  headerTextColor: string;
}

export interface KartuPelajarThemePreset {
  id: string;
  name: string;
  theme: KartuPelajarTheme;
}

export const KARTU_PELAJAR_THEME_STORAGE_KEY = 'erapor_kartu_pelajar_theme_v1';
export const CARDS_PER_A4_PAGE = 10;

export const DEFAULT_KARTU_PELAJAR_THEME: KartuPelajarTheme = {
  primaryColor: '#0B4F3A', // Hijau Zamrud Riau
  accentColor: '#D4A017',  // Emas Melayu Riau
  headerTextColor: '#FFFFFF'
};

export const KARTU_PELAJAR_THEME_PRESETS: KartuPelajarThemePreset[] = [
  {
    id: 'riau-emerald',
    name: 'Zamrud Riau (Resmi)',
    theme: {
      primaryColor: '#0B4F3A',
      accentColor: '#D4A017',
      headerTextColor: '#FFFFFF'
    }
  },
  {
    id: 'nusantara-navy',
    name: 'Biru Nusantara',
    theme: {
      primaryColor: '#1E3A8A',
      accentColor: '#F59E0B',
      headerTextColor: '#FFFFFF'
    }
  },
  {
    id: 'kesultanan-maroon',
    name: 'Marun Kesultanan',
    theme: {
      primaryColor: '#7F1D1D',
      accentColor: '#EAB308',
      headerTextColor: '#FFFFFF'
    }
  },
  {
    id: 'teak-slate',
    name: 'Arang Elegan',
    theme: {
      primaryColor: '#0F172A',
      accentColor: '#10B981',
      headerTextColor: '#FFFFFF'
    }
  },
  {
    id: 'royal-teal',
    name: 'Toska Meranti',
    theme: {
      primaryColor: '#115E59',
      accentColor: '#FB923C',
      headerTextColor: '#FFFFFF'
    }
  }
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHexColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function normalizeKartuPelajarTheme(
  raw?: Partial<KartuPelajarTheme> | null
): KartuPelajarTheme {
  return {
    primaryColor: sanitizeHexColor(raw?.primaryColor, DEFAULT_KARTU_PELAJAR_THEME.primaryColor),
    accentColor: sanitizeHexColor(raw?.accentColor, DEFAULT_KARTU_PELAJAR_THEME.accentColor),
    headerTextColor: sanitizeHexColor(
      raw?.headerTextColor,
      DEFAULT_KARTU_PELAJAR_THEME.headerTextColor
    )
  };
}

export function loadKartuPelajarTheme(): KartuPelajarTheme {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_KARTU_PELAJAR_THEME };
    const saved = localStorage.getItem(KARTU_PELAJAR_THEME_STORAGE_KEY);
    if (!saved) return { ...DEFAULT_KARTU_PELAJAR_THEME };
    const parsed = JSON.parse(saved) as Partial<KartuPelajarTheme>;
    return normalizeKartuPelajarTheme(parsed);
  } catch {
    return { ...DEFAULT_KARTU_PELAJAR_THEME };
  }
}

export function saveKartuPelajarTheme(theme: KartuPelajarTheme): KartuPelajarTheme {
  const normalized = normalizeKartuPelajarTheme(theme);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(KARTU_PELAJAR_THEME_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

/**
 * Converts a full name or place of birth into clean Indonesian Title Case.
 * Preserves dotted abbreviations like "Mhd." and handles apostrophes/hyphens cleanly.
 */
export function toTitleCaseName(raw: string | null | undefined): string {
  const text = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!text) return '-';

  return text
    .split(' ')
    .map((word) => {
      if (!word) return '';
      // Handle hyphenated words (e.g. "Siti-Aisyah")
      return word
        .split('-')
        .map((part) => {
          if (!part) return '';
          const lower = part.toLowerCase();
          // Preserve short roman/connector particles inside names only when small? In Indonesian names, capitalize all words except common prepositions if place name, for person names capitalize every word.
          const firstLetterMatch = lower.match(/^([^a-zA-Z]*)([a-zA-Z])(.*)$/);
          if (!firstLetterMatch) return lower;
          return `${firstLetterMatch[1]}${firstLetterMatch[2].toUpperCase()}${firstLetterMatch[3]}`;
        })
        .join('-');
    })
    .join(' ');
}

export function getStudentInitials(name: string | null | undefined): string {
  const cleaned = String(name || '')
    .trim()
    .replace(/[^a-zA-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'SP';
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

export function formatIndonesianBirthDate(dob: string | null | undefined): string {
  if (!dob || !String(dob).trim()) return '-';
  const iso = normalizeDateToIso(dob);
  if (!iso) return String(dob).trim();
  const [yearStr, monthStr, dayStr] = iso.split('-');
  const day = Number(dayStr);
  const monthIdx = Number(monthStr) - 1;
  const monthName = INDONESIAN_MONTHS[monthIdx];
  if (!monthName || !day || !yearStr) return String(dob).trim();
  return `${day} ${monthName} ${yearStr}`;
}

export function formatStudentBirthPlaceDate(
  pob: string | null | undefined,
  dob: string | null | undefined
): string {
  const place = pob && pob.trim() ? toTitleCaseName(pob) : '';
  const date = formatIndonesianBirthDate(dob);
  if (place && date !== '-') return `${place}, ${date}`;
  if (place) return place;
  return date;
}

export function filterStudentsForKartuPelajar(
  students: Student[],
  classrooms: Classroom[],
  mode: KartuPelajarFilterMode,
  selectedStudentIds?: string[] | string,
  selectedClassId?: string
): Student[] {
  const activeStudents = (students || []).filter((s) => s.status === 'Aktif');
  const classMap = new Map((classrooms || []).map((c) => [c.id, c]));

  if (mode === 'selected') {
    const idList = Array.isArray(selectedStudentIds)
      ? selectedStudentIds
      : selectedStudentIds
        ? [selectedStudentIds]
        : [];
    if (idList.length === 0) return [];
    const idSet = new Set(idList);
    return sortStudentsAlphabetically(
      (students || []).filter((s) => idSet.has(s.id))
    );
  }

  if (mode === 'class') {
    if (!selectedClassId) return [];
    return sortStudentsAlphabetically(
      activeStudents.filter((s) => s.classId === selectedClassId)
    );
  }

  // mode === 'all' -> all active students grouped cleanly by classroom order then A-Z name
  return [...activeStudents].sort((a, b) => {
    const clsA = classMap.get(a.classId);
    const clsB = classMap.get(b.classId);
    if (clsA || clsB) {
      if (!clsA) return 1;
      if (!clsB) return -1;
      const clsCmp = compareClassrooms(clsA, clsB);
      if (clsCmp !== 0) return clsCmp;
    }
    return (a.name || '').trim().localeCompare((b.name || '').trim(), 'id', {
      sensitivity: 'base',
      numeric: true
    });
  });
}

export function chunkCardsIntoA4Pages<T>(
  items: T[],
  perPage: number = CARDS_PER_A4_PAGE
): T[][] {
  if (!items || items.length === 0) return [];
  const size = Math.max(1, Math.floor(perPage));
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

/**
 * Formats Place, DD-MM-YYYY matching the compact CR80 card layout (e.g. "Tanjung Samak, 05-02-2014").
 */
export function formatStudentShortTtl(
  pob: string | null | undefined,
  dob: string | null | undefined
): string {
  const place = pob && pob.trim() ? toTitleCaseName(pob) : '';
  const iso = normalizeDateToIso(dob);
  let formattedDate = '-';
  if (iso) {
    const [year, month, day] = iso.split('-');
    if (year && month && day) {
      formattedDate = `${day}-${month}-${year}`;
    }
  } else if (dob && String(dob).trim()) {
    formattedDate = String(dob).trim();
  }
  if (place && formattedDate !== '-') return `${place}, ${formattedDate}`;
  if (place) return place;
  return formattedDate;
}

export function buildStudentCardQrPayload(student: Student, schoolName?: string): string {
  const name = toTitleCaseName(student.name);
  const nis = (student.nis || '-').trim();
  const nisn = (student.nisn || '-').trim();
  const inst = (schoolName || 'SMP NEGERI 1 RANGSANG').trim();
  return `KARTU PELAJAR|${inst}|${name}|NIS:${nis}|NISN:${nisn}|STATUS:AKTIF`;
}

/**
 * Helper to derive RGB array and soft tint from a 6-char hex color for SVG/Canvas/PDF rendering.
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = sanitizeHexColor(hex, '#0B4F3A').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return { r, g, b };
}



