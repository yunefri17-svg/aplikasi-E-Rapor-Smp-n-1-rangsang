import { Classroom, Student } from '../types/erapor';
import { parseClassroomRank, sortClassrooms } from './classroomSort';

export const SPMB_DEFAULT_ENTRY_YEAR = '2027';
export const UNPLOTTED_CLASS_LABEL = 'Belum Diplot';

export const isStudentUnplotted = (student?: Partial<Student> | null): boolean => {
  if (!student) return true;
  const cid = String(student.classId || '').trim().toLowerCase();
  return !cid || cid === 'belum-diplot' || cid === 'null' || cid === 'unassigned';
};

export const formatClassLabelOrUnplotted = (
  classId: string | null | undefined,
  classMap: Map<string, string>
): string => {
  const cid = String(classId || '').trim();
  if (!cid || cid.toLowerCase() === 'belum-diplot' || cid.toLowerCase() === 'null') {
    return UNPLOTTED_CLASS_LABEL;
  }
  return classMap.get(cid) || cid;
};

/**
 * Returns a short standardized Grade VII label (e.g. "VII-1", "VII-2", "VII-3").
 */
export const formatGrade7ShortLabel = (classroom: Classroom): string => {
  const rank = parseClassroomRank(classroom);
  if (rank.grade === 7 && rank.section >= 1 && rank.section <= 9) {
    return `VII-${rank.section}`;
  }
  return classroom.name || classroom.id;
};

/**
 * Resolves Grade VII classrooms intended for SPMB plotting (strictly VII-1 s.d. VII-3 when available).
 */
export const resolveGrade7TargetClassrooms = (classrooms: Classroom[]): Classroom[] => {
  const sorted = sortClassrooms(classrooms);
  const grade7All = sorted.filter((c) => {
    const rank = parseClassroomRank(c);
    return rank.grade === 7 || c.gradeLevel === '7';
  });
  const firstThree = grade7All.filter((c) => {
    const rank = parseClassroomRank(c);
    return rank.section >= 1 && rank.section <= 3;
  });
  if (firstThree.length > 0) return firstThree.slice(0, 3);
  return grade7All.slice(0, 3);
};

/**
 * Identifies students belonging to the SPMB 2027 intake or unplotted Grade VII registrants.
 */
export const isSpmbCandidateStudent = (
  student: Student,
  classrooms: Classroom[],
  targetEntryYear: string = SPMB_DEFAULT_ENTRY_YEAR
): boolean => {
  if (student.status === 'Lulus' || student.status === 'Mutasi' || student.status === 'Keluar') {
    return false;
  }

  const entry = String(student.entryYear || '').trim();
  const explicitGrade = String(student.gradeLevel || '').trim().toUpperCase();
  const unplotted = isStudentUnplotted(student);

  if (unplotted) {
    if (!explicitGrade || explicitGrade === '7' || explicitGrade === 'VII') return true;
  }

  if (entry === targetEntryYear) {
    if (explicitGrade === '7' || explicitGrade === 'VII') return true;
    const cls = classrooms.find((c) => c.id === student.classId);
    if (!cls) return true;
    const rank = parseClassroomRank(cls);
    return rank.grade === 7 || cls.gradeLevel === '7';
  }

  return false;
};

export interface BalancedPlacementOptions {
  sortBy: 'name' | 'score';
  balanceGender: boolean;
  maxQuotaPerRoom: number;
}

export interface BalancedPlacementResult {
  assignments: Record<string, string>;
  unassignedIds: string[];
}

const compareByOption = (a: Student, b: Student, sortBy: 'name' | 'score'): number => {
  if (sortBy === 'score') {
    const scoreA = typeof a.admissionScore === 'number' && Number.isFinite(a.admissionScore) ? a.admissionScore : -1;
    const scoreB = typeof b.admissionScore === 'number' && Number.isFinite(b.admissionScore) ? b.admissionScore : -1;
    if (scoreA !== scoreB) return scoreB - scoreA;
  }
  return (a.name || '').trim().localeCompare((b.name || '').trim(), 'id', { sensitivity: 'base' });
};

/**
 * Distributes students evenly across target rooms (VII-1, VII-2, VII-3) respecting
 * maxQuotaPerRoom and optional L/P gender balance via serpentine (snake) ordering.
 */
export const computeBalancedRoomAssignment = (
  studentsToPlace: Student[],
  targetClassrooms: Classroom[],
  existingRoomCounts: Record<string, { total: number; L: number; P: number }>,
  options: BalancedPlacementOptions
): BalancedPlacementResult => {
  const assignments: Record<string, string> = {};
  const unassignedIds: string[] = [];

  if (targetClassrooms.length === 0 || studentsToPlace.length === 0) {
    return {
      assignments,
      unassignedIds: studentsToPlace.map((s) => s.id)
    };
  }

  const maxCap = Math.max(1, Math.floor(options.maxQuotaPerRoom || 32));
  const counts: Record<string, { total: number; L: number; P: number }> = {};
  targetClassrooms.forEach((cls) => {
    const base = existingRoomCounts[cls.id] || { total: 0, L: 0, P: 0 };
    counts[cls.id] = { total: base.total, L: base.L, P: base.P };
  });

  const pickBestRoom = (gender: 'L' | 'P'): Classroom | null => {
    const available = targetClassrooms.filter((cls) => counts[cls.id].total < maxCap);
    if (available.length === 0) return null;

    const sortedRooms = [...available].sort((rA, rB) => {
      const cA = counts[rA.id];
      const cB = counts[rB.id];
      if (options.balanceGender) {
        const gA = gender === 'P' ? cA.P : cA.L;
        const gB = gender === 'P' ? cB.P : cB.L;
        if (gA !== gB) return gA - gB;
      }
      if (cA.total !== cB.total) return cA.total - cB.total;
      return parseClassroomRank(rA).section - parseClassroomRank(rB).section;
    });

    return sortedRooms[0] || null;
  };

  if (options.balanceGender) {
    const males = studentsToPlace.filter((s) => s.gender !== 'P').sort((a, b) => compareByOption(a, b, options.sortBy));
    const females = studentsToPlace.filter((s) => s.gender === 'P').sort((a, b) => compareByOption(a, b, options.sortBy));
    const maxLen = Math.max(males.length, females.length);

    for (let i = 0; i < maxLen; i++) {
      if (i < males.length) {
        const st = males[i];
        const room = pickBestRoom('L');
        if (room) {
          assignments[st.id] = room.id;
          counts[room.id].total += 1;
          counts[room.id].L += 1;
        } else {
          unassignedIds.push(st.id);
        }
      }
      if (i < females.length) {
        const st = females[i];
        const room = pickBestRoom('P');
        if (room) {
          assignments[st.id] = room.id;
          counts[room.id].total += 1;
          counts[room.id].P += 1;
        } else {
          unassignedIds.push(st.id);
        }
      }
    }
  } else {
    const ordered = [...studentsToPlace].sort((a, b) => compareByOption(a, b, options.sortBy));
    for (const st of ordered) {
      const genderKey: 'L' | 'P' = st.gender === 'P' ? 'P' : 'L';
      const room = pickBestRoom(genderKey);
      if (room) {
        assignments[st.id] = room.id;
        counts[room.id].total += 1;
        counts[room.id][genderKey] += 1;
      } else {
        unassignedIds.push(st.id);
      }
    }
  }

  return { assignments, unassignedIds };
};
