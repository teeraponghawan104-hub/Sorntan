import { DAYS, PERIOD_TIMES, TEACHERS, TeacherRecord } from "../data/teachers";

export interface ParsedCell {
  raw: string;
  isEmpty: boolean;
  isMeeting: boolean;      // * ประชุมหัวหน้าฝ่าย / บริหาร
  isSupervision: boolean;  // #นิเทศสอน
  isActivity: boolean;     // #โฮมรูม, #ชุมนุม, #ฐาน ศก., #กิจกรรม, #การป้องกันทุจริต, #แนะแนว
  isTeachable: boolean;    // วิชาเรียนปกติ หรือ เลือกเสรี ที่จัดสอนแทนได้
  code: string;
  cls: string;
  room: string;
  displayLabel: string;
}

export interface ClassSlot {
  p: number; // 0-based period index (0..6)
  tm: string;
  raw: string;
  code: string;
  cls: string;
  room: string;
  isSupervision?: boolean;
}

export interface CombinedClassSlot extends ClassSlot {
  slotKey: string; // `${absentTeacherId}_${p}`
  absentTeacherId: number;
  absentTeacherName: string;
  absentTeacherGroup: string;
  absentTeacherPdfGroup: string;
}

export interface SubstituteRow {
  p: number; // 1-based period number (1..7)
  tm: string;
  code: string;
  cls: string;
  room: string;
  n: string;
  g: string;
  slotKey?: string;
  absentTeacherId?: number;
  absentTeacherName?: string;
  subName?: string;         // ชื่อ-สกุล ผู้สอนแทน (ไม่มีวงเล็บต่อท้าย สำหรับใบแบบบันทึกการจัดสอนแทน)
  classRoomLabel?: string;  // ห้อง เช่น ม.1/2, ม.3/1
  subjectName?: string;     // วิชา เช่น ภาษาไทย, คณิตศาสตร์
  shortDate?: string;       // วันที่รูปแบบย่อ พ.ศ. เช่น 18/05/69
  note?: string;            // หมายเหตุ / เหตุผลการลารายบุคคลของครูที่ลาในคาบนี้ เช่น ไปราชการ, ลากิจ, ลาป่วย
}

export function getTeacherById(id: string | number): TeacherRecord | undefined {
  const numId = Number(id);
  if (!numId) return undefined;
  return TEACHERS.find((t) => t.id === numId);
}

/**
 * แปลงวันที่ YYYY-MM-DD เป็นดัชนีวันจันทร์-ศุกร์ (0..4) หรือ -1 ถ้าเป็นวันเสาร์-อาทิตย์
 */
export function getDayIndex(dateStr: string): number {
  if (!dateStr) return -1;
  const dt = new Date(dateStr + "T00:00:00");
  if (isNaN(dt.getTime())) return -1;
  const w = dt.getDay();
  return w >= 1 && w <= 5 ? w - 1 : -1;
}

/**
 * แปลงข้อมูลช่องตารางสอน 1 คาบ
 */
export function parseScheduleCell(rawCell: string | undefined, defaultRoom: string): ParsedCell {
  const raw = (rawCell || "").trim();
  if (!raw) {
    return {
      raw: "",
      isEmpty: true,
      isMeeting: false,
      isSupervision: false,
      isActivity: false,
      isTeachable: false,
      code: "",
      cls: "",
      room: defaultRoom,
      displayLabel: "ว่าง",
    };
  }

  if (raw === "*") {
    return {
      raw,
      isEmpty: false,
      isMeeting: true,
      isSupervision: false,
      isActivity: false,
      isTeachable: false,
      code: "ประชุมหัวหน้าฝ่าย",
      cls: "-",
      room: "ปาริชาติ",
      displayLabel: "ประชุมหัวหน้าฝ่าย (ปาริชาติ)",
    };
  }

  if (raw.startsWith("#นิเทศสอน")) {
    const label = raw.replace("#", "").trim();
    const parts = label.split(" ");
    return {
      raw,
      isEmpty: false,
      isMeeting: false,
      isSupervision: true,
      isActivity: false,
      isTeachable: false,
      code: "นิเทศสอน",
      cls: parts[1] || "ทุกชั้น",
      room: defaultRoom,
      displayLabel: label,
    };
  }

  if (raw.startsWith("#")) {
    const label = raw.replace("#", "").trim();
    return {
      raw,
      isEmpty: false,
      isMeeting: false,
      isSupervision: false,
      isActivity: true,
      isTeachable: false,
      code: label,
      cls: "-",
      room: label.includes("โฮมรูม") ? "หอประชุม" : "-",
      displayLabel: label,
    };
  }

  // รูปแบบ "รหัสวิชา ชั้น@ห้อง" หรือ "รหัสวิชา ชั้น"
  const [coursePart, customRoom] = raw.split("@");
  const room = customRoom ? customRoom.trim() : defaultRoom;
  const tokens = coursePart.trim().split(/\s+/);
  const code = tokens[0] || coursePart;
  const cls = tokens.slice(1).join(" ") || "-";

  return {
    raw,
    isEmpty: false,
    isMeeting: false,
    isSupervision: false,
    isActivity: false,
    isTeachable: true,
    code,
    cls,
    room,
    displayLabel: `${code} (${cls})`,
  };
}

export interface StudentTeacherCoveredSlot {
  p: number; // 0-based period index
  tm: string;
  code: string;
  cls: string;
  room: string;
  subjectName: string;
  absentTeacherId: number;
  absentTeacherName: string;
  studentTeacherId: number;
  studentTeacherName: string;
}

/**
 * ตรวจสอบว่าคาบสอนของครูประจำการท่านนี้ ตรงกับรายวิชา/รหัสวิชาเดียวกันที่นักศึกษาฝึกสอนเป็นผู้สอนอยู่แล้วหรือไม่
 * หากตรงกัน (วิชาเดียวกัน รหัสวิชาเดียวกัน) ไม่ต้องนำขึ้นตารางจัดสอนแทนเนื่องจากนักศึกษาฝึกสอนสอนอยู่แล้ว
 */
export function findMatchingStudentTeacherForClass(
  teacher: TeacherRecord | undefined,
  dayIdx: number,
  periodIdx: number,
  parsed: ParsedCell
): TeacherRecord | undefined {
  if (!teacher || teacher.isStudentTeacher) return undefined;
  if (!parsed.isTeachable || parsed.isSupervision) return undefined;
  const targetCode = (parsed.code || "").trim();
  if (!targetCode || targetCode === "เลือกเสรี") return undefined;

  const targetSubject = getSubjectNameFromCourse(
    targetCode,
    teacher.pdfGroup || teacher.g,
    teacher.id
  );
  const targetRoom = normalizeClassRoom(parsed.cls);

  const studentTeachers = TEACHERS.filter(
    (st) => Boolean(st.isStudentTeacher) && st.id !== teacher.id
  );

  // 1) ตรวจสอบคาบเดียวกันในวันเดียวกัน (รหัสวิชาเดียวกัน และวิชาเดียวกัน)
  for (const st of studentTeachers) {
    const rawStCell = st.d?.[dayIdx]?.[periodIdx] || "";
    const stParsed = parseScheduleCell(rawStCell, st.r);
    if (!stParsed.isTeachable || stParsed.isSupervision) continue;
    if (stParsed.code.trim() !== targetCode) continue;
    const stSubject = getSubjectNameFromCourse(
      stParsed.code.trim(),
      st.pdfGroup || st.g,
      st.id
    );
    if (stSubject !== targetSubject) continue;
    const stRoom = normalizeClassRoom(stParsed.cls);
    if (!targetRoom || !stRoom || stRoom === targetRoom) {
      return st;
    }
  }

  // 2) ตรวจสอบรหัสวิชาเดียวกัน + วิชาเดียวกัน + ห้องเรียนเดียวกัน ที่นักศึกษาฝึกสอนรับผิดชอบสอนในตาราง
  if (targetRoom) {
    for (const st of studentTeachers) {
      if (!st.d) continue;
      for (let d = 0; d < 5; d++) {
        for (let p = 0; p < 7; p++) {
          const rawStCell = st.d[d]?.[p] || "";
          const stParsed = parseScheduleCell(rawStCell, st.r);
          if (!stParsed.isTeachable || stParsed.isSupervision) continue;
          if (stParsed.code.trim() !== targetCode) continue;
          if (normalizeClassRoom(stParsed.cls) !== targetRoom) continue;
          const stSubject = getSubjectNameFromCourse(
            stParsed.code.trim(),
            st.pdfGroup || st.g,
            st.id
          );
          if (stSubject === targetSubject) {
            return st;
          }
        }
      }
    }
  }

  return undefined;
}

/**
 * ดึงรายการคาบของครูที่ลา ซึ่งถูกยกเว้นไม่ต้องนำขึ้นตารางจัดสอนแทนเนื่องจากตรงกับวิชา/รหัสวิชาที่นักศึกษาฝึกสอนสอนแล้ว
 */
export function getStudentTeacherCoveredClasses(
  teacherIds: (string | number)[],
  dateStr: string
): StudentTeacherCoveredSlot[] {
  const dayIdx = getDayIndex(dateStr);
  if (dayIdx < 0) return [];

  const absentIdSet = new Set(teacherIds.map(Number).filter(Boolean));
  const seenTeachers = new Set<number>();
  const covered: StudentTeacherCoveredSlot[] = [];

  for (const rawId of teacherIds) {
    if (isTeacherExemptFromNeedingSubstitute(rawId)) continue;
    const teacher = getTeacherById(rawId);
    if (!teacher || teacher.isStudentTeacher || !teacher.d || seenTeachers.has(teacher.id)) {
      continue;
    }
    seenTeachers.add(teacher.id);

    const daySchedule = teacher.d[dayIdx] || [];
    PERIOD_TIMES.forEach((tm, p) => {
      if (dayIdx === 3 && p === 0) return;
      const parsed = parseScheduleCell(daySchedule[p], teacher.r);
      if (!parsed.isTeachable || parsed.isSupervision) return;
      const matchedSt = findMatchingStudentTeacherForClass(teacher, dayIdx, p, parsed);
      // หากนักศึกษาฝึกสอนไม่ได้ลาในวันเดียวกัน จึงถือว่านักศึกษาฝึกสอนสอนอยู่แล้ว (หากนักศึกษาลาด้วย คาบนั้นจะไปขึ้นตารางจัดสอนแทนในชื่อนักศึกษา)
      if (matchedSt && !absentIdSet.has(matchedSt.id)) {
        covered.push({
          p,
          tm,
          code: parsed.code,
          cls: parsed.cls,
          room: parsed.room,
          subjectName: getSubjectNameFromCourse(
            parsed.code,
            teacher.pdfGroup || teacher.g,
            teacher.id
          ),
          absentTeacherId: teacher.id,
          absentTeacherName: teacher.n,
          studentTeacherId: matchedSt.id,
          studentTeacherName: matchedSt.n,
        });
      }
    });
  }

  covered.sort((a, b) => a.p - b.p);
  return covered;
}

/**
 * ดึงรายการคาบสอนของครูในวันที่เลือก
 * (ตัดคาบของครูประจำการที่ตรงกับรหัสวิชาและวิชาเดียวกันที่นักศึกษาฝึกสอนสอนอยู่แล้วออกโดยอัตโนมัติ)
 */
export function getTeacherClasses(
  teacherId: string | number,
  dateStr: string,
  includeSupervision = false
): ClassSlot[] {
  // ครู 302 ครูรณสิทธิ์ ประดับศรี ไม่ต้องจัดสอนแทนให้ครูท่านนี้ตามนโยบายโรงเรียน
  if (isTeacherExemptFromNeedingSubstitute(teacherId)) return [];

  const teacher = getTeacherById(teacherId);
  const dayIdx = getDayIndex(dateStr);
  if (!teacher || dayIdx < 0 || !teacher.d) return [];

  const daySchedule = teacher.d[dayIdx] || [];
  const results: ClassSlot[] = [];

  PERIOD_TIMES.forEach((tm, p) => {
    // คาบ 1 วันพฤหัสบดี เป็นคาบโฮมรูมรวมของโรงเรียน
    if (dayIdx === 3 && p === 0) return;

    const parsed = parseScheduleCell(daySchedule[p], teacher.r);
    if (parsed.isTeachable || (includeSupervision && parsed.isSupervision)) {
      // หากเป็นครูประจำการ และคาบนี้ตรงกับรหัสวิชา/วิชาเดียวกันที่นักศึกษาฝึกสอนเป็นผู้สอนอยู่แล้ว ไม่ต้องนำขึ้นตารางจัดสอนแทน
      if (
        !teacher.isStudentTeacher &&
        parsed.isTeachable &&
        !parsed.isSupervision &&
        findMatchingStudentTeacherForClass(teacher, dayIdx, p, parsed)
      ) {
        return;
      }

      results.push({
        p,
        tm,
        raw: `${parsed.code} ${parsed.cls}`,
        code: parsed.code,
        cls: parsed.cls,
        room: parsed.room,
        isSupervision: parsed.isSupervision,
      });
    }
  });

  return results;
}

/**
 * ดึงรายการคาบสอนรวมของครูที่ลาทุกคนในวันเดียวกัน เพื่อนำมาเรียงรวมในตารางเดียวกัน
 * เรียงตามลำดับคาบที่ 1..7 แล้วตามลำดับครูที่เลือก
 * โดยยกเว้นครู 302 (ครูรณสิทธิ์ ประดับศรี) ที่ไม่ต้องจัดสอนแทนให้
 * และตัดคาบซ้ำกรณีครูที่ลาหลายท่านมีรหัสวิชาและห้องเรียนเดียวกันในคาบเดียวกัน
 */
export function getCombinedTeacherClasses(
  teacherIds: (string | number)[],
  dateStr: string,
  includeSupervision = false
): CombinedClassSlot[] {
  const seenTeachers = new Set<number>();
  const validTeachers: TeacherRecord[] = [];

  for (const rawId of teacherIds) {
    if (isTeacherExemptFromNeedingSubstitute(rawId)) continue;
    const t = getTeacherById(rawId);
    if (t && !seenTeachers.has(t.id)) {
      seenTeachers.add(t.id);
      validTeachers.push(t);
    }
  }

  const combined: { orderIdx: number; slot: CombinedClassSlot }[] = [];
  const seenClassSlots = new Set<string>();

  validTeachers.forEach((teacher, orderIdx) => {
    const classes = getTeacherClasses(teacher.id, dateStr, includeSupervision);
    classes.forEach((c) => {
      if (!c.isSupervision) {
        const normRoom = normalizeClassRoom(c.cls) || c.cls.trim();
        const dedupKey = `${c.p}::${c.code.trim()}::${normRoom}`;
        if (seenClassSlots.has(dedupKey)) {
          return;
        }
        seenClassSlots.add(dedupKey);
      }

      combined.push({
        orderIdx,
        slot: {
          ...c,
          slotKey: `${teacher.id}_${c.p}`,
          absentTeacherId: teacher.id,
          absentTeacherName: teacher.n,
          absentTeacherGroup: teacher.g,
          absentTeacherPdfGroup: teacher.pdfGroup,
        },
      });
    });
  });

  combined.sort((a, b) => {
    if (a.slot.p !== b.slot.p) return a.slot.p - b.slot.p;
    return a.orderIdx - b.orderIdx;
  });

  return combined.map((item) => item.slot);
}

export interface AbsentTeacherEntry {
  teacherId: string;
  reason: string;
  studentTeacherName: string;
  includeSupervision: boolean;
  assignments: Record<number, string>;
}

/**
 * ตรวจสอบว่าเป็นครูที่นำออกจากระบบ / ยกเว้นไม่ต้องจัดสอนแทนให้หรือไม่
 * 302 ครูรณสิทธิ์ ประดับศรี และ 401 ครูมยุรา สอนภักดี นำออกจากตารางสอนแล้ว
 */
export function isTeacherExemptFromNeedingSubstitute(
  teacherOrId: TeacherRecord | number | string | undefined
): boolean {
  if (!teacherOrId) return false;
  if (typeof teacherOrId === "object") {
    if (teacherOrId.id === 302 || teacherOrId.id === 401) return true;
    if (
      teacherOrId.n &&
      (teacherOrId.n.includes("รณสิทธิ์ ประดับศรี") ||
        teacherOrId.n.includes("มยุรา สอนภักดี"))
    ) {
      return true;
    }
    return false;
  }
  const num = Number(teacherOrId);
  return num === 302 || num === 401;
}

/**
 * ตรวจสอบว่าเป็นครูที่ยกเว้นไม่ให้ไปสอนแทนผู้อื่นเด็ดขาดหรือไม่
 * 1) ผู้บริหารสถานศึกษา (100 ผอ., 101 รอง ผอ., 202 ผู้ช่วย ผอ., ฝ่ายบริหาร) ไม่จัดสอนแทนเด็ดขาด
 * 2) 302 ครูรณสิทธิ์ ประดับศรี และ 401 ครูมยุรา สอนภักดี (นำออกจากตารางสอนแล้ว)
 */
export function isExcludedFromSubstituting(teacher: TeacherRecord | undefined): boolean {
  if (!teacher) return false;
  if (isSchoolAdministrator(teacher)) return true;
  if (
    teacher.id === 302 ||
    teacher.id === 401 ||
    teacher.n?.includes("รณสิทธิ์ ประดับศรี") ||
    teacher.n?.includes("มยุรา สอนภักดี")
  ) {
    return true;
  }
  return false;
}

/**
 * ตรวจสอบว่าเป็นผู้บริหารสถานศึกษาหรือไม่ (ผู้อำนวยการ, รองผู้อำนวยการ, ผู้ช่วยผู้อำนวยการ, ฝ่ายบริหาร)
 * เพื่อป้องกันไม่ให้ระบบนำผู้บริหารมาจัดสอนแทนเด็ดขาดตามนโยบายโรงเรียน
 */
export function isSchoolAdministrator(teacher: TeacherRecord | undefined): boolean {
  if (!teacher) return false;
  if (teacher.g === "บริหาร" || teacher.pdfGroup === "บริหาร") return true;
  if (teacher.id === 100 || teacher.id === 101 || teacher.id === 202) return true;
  const name = teacher.n || "";
  if (
    name.includes("ผู้อำนวยการ") ||
    name.includes("ผอ.") ||
    name.includes("รองผู้อำนวยการ") ||
    name.includes("ผู้ช่วยผู้อำนวยการ")
  ) {
    return true;
  }
  return false;
}

/**
 * ดึงระดับชั้น (1..6) จากข้อความชั้นเรียน เช่น "2/1" -> "2", "ม.4/2" -> "4", "ม.1" -> "1"
 */
export function extractGradeLevel(cls: string | undefined): string | null {
  const trimmed = String(cls || "").trim();
  if (!trimmed || trimmed === "-") return null;
  const match = trimmed.match(/(?:^|ม\.)([1-6])(?:\/\d+|$|\s)/);
  if (match) return match[1];
  const fallback = trimmed.match(/([1-6])\/\d+/);
  if (fallback) return fallback[1];
  return null;
}

/**
 * แปลงข้อความห้องเรียนให้เป็นรูปแบบมาตรฐาน เช่น "ม.2/1" -> "2/1", "4/2" -> "4/2"
 */
export function normalizeClassRoom(cls: string | undefined): string | null {
  const trimmed = String(cls || "").trim();
  if (!trimmed || trimmed === "-") return null;
  const match = trimmed.match(/(?:ม\.)?([1-6]\/\d+)/);
  return match ? match[1] : null;
}

interface TeacherGradeCacheEntry {
  signature: string;
  rooms: Set<string>;
  grades: Set<string>;
  summary: string;
}

const teacherGradeCache = new Map<number, TeacherGradeCacheEntry>();

function getTeacherGradeCacheEntry(teacher: TeacherRecord | undefined): TeacherGradeCacheEntry | null {
  if (!teacher || isTeacherExemptFromNeedingSubstitute(teacher)) return null;
  const sig = `${teacher.s || ""}::${(teacher.coursesSummary || []).join("|")}::${teacher.r || ""}`;
  const cached = teacherGradeCache.get(teacher.id);
  if (cached && cached.signature === sig) {
    return cached;
  }

  const rooms = new Set<string>();
  const grades = new Set<string>();

  if (teacher.d) {
    for (const dayRow of teacher.d) {
      for (const cell of dayRow) {
        const parsed = parseScheduleCell(cell, teacher.r);
        if (parsed.isTeachable && parsed.code !== "เลือกเสรี") {
          const clsRoom = normalizeClassRoom(parsed.cls);
          if (clsRoom) rooms.add(clsRoom);
          const g = extractGradeLevel(parsed.cls);
          if (g) grades.add(g);
        }
      }
    }
  }

  if (Array.isArray(teacher.coursesSummary)) {
    for (const line of teacher.coursesSummary) {
      if (line.includes("->") || line.includes("ย้ายไป")) continue;
      const matches = line.matchAll(/(?:ม\.)?([1-6]\/\d+)/g);
      for (const m of matches) {
        if (m[1]) {
          rooms.add(m[1]);
          const g = extractGradeLevel(m[1]);
          if (g) grades.add(g);
        }
      }
    }
  }

  const sortedGrades = Array.from(grades).sort();
  const summary = sortedGrades.length === 0 ? "-" : sortedGrades.map((g) => `ม.${g}`).join(", ");

  const entry: TeacherGradeCacheEntry = {
    signature: sig,
    rooms,
    grades,
    summary,
  };
  teacherGradeCache.set(teacher.id, entry);
  return entry;
}

/**
 * ดึงรายการห้องเรียนทั้งหมดที่ครูสอน เช่น Set(["2/1", "2/2", "5/1"])
 */
export function getTeacherTaughtClassRooms(teacher: TeacherRecord | undefined): Set<string> {
  const entry = getTeacherGradeCacheEntry(teacher);
  return entry ? entry.rooms : new Set<string>();
}

/**
 * ดึงรายการระดับชั้นทั้งหมดที่ครูสอน เช่น Set(["2", "5", "6"])
 */
export function getTeacherTaughtGrades(teacher: TeacherRecord | undefined): Set<string> {
  const entry = getTeacherGradeCacheEntry(teacher);
  return entry ? entry.grades : new Set<string>();
}

/**
 * แปลงระดับชั้นที่ครูสอนเป็นข้อความสั้น เช่น "ม.1, ม.4, ม.5"
 */
export function formatTeacherGradesSummary(teacher: TeacherRecord | undefined): string {
  const entry = getTeacherGradeCacheEntry(teacher);
  return entry ? entry.summary : "-";
}

/**
 * ตรวจสอบว่าครูท่านนี้สอนในระดับชั้นเดียวกับคาบที่ต้องการจัดสอนแทนหรือไม่
 */
export function doesTeacherTeachGrade(
  teacher: TeacherRecord | undefined,
  targetClassOrGrade: string | undefined
): boolean {
  if (!teacher || !targetClassOrGrade) return false;
  const taughtGrades = getTeacherTaughtGrades(teacher);
  const g = extractGradeLevel(targetClassOrGrade);
  if (g) return taughtGrades.has(g);
  if (targetClassOrGrade.includes("ม.ต้น")) {
    return taughtGrades.has("1") || taughtGrades.has("2") || taughtGrades.has("3");
  }
  if (targetClassOrGrade.includes("ม.ปลาย")) {
    return taughtGrades.has("4") || taughtGrades.has("5") || taughtGrades.has("6");
  }
  return false;
}

/**
 * ตรวจสอบว่าครูท่านนี้สอนห้องเรียนเดียวกันโดยตรงหรือไม่ (เช่น "2/1")
 */
export function doesTeacherTeachExactClass(
  teacher: TeacherRecord | undefined,
  targetClass: string | undefined
): boolean {
  if (!teacher || !targetClass) return false;
  const targetRoom = normalizeClassRoom(targetClass);
  if (!targetRoom) return false;
  return getTeacherTaughtClassRooms(teacher).has(targetRoom);
}

export interface ContinuousPeriodInfo {
  isPrevContinuous: boolean;       // เพิ่งสอนห้องเดียวกันนี้ในคาบก่อนหน้า (p - 1)
  prevPeriodNumber: number | null; // หมายเลขคาบก่อนหน้า (1..6)
  prevCourseCode: string;          // รหัสวิชาที่สอนในคาบก่อนหน้า
  prevSubjectName: string;         // ชื่อวิชาที่สอนในคาบก่อนหน้า
  isNextContinuous: boolean;       // มีสอนห้องเดียวกันนี้ต่อในคาบถัดไป (p + 1)
  nextPeriodNumber: number | null; // หมายเลขคาบถัดไป (2..7)
  nextCourseCode: string;          // รหัสวิชาที่สอนในคาบถัดไป
  nextSubjectName: string;         // ชื่อวิชาที่สอนในคาบถัดไป
}

/**
 * ตรวจสอบข้อมูลคาบสอนต่อเนื่องในห้องเรียนเดียวกัน (targetClass) ของครูในวันที่เลือก
 * เช่น คาบที่ 3 ครูสอนคณิตศาสตร์ ม.5/1 อยู่ แล้วคาบที่ 4 ครูวิทย์ ม.5/1 ไม่อยู่ และครูคณิตว่างในคาบที่ 4
 */
export function getContinuousPeriodInfo(
  teacher: TeacherRecord | undefined,
  dateStr: string,
  periodIndex: number,
  targetClass: string | undefined
): ContinuousPeriodInfo {
  const empty: ContinuousPeriodInfo = {
    isPrevContinuous: false,
    prevPeriodNumber: null,
    prevCourseCode: "",
    prevSubjectName: "",
    isNextContinuous: false,
    nextPeriodNumber: null,
    nextCourseCode: "",
    nextSubjectName: "",
  };

  if (!teacher || !dateStr || !targetClass) return empty;
  const dayIdx = getDayIndex(dateStr);
  const targetRoom = normalizeClassRoom(targetClass);
  if (dayIdx < 0 || !targetRoom) return empty;

  let isPrevContinuous = false;
  let prevPeriodNumber: number | null = null;
  let prevCourseCode = "";
  let prevSubjectName = "";

  if (periodIndex > 0) {
    const prevRaw = teacher.d?.[dayIdx]?.[periodIndex - 1] || "";
    const parsedPrev = parseScheduleCell(prevRaw, teacher.r);
    if (
      parsedPrev.isTeachable &&
      parsedPrev.code !== "เลือกเสรี" &&
      normalizeClassRoom(parsedPrev.cls) === targetRoom
    ) {
      isPrevContinuous = true;
      prevPeriodNumber = periodIndex; // periodIndex - 1 in 0-based is periodIndex in 1-based
      prevCourseCode = parsedPrev.code;
      prevSubjectName = getSubjectNameFromCourse(parsedPrev.code, teacher.pdfGroup, teacher.id);
    }
  }

  let isNextContinuous = false;
  let nextPeriodNumber: number | null = null;
  let nextCourseCode = "";
  let nextSubjectName = "";

  if (periodIndex >= 0 && periodIndex < 6) {
    const nextRaw = teacher.d?.[dayIdx]?.[periodIndex + 1] || "";
    const parsedNext = parseScheduleCell(nextRaw, teacher.r);
    if (
      parsedNext.isTeachable &&
      parsedNext.code !== "เลือกเสรี" &&
      normalizeClassRoom(parsedNext.cls) === targetRoom
    ) {
      isNextContinuous = true;
      nextPeriodNumber = periodIndex + 2; // periodIndex + 1 in 0-based is periodIndex + 2 in 1-based
      nextCourseCode = parsedNext.code;
      nextSubjectName = getSubjectNameFromCourse(parsedNext.code, teacher.pdfGroup, teacher.id);
    }
  }

  return {
    isPrevContinuous,
    prevPeriodNumber,
    prevCourseCode,
    prevSubjectName,
    isNextContinuous,
    nextPeriodNumber,
    nextCourseCode,
    nextSubjectName,
  };
}

/**
 * ตรวจสอบว่าครูท่านนี้เพิ่งสอนห้องเรียนเดียวกัน (targetClass) ในคาบก่อนหน้า (periodIndex - 1) หรือไม่
 */
export function doesTeacherTeachPrevPeriodExactClass(
  teacher: TeacherRecord | undefined,
  dateStr: string,
  periodIndex: number,
  targetClass: string | undefined
): boolean {
  return getContinuousPeriodInfo(teacher, dateStr, periodIndex, targetClass).isPrevContinuous;
}

/**
 * ค้นหาครูและนักศึกษาฝึกสอนที่ว่างในวันและคาบที่กำหนด
 * เรียงลำดับความสำคัญ:
 * 0) ครูประจำการที่เพิ่งสอนห้องเรียนนี้ในคาบก่อนหน้า (p - 1) และว่างในคาบนี้ (ให้คาบต่อเนื่องได้เลย)
 * 1) ครูประจำการที่สอนระดับชั้นเดียวกัน และอยู่กลุ่มสาระเดียวกัน (!isStudentTeacher && sameGrade && sameGroup)
 * 2) ครูประจำการที่สอนระดับชั้นเดียวกัน (ต่างกลุ่มสาระ) (!isStudentTeacher && sameGrade && !sameGroup)
 * 3) ครูประจำการในกลุ่มสาระเดียวกัน (ที่สอนระดับชั้นอื่น) (!isStudentTeacher && !sameGrade && sameGroup)
 * 4) นักศึกษาฝึกสอนที่ว่างในคาบนั้น (isStudentTeacher) โดยเรียงตามคาบต่อเนื่องห้องเดิม -> ระดับชั้นเดียวกัน -> กลุ่มสาระเดียวกัน
 * 5) ครูประจำการท่านอื่นที่ว่าง (ต่างระดับชั้น และต่างกลุ่มสาระ)
 *
 * โดยตัดรายชื่อครูที่ลาในวันเดียวกัน (excludedTeacherIds), ผู้บริหารสถานศึกษา
 * และครู 302 (ครูรณสิทธิ์ ประดับศรี) ออกเด็ดขาด
 */
export function getCandidateTeachers(
  absentTeacherId: string | number,
  dateStr: string,
  periodIndex: number,
  excludedTeacherIds: number[] = [],
  targetClass?: string
): TeacherRecord[] {
  const absentTeacher = getTeacherById(absentTeacherId);
  const dayIdx = getDayIndex(dateStr);
  if (!absentTeacher || dayIdx < 0) return [];
  if (dayIdx === 3 && periodIndex === 0) return [];

  const rawAbsentCell = absentTeacher.d?.[dayIdx]?.[periodIndex] || "";
  const parsedAbsentCell = parseScheduleCell(rawAbsentCell, absentTeacher.r);
  const effectiveTargetClass =
    targetClass !== undefined ? targetClass : parsedAbsentCell.cls;

  const excludedSet = new Set<number>([
    absentTeacher.id,
    ...excludedTeacherIds.map(Number).filter(Boolean),
  ]);

  const filtered = TEACHERS.filter((t) => {
    if (excludedSet.has(t.id)) return false;
    // ผู้บริหารโรงเรียน และ ครู 302 (ครูรณสิทธิ์ ประดับศรี) ไม่ให้ไปสอนแทนเด็ดขาด
    if (isExcludedFromSubstituting(t)) return false;
    const cell = t.d?.[dayIdx]?.[periodIndex] || "";
    // ต้องไม่มีคาบสอน ไม่ติดประชุม (*) ไม่ติดนิเทศสอน หรือกิจกรรมในคาบนั้น
    return cell.trim() === "";
  });

  // คำนวณลำดับขั้นความสำคัญล่วงหน้าครั้งเดียวต่อคน เพื่อป้องกันการประมวลผลซ้ำในลูป sort
  const decorated = filtered.map((u) => {
    const prevContinuous = doesTeacherTeachPrevPeriodExactClass(
      u,
      dateStr,
      periodIndex,
      effectiveTargetClass
    );
    const sameGrade = doesTeacherTeachGrade(u, effectiveTargetClass);
    const sameGroup = u.g === absentTeacher.g;
    let tier = 9;
    if (!u.isStudentTeacher && prevContinuous) tier = 0;          // ครูประจำการที่เพิ่งสอนห้องนี้ในคาบก่อนหน้า (คาบต่อเนื่อง)
    else if (!u.isStudentTeacher && sameGrade && sameGroup) tier = 1;  // ครูระดับชั้นเดียวกัน + กลุ่มสาระเดียวกัน
    else if (!u.isStudentTeacher && sameGrade && !sameGroup) tier = 2; // ครูระดับชั้นเดียวกัน + ต่างกลุ่มสาระ
    else if (!u.isStudentTeacher && !sameGrade && sameGroup) tier = 3; // ครูกลุ่มสาระเดียวกัน (ระดับชั้นอื่น)
    else if (u.isStudentTeacher && prevContinuous) tier = 4;           // นศ.ฝึกสอนที่เพิ่งสอนห้องนี้ในคาบก่อนหน้า (คาบต่อเนื่อง)
    else if (u.isStudentTeacher && sameGrade && sameGroup) tier = 5;   // นศ.ฝึกสอนระดับชั้นเดียวกัน + กลุ่มสาระเดียวกัน
    else if (u.isStudentTeacher && sameGrade && !sameGroup) tier = 6;  // นศ.ฝึกสอนระดับชั้นเดียวกัน + ต่างกลุ่มสาระ
    else if (u.isStudentTeacher && !sameGrade && sameGroup) tier = 7;  // นศ.ฝึกสอนกลุ่มสาระเดียวกัน
    else if (u.isStudentTeacher) tier = 8;                             // นศ.ฝึกสอนกลุ่มสาระอื่น

    const exactClass = doesTeacherTeachExactClass(u, effectiveTargetClass) ? 1 : 0;
    const sameGroupNum = sameGroup ? 1 : 0;
    const sameSubNum = u.pdfGroup === absentTeacher.pdfGroup ? 1 : 0;
    return { u, tier, exactClass, sameGroupNum, sameSubNum };
  });

  decorated.sort((m, n) => {
    if (m.tier !== n.tier) return m.tier - n.tier;
    if (n.exactClass !== m.exactClass) return n.exactClass - m.exactClass;
    if (n.sameGroupNum !== m.sameGroupNum) return n.sameGroupNum - m.sameGroupNum;
    if (n.sameSubNum !== m.sameSubNum) return n.sameSubNum - m.sameSubNum;
    const mCum = RUNTIME_CUMULATIVE_SUB_COUNTS[m.u.id] || 0;
    const nCum = RUNTIME_CUMULATIVE_SUB_COUNTS[n.u.id] || 0;
    if (mCum !== nCum) return mCum - nCum;
    return m.u.id - n.u.id;
  });

  return decorated.map((item) => item.u);
}

/**
 * เลือกผู้สอนแทนที่เหมาะสมที่สุดในคาบเรียนตามลำดับความสำคัญ:
 * 0) ครูประจำการที่เพิ่งสอนห้องเรียนนี้ (targetClass) ในคาบก่อนหน้า (p - 1) และว่างในคาบนี้ (ให้คาบต่อเนื่องได้เลย)
 * 1) ครูประจำการที่สอนระดับชั้นเดียวกัน + กลุ่มสาระเดียวกัน
 * 2) ครูประจำการที่สอนระดับชั้นเดียวกัน (ต่างกลุ่มสาระ)
 * 3) ครูประจำการในกลุ่มสาระเดียวกัน (ระดับชั้นอื่น)
 * 4) นักศึกษาฝึกสอนที่ว่าง (เรียงตามคาบต่อเนื่องห้องเดิม -> ระดับชั้นเดียวกัน -> กลุ่มสาระเดียวกัน)
 * 5) ครูประจำการท่านอื่นที่ว่าง (ต่างระดับชั้น + ต่างกลุ่มสาระ)
 */
function pickBestSubstituteForSlot(
  allFree: TeacherRecord[],
  targetClass: string,
  absentGroup: string,
  absentPdfGroup: string,
  assignedCount: Record<number, number>,
  dateStr?: string,
  periodIndex?: number
): TeacherRecord | undefined {
  const compareCandidates = (m: TeacherRecord, n: TeacherRecord) => {
    const countDiff = (assignedCount[m.id] || 0) - (assignedCount[n.id] || 0);
    if (countDiff !== 0) return countDiff;

    const mExact = doesTeacherTeachExactClass(m, targetClass) ? 1 : 0;
    const nExact = doesTeacherTeachExactClass(n, targetClass) ? 1 : 0;
    if (nExact !== mExact) return nExact - mExact;

    const mSub = m.pdfGroup === absentPdfGroup ? 1 : 0;
    const nSub = n.pdfGroup === absentPdfGroup ? 1 : 0;
    if (nSub !== mSub) return nSub - mSub;

    const mCum = RUNTIME_CUMULATIVE_SUB_COUNTS[m.id] || 0;
    const nCum = RUNTIME_CUMULATIVE_SUB_COUNTS[n.id] || 0;
    if (mCum !== nCum) return mCum - nCum;

    return m.id - n.id;
  };

  // 0. ครูประจำการที่เพิ่งสอนห้องเรียนนี้ในคาบก่อนหน้า (p - 1) และว่างในคาบนี้ (ให้คาบต่อเนื่องได้เลย)
  if (dateStr && typeof periodIndex === "number" && periodIndex > 0) {
    const prevContinuousRegular = allFree
      .filter(
        (u) =>
          !u.isStudentTeacher &&
          doesTeacherTeachPrevPeriodExactClass(u, dateStr, periodIndex, targetClass)
      )
      .sort((m, n) => {
        const mSameG = m.g === absentGroup ? 1 : 0;
        const nSameG = n.g === absentGroup ? 1 : 0;
        if (nSameG !== mSameG) return nSameG - mSameG;
        return compareCandidates(m, n);
      });
    if (prevContinuousRegular[0]) return prevContinuousRegular[0];
  }

  // 1. ครูประจำการที่สอนในระดับชั้นเดียวกัน และอยู่กลุ่มสาระเดียวกัน
  const sameGradeSameDept = allFree
    .filter(
      (u) =>
        !u.isStudentTeacher &&
        doesTeacherTeachGrade(u, targetClass) &&
        u.g === absentGroup
    )
    .sort(compareCandidates);
  if (sameGradeSameDept[0]) return sameGradeSameDept[0];

  // 2. ครูประจำการที่สอนในระดับชั้นเดียวกัน (ต่างกลุ่มสาระ)
  const sameGradeOtherDept = allFree
    .filter(
      (u) =>
        !u.isStudentTeacher &&
        doesTeacherTeachGrade(u, targetClass) &&
        u.g !== absentGroup
    )
    .sort(compareCandidates);
  if (sameGradeOtherDept[0]) return sameGradeOtherDept[0];

  // 3. ครูประจำการในกลุ่มสาระเดียวกัน (ที่สอนระดับชั้นอื่น)
  const otherGradeSameDept = allFree
    .filter(
      (u) =>
        !u.isStudentTeacher &&
        !doesTeacherTeachGrade(u, targetClass) &&
        u.g === absentGroup
    )
    .sort(compareCandidates);
  if (otherGradeSameDept[0]) return otherGradeSameDept[0];

  // 4. นักศึกษาฝึกสอนที่ว่างในคาบนั้น (เรียงคาบต่อเนื่องห้องเดิม -> ระดับชั้นเดียวกัน -> กลุ่มสาระเดียวกัน)
  const freeStudentTeachers = allFree
    .filter((u) => Boolean(u.isStudentTeacher))
    .sort((m, n) => {
      if (dateStr && typeof periodIndex === "number" && periodIndex > 0) {
        const mPrevCont = doesTeacherTeachPrevPeriodExactClass(m, dateStr, periodIndex, targetClass) ? 1 : 0;
        const nPrevCont = doesTeacherTeachPrevPeriodExactClass(n, dateStr, periodIndex, targetClass) ? 1 : 0;
        if (nPrevCont !== mPrevCont) return nPrevCont - mPrevCont;
      }

      const mSameGrade = doesTeacherTeachGrade(m, targetClass) ? 1 : 0;
      const nSameGrade = doesTeacherTeachGrade(n, targetClass) ? 1 : 0;
      if (nSameGrade !== mSameGrade) return nSameGrade - mSameGrade;

      const mSameG = m.g === absentGroup ? 1 : 0;
      const nSameG = n.g === absentGroup ? 1 : 0;
      if (nSameG !== mSameG) return nSameG - mSameG;

      return compareCandidates(m, n);
    });
  if (freeStudentTeachers[0]) return freeStudentTeachers[0];

  // 5. ครูประจำการท่านอื่นที่ว่าง (ต่างระดับชั้น และต่างกลุ่มสาระ)
  const otherGradeOtherDept = allFree
    .filter(
      (u) =>
        !u.isStudentTeacher &&
        !doesTeacherTeachGrade(u, targetClass) &&
        u.g !== absentGroup
    )
    .sort(compareCandidates);
  if (otherGradeOtherDept[0]) return otherGradeOtherDept[0];

  return undefined;
}

/**
 * จัดครูสอนแทนอัตโนมัติสำหรับครู 1 ท่าน (รองรับการตัดครูท่านอื่นที่ลาในวันเดียวกันออก)
 * โดยให้คาบต่อเนื่องเป็นอันดับแรก หากครูที่สอนห้องนั้นในคาบก่อนหน้าว่าง แล้วคำนึงถึงครูในระดับชั้นเดียวกันและกลุ่มสาระ
 */
export function autoAssignSubstitutes(
  absentTeacherId: string | number,
  dateStr: string,
  includeSupervision = false,
  otherAbsentTeacherIds: number[] = [],
  sharedAssignedCount?: Record<number, number>,
  usedInPeriod?: Record<number, Set<number>>
): Record<number, string> {
  if (isTeacherExemptFromNeedingSubstitute(absentTeacherId)) return {};

  const absentTeacher = getTeacherById(absentTeacherId);
  const classes = getTeacherClasses(absentTeacherId, dateStr, includeSupervision);
  const assignments: Record<number, string> = {};
  if (!absentTeacher || classes.length === 0) return assignments;

  const assignedCount: Record<number, number> = sharedAssignedCount || {};

  classes.forEach((slot) => {
    const busySet = usedInPeriod?.[slot.p] || new Set<number>();
    const allFree = getCandidateTeachers(
      absentTeacherId,
      dateStr,
      slot.p,
      [...otherAbsentTeacherIds, ...Array.from(busySet)],
      slot.cls
    );

    const chosen = pickBestSubstituteForSlot(
      allFree,
      slot.cls,
      absentTeacher.g,
      absentTeacher.pdfGroup,
      assignedCount,
      dateStr,
      slot.p
    );

    if (chosen) {
      assignments[slot.p] = `t${chosen.id}`;
      assignedCount[chosen.id] = (assignedCount[chosen.id] || 0) + 1;
      if (usedInPeriod) {
        if (!usedInPeriod[slot.p]) usedInPeriod[slot.p] = new Set<number>();
        usedInPeriod[slot.p].add(chosen.id);
      }
      return;
    }

    // กรณีไม่มีผู้ว่างในรายชื่อระบบ
    assignments[slot.p] = "s";
  });

  return assignments;
}

/**
 * จัดครูสอนแทนอัตโนมัติลงในตารางเดียวกัน (สำหรับครูลา 1 ท่าน หรือหลายท่านในใบเดียวกัน)
 * - ให้คาบต่อเนื่องเป็นอันดับแรก หากครูที่สอนห้องนั้นในคาบก่อนหน้าว่าง
 * - คำนึงถึงครูที่สอนในระดับชั้นเดียวกันเป็นหลัก แล้วค่อยเรียงตามกลุ่มสาระ
 * - ตัดชื่อครูที่ลาทุกคนออกจากผู้สอนแทน
 * - ป้องกันไม่ให้จัดผู้สอนแทนคนเดียวกันซ้ำในคาบเรียนเดียวกัน (No Double-Booking)
 * - เกลี่ยจำนวนคาบสอนแทนรวมทั้งวันให้สมดุล
 */
export function autoAssignCombinedSubstitutes(
  teacherIds: (string | number)[],
  dateStr: string,
  includeSupervision = false
): Record<string, string> {
  const allAbsentIds = Array.from(
    new Set(
      teacherIds
        .map((id) => Number(id))
        .filter((id) => !Number.isNaN(id) && id > 0 && !isTeacherExemptFromNeedingSubstitute(id))
    )
  );
  const combinedSlots = getCombinedTeacherClasses(allAbsentIds, dateStr, includeSupervision);
  const assignments: Record<string, string> = {};
  if (combinedSlots.length === 0) return assignments;

  const assignedCount: Record<number, number> = {};
  const usedInPeriod: Record<number, Set<number>> = {};

  combinedSlots.forEach((slot) => {
    const busySet = usedInPeriod[slot.p] || new Set<number>();
    const allFree = getCandidateTeachers(
      slot.absentTeacherId,
      dateStr,
      slot.p,
      [...allAbsentIds, ...Array.from(busySet)],
      slot.cls
    );

    const chosen = pickBestSubstituteForSlot(
      allFree,
      slot.cls,
      slot.absentTeacherGroup,
      slot.absentTeacherPdfGroup,
      assignedCount,
      dateStr,
      slot.p
    );

    if (chosen) {
      const val = `t${chosen.id}`;
      assignments[slot.slotKey] = val;
      if (allAbsentIds.length === 1) assignments[String(slot.p)] = val;
      assignedCount[chosen.id] = (assignedCount[chosen.id] || 0) + 1;
      if (!usedInPeriod[slot.p]) usedInPeriod[slot.p] = new Set<number>();
      usedInPeriod[slot.p].add(chosen.id);
      return;
    }

    // กรณีไม่มีผู้ว่างในรายชื่อระบบ
    assignments[slot.slotKey] = "s";
    if (allAbsentIds.length === 1) assignments[String(slot.p)] = "s";
  });

  return assignments;
}

/**
 * ปรับปรุงผู้สอนแทนเมื่อมีการเพิ่ม/ลบครูที่ลา หรือแก้ไขตารางสอน:
 * - คงค่าผู้สอนแทนที่เลือกไว้เดิม (currentAssignments) หากครูผู้สอนแทนท่านนั้นยังว่างในคาบเรียนและไม่ชนกับคาบอื่น
 * - คำนวณหาผู้สอนแทนอัตโนมัติเฉพาะคาบที่เพิ่มใหม่ หรือคาบที่ผู้สอนแทนเดิมติดสอน/ไม่ว่างหลังแก้ไขตารางสอน
 */
export function reconcileCombinedSubstitutes(
  teacherIds: (string | number)[],
  dateStr: string,
  currentAssignments: Record<string, string>,
  includeSupervision = false
): Record<string, string> {
  const allAbsentIds = Array.from(
    new Set(
      teacherIds
        .map((id) => Number(id))
        .filter((id) => !Number.isNaN(id) && id > 0 && !isTeacherExemptFromNeedingSubstitute(id))
    )
  );
  const absentIdSet = new Set(allAbsentIds);
  const combinedSlots = getCombinedTeacherClasses(allAbsentIds, dateStr, includeSupervision);
  const assignments: Record<string, string> = {};
  if (combinedSlots.length === 0) return assignments;

  const assignedCount: Record<number, number> = {};
  const usedInPeriod: Record<number, Set<number>> = {};
  const dayIdx = getDayIndex(dateStr);

  // รอบที่ 1: คงค่าผู้สอนแทนเดิมที่ยังว่างอยู่และไม่ชนกันในคาบเดียวกัน
  combinedSlots.forEach((slot) => {
    const existingVal =
      currentAssignments[slot.slotKey] ||
      (allAbsentIds.length === 1 ? currentAssignments[String(slot.p)] : "");
    if (!existingVal) return;

    if (existingVal === "st" || existingVal === "skip") {
      assignments[slot.slotKey] = existingVal;
      if (allAbsentIds.length === 1) assignments[String(slot.p)] = existingVal;
      return;
    }

    if (existingVal.startsWith("t")) {
      const subId = Number(existingVal.slice(1));
      if (!subId || absentIdSet.has(subId)) return;
      const busySet = usedInPeriod[slot.p] || new Set<number>();
      if (busySet.has(subId)) return;

      const subTeacher = getTeacherById(subId);
      if (!subTeacher || isExcludedFromSubstituting(subTeacher)) {
        return;
      }
      if (dayIdx >= 0) {
        const cell = subTeacher.d?.[dayIdx]?.[slot.p] || "";
        if (cell.trim() !== "") {
          return; // ครูผู้สอนแทนท่านนี้มีคาบสอนในตารางใหม่แล้ว ให้คำนวณหาคนใหม่แทนอัตโนมัติ
        }
      }

      assignments[slot.slotKey] = existingVal;
      if (allAbsentIds.length === 1) assignments[String(slot.p)] = existingVal;
      assignedCount[subId] = (assignedCount[subId] || 0) + 1;
      if (!usedInPeriod[slot.p]) usedInPeriod[slot.p] = new Set<number>();
      usedInPeriod[slot.p].add(subId);
    }
  });

  // รอบที่ 2: จัดผู้สอนแทนอัตโนมัติสำหรับคาบที่ยังไม่มีผู้สอนแทน หรือคาบที่ผู้สอนแทนเดิมติดคาบสอนหลังแก้ไขตาราง
  combinedSlots.forEach((slot) => {
    if (assignments[slot.slotKey]) return;

    const busySet = usedInPeriod[slot.p] || new Set<number>();
    const allFree = getCandidateTeachers(
      slot.absentTeacherId,
      dateStr,
      slot.p,
      [...allAbsentIds, ...Array.from(busySet)],
      slot.cls
    );

    const chosen = pickBestSubstituteForSlot(
      allFree,
      slot.cls,
      slot.absentTeacherGroup,
      slot.absentTeacherPdfGroup,
      assignedCount,
      dateStr,
      slot.p
    );

    if (chosen) {
      const val = `t${chosen.id}`;
      assignments[slot.slotKey] = val;
      if (allAbsentIds.length === 1) assignments[String(slot.p)] = val;
      assignedCount[chosen.id] = (assignedCount[chosen.id] || 0) + 1;
      if (!usedInPeriod[slot.p]) usedInPeriod[slot.p] = new Set<number>();
      usedInPeriod[slot.p].add(chosen.id);
      return;
    }

    assignments[slot.slotKey] = "s";
    if (allAbsentIds.length === 1) assignments[String(slot.p)] = "s";
  });

  return assignments;
}

export function getSlotAssignment(
  assignments: Record<string | number, string>,
  absentTeacherId: number,
  periodIndex: number
): string | undefined {
  const slotKey = `${absentTeacherId}_${periodIndex}`;
  return assignments[slotKey] ?? assignments[periodIndex] ?? assignments[String(periodIndex)];
}

/**
 * จัดครูสอนแทนอัตโนมัติสำหรับครูที่ลาพร้อมกันหลายคนในวันเดียวกัน
 * - ตัดชื่อครูที่ลาทุกคนออกจากผู้สอนแทน
 * - ป้องกันไม่ให้จัดผู้สอนแทนคนเดียวกันซ้ำในคาบเรียนเดียวกัน (No Double-Booking)
 * - เกลี่ยจำนวนคาบสอนแทนรวมทั้งวันให้สมดุล
 */
export function autoAssignMultipleTeachers(
  entries: AbsentTeacherEntry[],
  dateStr: string
): AbsentTeacherEntry[] {
  const allAbsentIds = entries
    .map((e) => Number(e.teacherId))
    .filter((id) => !Number.isNaN(id) && id > 0);

  const sharedAssignedCount: Record<number, number> = {};
  const usedInPeriod: Record<number, Set<number>> = {};

  return entries.map((entry) => {
    const idStr = String(entry.teacherId || "");
    if (!idStr) {
      return { ...entry, assignments: {} };
    }
    const assignments = autoAssignSubstitutes(
      idStr,
      dateStr,
      Boolean(entry.includeSupervision),
      allAbsentIds,
      sharedAssignedCount,
      usedInPeriod
    );
    return {
      ...entry,
      assignments,
    };
  });
}

/**
 * แปลงรหัสผู้สอนแทนเป็นชื่อและกลุ่มสาระสำหรับแสดงในตารางใบสอนแทน
 */
export function resolveSubstitute(
  assignVal: string | undefined,
  studentTeacherName: string
): { n: string; g: string } {
  if (!assignVal) return { n: "-", g: "-" };
  if (assignVal === "s") {
    const trimmed = studentTeacherName.trim();
    return {
      n: "นักศึกษาฝึกสอน" + (trimmed ? ` (${trimmed})` : ""),
      g: "-",
    };
  }
  const t = TEACHERS.find((x) => `t${x.id}` === assignVal);
  if (!t) return { n: "-", g: "-" };
  if (t.isStudentTeacher) {
    return {
      n: `${t.n} (นศ.ฝึกสอน)`,
      g: t.pdfGroup,
    };
  }
  return { n: t.n, g: t.pdfGroup };
}

export const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
] as const;

/**
 * แปลงชื่อผู้สอนแทนสำหรับแสดงในคอลัมน์ "ชื่อ-สกุล ผู้สอนแทน" ของแบบบันทึกการจัดสอนแทน
 */
export function formatCleanSubstituteName(rawSubName: string): string {
  const trimmed = String(rawSubName || "").trim();
  if (!trimmed || trimmed === "-") return "-";
  const customStMatch = trimmed.match(/^นักศึกษาฝึกสอน\s*\((.+)\)$/);
  if (customStMatch && customStMatch[1].trim()) {
    return customStMatch[1].trim();
  }
  const withoutTag = trimmed.replace(/\s*\(นศ\.ฝึกสอน\)\s*$/, "").trim();
  if (withoutTag === "ครูสุภาวรรณ ปวยทอง") {
    return "นางสาวสุภาวรรณ ปวยทอง";
  }
  return withoutTag;
}

/**
 * แปลงชั้นเรียนให้มีคำว่า "ม." นำหน้าสำหรับคอลัมน์ "ห้อง" เช่น "1/2" -> "ม.1/2"
 */
export function formatClassLevelLabel(cls: string): string {
  const trimmed = String(cls || "").trim();
  if (!trimmed || trimmed === "-") return "-";
  if (trimmed.startsWith("ม.")) return trimmed;
  if (/^[1-6](\/\d+)?$/.test(trimmed)) {
    return `ม.${trimmed}`;
  }
  return trimmed;
}

/**
 * แผนที่รหัสวิชาเฉพาะเจาะจง -> ชื่อวิชาที่สอนจริง (ไม่ใช่ชื่อกลุ่มสาระ)
 * เช่น เคมี, ชีววิทยา, ฟิสิกส์, วิทยาศาสตร์กายภาพ, วิทยาศาสตร์ชีวภาพ, วิทยาศาสตร์พื้นฐาน, วิทยาการคำนวณ, คณิตศาสตร์เพิ่มเติม ฯลฯ
 */
export const KNOWN_COURSE_SUBJECTS: Record<string, string> = {
  // ฟิสิกส์
  "ว31202": "ฟิสิกส์",
  "ว32204": "ฟิสิกส์",
  "ว33206": "ฟิสิกส์",
  // เคมี
  "ว31222": "เคมี",
  "ว32224": "เคมี",
  "ว33226": "เคมี",
  // ชีววิทยา
  "ว31242": "ชีววิทยา",
  "ว32244": "ชีววิทยา",
  "ว33246": "ชีววิทยา",
  // วิทยาศาสตร์ ม.ปลาย (กายภาพ / ชีวภาพ)
  "ว32102": "วิทยาศาสตร์กายภาพ",
  "ว31102": "วิทยาศาสตร์ชีวภาพ",
  "ว31103": "วิทยาศาสตร์กายภาพ",
  "ว32103": "วิทยาศาสตร์กายภาพ",
  // วิทยาศาสตร์ ม.ต้น (วิทยาศาสตร์พื้นฐาน)
  "ว21101": "วิทยาศาสตร์พื้นฐาน",
  "ว21102": "วิทยาศาสตร์พื้นฐาน",
  "ว22101": "วิทยาศาสตร์พื้นฐาน",
  "ว22102": "วิทยาศาสตร์พื้นฐาน",
  "ว23101": "วิทยาศาสตร์พื้นฐาน",
  "ว23102": "วิทยาศาสตร์พื้นฐาน",
  // คอมพิวเตอร์ / วิทยาการคำนวณ / เทคโนโลยี
  "ว21104": "วิทยาการคำนวณ",
  "ว22104": "วิทยาการคำนวณ",
  "ว23104": "วิทยาการคำนวณ",
  "ว31104": "วิทยาการคำนวณ",
  "ว32104": "วิทยาการคำนวณ",
  "ว33282": "วิทยาการคำนวณ",
  "ว30273": "มัลติมีเดีย",
  "ว30274": "อินโฟกราฟิก",
  "ว30277": "คอมพิวเตอร์",
  "ว30278": "เขียนโปรแกรม",
  "ว30281": "มัลติมีเดีย",
  "ว30282": "การนำเสนอ",
  // คณิตศาสตร์พื้นฐาน
  "ค21101": "คณิตศาสตร์พื้นฐาน",
  "ค21102": "คณิตศาสตร์พื้นฐาน",
  "ค22101": "คณิตศาสตร์พื้นฐาน",
  "ค22102": "คณิตศาสตร์พื้นฐาน",
  "ค23101": "คณิตศาสตร์พื้นฐาน",
  "ค23102": "คณิตศาสตร์พื้นฐาน",
  "ค31101": "คณิตศาสตร์พื้นฐาน",
  "ค31102": "คณิตศาสตร์พื้นฐาน",
  "ค32101": "คณิตศาสตร์พื้นฐาน",
  "ค32102": "คณิตศาสตร์พื้นฐาน",
  "ค33101": "คณิตศาสตร์พื้นฐาน",
  "ค33102": "คณิตศาสตร์พื้นฐาน",
  // คณิตศาสตร์เพิ่มเติม
  "ค21201": "คณิตศาสตร์เพิ่มเติม",
  "ค21202": "คณิตศาสตร์เพิ่มเติม",
  "ค22201": "คณิตศาสตร์เพิ่มเติม",
  "ค22202": "คณิตศาสตร์เพิ่มเติม",
  "ค23201": "คณิตศาสตร์เพิ่มเติม",
  "ค23202": "คณิตศาสตร์เพิ่มเติม",
  "ค31201": "คณิตศาสตร์เพิ่มเติม",
  "ค31202": "คณิตศาสตร์เพิ่มเติม",
  "ค32201": "คณิตศาสตร์เพิ่มเติม",
  "ค32202": "คณิตศาสตร์เพิ่มเติม",
  "ค32202-พต": "คณิตศาสตร์เพิ่มเติม",
  "ค33201": "คณิตศาสตร์เพิ่มเติม",
  "ค33202": "คณิตศาสตร์เพิ่มเติม",
  "ค33204": "คณิตศาสตร์เพิ่มเติม",
  // สังคมศึกษา & ประวัติศาสตร์ & ศาสนา & เศรษฐศาสตร์
  "ส21101": "สังคมศึกษา",
  "ส21102": "สังคมศึกษา",
  "ส22101": "สังคมศึกษา",
  "ส22103": "สังคมศึกษา",
  "ส23101": "สังคมศึกษา",
  "ส23102": "สังคมศึกษา",
  "ส23103": "สังคมศึกษา",
  "ส31101": "สังคมศึกษา",
  "ส32101": "สังคมศึกษา",
  "ส33101": "สังคมศึกษา",
  "ส21104": "ประวัติศาสตร์",
  "ส22104": "ประวัติศาสตร์",
  "ส23104": "ประวัติศาสตร์",
  "ส31104": "ประวัติศาสตร์",
  "ส31103": "เศรษฐศาสตร์",
  "ส33102": "เศรษฐศาสตร์",
  "ส32103": "พระพุทธศาสนา",
  "ส32104": "หน้าที่พลเมือง",
  "ส30241": "สังคมศึกษาเพิ่มเติม",
  // ภาษาไทย
  "ท21101": "ภาษาไทย",
  "ท21102": "ภาษาไทย",
  "ท22101": "ภาษาไทย",
  "ท22102": "ภาษาไทย",
  "ท23101": "ภาษาไทย",
  "ท23102": "ภาษาไทย",
  "ท31101": "ภาษาไทย",
  "ท31102": "ภาษาไทย",
  "ท32101": "ภาษาไทย",
  "ท32102": "ภาษาไทย",
  "ท33101": "ภาษาไทย",
  "ท33102": "ภาษาไทย",
  // ภาษาต่างประเทศ
  "อ21101": "ภาษาอังกฤษ",
  "อ21102": "ภาษาอังกฤษ",
  "อ22101": "ภาษาอังกฤษ",
  "อ22102": "ภาษาอังกฤษ",
  "อ23101": "ภาษาอังกฤษ",
  "อ23102": "ภาษาอังกฤษ",
  "อ31101": "ภาษาอังกฤษ",
  "อ31102": "ภาษาอังกฤษ",
  "อ32101": "ภาษาอังกฤษ",
  "อ32102": "ภาษาอังกฤษ",
  "อ33101": "ภาษาอังกฤษ",
  "อ33102": "ภาษาอังกฤษ",
  "อ31204": "ภาษาอังกฤษเพิ่มเติม",
  "อ32204": "ภาษาอังกฤษเพิ่มเติม",
  "จ21202": "ภาษาจีน",
  "จ22202": "ภาษาจีน",
  "จ23202": "ภาษาจีน",
  "จ31202": "ภาษาจีน",
  "จ32202": "ภาษาจีน",
  "จ32203": "ภาษาจีน",
  "จ33202": "ภาษาจีน",
  // สุขศึกษา & พลศึกษา
  "พ21103": "สุขศึกษา",
  "พ22103": "สุขศึกษา",
  "พ23103": "สุขศึกษา",
  "พ21104": "ฟุตบอล",
  "พ22104": "กระบี่กระบอง",
  "พ23104": "พลศึกษาเพิ่มเติม",
  "พ31202": "แบดมินตัน",
  "พ32202": "บาสเกตบอล",
  "พ31102": "สุขศึกษาและพลศึกษา",
  "พ32102": "สุขศึกษาและพลศึกษา",
  "พ33102": "สุขศึกษาและพลศึกษา",
  "พ33202": "พลศึกษา",
  // ศิลปะ
  "ศ21102": "ดนตรี-นาฏศิลป์",
  "ศ22102": "ศิลปะ-ดนตรี",
  "ศ23102": "ทัศนศิลป์",
  "ศ23103": "ศิลปะ-ดนตรี",
  "ศ31102": "ดนตรี-นาฏศิลป์",
  "ศ32102": "ศิลปะ-ดนตรี",
  "ศ33102": "ศิลปะ-ดนตรี",
  // การงานอาชีพ
  "ง20213": "การงานอาชีพ",
  "ง21102": "การงานอาชีพ",
  "ง22102": "การงานอาชีพ",
  "ง23102": "การงานอาชีพ",
  "ง23202": "การงานอาชีพ",
  "ง30202": "การงานอาชีพ",
  "ง30207": "เบเกอรี่",
  "ง30208": "ขนมไทย",
  "ง30224": "เทคโนโลยีการเกษตร",
  "ง30242": "ภาษีเบื้องต้น",
  "ง31102": "การงานอาชีพ",
  "ง32102": "การงานอาชีพ",
  "ง33102": "การงานอาชีพ",
  // IS
  "I20202": "การศึกษาค้นคว้าอิสระ (IS)",
  "I30201": "การศึกษาค้นคว้าอิสระ (IS)",
  "IS-2": "การศึกษาค้นคว้าอิสระ (IS)",
  "IS-11": "การศึกษาค้นคว้าอิสระ (IS)",
};

export let CUSTOM_SUBJECT_MAPPINGS: Record<string, string> = {};

let RUNTIME_CUMULATIVE_SUB_COUNTS: Record<number, number> = {};

/**
 * กำหนดจำนวนคาบที่ครูแต่ละท่านเคยช่วยสอนแทนสะสม (จากประวัติที่บันทึกไว้)
 * เพื่อให้ระบบจัดอัตโนมัติเกลี่ยภาระงานให้ครูที่ยังไม่ค่อยได้สอนแทนก่อน
 */
export function setRuntimeCumulativeSubCounts(counts: Record<number, number>): void {
  RUNTIME_CUMULATIVE_SUB_COUNTS = { ...counts };
}

export function getRuntimeCumulativeSubCounts(): Record<number, number> {
  return { ...RUNTIME_CUMULATIVE_SUB_COUNTS };
}

/**
 * กำหนดค่าชื่อวิชาตามรหัสวิชาแบบกำหนดเอง (Custom Overrides)
 */
export function setRuntimeSubjectMappings(mappings: Record<string, string>): void {
  CUSTOM_SUBJECT_MAPPINGS = { ...mappings };
}

/**
 * แปลงรหัสวิชาเป็นชื่อวิชาเฉพาะที่สอนจริง (ไม่ใช่ชื่อกลุ่มสาระ)
 * โดยจะตรวจสอบจากชื่อวิชาที่ผู้ใช้อัปเดตเอง (Custom Mappings) ก่อนเสมอ
 */
export function getSubjectNameFromCourse(
  code: string,
  fallbackGroup?: string,
  teacherSpecialtyOrId?: string | number
): string {
  const trimmed = String(code || "").trim();
  if (!trimmed || trimmed === "-") return fallbackGroup || "-";
  if (trimmed.startsWith("นิเทศสอน")) return "นิเทศการสอน";

  const cleanCode = trimmed.replace(/\s+/g, "").replace(/@.*$/, "");

  // 0. ตรวจสอบจากชื่อวิชาที่กำหนดเอง (Custom Mappings) ก่อน
  if (CUSTOM_SUBJECT_MAPPINGS[cleanCode]) {
    return CUSTOM_SUBJECT_MAPPINGS[cleanCode];
  }
  if (CUSTOM_SUBJECT_MAPPINGS[trimmed]) {
    return CUSTOM_SUBJECT_MAPPINGS[trimmed];
  }
  const baseCode = cleanCode.split("-")[0];
  if (CUSTOM_SUBJECT_MAPPINGS[baseCode]) {
    return CUSTOM_SUBJECT_MAPPINGS[baseCode];
  }

  // 1. ตรวจสอบจากตารางรหัสวิชาตรงตัว (System Default Map)
  if (KNOWN_COURSE_SUBJECTS[cleanCode]) {
    return KNOWN_COURSE_SUBJECTS[cleanCode];
  }
  if (KNOWN_COURSE_SUBJECTS[baseCode]) {
    return KNOWN_COURSE_SUBJECTS[baseCode];
  }

  const specialtyStr = String(fallbackGroup || "") + " " + String(teacherSpecialtyOrId || "");

  // 2. หมวดวิทยาศาสตร์
  if (cleanCode.startsWith("ว")) {
    if (/^ว3\d20/.test(cleanCode) || specialtyStr.includes("ฟิสิกส์")) {
      if (cleanCode === "ว32102" || cleanCode === "ว31103" || cleanCode === "ว32103") {
        return "วิทยาศาสตร์กายภาพ";
      }
      return "ฟิสิกส์";
    }
    if (/^ว3\d22/.test(cleanCode) || specialtyStr.includes("เคมี")) {
      return "เคมี";
    }
    if (/^ว3\d24/.test(cleanCode) || specialtyStr.includes("ชีววิทยา")) {
      if (cleanCode === "ว31102") return "วิทยาศาสตร์ชีวภาพ";
      return "ชีววิทยา";
    }
    if (cleanCode === "ว32102" || cleanCode === "ว31103") {
      return "วิทยาศาสตร์กายภาพ";
    }
    if (cleanCode === "ว31102") {
      return "วิทยาศาสตร์ชีวภาพ";
    }
    if (/^ว[12]\d102/.test(cleanCode) || /^ว[12]\d101/.test(cleanCode)) {
      return "วิทยาศาสตร์พื้นฐาน";
    }
    if (/^ว\d+104/.test(cleanCode) || /^ว33282/.test(cleanCode) || specialtyStr.includes("คอมพิวเตอร์")) {
      return "วิทยาการคำนวณ";
    }
    return "วิทยาศาสตร์พื้นฐาน";
  }

  // 3. หมวดคณิตศาสตร์
  if (cleanCode.startsWith("ค")) {
    if (/^ค\d+2\d+/.test(cleanCode) || cleanCode.includes("พต")) {
      return "คณิตศาสตร์เพิ่มเติม";
    }
    if (/^ค\d+1\d+/.test(cleanCode)) {
      return "คณิตศาสตร์พื้นฐาน";
    }
    return "คณิตศาสตร์พื้นฐาน";
  }

  // 4. หมวดสังคมศึกษา
  if (cleanCode.startsWith("ส")) {
    if (/^ส\d+104/.test(cleanCode)) return "ประวัติศาสตร์";
    if (cleanCode === "ส31103" || cleanCode === "ส33102") return "เศรษฐศาสตร์";
    if (cleanCode === "ส32103") return "พระพุทธศาสนา";
    if (cleanCode === "ส32104") return "หน้าที่พลเมือง";
    if (cleanCode === "ส30241") return "สังคมศึกษาเพิ่มเติม";
    return "สังคมศึกษา";
  }

  // 5. หมวดภาษาไทย
  if (cleanCode.startsWith("ท")) {
    return "ภาษาไทย";
  }

  // 6. หมวดภาษาต่างประเทศ
  if (cleanCode.startsWith("อ")) {
    if (/^อ\d+2\d+/.test(cleanCode)) return "ภาษาอังกฤษเพิ่มเติม";
    return "ภาษาอังกฤษ";
  }
  if (cleanCode.startsWith("จ")) {
    return "ภาษาจีน";
  }

  // 7. หมวดสุขศึกษาและพลศึกษา
  if (cleanCode.startsWith("พ")) {
    if (/^พ\d+103/.test(cleanCode)) return "สุขศึกษา";
    if (cleanCode === "พ21104") return "ฟุตบอล";
    if (cleanCode === "พ22104") return "กระบี่กระบอง";
    if (cleanCode === "พ31202") return "แบดมินตัน";
    if (cleanCode === "พ32202") return "บาสเกตบอล";
    return "พลศึกษา";
  }

  // 8. หมวดศิลปะ
  if (cleanCode.startsWith("ศ")) {
    return "ศิลปะ";
  }

  // 9. หมวดการงานอาชีพ
  if (cleanCode.startsWith("ง")) {
    return "การงานอาชีพ";
  }

  if (/^I\d+/i.test(cleanCode) || /^IS/i.test(cleanCode)) {
    return "การศึกษาค้นคว้าอิสระ (IS)";
  }

  return fallbackGroup || trimmed;
}

/**
 * แปลงวันที่ YYYY-MM-DD เป็นรูปแบบย่อ พ.ศ. DD/MM/YY เช่น "18/05/69"
 */
export function formatShortThaiDate(dateStr: string): string {
  if (!dateStr) return "-";
  const dt = new Date(dateStr + "T00:00:00");
  if (isNaN(dt.getTime())) return "-";
  const dd = String(dt.getDate()).padStart(2, "0");
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const buddhistYear = dt.getFullYear() + 543;
  const yy = String(buddhistYear).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

/**
 * แปลงวันที่ YYYY-MM-DD เป็นข้อความหัวกระดาษ "ประจำเดือน <เดือนไทย> พ.ศ. <ปี พ.ศ.>"
 * เช่น "ประจำเดือน พฤษภาคม พ.ศ. 2569"
 */
export function formatThaiMonthYearHeader(dateStr: string): string {
  const dt = dateStr ? new Date(dateStr + "T00:00:00") : new Date();
  const validDt = isNaN(dt.getTime()) ? new Date() : dt;
  const monthName = THAI_MONTHS[validDt.getMonth()] || "พฤษภาคม";
  const buddhistYear = validDt.getFullYear() + 543;
  return `ประจำเดือน ${monthName} พ.ศ. ${buddhistYear}`;
}

/**
 * ดึงเหตุผลการลาของครูแต่ละท่าน (หากไม่ได้ระบุแยกเฉพาะคน จะใช้เหตุผลหลัก defaultReason)
 */
export function resolveTeacherReason(
  teacherId: string | number | undefined,
  defaultReason: string = "ไปราชการ",
  teacherReasons?: Record<string, string>
): string {
  const fallback = (defaultReason || "ไปราชการ").trim() || "ไปราชการ";
  if (teacherId === undefined || teacherId === null || !teacherReasons) {
    return fallback;
  }
  const byId = teacherReasons[String(teacherId)];
  if (typeof byId === "string" && byId.trim()) {
    return byId.trim();
  }
  return fallback;
}

/**
 * สรุปข้อความเหตุผลการลารวมสำหรับบันทึกประวัติ (กรณีลาหลายคนและเหตุผลต่างกัน)
 */
export function formatCombinedReasonsSummary(
  absentTeachers: TeacherRecord[],
  defaultReason: string = "ไปราชการ",
  teacherReasons?: Record<string, string>
): string {
  const fallback = (defaultReason || "ไปราชการ").trim() || "ไปราชการ";
  if (absentTeachers.length <= 1) {
    const singleId = absentTeachers[0]?.id;
    return resolveTeacherReason(singleId, fallback, teacherReasons);
  }
  const distinctReasons = Array.from(
    new Set(
      absentTeachers.map((t) =>
        resolveTeacherReason(t.id, fallback, teacherReasons)
      )
    )
  );
  if (distinctReasons.length === 1) {
    return distinctReasons[0];
  }
  return absentTeachers
    .map((t) => `${t.id} ${resolveTeacherReason(t.id, fallback, teacherReasons)}`)
    .join(" / ")
    .slice(0, 200);
}

/**
 * สร้างข้อมูลแถวสำหรับใบสอนแทน (ครู 1 ท่าน)
 */
export function buildDocumentRows(
  absentTeacherId: string | number,
  dateStr: string,
  assignments: Record<string | number, string>,
  studentTeacherName: string,
  includeSupervision = false,
  defaultReason = "ไปราชการ",
  teacherReasons?: Record<string, string>
): SubstituteRow[] {
  const teacher = getTeacherById(absentTeacherId);
  const classes = getTeacherClasses(absentTeacherId, dateStr, includeSupervision);
  const shortDate = formatShortThaiDate(dateStr);
  const rowNote = resolveTeacherReason(
    teacher?.id ?? absentTeacherId,
    defaultReason,
    teacherReasons
  );
  return classes
    .filter((slot) => {
      const val = teacher
        ? getSlotAssignment(assignments, teacher.id, slot.p)
        : assignments[slot.p];
      return val !== "skip";
    })
    .map((slot) => {
      const val = teacher
        ? getSlotAssignment(assignments, teacher.id, slot.p)
        : assignments[slot.p];
      const sub = resolveSubstitute(val, studentTeacherName);
      return {
        p: slot.p + 1,
        tm: slot.tm,
        code: slot.code,
        cls: slot.cls,
        room: slot.room,
        n: sub.n,
        g: sub.g,
        slotKey: teacher ? `${teacher.id}_${slot.p}` : String(slot.p),
        absentTeacherId: teacher?.id,
        absentTeacherName: teacher?.n,
        subName: formatCleanSubstituteName(sub.n),
        classRoomLabel: formatClassLevelLabel(slot.cls),
        subjectName: getSubjectNameFromCourse(
          slot.code,
          teacher?.pdfGroup || teacher?.g,
          teacher?.id
        ),
        shortDate,
        note: rowNote,
      };
    });
}

/**
 * สร้างข้อมูลแถวรวมในตารางเดียวกันสำหรับครูที่ลา 1 หรือหลายท่านในวันเดียวกัน
 * รองรับการกำหนดเหตุผลการลา (หมายเหตุ) แยกตามครูแต่ละท่านได้อย่างอิสระ
 * และตัดคาบที่ระบุเป็น "skip" (ครูสอนเอง / ลาครึ่งวัน) ออกจากใบสอนแทนอัตโนมัติ
 */
export function buildCombinedDocumentRows(
  teacherIds: (string | number)[],
  dateStr: string,
  assignments: Record<string | number, string>,
  studentTeacherName: string,
  includeSupervision = false,
  defaultReason = "ไปราชการ",
  teacherReasons?: Record<string, string>
): SubstituteRow[] {
  const combinedSlots = getCombinedTeacherClasses(teacherIds, dateStr, includeSupervision);
  const shortDate = formatShortThaiDate(dateStr);
  return combinedSlots
    .filter((slot) => {
      const val = getSlotAssignment(assignments, slot.absentTeacherId, slot.p);
      return val !== "skip";
    })
    .map((slot) => {
      const val = getSlotAssignment(assignments, slot.absentTeacherId, slot.p);
      const sub = resolveSubstitute(val, studentTeacherName);
      const absentT = getTeacherById(slot.absentTeacherId);
      const specialty = absentT?.pdfGroup || slot.absentTeacherGroup;
      const rowNote = resolveTeacherReason(
        slot.absentTeacherId,
        defaultReason,
        teacherReasons
      );
      return {
        p: slot.p + 1,
        tm: slot.tm,
        code: slot.code,
        cls: slot.cls,
        room: slot.room,
        n: sub.n,
        g: sub.g,
        slotKey: slot.slotKey,
        absentTeacherId: slot.absentTeacherId,
        absentTeacherName: slot.absentTeacherName,
        subName: formatCleanSubstituteName(sub.n),
        classRoomLabel: formatClassLevelLabel(slot.cls),
        subjectName: getSubjectNameFromCourse(
          slot.code,
          specialty,
          slot.absentTeacherId
        ),
        shortDate,
        note: rowNote,
      };
    });
}

/**
 * สร้างข้อมูลหัวเอกสารรวม (TeacherRecord เสมือน) สำหรับแสดงรายชื่อครูที่ลาทุกคนในใบเดียวกัน
 */
export function buildCombinedTeacherHeader(
  teacherIds: (string | number)[]
): TeacherRecord | undefined {
  const seen = new Set<number>();
  const list: TeacherRecord[] = [];
  for (const rawId of teacherIds) {
    const t = getTeacherById(rawId);
    if (t && !seen.has(t.id)) {
      seen.add(t.id);
      list.push(t);
    }
  }
  if (list.length === 0) return undefined;
  if (list.length === 1) return list[0];

  const primary = list[0];
  const uniqueGroups = Array.from(new Set(list.map((t) => t.pdfGroup)));
  const combinedNamesWithId = list.map((t) => `${t.id} ${t.n}`).join(", ");

  return {
    ...primary,
    n: combinedNamesWithId,
    pdfGroup: uniqueGroups.join(" / "),
  };
}

/**
 * แปลงวันที่เป็นรูปแบบภาษาไทย เช่น "2 พฤศจิกายน 2569"
 */
export function formatThaiDate(dateStr: string): string {
  if (!dateStr) return "-";
  const dt = new Date(dateStr + "T00:00:00");
  if (isNaN(dt.getTime())) return "-";
  return dt.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * หาวันที่ที่เป็นวันทำการ (จันทร์-ศุกร์) สำหรับค่าเริ่มต้น
 */
export function getInitialWeekdayDate(baseDate = new Date()): string {
  const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const day = dt.getDay();
  if (day === 6) {
    // เสาร์ -> เลื่อนไปวันจันทร์ถัดไป
    dt.setDate(dt.getDate() + 2);
  } else if (day === 0) {
    // อาทิตย์ -> เลื่อนไปวันจันทร์ถัดไป
    dt.setDate(dt.getDate() + 1);
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

/**
 * ปรับปีของวันที่ YYYY-MM-DD ให้ตรงกับปีการศึกษา (พ.ศ.) ที่เลือก โดยคงเดือนและวันเดิมไว้
 * และหากตรงกับวันเสาร์-อาทิตย์ จะเลื่อนไปวันทำการจันทร์-ศุกร์ในเดือนเดียวกันอัตโนมัติ
 */
export function adjustDateToAcademicYear(
  dateStr: string,
  buddhistYearStr: string
): string {
  const parsedBy = parseInt(String(buddhistYearStr || "").trim(), 10);
  if (!Number.isFinite(parsedBy) || parsedBy < 2400 || parsedBy > 2700) {
    return dateStr || getInitialWeekdayDate();
  }
  const targetGregorianYear = parsedBy - 543;
  const base = dateStr ? new Date(dateStr + "T00:00:00") : new Date();
  const validBase = isNaN(base.getTime()) ? new Date() : base;

  const month = validBase.getMonth();
  const maxDayInMonth = new Date(targetGregorianYear, month + 1, 0).getDate();
  const dayOfMonth = Math.min(validBase.getDate(), maxDayInMonth);

  const dt = new Date(targetGregorianYear, month, dayOfMonth);
  const dow = dt.getDay();
  if (dow === 6) {
    // วันเสาร์: ถ้าบวก 2 วันแล้วยังอยู่เดือนเดิมให้ไปวันจันทร์ มิฉะนั้นถอยไปวันศุกร์
    if (dayOfMonth + 2 <= maxDayInMonth) {
      dt.setDate(dayOfMonth + 2);
    } else {
      dt.setDate(dayOfMonth - 1);
    }
  } else if (dow === 0) {
    // วันอาทิตย์: ถ้าบวก 1 วันแล้วยังอยู่เดือนเดิมให้ไปวันจันทร์ มิฉะนั้นถอยไปวันศุกร์
    if (dayOfMonth + 1 <= maxDayInMonth) {
      dt.setDate(dayOfMonth + 1);
    } else {
      dt.setDate(dayOfMonth - 2);
    }
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

export function getDayName(dateStr: string): string {
  const idx = getDayIndex(dateStr);
  return idx >= 0 ? DAYS[idx] : "";
}

export function formatRoomLabel(room: string): string {
  const trimmed = (room || "").trim();
  if (!trimmed || trimmed === "-") return "-";
  if (trimmed.startsWith("ห้อง")) return trimmed;
  return `ห้อง ${trimmed}`;
}

export interface SubjectCodeInfo {
  code: string;
  defaultName: string;
  currentName: string;
  isCustom: boolean;
  teachersCount: number;
  teacherNames: string[];
}

/**
 * ดึงรายการรหัสวิชาทั้งหมดที่มีในระบบ (ทั้งจากตารางสอนครู และจาก KNOWN_COURSE_SUBJECTS)
 */
export function getAllDiscoveredSubjectCodes(): SubjectCodeInfo[] {
  const codeToTeachers: Record<string, Set<string>> = {};

  TEACHERS.forEach((t) => {
    if (!t.d) return;
    t.d.forEach((dayRow) => {
      dayRow.forEach((cell) => {
        const parsed = parseScheduleCell(cell, t.r);
        if (parsed.isTeachable && parsed.code && parsed.code !== "-") {
          const clean = parsed.code.trim();
          if (!codeToTeachers[clean]) {
            codeToTeachers[clean] = new Set();
          }
          codeToTeachers[clean].add(t.n);
        }
      });
    });
  });

  const allCodesSet = new Set<string>([
    ...Object.keys(KNOWN_COURSE_SUBJECTS),
    ...Object.keys(codeToTeachers),
    ...Object.keys(CUSTOM_SUBJECT_MAPPINGS),
  ]);

  const results: SubjectCodeInfo[] = [];

  allCodesSet.forEach((code) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    const customOverride = CUSTOM_SUBJECT_MAPPINGS[cleanCode];
    const defaultName = KNOWN_COURSE_SUBJECTS[cleanCode] || KNOWN_COURSE_SUBJECTS[cleanCode.split("-")[0]] || "-";
    const resolvedDefault = defaultName !== "-" ? defaultName : getSubjectNameFromCourse(cleanCode);

    const isCustom = Boolean(customOverride);
    const currentName = customOverride || resolvedDefault;

    const teacherSet = codeToTeachers[cleanCode] || new Set();
    const teacherNames = Array.from(teacherSet);

    results.push({
      code: cleanCode,
      defaultName: resolvedDefault,
      currentName,
      isCustom,
      teachersCount: teacherNames.length,
      teacherNames,
    });
  });

  return results.sort((a, b) => a.code.localeCompare(b.code, "th"));
}

export interface BulkSubjectParseResult {
  mappings: Record<string, string>;
  codeRenames: Record<string, string>;
  mappingCount: number;
  renameCount: number;
}

/**
 * แปลงข้อความหลายบรรทัด (จากการวาง Excel / Google Sheets / CSV / ข้อความทั่วไป)
 * รองรับ:
 * 1) วางจาก Excel 2 คอลัมน์: "ว21102 \t วิทยาศาสตร์พื้นฐาน"
 * 2) วางจาก Excel/CSV 3 คอลัมน์ (เปลี่ยนรหัสวิชาพร้อมชื่อวิชา): "ว21101 \t ว21102 \t วิทยาศาสตร์พื้นฐาน"
 * 3) รูปแบบเครื่องหมายลูกศรเปลี่ยนรหัสวิชา: "ว21101 -> ว21102 = วิทยาศาสตร์พื้นฐาน" หรือ "ว21101 -> ว21102"
 * 4) รูปแบบคั่นด้วย = หรือ , หรือ : หรือ เว้นวรรค: "ว21102 = วิทยาศาสตร์พื้นฐาน" หรือ "ว21102,วิทยาศาสตร์พื้นฐาน"
 */
export function parseBulkSubjectLines(rawText: string): BulkSubjectParseResult {
  const mappings: Record<string, string> = {};
  const codeRenames: Record<string, string> = {};

  if (!rawText || !rawText.trim()) {
    return { mappings, codeRenames, mappingCount: 0, renameCount: 0 };
  }

  // ลบ UTF-8 BOM หากมี
  const cleanText = rawText.replace(/^\uFEFF/, "");
  const lines = cleanText.split(/\r?\n/);

  const stripQuotes = (s: string) =>
    s
      .trim()
      .replace(/^"(.*)"$/, "$1")
      .replace(/""/g, '"')
      .trim();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // ข้ามบรรทัดหัวตาราง (Header row) จาก CSV หรือ Excel
    if (
      line.startsWith("รหัสวิชา") ||
      line.toLowerCase().startsWith("code,") ||
      line.toLowerCase().startsWith("code\t") ||
      line.startsWith("#")
    ) {
      continue;
    }

    // กรณีใช้เครื่องหมายลูกศรเปลี่ยนรหัสวิชา เช่น "ว21101 -> ว21102 = วิทยาศาสตร์พื้นฐาน" หรือ "ว21101 -> ว21102\tวิทยาศาสตร์"
    if (line.includes("->") || line.includes("=>")) {
      const arrowParts = line.split(/->|=>/);
      const oldCode = stripQuotes(arrowParts[0] || "");
      const rightSide = (arrowParts.slice(1).join(" ") || "").trim();
      if (!oldCode || !rightSide) continue;

      let newCode = "";
      let subjectName = "";

      if (rightSide.includes("\t")) {
        const parts = rightSide.split("\t");
        newCode = stripQuotes(parts[0] || "");
        subjectName = stripQuotes(parts.slice(1).join(" "));
      } else if (rightSide.includes("=")) {
        const parts = rightSide.split("=");
        newCode = stripQuotes(parts[0] || "");
        subjectName = stripQuotes(parts.slice(1).join("="));
      } else if (rightSide.includes(",")) {
        const parts = rightSide.split(",");
        newCode = stripQuotes(parts[0] || "");
        subjectName = stripQuotes(parts.slice(1).join(","));
      } else {
        const tokens = rightSide.split(/\s+/);
        newCode = stripQuotes(tokens[0] || "");
        subjectName = stripQuotes(tokens.slice(1).join(" "));
      }

      if (oldCode && newCode && oldCode !== newCode) {
        codeRenames[oldCode] = newCode;
      }
      const targetCode = newCode || oldCode;
      if (targetCode && subjectName) {
        mappings[targetCode] = subjectName;
      }
      continue;
    }

    // กรณีคั่นด้วย Tab (วางจาก Excel / Google Sheets)
    if (line.includes("\t")) {
      const cols = line.split("\t").map(stripQuotes);
      // ถาวาง 3 คอลัมน์ขึ้นไป จากไฟล์ส่งออก CSV/Excel: [รหัสวิชาเดิม, รหัสวิชาใหม่, ชื่อวิชา, ...]
      if (
        cols.length >= 3 &&
        cols[0] &&
        cols[2] &&
        (cols[1] === "" || /^[ก-ฮA-Za-z0-9-]+$/.test(cols[1]))
      ) {
        const oldCode = cols[0];
        const newCode = cols[1];
        const name = cols[2];
        if (newCode && newCode !== oldCode) {
          codeRenames[oldCode] = newCode;
        }
        const effectiveCode = newCode || oldCode;
        if (effectiveCode && name) {
          mappings[effectiveCode] = name;
        }
        continue;
      }

      const code = cols[0] || "";
      const name = cols.slice(1).filter(Boolean).join(" ").trim();
      if (code && name) {
        mappings[code] = name;
      }
      continue;
    }

    // กรณีคั่นด้วยเครื่องหมาย =
    if (line.includes("=")) {
      const idx = line.indexOf("=");
      const code = stripQuotes(line.slice(0, idx));
      const name = stripQuotes(line.slice(idx + 1));
      if (code && name) {
        mappings[code] = name;
      }
      continue;
    }

    // กรณี CSV คั่นด้วยจุลภาค (,)
    if (line.includes(",")) {
      const cols = line.split(",").map(stripQuotes);
      if (
        cols.length >= 3 &&
        cols[0] &&
        cols[2] &&
        (cols[1] === "" || /^[ก-ฮA-Za-z0-9-]+$/.test(cols[1]))
      ) {
        const oldCode = cols[0];
        const newCode = cols[1];
        const name = cols[2];
        if (newCode && newCode !== oldCode) {
          codeRenames[oldCode] = newCode;
        }
        const effectiveCode = newCode || oldCode;
        if (effectiveCode && name) {
          mappings[effectiveCode] = name;
        }
        continue;
      }
      const code = cols[0] || "";
      const name = cols[1] || "";
      if (code && name) {
        mappings[code] = name;
      }
      continue;
    }

    // กรณีคั่นด้วย :
    if (line.includes(":")) {
      const idx = line.indexOf(":");
      const code = stripQuotes(line.slice(0, idx));
      const name = stripQuotes(line.slice(idx + 1));
      if (code && name) {
        mappings[code] = name;
      }
      continue;
    }

    // กรณีคั่นด้วยเว้นวรรค เช่น "ว21102 วิทยาศาสตร์พื้นฐาน"
    const firstSpace = line.search(/\s+/);
    if (firstSpace > 0) {
      const code = stripQuotes(line.slice(0, firstSpace));
      const name = stripQuotes(line.slice(firstSpace));
      if (code && name) {
        mappings[code] = name;
      }
    }
  }

  return {
    mappings,
    codeRenames,
    mappingCount: Object.keys(mappings).length,
    renameCount: Object.keys(codeRenames).length,
  };
}

/**
 * แปลงรายการวิชาเป็นข้อความแบบ Tab-separated เพื่อคัดลอกไปวางใน Excel หรือแก้ไขเป็นชุดได้ทันที
 */
export function formatSubjectsForBulkText(subjects: SubjectCodeInfo[]): string {
  return subjects.map((s) => `${s.code}\t${s.currentName}`).join("\n");
}

/**
 * ส่งออกรายการรหัสวิชาและชื่อวิชาเป็นไฟล์ CSV (ใส่ UTF-8 BOM เพื่อเปิดใน Microsoft Excel ภาษาไทยไม่เพี้ยน)
 */
export function exportSubjectsToCsv(subjects: SubjectCodeInfo[]): string {
  const escapeCsv = (val: string) => {
    const clean = String(val ?? "").replace(/"/g, '""');
    return /[",\n\r]/.test(clean) ? `"${clean}"` : clean;
  };

  const header = [
    "รหัสวิชา",
    "รหัสวิชาใหม่ (เว้นว่างหากไม่เปลี่ยน)",
    "ชื่อวิชาที่แสดงในเอกสาร",
    "ค่าเริ่มต้นระบบ",
    "ครูผู้สอนในระบบ",
  ].join(",");

  const rows = subjects.map((s) =>
    [
      escapeCsv(s.code),
      "",
      escapeCsv(s.currentName),
      escapeCsv(s.defaultName),
      escapeCsv(s.teacherNames.join(" / ")),
    ].join(",")
  );

  return `\uFEFF${header}\n${rows.join("\n")}`;
}

/**
 * แทนที่รหัสวิชาในตารางสอนของครูทุกคน (ทั้งในฟิลด์ s และ coursesSummary) แบบรวดเดียว
 */
export function renameCourseCodesInTeachers(
  teachers: TeacherRecord[],
  codeRenames: Record<string, string>
): {
  updatedTeachers: TeacherRecord[];
  replacedSlotCount: number;
  affectedTeachersCount: number;
} {
  const cleanRenames: Record<string, string> = {};
  Object.entries(codeRenames).forEach(([oldCode, newCode]) => {
    const o = oldCode.trim();
    const n = newCode.trim();
    if (o && n && o !== n) {
      cleanRenames[o] = n;
    }
  });

  if (Object.keys(cleanRenames).length === 0) {
    return {
      updatedTeachers: teachers,
      replacedSlotCount: 0,
      affectedTeachersCount: 0,
    };
  }

  let replacedSlotCount = 0;
  let affectedTeachersCount = 0;

  const updatedTeachers = teachers.map((teacher) => {
    let teacherModified = false;

    const newDaysStr = (teacher.s || "")
      .split("|")
      .map((dayStr) =>
        dayStr
          .split(",")
          .map((rawCell) => {
            const trimmed = rawCell.trim();
            if (!trimmed || trimmed === "*" || trimmed.startsWith("#")) {
              return rawCell;
            }
            const [coursePart, customRoom] = trimmed.split("@");
            const tokens = coursePart.trim().split(/\s+/);
            const code = tokens[0] || "";
            if (code && cleanRenames[code]) {
              const newCode = cleanRenames[code];
              const restTokens = tokens.slice(1).join(" ");
              const rebuiltCourse = restTokens ? `${newCode} ${restTokens}` : newCode;
              const rebuiltCell =
                customRoom !== undefined ? `${rebuiltCourse}@${customRoom}` : rebuiltCourse;
              replacedSlotCount++;
              teacherModified = true;
              return rebuiltCell;
            }
            return rawCell;
          })
          .join(",")
      )
      .join("|");

    const newCoursesSummary = Array.isArray(teacher.coursesSummary)
      ? teacher.coursesSummary.map((line) => {
          const trimmed = String(line || "").trim();
          const numberedMatch = trimmed.match(/^(\d+\)\s*)([^\s(]+)(\s+.*)$/);
          if (numberedMatch) {
            const prefix = numberedMatch[1];
            const codeToken = numberedMatch[2];
            const rest = numberedMatch[3];
            if (cleanRenames[codeToken]) {
              teacherModified = true;
              return `${prefix}${cleanRenames[codeToken]}${rest}`;
            }
            return line;
          }
          const tokens = trimmed.split(/\s+/);
          const firstToken = tokens[0] || "";
          if (firstToken && cleanRenames[firstToken]) {
            teacherModified = true;
            return [cleanRenames[firstToken], ...tokens.slice(1)].join(" ");
          }
          return line;
        })
      : [];

    let newOtherSummary = String(teacher.otherSummary || "");
    Object.entries(cleanRenames).forEach(([oldC, newC]) => {
      if (newOtherSummary.includes(oldC)) {
        const updatedOther = newOtherSummary.split(oldC).join(newC);
        if (updatedOther !== newOtherSummary) {
          newOtherSummary = updatedOther;
          teacherModified = true;
        }
      }
    });

    if (!teacherModified) {
      return teacher;
    }

    affectedTeachersCount++;
    return {
      ...teacher,
      s: newDaysStr,
      coursesSummary: newCoursesSummary,
      otherSummary: newOtherSummary,
      d: newDaysStr.split("|").map((day) => day.split(",")),
    };
  });

  return {
    updatedTeachers,
    replacedSlotCount,
    affectedTeachersCount,
  };
}

/**
 * สร้างตารางแปลงรหัสวิชาอัตโนมัติเมื่อสลับระหว่าง ภาคเรียนที่ 1 (ลงท้ายเลข 1) และ ภาคเรียนที่ 2 (ลงท้ายเลข 2)
 * ตามมาตรฐานรหัสวิชา 6 หลักของ สพฐ. เช่น ท21101 <-> ท21102, ค31201 <-> ค31202, ว31101 <-> ว31102
 */
export function buildSemesterCourseCodeShiftMap(
  teachers: TeacherRecord[],
  targetSemester: "1" | "2"
): Record<string, string> {
  const shiftMap: Record<string, string> = {};
  const fromDigit = targetSemester === "1" ? "2" : "1";
  const toDigit = targetSemester;

  // รูปแบบรหัสวิชา สพฐ. 6 หลัก เช่น ท21102, ค31202, ว32222, พ23102, อ31102
  const standardObecCodeRegex = /^([ก-ฮ]\d{4})([12])$/;

  teachers.forEach((t) => {
    const days = (t.s || "").split("|");
    days.forEach((dayStr) => {
      dayStr.split(",").forEach((rawCell) => {
        const parsed = parseScheduleCell(rawCell, t.r);
        if (!parsed.isTeachable || !parsed.code) return;
        const code = parsed.code.trim();
        const match = code.match(standardObecCodeRegex);
        if (match && match[2] === fromDigit) {
          shiftMap[code] = `${match[1]}${toDigit}`;
        }
      });
    });
  });

  return shiftMap;
}

/**
 * เชื่อมโยงบรรทัดสรุปวิชา (coursesSummary) ให้แสดงชื่อวิชาในวงเล็บตรงกับฐานข้อมูลรหัสวิชา (subjectMappings) เสมอ
 */
export function formatLinkedCourseSummaryLine(
  line: string,
  fallbackGroup?: string,
  teacherId?: string | number
): string {
  const trimmed = String(line || "").trim();
  if (!trimmed) return "";

  // กรณีมีวงเล็บชื่อวิชาอยู่แล้ว เช่น "1) ว21102 (วิทยาศาสตร์) ม.1/1 [3], ม.1/2 [3]"
  const withParenMatch = trimmed.match(/^(\d+\)\s*)?([^\s()]+)\s*\(([^)]+)\)\s*(.+)$/);
  if (withParenMatch) {
    const prefix = withParenMatch[1] || "";
    const code = withParenMatch[2].trim();
    const existingName = withParenMatch[3].trim();
    const rest = withParenMatch[4].trim();
    const customMapped =
      CUSTOM_SUBJECT_MAPPINGS[code] ||
      CUSTOM_SUBJECT_MAPPINGS[code.split("-")[0]];
    const finalName = customMapped || existingName;
    return `${prefix}${code} (${finalName}) ${rest}`;
  }

  // กรณีไม่มีวงเล็บชื่อวิชา เช่น "1) ว21102 1/1 [3], 1/2 [3]"
  const noParenMatch = trimmed.match(/^(\d+\)\s*)?([^\s()]+)\s+(.+)$/);
  if (noParenMatch) {
    const prefix = noParenMatch[1] || "";
    const code = noParenMatch[2].trim();
    const rest = noParenMatch[3].trim();
    if (code && !code.startsWith("[")) {
      const resolvedName = getSubjectNameFromCourse(code, fallbackGroup, teacherId);
      if (resolvedName && resolvedName !== "-" && resolvedName !== code) {
        return `${prefix}${code} (${resolvedName}) ${rest}`;
      }
    }
  }

  return trimmed;
}

/**
 * ดึงคู่ รหัสวิชา -> ชื่อวิชา จากบรรทัดสรุปรายวิชาที่ผู้ใช้พิมพ์ในวงเล็บ เช่น "1) ว21102 (วิทยาศาสตร์) 1/1 [3]"
 */
export function extractSubjectNamesFromCoursesSummary(
  lines: string[]
): Record<string, string> {
  const extracted: Record<string, string> = {};
  (lines || []).forEach((rawLine) => {
    const trimmed = String(rawLine || "").trim();
    const match = trimmed.match(/^(?:\d+\)\s*)?([^\s()]+)\s*\(([^)]+)\)/);
    if (match) {
      const code = match[1].trim();
      const subj = match[2].trim();
      if (code && subj && !/^\d+$/.test(subj)) {
        extracted[code] = subj;
      }
    }
  });
  return extracted;
}

/**
 * ซิงก์ชื่อวิชาใน coursesSummary ของครูทุกคนให้ตรงกับตารางรหัสวิชา (subjectMappings)
 */
export function syncCoursesSummaryWithSubjectMappings(
  teachers: TeacherRecord[],
  mappings: Record<string, string>
): {
  updatedTeachers: TeacherRecord[];
  changedCount: number;
} {
  let changedCount = 0;
  const updatedTeachers = teachers.map((t) => {
    if (!Array.isArray(t.coursesSummary) || t.coursesSummary.length === 0) {
      return t;
    }
    let modified = false;
    const nextSummary = t.coursesSummary.map((line) => {
      const trimmed = String(line || "").trim();
      const withParenMatch = trimmed.match(/^(\d+\)\s*)?([^\s()]+)\s*\(([^)]+)\)\s*(.+)$/);
      if (withParenMatch) {
        const prefix = withParenMatch[1] || "";
        const code = withParenMatch[2].trim();
        const existingName = withParenMatch[3].trim();
        const rest = withParenMatch[4].trim();
        const mapped = mappings[code] || mappings[code.split("-")[0]];
        if (mapped && mapped !== existingName) {
          modified = true;
          return `${prefix}${code} (${mapped}) ${rest}`;
        }
        return line;
      }
      const noParenMatch = trimmed.match(/^(\d+\)\s*)?([^\s()]+)\s+(.+)$/);
      if (noParenMatch) {
        const prefix = noParenMatch[1] || "";
        const code = noParenMatch[2].trim();
        const rest = noParenMatch[3].trim();
        const mapped =
          mappings[code] ||
          mappings[code.split("-")[0]] ||
          getSubjectNameFromCourse(code, t.pdfGroup || t.g, t.id);
        if (mapped && mapped !== "-" && mapped !== code) {
          modified = true;
          return `${prefix}${code} (${mapped}) ${rest}`;
        }
      }
      return line;
    });

    if (!modified) return t;
    changedCount++;
    return {
      ...t,
      coursesSummary: nextSummary,
    };
  });

  return { updatedTeachers, changedCount };
}

/**
 * คำนวณจำนวนชั่วโมงรวมและสรุปรายวิชาที่สอนอัตโนมัติจากตารางสอน 5 วัน x 7 คาบ
 * พร้อมเชื่อมโยงชื่อวิชาในวงเล็บ (ชื่อวิชา) จากฐานข้อมูลรหัสวิชาหรือจากข้อความสรุปเดิมโดยอัตโนมัติ
 */
export function summarizeTeacherGrid(
  grid: string[][],
  defaultRoom = "-",
  otherSummary = "",
  isStudentTeacher = false,
  fallbackGroup = "",
  teacherId?: string | number,
  existingCoursesSummary: string[] = []
): {
  totalHours: number;
  coursesSummary: string[];
} {
  let teachableCount = 0;
  let activityCount = 0;
  const courseClassCounts: Record<string, Record<string, number>> = {};

  for (let d = 0; d < 5; d++) {
    const row = grid[d] || [];
    for (let p = 0; p < 7; p++) {
      const parsed = parseScheduleCell(row[p], defaultRoom);
      if (parsed.isTeachable && parsed.code) {
        teachableCount++;
        const code = parsed.code;
        const cls = parsed.cls || "-";
        if (!courseClassCounts[code]) {
          courseClassCounts[code] = {};
        }
        courseClassCounts[code][cls] = (courseClassCounts[code][cls] || 0) + 1;
      } else if (!parsed.isEmpty) {
        activityCount++;
      }
    }
  }

  const existingSubjectByCode = extractSubjectNamesFromCoursesSummary(existingCoursesSummary);
  const existingUsesM = existingCoursesSummary.some((line) => /ม\.\d+\/\d+/.test(line));

  const sortedCodes = Object.keys(courseClassCounts).sort((a, b) =>
    a.localeCompare(b, "th")
  );

  const coursesSummary = sortedCodes.map((code, idx) => {
    const clsMap = courseClassCounts[code];
    const sortedClasses = Object.entries(clsMap).sort(([clsA], [clsB]) =>
      clsA.localeCompare(clsB, "th", { numeric: true })
    );
    const clsParts = sortedClasses
      .map(([cls, count]) => {
        const formattedCls =
          existingUsesM && /^\d+\/\d+$/.test(cls) ? `ม.${cls}` : cls;
        return `${formattedCls} [${count}]`;
      })
      .join(", ");

    const customMapped =
      CUSTOM_SUBJECT_MAPPINGS[code] ||
      CUSTOM_SUBJECT_MAPPINGS[code.split("-")[0]];
    const subjectName =
      customMapped ||
      existingSubjectByCode[code] ||
      getSubjectNameFromCourse(code, fallbackGroup, teacherId);

    const subjectPart =
      subjectName && subjectName !== "-" && subjectName !== code
        ? ` (${subjectName})`
        : "";

    return `${idx + 1}) ${code}${subjectPart} ${clsParts}`;
  });

  const plcMatch = (otherSummary || "").match(/PLC\s*\[(\d+)\]/i);
  const plcHours = plcMatch
    ? Number(plcMatch[1])
    : isStudentTeacher
    ? 0
    : 5;
  const totalHours = teachableCount + activityCount + plcHours;

  return {
    totalHours,
    coursesSummary,
  };
}

/**
 * ส่งออกรายชื่อครูและตารางสอนทั้งหมดเป็นไฟล์ CSV (1 แถว = 1 วันของครู 1 ท่าน, เปิดแก้ไขใน Excel ได้ง่ายมาก)
 */
export function exportTeachersToCsv(teachers: TeacherRecord[]): string {
  const escapeCsv = (val: string | number) => {
    const clean = String(val ?? "").replace(/"/g, '""');
    return /[",\n\r]/.test(clean) ? `"${clean}"` : clean;
  };

  const header = [
    "รหัสครู",
    "ชื่อ-สกุล",
    "กลุ่มสาระหลัก",
    "กลุ่ม/ฝ่ายบนใบสอนแทน",
    "ห้องประจำ",
    "ประเภท(ครูประจำการ/นักศึกษาฝึกสอน)",
    "วัน",
    "คาบ 1 (08.40-09.30)",
    "คาบ 2 (09.30-10.20)",
    "คาบ 3 (10.20-11.10)",
    "คาบ 4 (11.10-12.00)",
    "คาบ 5 (13.00-13.50)",
    "คาบ 6 (13.50-14.40)",
    "คาบ 7 (14.40-15.30)",
  ].join(",");

  const rows: string[] = [];

  teachers.forEach((t) => {
    const dGrid =
      t.d && t.d.length === 5
        ? t.d
        : (t.s || "||||").split("|").map((day) => day.split(","));
    const typeLabel = t.isStudentTeacher ? "นักศึกษาฝึกสอน" : "ครูประจำการ";

    DAYS.forEach((dayName, dayIdx) => {
      const dayCells = dGrid[dayIdx] || [];
      rows.push(
        [
          escapeCsv(t.id),
          escapeCsv(t.n),
          escapeCsv(t.g),
          escapeCsv(t.pdfGroup || t.g),
          escapeCsv(t.r),
          escapeCsv(typeLabel),
          escapeCsv(dayName),
          escapeCsv(dayCells[0] || ""),
          escapeCsv(dayCells[1] || ""),
          escapeCsv(dayCells[2] || ""),
          escapeCsv(dayCells[3] || ""),
          escapeCsv(dayCells[4] || ""),
          escapeCsv(dayCells[5] || ""),
          escapeCsv(dayCells[6] || ""),
        ].join(",")
      );
    });
  });

  return `\uFEFF${header}\n${rows.join("\n")}`;
}

/**
 * แยกคอลัมน์ CSV 1 บรรทัดโดยรองรับเครื่องหมายอัญประกาศ ("...")
 */
function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === "," || ch === "\t") && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

/**
 * นำเข้าข้อมูลครูและตารางสอนทั้งหมดจากไฟล์ Excel (.csv) ที่ส่งออกไปแก้ไข
 */
export function parseTeachersFromCsv(
  csvText: string,
  existingTeachers: TeacherRecord[]
): {
  teachers: TeacherRecord[];
  updatedCount: number;
} {
  const cleanText = (csvText || "").replace(/^\uFEFF/, "");
  const lines = cleanText.split(/\r?\n/);

  const byId = new Map<number, TeacherRecord>();
  existingTeachers.forEach((t) => {
    const dCopy =
      t.d && t.d.length === 5
        ? t.d.map((r) => [...r])
        : (t.s || "||||").split("|").map((day) => {
            const parts = day.split(",");
            return Array.from({ length: 7 }, (_, i) => parts[i] || "");
          });
    byId.set(t.id, { ...t, d: dCopy });
  });

  const touchedIds = new Set<number>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("รหัสครู") || line.toLowerCase().startsWith("id,")) {
      continue;
    }

    const cols = splitCsvLine(line);
    if (cols.length < 8) continue;

    const id = parseInt(cols[0], 10);
    if (!Number.isFinite(id) || id <= 0) continue;

    const name = cols[1] || "";
    const group = cols[2] || "ภาษาไทย";
    const pdfGroup = cols[3] || group;
    const room = cols[4] || "-";
    const typeStr = cols[5] || "";
    const dayLabel = cols[6] || "";

    const dayIdx = DAYS.findIndex((d) => dayLabel.includes(d));
    if (dayIdx < 0) continue;

    const periodCells = Array.from({ length: 7 }, (_, idx) =>
      (cols[7 + idx] || "").replace(/[|,]/g, " ").trim()
    );

    const existing = byId.get(id);
    const grid =
      existing?.d && existing.d.length === 5
        ? existing.d.map((r) => [...r])
        : [
            ["", "", "", "", "", "", "#ชุมนุม"],
            ["", "", "", "", "", "", "#ฐาน ศก."],
            ["", "", "", "", "", "", "#กิจกรรม"],
            ["#โฮมรูม", "", "", "", "", "", "#การป้องกันทุจริต"],
            ["", "", "", "", "", "", "#แนะแนว"],
          ];

    grid[dayIdx] = periodCells;

    const resolvedIsStudent =
      typeStr.includes("นักศึกษา") || typeStr.includes("ฝึกสอน")
        ? true
        : typeStr.includes("ประจำการ")
        ? false
        : Boolean(existing?.isStudentTeacher);
    const resolvedOtherSummary =
      existing?.otherSummary ||
      (resolvedIsStudent
        ? "กิจกรรม ลูกเสือ [1] ชุมนุม [1] ฐาน ศก. [1] ต้านทุจริต [1] แนะแนว [1]"
        : "PLC [5] กิจกรรม [1] ชุมนุม [1] ฐาน ศก. [1] แนะแนว [1] โฮมรูม ต.ทุจริต [1]");

    const { totalHours, coursesSummary } = summarizeTeacherGrid(
      grid,
      room,
      resolvedOtherSummary,
      resolvedIsStudent,
      pdfGroup || group,
      id,
      existing?.coursesSummary || []
    );
    const s = grid.map((r) => r.join(",")).join("|");

    byId.set(id, {
      id,
      n: name || existing?.n || `ครูรหัส ${id}`,
      g: group,
      pdfGroup,
      r: room,
      totalHours,
      coursesSummary:
        coursesSummary.length > 0 ? coursesSummary : existing?.coursesSummary || [],
      otherSummary: resolvedOtherSummary,
      s,
      isStudentTeacher: resolvedIsStudent,
      d: grid,
    });
    touchedIds.add(id);
  }

  const finalList = Array.from(byId.values()).sort((a, b) => a.id - b.id);
  return {
    teachers: finalList,
    updatedCount: touchedIds.size,
  };
}

/**
 * สร้างข้อความสรุปการจัดสอนแทนสำหรับคัดลอกส่งแจ้งในกลุ่ม LINE โรงเรียน
 */
export function formatLineNotificationMessage(
  absentTeachers: TeacherRecord[],
  dateStr: string,
  reason: string,
  docRows: SubstituteRow[],
  teacherReasons?: Record<string, string>
): string {
  const dayIdx = getDayIndex(dateStr);
  const dayLabel = dayIdx >= 0 ? `วัน${DAYS[dayIdx]}ที่ ` : "วันที่ ";
  const fullDate = formatThaiDate(dateStr);
  const cleanReason = (reason || "ไปราชการ").trim() || "ไปราชการ";

  let absentSummaryLine = "";
  if (absentTeachers.length > 1) {
    const distinctReasons = Array.from(
      new Set(
        absentTeachers.map((t) =>
          resolveTeacherReason(t.id, cleanReason, teacherReasons)
        )
      )
    );
    if (distinctReasons.length === 1) {
      absentSummaryLine = `${absentTeachers.map((t) => t.n).join(", ")} (${distinctReasons[0]})`;
    } else {
      absentSummaryLine = absentTeachers
        .map(
          (t) => `${t.n} (${resolveTeacherReason(t.id, cleanReason, teacherReasons)})`
        )
        .join(", ");
    }
  } else if (absentTeachers.length === 1) {
    const r = resolveTeacherReason(absentTeachers[0].id, cleanReason, teacherReasons);
    absentSummaryLine = `${absentTeachers[0].n} (${r})`;
  } else {
    absentSummaryLine = `${docRows[0]?.absentTeacherName || "-"} (${docRows[0]?.note || cleanReason})`;
  }

  const lines: string[] = [
    `📋 แจ้งจัดสอนแทน โรงเรียนวรคุณอุปถัมภ์`,
    `📅 ${dayLabel}${fullDate}`,
    `👤 แทน: ${absentSummaryLine}`,
    `──────────────────`,
  ];

  docRows.forEach((row) => {
    const subDisplay = row.subName || formatCleanSubstituteName(row.n);
    const roomClassDisplay = row.classRoomLabel || formatClassLevelLabel(row.cls);
    const subjectDisplay =
      row.subjectName || getSubjectNameFromCourse(row.code, row.g);
    const rowReason =
      row.note ||
      resolveTeacherReason(row.absentTeacherId, cleanReason, teacherReasons);
    const multiTeacherSuffix =
      absentTeachers.length > 1 && row.absentTeacherName
        ? ` [แทน ${row.absentTeacherName} · ${rowReason}]`
        : "";
    lines.push(
      `• คาบ ${row.p} (${row.tm}) | ${roomClassDisplay} | ${row.code} ${subjectDisplay} ➡️ ${subDisplay}${multiTeacherSuffix}`
    );
  });

  lines.push(`──────────────────`);
  lines.push(`ขอขอบคุณคุณครูทุกท่านครับ/ค่ะ 🙏`);

  return lines.join("\n");
}

export interface SubstituteRecordLike {
  recordId: string;
  absentTeacherId: number;
  absentTeacherIds?: (number | string)[];
  absentTeacherName: string;
  selectedDate: string;
  reason: string;
  studentTeacherName: string;
  includeSupervision: boolean;
  assignments: Record<string, string>;
}

export interface TeacherSubstituteStat {
  teacherId: number;
  teacherName: string;
  group: string;
  isStudentTeacher: boolean;
  substitutedPeriods: number;
  absentPeriods: number;
  absentDays: number;
}

/**
 * คำนวณสถิติภาระงานการสอนแทนและสถิติการลาสะสมของครูแต่ละท่านจากประวัติที่บันทึกไว้
 */
export function computeSubstituteStatistics(
  records: SubstituteRecordLike[],
  teachers: TeacherRecord[] = TEACHERS
): {
  byTeacherId: Record<number, TeacherSubstituteStat>;
  sortedList: TeacherSubstituteStat[];
  totalSubstitutedPeriods: number;
} {
  const byTeacherId: Record<number, TeacherSubstituteStat> = {};

  teachers.forEach((t) => {
    if (isTeacherExemptFromNeedingSubstitute(t) || t.g === "บริหาร" || t.id === 100 || t.id === 101) return;
    byTeacherId[t.id] = {
      teacherId: t.id,
      teacherName: t.n,
      group: t.pdfGroup || t.g,
      isStudentTeacher: Boolean(t.isStudentTeacher),
      substitutedPeriods: 0,
      absentPeriods: 0,
      absentDays: 0,
    };
  });

  let totalSubstitutedPeriods = 0;

  records.forEach((rec) => {
    const absentIds =
      Array.isArray(rec.absentTeacherIds) && rec.absentTeacherIds.length > 0
        ? rec.absentTeacherIds
        : [rec.absentTeacherId];

    const uniqueAbsentIds = Array.from(
      new Set(absentIds.map(Number).filter((id) => id > 0))
    );

    uniqueAbsentIds.forEach((aid) => {
      if (byTeacherId[aid]) {
        byTeacherId[aid].absentDays += 1;
      }
    });

    const entries = Object.entries(rec.assignments || {});
    const hasCompositeKeys = entries.some(([k]) => k.includes("_"));

    entries.forEach(([key, assignVal]) => {
      if (hasCompositeKeys && !key.includes("_")) {
        return; // ข้ามคีย์ซ้ำเมื่อมีคีย์แบบ `${teacherId}_${periodIdx}`
      }
      if (assignVal === "skip") {
        return; // คาบที่ครูสอนเอง (ไม่ได้ลาในคาบนี้) ไม่นับเป็นคาบลาและไม่นับเป็นคาบสอนแทน
      }
      if (key.includes("_")) {
        const aid = Number(key.split("_")[0]);
        if (aid && byTeacherId[aid]) {
          byTeacherId[aid].absentPeriods += 1;
        }
      } else if (uniqueAbsentIds[0] && byTeacherId[uniqueAbsentIds[0]]) {
        byTeacherId[uniqueAbsentIds[0]].absentPeriods += 1;
      }

      if (assignVal && assignVal.startsWith("t")) {
        const subId = Number(assignVal.slice(1));
        if (subId && byTeacherId[subId]) {
          byTeacherId[subId].substitutedPeriods += 1;
          totalSubstitutedPeriods += 1;
        }
      }
    });
  });

  const sortedList = Object.values(byTeacherId).sort((a, b) => {
    if (b.substitutedPeriods !== a.substitutedPeriods) {
      return b.substitutedPeriods - a.substitutedPeriods;
    }
    if (b.absentPeriods !== a.absentPeriods) {
      return b.absentPeriods - a.absentPeriods;
    }
    return a.teacherId - b.teacherId;
  });

  return {
    byTeacherId,
    sortedList,
    totalSubstitutedPeriods,
  };
}

/**
 * คำนวณจำนวนคาบสอนแทนสะสมของครูแต่ละท่านจากประวัติที่บันทึกไว้
 * โดยไม่นับใบสอนแทนของวันที่กำลังเปิดแก้ไขอยู่ (excludeDateStr) เพื่อไม่ให้นับซ้ำกับหน้าจอปัจจุบัน
 */
export function computeCumulativeSubCountsExcludingDate(
  records: SubstituteRecordLike[],
  excludeDateStr?: string
): Record<number, number> {
  const filtered = excludeDateStr
    ? records.filter((r) => r.selectedDate !== excludeDateStr)
    : records;
  const { byTeacherId } = computeSubstituteStatistics(filtered);
  const counts: Record<number, number> = {};
  Object.values(byTeacherId).forEach((st) => {
    if (st.substitutedPeriods > 0) {
      counts[st.teacherId] = st.substitutedPeriods;
    }
  });
  return counts;
}

export type LeavePeriodMode = "full" | "morning" | "afternoon";

/**
 * ปรับคาบที่ต้องจัดสอนแทนตามช่วงเวลาการลา:
 * - "full": ลาเต็มวัน (จัดสอนแทนทุกคาบที่มีเรียน)
 * - "morning": ลาครึ่งเช้า คาบ 1-4 (คาบ 5-7 ตั้งเป็น "skip" ครูสอนเอง)
 * - "afternoon": ลาครึ่งบ่าย คาบ 5-7 (คาบ 1-4 ตั้งเป็น "skip" ครูสอนเอง)
 * รองรับการระบุเฉพาะครูบางท่าน (targetTeacherId) หรือครูที่ลาทุกคนในใบเดียวกัน
 */
export function applyPartialDayLeaveFilter(
  teacherIds: (string | number)[],
  dateStr: string,
  currentAssignments: Record<string | number, string>,
  mode: LeavePeriodMode,
  targetTeacherId?: number | string,
  includeSupervision = false
): Record<string, string> {
  const combinedSlots = getCombinedTeacherClasses(teacherIds, dateStr, includeSupervision);
  const modified: Record<string, string> = {};
  const targetNumId =
    targetTeacherId !== undefined && targetTeacherId !== null && String(targetTeacherId) !== ""
      ? Number(targetTeacherId)
      : undefined;

  combinedSlots.forEach((slot) => {
    const existing = getSlotAssignment(currentAssignments, slot.absentTeacherId, slot.p);
    if (targetNumId !== undefined && slot.absentTeacherId !== targetNumId) {
      if (existing) modified[slot.slotKey] = existing;
      return;
    }

    const shouldSkip =
      mode === "morning"
        ? slot.p >= 4
        : mode === "afternoon"
        ? slot.p <= 3
        : false;

    if (shouldSkip) {
      modified[slot.slotKey] = "skip";
    } else if (existing && existing !== "skip") {
      modified[slot.slotKey] = existing;
    }
  });

  return reconcileCombinedSubstitutes(teacherIds, dateStr, modified, includeSupervision);
}

/**
 * ตรวจสอบสถานะช่วงเวลาการลาปัจจุบันของครู (เต็มวัน / ครึ่งเช้า / ครึ่งบ่าย / กำหนดรายคาบ)
 */
export function detectLeavePeriodMode(
  teacherIds: (string | number)[],
  dateStr: string,
  assignments: Record<string | number, string>,
  targetTeacherId?: number | string,
  includeSupervision = false
): LeavePeriodMode | "custom" {
  const combinedSlots = getCombinedTeacherClasses(teacherIds, dateStr, includeSupervision);
  const targetNumId =
    targetTeacherId !== undefined && targetTeacherId !== null && String(targetTeacherId) !== ""
      ? Number(targetTeacherId)
      : undefined;

  const relevantSlots =
    targetNumId !== undefined
      ? combinedSlots.filter((s) => s.absentTeacherId === targetNumId)
      : combinedSlots;

  if (relevantSlots.length === 0) return "full";

  const skippedCount = relevantSlots.filter(
    (s) => getSlotAssignment(assignments, s.absentTeacherId, s.p) === "skip"
  ).length;
  if (skippedCount === 0) return "full";

  const hasMorning = relevantSlots.some((s) => s.p <= 3);
  const hasAfternoon = relevantSlots.some((s) => s.p >= 4);

  const isMorningLeaveExact =
    hasAfternoon &&
    relevantSlots.every((s) => {
      const isSkipped = getSlotAssignment(assignments, s.absentTeacherId, s.p) === "skip";
      return s.p <= 3 ? !isSkipped : isSkipped;
    });
  if (isMorningLeaveExact) return "morning";

  const isAfternoonLeaveExact =
    hasMorning &&
    relevantSlots.every((s) => {
      const isSkipped = getSlotAssignment(assignments, s.absentTeacherId, s.p) === "skip";
      return s.p >= 4 ? !isSkipped : isSkipped;
    });
  if (isAfternoonLeaveExact) return "afternoon";

  return "custom";
}

export interface DoubleBookingConflict {
  periodIndex: number; // 0-based (0..6)
  periodNumber: number; // 1-based (1..7)
  substituteTeacherId: number;
  substituteTeacherName: string;
  slots: CombinedClassSlot[];
}

/**
 * ตรวจสอบว่ามีการเลือกครูผู้สอนแทนคนเดียวกันซ้ำในคาบเรียนเดียวกันหรือไม่ (เมื่อมีครูลาหลายท่าน)
 */
export function findDoubleBookedSubstitutes(
  slots: CombinedClassSlot[],
  assignments: Record<string | number, string>
): DoubleBookingConflict[] {
  const byPeriodAndSub = new Map<string, CombinedClassSlot[]>();

  slots.forEach((slot) => {
    const val = getSlotAssignment(assignments, slot.absentTeacherId, slot.p);
    if (!val || val === "skip" || !val.startsWith("t")) return;
    const subId = Number(val.slice(1));
    if (!subId) return;
    const key = `${slot.p}_${subId}`;
    const list = byPeriodAndSub.get(key) || [];
    list.push(slot);
    byPeriodAndSub.set(key, list);
  });

  const conflicts: DoubleBookingConflict[] = [];
  byPeriodAndSub.forEach((conflictSlots, key) => {
    if (conflictSlots.length <= 1) return;
    const [pStr, subIdStr] = key.split("_");
    const periodIndex = Number(pStr);
    const substituteTeacherId = Number(subIdStr);
    const subTeacher = getTeacherById(substituteTeacherId);
    conflicts.push({
      periodIndex,
      periodNumber: periodIndex + 1,
      substituteTeacherId,
      substituteTeacherName: subTeacher?.n || `รหัส ${substituteTeacherId}`,
      slots: conflictSlots,
    });
  });

  return conflicts.sort((a, b) => a.periodIndex - b.periodIndex);
}

export interface ScheduleCellValidationIssue {
  dayIndex: number;
  dayName: string;
  periodIndex: number;
  periodNumber: number;
  rawValue: string;
  message: string;
  suggestedValue?: string;
}

/**
 * ปรับรูปแบบข้อความในช่องตารางสอน 1 ช่องให้ถูกต้องตามมาตรฐาน (ถ้าสามารถแก้ไขอัตโนมัติได้)
 * เช่น:
 * - "ว211021/1" -> "ว21102 1/1" (ลืมเว้นวรรคระหว่างรหัสวิชากับชั้นเรียน)
 * - "ท31102 ม.4/1@138" -> "ท31102 4/1@138" (ตัดคำว่า ม. ออกให้ตรงรูปแบบมาตรฐาน)
 * - "ค22102  2/1 @ 112" -> "ค22102 2/1@112" (จัดช่องว่างรอบ @ ให้สะอาด)
 */
export function autoFixScheduleCellFormat(rawCell: string): string {
  const trimmed = String(rawCell || "").replace(/[|,]/g, " ").trim();
  if (!trimmed || trimmed === "*" || trimmed.startsWith("#")) {
    return trimmed;
  }

  // จัดการช่องว่างรอบ @ เช่น "ว21102 1/1 @ 121" -> "ว21102 1/1@121"
  const normalizedAt = trimmed.replace(/\s*@\s*/g, "@").replace(/\s+/g, " ");
  const [courseAndClass, roomPart] = normalizedAt.split("@");
  const roomSuffix = roomPart ? `@${roomPart.trim()}` : "";

  // กรณีพิมพ์รหัสวิชาติดกับชั้นเรียน หรือมีคำว่า ม. นำหน้าชั้นเรียน เช่น "ว211021/1", "ว21102ม.1/1", "ว21102 ม.1/1", "ค32202-พต5/1"
  const attachedMatch = courseAndClass
    .trim()
    .match(/^([ก-ฮA-Za-z]{1,4}\d{4,5}(?:-[ก-ฮA-Za-z0-9]+)?)\s*(?:ม\.?)?\s*([1-6]\/[1-9]\d*)$/);
  if (attachedMatch) {
    return `${attachedMatch[1]} ${attachedMatch[2]}${roomSuffix}`;
  }

  // กรณี "เลือกเสรี ม.1/1" หรือ "เลือกเสรี1/1"
  const freeElectiveMatch = courseAndClass
    .trim()
    .match(/^(เลือกเสรี)\s*(?:ม\.?)?\s*([1-6]\/[1-9]\d*)$/);
  if (freeElectiveMatch) {
    return `${freeElectiveMatch[1]} ${freeElectiveMatch[2]}${roomSuffix}`;
  }

  return `${courseAndClass.trim()}${roomSuffix}`;
}

/**
 * ตรวจสอบความถูกต้องของข้อความในตารางสอน 5 วัน x 7 คาบ เพื่อป้องกันการพิมพ์ผิดรูปแบบ
 */
export function validateTeacherScheduleGrid(
  grid: string[][]
): ScheduleCellValidationIssue[] {
  const issues: ScheduleCellValidationIssue[] = [];

  for (let d = 0; d < Math.min(5, grid.length); d++) {
    const row = grid[d] || [];
    for (let p = 0; p < Math.min(7, row.length); p++) {
      const raw = String(row[p] || "").trim();
      if (!raw || raw === "*" || raw.startsWith("#")) continue;

      const autoFixed = autoFixScheduleCellFormat(raw);
      if (autoFixed !== raw) {
        issues.push({
          dayIndex: d,
          dayName: DAYS[d] || `วันที่ ${d + 1}`,
          periodIndex: p,
          periodNumber: p + 1,
          rawValue: raw,
          message: `ควรเว้นวรรครหัสวิชากับชั้นเรียนให้ถูกต้องเป็น "${autoFixed}"`,
          suggestedValue: autoFixed,
        });
        continue;
      }

      const [coursePart] = raw.split("@");
      const tokens = coursePart.trim().split(/\s+/);
      const code = tokens[0] || "";
      const cls = tokens.slice(1).join(" ").trim();

      if (code === "เลือกเสรี") continue;

      if (!cls) {
        issues.push({
          dayIndex: d,
          dayName: DAYS[d] || `วันที่ ${d + 1}`,
          periodIndex: p,
          periodNumber: p + 1,
          rawValue: raw,
          message: `ระบุเฉพาะรหัสวิชา "${code}" แต่ยังไม่ได้ระบุชั้นเรียน (เช่น "${code} 1/1")`,
        });
        continue;
      }

      if (/^\d{3}$/.test(cls)) {
        issues.push({
          dayIndex: d,
          dayName: DAYS[d] || `วันที่ ${d + 1}`,
          periodIndex: p,
          periodNumber: p + 1,
          rawValue: raw,
          message: `"${cls}" ดูเหมือนเลขห้องเรียน 3 หลัก ควรระบุชั้นเรียนด้วย เช่น "${code} 1/1@${cls}"`,
        });
        continue;
      }

      if (!/^[1-6](\/[1-9]\d*)?$/.test(cls)) {
        issues.push({
          dayIndex: d,
          dayName: DAYS[d] || `วันที่ ${d + 1}`,
          periodIndex: p,
          periodNumber: p + 1,
          rawValue: raw,
          message: `ชั้นเรียน "${cls}" ไม่ตรงรูปแบบมาตรฐาน (ควรเป็น 1/1 ถึง 6/2 เช่น "${code} 1/1")`,
        });
      }
    }
  }

  return issues;
}

/**
 * จัดรูปแบบช่องตารางสอน 5x7 ที่สามารถแก้ไขอัตโนมัติได้ทั้งหมดในคลิกเดียว
 */
export function autoFixScheduleGridFormat(grid: string[][]): {
  grid: string[][];
  fixedCount: number;
} {
  let fixedCount = 0;
  const nextGrid = grid.map((row) =>
    row.map((cell) => {
      const raw = String(cell || "").trim();
      const fixed = autoFixScheduleCellFormat(raw);
      if (fixed !== raw) {
        fixedCount++;
      }
      return fixed;
    })
  );
  return { grid: nextGrid, fixedCount };
}

/**
 * ดึงรหัสครูที่ลาทั้งหมดจากใบสอนแทนที่บันทึกไว้ รองรับทั้งใบใหม่ที่มี absentTeacherIds
 * และใบเก่าที่เก็บรหัสไว้ใน recordId (เช่น rec_102-104_20261102), absentTeacherName, หรือคีย์ใน assignments
 */
export function extractRecordTeacherIds(
  savedRecord: Pick<
    SubstituteRecordLike,
    "recordId" | "absentTeacherId" | "absentTeacherIds" | "absentTeacherName" | "assignments"
  >
): string[] {
  const discovered: string[] = [];

  if (Array.isArray(savedRecord.absentTeacherIds) && savedRecord.absentTeacherIds.length > 0) {
    savedRecord.absentTeacherIds.forEach((id) => {
      const s = String(id || "").trim();
      if (/^\d+$/.test(s)) discovered.push(s);
    });
  }

  // ดึงจาก recordId เช่น "rec_102-104_20261102"
  const recIdMatch = String(savedRecord.recordId || "").match(/^rec_([0-9-]+)_\d{6,8}$/);
  if (recIdMatch && recIdMatch[1]) {
    recIdMatch[1].split("-").forEach((part) => {
      const s = part.trim();
      if (/^\d+$/.test(s)) discovered.push(s);
    });
  }

  // ดึงจากคีย์แบบ composite ใน assignments เช่น "102_0", "104_2"
  Object.keys(savedRecord.assignments || {}).forEach((k) => {
    const m = k.match(/^(\d+)_\d+$/);
    if (m && m[1]) {
      discovered.push(m[1]);
    }
  });

  // ดึงจากชื่อครูใน absentTeacherName เช่น "102 นางสาว..., 104 นาย..." หรือเทียบชื่อตรงกับฐานข้อมูลครู
  const rawName = String(savedRecord.absentTeacherName || "");
  const idMatches = rawName.match(/\b\d{3}\b/g);
  if (idMatches) {
    idMatches.forEach((m) => discovered.push(m));
  }
  TEACHERS.forEach((t) => {
    if (t.n && rawName.includes(t.n)) {
      discovered.push(String(t.id));
    }
  });

  if (savedRecord.absentTeacherId && Number(savedRecord.absentTeacherId) > 0) {
    discovered.push(String(savedRecord.absentTeacherId));
  }

  const normalized = discovered
    .map((id) => (id === "302" ? "305" : id))
    .filter((id) => {
      const num = Number(id);
      return Number.isFinite(num) && num > 0 && !isTeacherExemptFromNeedingSubstitute(num);
    });

  return Array.from(new Set(normalized));
}

/**
 * รวมข้อมูลใบสอนแทนที่เคยบันทึกไว้ในวันเดียวกันเข้ากับรายการครูที่กำลังเลือกอยู่บนหน้าจอ
 * โดยรักษาเหตุผลการลารายบุคคลและผู้สอนแทนเดิมของทั้งสองฝั่ง พร้อมป้องกันครูสอนแทนชนกันอัตโนมัติ
 */
export function mergeSubstituteWorkspaceWithRecord(
  currentAbsentIds: string[],
  currentReasons: Record<string, string>,
  currentAssignments: Record<string, string>,
  savedRecord: SubstituteRecordLike & { teacherReasons?: Record<string, string> },
  dateStr: string,
  includeSupervision = false,
  currentDefaultReason = "ไปราชการ"
): {
  absentTeacherIds: string[];
  teacherReasons: Record<string, string>;
  assignments: Record<string, string>;
  addedTeacherIds: string[];
} {
  const cleanCurrentIds = Array.from(
    new Set(
      currentAbsentIds
        .map((id) => (String(id).trim() === "302" ? "305" : String(id).trim()))
        .filter((id) => id && !isTeacherExemptFromNeedingSubstitute(id))
    )
  );
  const savedIds = extractRecordTeacherIds(savedRecord);

  // ให้ครูที่เลือกอยู่บนหน้าจอปัจจุบันขึ้นก่อน แล้วตามด้วยครูจากใบที่นำมารวม
  const mergedIds = Array.from(new Set([...cleanCurrentIds, ...savedIds]));
  const addedTeacherIds = savedIds.filter((id) => !cleanCurrentIds.includes(id));

  // แยกเหตุผลการลารายบุคคลจากข้อความรวม เช่น "นางสาวกนกพร (ลากิจ), นายกิตติพงศ์ (ไปราชการ)"
  const parsedReasonsFromSummary: Record<string, string> = {};
  const rawSummaryReason = String(savedRecord.reason || "ไปราชการ").trim();
  savedIds.forEach((id) => {
    const t = getTeacherById(id);
    if (!t) return;
    const escapedName = t.n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = rawSummaryReason.match(new RegExp(`${escapedName}\\s*\\(([^()]+)\\)`));
    if (m && m[1]) {
      parsedReasonsFromSummary[id] = m[1].trim();
    }
  });

  const fallbackSingleReason =
    savedIds.length === 1 || !rawSummaryReason.includes("(")
      ? rawSummaryReason || "ไปราชการ"
      : "ไปราชการ";

  const mergedReasons: Record<string, string> = {};
  savedIds.forEach((id) => {
    mergedReasons[id] =
      savedRecord.teacherReasons?.[id]?.trim() ||
      parsedReasonsFromSummary[id] ||
      fallbackSingleReason;
  });
  cleanCurrentIds.forEach((id) => {
    const curR = currentReasons[id]?.trim();
    if (curR) {
      mergedReasons[id] = curR;
    } else if (!mergedReasons[id]) {
      mergedReasons[id] = (currentDefaultReason || "ไปราชการ").trim() || "ไปราชการ";
    }
  });

  // แปลงคีย์เดี่ยว ("0".."6") ให้เป็นคีย์คู่ ("${teacherId}_${p}") ทั้งของใบที่บันทึกไว้และของหน้าจอปัจจุบัน
  // เพื่อไม่ให้ผู้สอนแทนเดิมหลุดเมื่อรวมครูจาก 1 ท่านเป็นหลายท่าน
  const normalizedSavedAssignments: Record<string, string> = {};
  Object.entries(savedRecord.assignments || {}).forEach(([k, v]) => {
    if (!v) return;
    normalizedSavedAssignments[k] = v;
    if (/^\d+$/.test(k) && savedIds.length === 1) {
      normalizedSavedAssignments[`${savedIds[0]}_${k}`] = v;
    }
  });

  const normalizedCurrentAssignments: Record<string, string> = {};
  Object.entries(currentAssignments || {}).forEach(([k, v]) => {
    if (!v) return;
    normalizedCurrentAssignments[k] = v;
    if (/^\d+$/.test(k) && cleanCurrentIds.length === 1) {
      normalizedCurrentAssignments[`${cleanCurrentIds[0]}_${k}`] = v;
    }
  });

  const combinedRawAssignments: Record<string, string> = {
    ...normalizedSavedAssignments,
    ...normalizedCurrentAssignments,
  };

  const reconciled = reconcileCombinedSubstitutes(
    mergedIds,
    dateStr,
    combinedRawAssignments,
    includeSupervision
  );

  return {
    absentTeacherIds: mergedIds,
    teacherReasons: mergedReasons,
    assignments: reconciled,
    addedTeacherIds,
  };
}

/**
 * ส่งออกตารางสรุปสถิติการสอนแทนและการลาเป็นไฟล์ CSV สำหรับเปิดใน Excel
 */
export function exportSubstituteStatsToCsv(
  stats: TeacherSubstituteStat[],
  academicYear: string,
  semester: string
): string {
  const escapeCsv = (val: string | number) => {
    const clean = String(val ?? "").replace(/"/g, '""');
    return /[",\n\r]/.test(clean) ? `"${clean}"` : clean;
  };

  const semLabel = semester === "ฤดูร้อน" ? "ภาคฤดูร้อน" : `ภาคเรียนที่ ${semester}`;
  const header = [
    "รหัสครู",
    "ชื่อ-สกุล",
    "กลุ่มสาระ/งาน",
    "ประเภท",
    `จำนวนคาบที่ช่วยสอนแทนสะสม (${semLabel}/${academicYear})`,
    "จำนวนครั้งที่ลา/ไปราชการ (ครั้ง)",
    "จำนวนคาบที่ลา/ไปราชการ (คาบ)",
  ].join(",");

  const rows = stats.map((st) =>
    [
      escapeCsv(st.teacherId),
      escapeCsv(st.teacherName),
      escapeCsv(st.group),
      escapeCsv(st.isStudentTeacher ? "นักศึกษาฝึกสอน" : "ครูประจำการ"),
      escapeCsv(st.substitutedPeriods),
      escapeCsv(st.absentDays),
      escapeCsv(st.absentPeriods),
    ].join(",")
  );

  return `\uFEFF${header}\n${rows.join("\n")}`;
}

/**
 * ตรวจสอบว่าข้อมูลหน้าจัดสอนแทนที่ค้างไว้เป็นของวันปัจจุบันหรือไม่
 * หากเป็นวันใหม่ (วันที่ไม่ตรงกับวันนี้) ระบบจะแสดงหน้าว่างเพื่อให้เริ่มจัดสอนแทนของวันใหม่ได้ทันที
 */
export function isWorkspaceForCurrentDay(
  savedDate: string | undefined | null,
  todayDate: string
): boolean {
  const cleanSaved = String(savedDate || "").trim();
  const cleanToday = String(todayDate || "").trim();
  if (!cleanSaved || !cleanToday) return false;
  return cleanSaved === cleanToday;
}

/**
 * ค้นหาครูและนักศึกษาฝึกสอนสำหรับช่องพิมพ์ค้นหาเพื่อจัดสอนแทน
 * รองรับการพิมพ์รหัสครู, ชื่อ, นามสกุล, กลุ่มสาระ, ห้องเรียน หรือคำว่า "นศ." / "นักศึกษา"
 */
export function filterTeachersByQuery(
  teachers: TeacherRecord[],
  query: string,
  excludeIds: (string | number)[] = []
): TeacherRecord[] {
  const excludedSet = new Set(excludeIds.map((id) => Number(id)).filter(Boolean));
  const cleanQuery = String(query || "").trim().toLowerCase();
  const tokens = cleanQuery.split(/\s+/).filter(Boolean);

  const eligible = teachers.filter(
    (t) => !isTeacherExemptFromNeedingSubstitute(t) && !excludedSet.has(t.id)
  );

  if (tokens.length === 0) {
    return eligible;
  }

  const scored: { teacher: TeacherRecord; score: number }[] = [];

  for (const t of eligible) {
    const idStr = String(t.id).toLowerCase();
    const nameStr = (t.n || "").toLowerCase();
    const strippedName = nameStr
      .replace(/^(ครู|นาย|นางสาว|นาง|ว่าที่\s*ร\.ต\.|ที่\s*ร\.ต\.)\s*/u, "")
      .trim();
    const groupStr = `${t.g || ""} ${t.pdfGroup || ""}`.toLowerCase();
    const aliasStr = groupStr.includes("วิทยาศาสตร์") ? "วิทย์" : "";
    const roleStr = t.isStudentTeacher ? "นศ.ฝึกสอน นักศึกษาฝึกสอน ฝึกสอน" : "ครูประจำการ";
    const haystack = `${idStr} ${nameStr} ${strippedName} ${groupStr} ${aliasStr} ${(t.r || "").toLowerCase()} ${roleStr}`;

    const allMatch = tokens.every((tok) => haystack.includes(tok));
    if (!allMatch) continue;

    let score = 50;
    if (idStr === cleanQuery) {
      score = 0;
    } else if (idStr.startsWith(cleanQuery)) {
      score = 5;
    } else if (strippedName.startsWith(cleanQuery) || nameStr.startsWith(cleanQuery)) {
      score = 10;
    } else if (nameStr.includes(cleanQuery)) {
      score = 20;
    } else if (groupStr.includes(cleanQuery)) {
      score = 30;
    }

    scored.push({ teacher: t, score });
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.teacher.id - b.teacher.id;
  });

  return scored.map((item) => item.teacher);
}

export type RecordDateSortOrder = "desc" | "asc";

export interface SortableSubstituteRecord {
  selectedDate: string;
  updatedAtIso?: string;
  recordId?: string;
}

function parseIsoDateKey(dateStr: string | undefined | null): number {
  const match = String(dateStr || "")
    .trim()
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return -1;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || m < 1 || m > 12 || d < 1 || d > 31) return -1;
  return y * 10000 + m * 100 + d;
}

/**
 * เรียงลำดับรายการใบสอนแทนที่บันทึกไว้ตามวันที่สอนแทน (selectedDate) อย่างแม่นยำ
 * - order = "desc": วันที่ล่าสุดขึ้นก่อน (ค่าเริ่มต้น)
 * - order = "asc": วันที่เก่าสุดขึ้นก่อน
 * - หากวันเดียวกัน เรียงตามเวลาบันทึกล่าสุด (updatedAtIso) แล้วตาม recordId
 * - รายการที่ไม่มีวันที่หรือวันที่ไม่ถูกต้องจะถูกจัดไว้ท้ายรายการเสมอ
 */
export function sortSubstituteRecordsByDate<T extends SortableSubstituteRecord>(
  records: readonly T[],
  order: RecordDateSortOrder = "desc"
): T[] {
  const direction = order === "asc" ? 1 : -1;
  return [...records].sort((a, b) => {
    const keyA = parseIsoDateKey(a.selectedDate);
    const keyB = parseIsoDateKey(b.selectedDate);

    if (keyA < 0 && keyB < 0) {
      return String(a.recordId || "").localeCompare(String(b.recordId || ""));
    }
    if (keyA < 0) return 1;
    if (keyB < 0) return -1;

    if (keyA !== keyB) {
      return (keyA - keyB) * direction;
    }

    const updatedA = String(a.updatedAtIso || "");
    const updatedB = String(b.updatedAtIso || "");
    if (updatedA !== updatedB) {
      return updatedB.localeCompare(updatedA);
    }

    return String(a.recordId || "").localeCompare(String(b.recordId || ""));
  });
}

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

const THAI_WEEKDAYS_FULL = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
];

const THAI_WEEKDAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

export interface ThaiDateDisplayParts {
  dayNum: string;
  shortMonth: string;
  shortBuddhistYear: string;
  fullBuddhistYear: string;
  fullMonthYear: string;
  monthKey: string;
  weekdayShort: string;
  weekdayFull: string;
}

/**
 * แยกองค์ประกอบวันที่ภาษาไทยจาก YYYY-MM-DD เพื่อจัดวางแบบ Date-first ที่อ่านง่าย
 */
export function getThaiDateDisplayParts(
  dateStr: string | undefined | null
): ThaiDateDisplayParts | null {
  const match = String(dateStr || "")
    .trim()
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return null;

  const buddhistYear = y + 543;
  const weekdayIdx = dt.getDay();
  return {
    dayNum: String(d),
    shortMonth: THAI_MONTHS_SHORT[m - 1] || "",
    shortBuddhistYear: String(buddhistYear).slice(-2),
    fullBuddhistYear: String(buddhistYear),
    fullMonthYear: `${THAI_MONTHS_FULL[m - 1] || ""} ${buddhistYear}`,
    monthKey: `${y}-${String(m).padStart(2, "0")}`,
    weekdayShort: THAI_WEEKDAYS_SHORT[weekdayIdx] || "",
    weekdayFull: `วัน${THAI_WEEKDAYS_FULL[weekdayIdx] || ""}`,
  };
}

export interface MonthRecordGroup<T> {
  monthKey: string;
  monthLabel: string;
  records: T[];
}

/**
 * จัดกลุ่มรายการใบสอนแทนตามเดือน (พร้อมเรียงลำดับตามวันที่อย่างถูกต้องภายในแต่ละเดือนและระหว่างเดือน)
 */
export function groupSubstituteRecordsByMonth<T extends SortableSubstituteRecord>(
  records: readonly T[],
  order: RecordDateSortOrder = "desc"
): MonthRecordGroup<T>[] {
  const sorted = sortSubstituteRecordsByDate(records, order);
  const groups: MonthRecordGroup<T>[] = [];
  const groupMap = new Map<string, MonthRecordGroup<T>>();

  for (const rec of sorted) {
    const parts = getThaiDateDisplayParts(rec.selectedDate);
    const monthKey = parts ? parts.monthKey : "unknown";
    const monthLabel = parts ? parts.fullMonthYear : "ไม่ระบุวันที่";

    let group = groupMap.get(monthKey);
    if (!group) {
      group = { monthKey, monthLabel, records: [] };
      groupMap.set(monthKey, group);
      groups.push(group);
    }
    group.records.push(rec);
  }

  return groups;
}


