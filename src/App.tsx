import React, { useEffect, useRef, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { ActiveTab, Header } from "./components/Header";
import { SubstitutePlanner } from "./components/SubstitutePlanner";
import { MasterTimetableView } from "./components/MasterTimetableView";
import { FreeTeacherFinder } from "./components/FreeTeacherFinder";
import { DatabaseManagerView } from "./components/DatabaseManagerView";
import { TeacherEditorModal } from "./components/TeacherEditorModal";
import { INITIAL_TEACHERS, TeacherRecord } from "./data/teachers";
import {
  LeavePeriodMode,
  adjustDateToAcademicYear,
  applyPartialDayLeaveFilter,
  autoAssignCombinedSubstitutes,
  buildCombinedTeacherHeader,
  computeCumulativeSubCountsExcludingDate,
  extractRecordTeacherIds,
  extractSubjectNamesFromCoursesSummary,
  formatCombinedReasonsSummary,
  getInitialWeekdayDate,
  getSubjectNameFromCourse,
  isTeacherExemptFromNeedingSubstitute,
  isWorkspaceForCurrentDay,
  mergeSubstituteWorkspaceWithRecord,
  reconcileCombinedSubstitutes,
  renameCourseCodesInTeachers,
  setRuntimeCumulativeSubCounts,
  syncCoursesSummaryWithSubjectMappings,
} from "./utils/scheduler";
import { OperationType, db, handleFirestoreError } from "./firebase";
import {
  ACADEMIC_SETTINGS_DOC_ID,
  AcademicSettings,
  LIVE_WORKSPACE_DOC_ID,
  LivePlannerWorkspaceState,
  SHARED_OWNER_ID,
  SUBJECT_MAPPINGS_DOC_ID,
  SavedSubstituteRecord,
  clearAllSubstituteRecordsFromDatabase,
  decodeAssignments,
  ensureLatestTimetablesMigratedInCloud,
  loadLocalAcademicSettings,
  loadLocalPlannerState,
  loadLocalSubjectMappings,
  loadLocalSubstituteRecords,
  loadLocalTeachers,
  removeSubstituteRecordFromDatabase,
  removeTeacherFromDatabase,
  saveAcademicSettingsToCloud,
  saveLiveWorkspaceToCloud,
  saveLocalAcademicSettings,
  saveLocalPlannerState,
  saveLocalSubjectMappings,
  saveLocalSubstituteRecords,
  saveLocalTeachers,
  saveSubjectMappingsToCloud,
  syncAllTeachersToCloud,
  upsertSubstituteRecordInDatabase,
  upsertTeacherInDatabase,
} from "./utils/databaseStore";

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("planner");
  const [databaseFocusTarget, setDatabaseFocusTarget] = useState<{
    subTab: "teachers" | "subjects" | "records";
    scrollToRecordsList?: boolean;
    nonce: number;
  } | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  // รายชื่อครูทั้งหมด, ประวัติใบสอนแทน, รหัสวิชา และปีการศึกษาจากฐานข้อมูลกลาง
  const [teachers, setTeachers] = useState<TeacherRecord[]>(() => loadLocalTeachers());
  const [savedRecords, setSavedRecords] = useState<SavedSubstituteRecord[]>(() =>
    loadLocalSubstituteRecords()
  );
  const [subjectMappings, setSubjectMappings] = useState<Record<string, string>>(() =>
    loadLocalSubjectMappings()
  );
  const [academicSettings, setAcademicSettings] = useState<AcademicSettings>(() =>
    loadLocalAcademicSettings()
  );

  // สถานะ Modal แก้ไข/เพิ่มครู
  const [editorModalOpen, setEditorModalOpen] = useState<boolean>(false);
  const [editingTeacher, setEditingTeacher] = useState<TeacherRecord | null>(null);
  const [editingFocusCell, setEditingFocusCell] = useState<{
    day: number;
    period: number;
  } | null>(null);
  const [saveToastMessage, setSaveToastMessage] = useState<string>("");

  const clientWriteIdRef = useRef<string>(
    `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  );
  const hasUserModifiedPlannerRef = useRef<boolean>(false);

  // หากเป็นวันใหม่ ให้แสดงหน้าว่าง (ไม่ค้างรายชื่อครูที่เคยจัดไว้ของวันก่อนหน้า)
  // จะกู้คืนรายชื่อที่กำลังจัดค้างไว้เฉพาะกรณีที่เป็นวันเดียวกันกับวันนี้เท่านั้น
  const initialDate = getInitialWeekdayDate();
  const initialSavedPlanner = loadLocalPlannerState();
  const isSavedDraftForToday = Boolean(
    initialSavedPlanner &&
      isWorkspaceForCurrentDay(initialSavedPlanner.selectedDate, initialDate)
  );
  const validTeacherIdSet = new Set(teachers.map((t) => String(t.id)));
  const initialTeacherIds =
    isSavedDraftForToday && initialSavedPlanner
      ? initialSavedPlanner.absentTeacherIds.filter(
          (id) =>
            !isTeacherExemptFromNeedingSubstitute(id) &&
            validTeacherIdSet.has(String(id))
        )
      : [];
  const initialSelectedDate =
    isSavedDraftForToday && initialSavedPlanner?.selectedDate
      ? initialSavedPlanner.selectedDate
      : initialDate;
  const initialReason =
    isSavedDraftForToday && initialSavedPlanner?.reason
      ? initialSavedPlanner.reason
      : "ไปราชการ";
  const initialTeacherReasons: Record<string, string> =
    isSavedDraftForToday &&
    initialSavedPlanner?.teacherReasons &&
    Object.keys(initialSavedPlanner.teacherReasons).length > 0
      ? initialSavedPlanner.teacherReasons
      : Object.fromEntries(initialTeacherIds.map((id) => [String(id), initialReason]));
  const initialStudentTeacherName =
    isSavedDraftForToday && initialSavedPlanner?.studentTeacherName
      ? initialSavedPlanner.studentTeacherName
      : "";
  const initialIncludeSupervision = isSavedDraftForToday
    ? Boolean(initialSavedPlanner?.includeSupervision)
    : false;

  const [absentTeacherIds, setAbsentTeacherIds] = useState<string[]>(initialTeacherIds);
  const [selectedDate, setSelectedDate] = useState<string>(initialSelectedDate);
  const [reason, setReason] = useState<string>(initialReason);
  const [teacherReasons, setTeacherReasons] = useState<Record<string, string>>(
    initialTeacherReasons
  );
  const [studentTeacherName, setStudentTeacherName] = useState<string>(
    initialStudentTeacherName
  );
  const [includeSupervision, setIncludeSupervision] = useState<boolean>(
    initialIncludeSupervision
  );
  const [assignments, setAssignments] = useState<Record<string, string>>(() => {
    if (initialTeacherIds.length === 0) {
      return {};
    }
    if (
      isSavedDraftForToday &&
      initialSavedPlanner &&
      initialSavedPlanner.assignments &&
      Object.keys(initialSavedPlanner.assignments).length > 0
    ) {
      return reconcileCombinedSubstitutes(
        initialTeacherIds,
        initialSelectedDate,
        initialSavedPlanner.assignments,
        initialIncludeSupervision
      );
    }
    return autoAssignCombinedSubstitutes(
      initialTeacherIds,
      initialSelectedDate,
      initialIncludeSupervision
    );
  });

  const plannerStateRef = useRef({
    absentTeacherIds,
    selectedDate,
    includeSupervision,
  });
  plannerStateRef.current = {
    absentTeacherIds,
    selectedDate,
    includeSupervision,
  };

  const [focusTimetableTeacherIds, setFocusTimetableTeacherIds] = useState<number[]>(
    []
  );

  // อัปเดตสถิติจำนวนคาบสอนแทนสะสมของครูแต่ละท่าน (ไม่นับวันที่กำลังเปิดแก้ไขอยู่) เพื่อให้ระบบจัดอัตโนมัติเกลี่ยภาระงานอย่างเป็นธรรม
  setRuntimeCumulativeSubCounts(
    computeCumulativeSubCountsExcludingDate(savedRecords, selectedDate)
  );

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  // ซิงก์ข้อมูลกับ Cloud Firestore ฐานข้อมูลกลางแบบเรียลไทม์ทันทีโดยไม่ต้องล็อกอิน
  useEffect(() => {
    const teachersQuery = query(
      collection(db, "teachers"),
      where("ownerId", "==", SHARED_OWNER_ID)
    );

    let cancelled = false;
    let seededOnce = false;
    let lastTeachersSig = "";
    let lastRecordsSig = "";
    let lastWorkspaceSig = "";
    let lastMappingsSig = "";
    let lastAcademicSig = "";
    let unsubTeachers: (() => void) | null = null;

    const subscribeTeachers = () => {
      if (cancelled) return;
      unsubTeachers = onSnapshot(
        teachersQuery,
        (snapshot) => {
          // ป้องกันการเขียนทับข้อมูลบน Cloud เมื่อแคชในเครื่องยังว่างเปล่าขณะกำลังเชื่อมต่อเซิร์ฟเวอร์
          if (snapshot.empty && !snapshot.metadata.fromCache && !seededOnce) {
            seededOnce = true;
            syncAllTeachersToCloud(loadLocalTeachers()).catch((err) => {
              console.error("Failed to seed initial teachers to Firestore:", err);
            });
            return;
          }
          if (!snapshot.empty) {
            const cloudTeachers: TeacherRecord[] = [];
            snapshot.forEach((docSnap) => {
              const d = docSnap.data();
              const teacherId = Number(d.id);
              if (isTeacherExemptFromNeedingSubstitute(teacherId)) return;
              cloudTeachers.push({
                id: teacherId,
                n: String(d.n || ""),
                g: String(d.g || ""),
                pdfGroup: String(d.pdfGroup || d.g || ""),
                r: String(d.r || "-"),
                totalHours: Number(d.totalHours || 0),
                coursesSummary: Array.isArray(d.coursesSummary)
                  ? d.coursesSummary.map(String)
                  : [],
                otherSummary: String(d.otherSummary || ""),
                s: String(d.s || ""),
                isStudentTeacher: Boolean(d.isStudentTeacher),
              });
            });

            cloudTeachers.sort((a, b) => a.id - b.id);
            const nextSig = JSON.stringify(cloudTeachers);
            if (nextSig !== lastTeachersSig) {
              lastTeachersSig = nextSig;
              const updated = saveLocalTeachers(cloudTeachers);
              setTeachers(updated);
              // ซิงก์ตารางจัดสอนแทนให้ตรงกับตารางสอนล่าสุดทันทีเมื่อมีการอัปเดตตารางสอน
              const cur = plannerStateRef.current;
              if (cur.absentTeacherIds.length > 0) {
                setAssignments((prev) =>
                  reconcileCombinedSubstitutes(
                    cur.absentTeacherIds,
                    cur.selectedDate,
                    prev,
                    cur.includeSupervision
                  )
                );
              }
            }
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, "teachers");
        }
      );
    };

    // อัปเดตตารางสอนชุดใหม่ (29 ท่าน นำ 302 และ 401 ออก) ขึ้น Firestore เพียงครั้งเดียวก่อน subscribe
    ensureLatestTimetablesMigratedInCloud()
      .catch((err) => {
        console.error("Timetable migration check failed:", err);
      })
      .finally(() => {
        subscribeTeachers();
      });

    const recordsQuery = query(
      collection(db, "substitute_records"),
      where("ownerId", "==", SHARED_OWNER_ID)
    );

    const unsubRecords = onSnapshot(
      recordsQuery,
      (snapshot) => {
        const cloudRecords: SavedSubstituteRecord[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          const decoded = decodeAssignments(String(d.assignmentsJson || ""));

          if (docSnap.id === LIVE_WORKSPACE_DOC_ID) {
            const wsSig = JSON.stringify({
              absentTeacherId: d.absentTeacherId,
              selectedDate: d.selectedDate,
              reason: d.reason,
              studentTeacherName: d.studentTeacherName,
              includeSupervision: d.includeSupervision,
              assignmentsJson: d.assignmentsJson,
            });
            if (wsSig !== lastWorkspaceSig) {
              lastWorkspaceSig = wsSig;
              const isFromThisTab = decoded.clientWriteId === clientWriteIdRef.current;
              const cloudDate = String(d.selectedDate || "");
              const isCloudForToday = isWorkspaceForCurrentDay(cloudDate, initialDate);
              const localDraft = loadLocalPlannerState();
              const hasLocalTodayDraft = Boolean(
                localDraft && isWorkspaceForCurrentDay(localDraft.selectedDate, initialDate)
              );

              // หากเป็นวันใหม่ (cloudDate ไม่ใช่วันนี้) ให้คงหน้าว่างไว้ ไม่ต้องโหลดข้อมูลวันเก่ามาแสดง
              if (
                isCloudForToday &&
                !isFromThisTab &&
                (!hasUserModifiedPlannerRef.current || !hasLocalTodayDraft)
              ) {
                let nextIds: string[];
                if (decoded.absentTeacherIds !== undefined) {
                  nextIds = decoded.absentTeacherIds.filter(
                    (id) => !isTeacherExemptFromNeedingSubstitute(id)
                  );
                } else if (
                  d.absentTeacherName &&
                  String(d.absentTeacherName) !== "-" &&
                  !isTeacherExemptFromNeedingSubstitute(d.absentTeacherId)
                ) {
                  nextIds = [String(d.absentTeacherId)];
                } else {
                  nextIds = [];
                }

                const nextDate = cloudDate || initialDate;
                const nextReason = String(d.reason || "ไปราชการ");
                const nextReasons =
                  decoded.teacherReasons && Object.keys(decoded.teacherReasons).length > 0
                    ? decoded.teacherReasons
                    : Object.fromEntries(nextIds.map((id) => [String(id), nextReason]));
                const nextStudentName = String(d.studentTeacherName || "");
                const nextIncSup = Boolean(d.includeSupervision);
                const nextAssign =
                  nextIds.length > 0
                    ? reconcileCombinedSubstitutes(
                        nextIds,
                        nextDate,
                        decoded.assignments || {},
                        nextIncSup
                      )
                    : {};

                setAbsentTeacherIds(nextIds);
                setSelectedDate(nextDate);
                setReason(nextReason);
                setTeacherReasons(nextReasons);
                setStudentTeacherName(nextStudentName);
                setIncludeSupervision(nextIncSup);
                setAssignments(nextAssign);
                saveLocalPlannerState({
                  absentTeacherIds: nextIds,
                  selectedDate: nextDate,
                  reason: nextReason,
                  teacherReasons: nextReasons,
                  studentTeacherName: nextStudentName,
                  includeSupervision: nextIncSup,
                  assignments: nextAssign,
                });
              }
            }
            return;
          }

          cloudRecords.push({
            recordId: String(d.recordId || docSnap.id),
            absentTeacherId: Number(d.absentTeacherId),
            absentTeacherIds: decoded.absentTeacherIds,
            absentTeacherName: String(d.absentTeacherName || ""),
            absentTeacherGroup: String(d.absentTeacherGroup || ""),
            selectedDate: String(d.selectedDate || ""),
            reason: String(d.reason || "ไปราชการ"),
            teacherReasons: decoded.teacherReasons,
            studentTeacherName: String(d.studentTeacherName || ""),
            includeSupervision: Boolean(d.includeSupervision),
            assignments: decoded.assignments,
            updatedAtIso: String(d.updatedAtIso || ""),
          });
        });

        const nextSig = JSON.stringify(cloudRecords);
        if (nextSig !== lastRecordsSig) {
          lastRecordsSig = nextSig;
          saveLocalSubstituteRecords(cloudRecords);
          setSavedRecords(cloudRecords);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "substitute_records");
      }
    );

    const mappingsQuery = query(
      collection(db, "subject_mappings"),
      where("ownerId", "==", SHARED_OWNER_ID)
    );

    const unsubMappings = onSnapshot(
      mappingsQuery,
      (snapshot) => {
        if (!snapshot.empty) {
          snapshot.forEach((docSnap) => {
            if (docSnap.id === SUBJECT_MAPPINGS_DOC_ID) {
              const d = docSnap.data();
              const rawJson = String(d.mappingsJson || "{}");
              if (rawJson !== lastMappingsSig) {
                try {
                  const parsed = JSON.parse(rawJson);
                  if (parsed && typeof parsed === "object") {
                    lastMappingsSig = rawJson;
                    saveLocalSubjectMappings(parsed);
                    setSubjectMappings(parsed);
                  }
                } catch {
                  // Ignore parse errors
                }
              }
            } else if (docSnap.id === ACADEMIC_SETTINGS_DOC_ID) {
              const d = docSnap.data();
              const rawJson = String(d.mappingsJson || "{}");
              if (rawJson !== lastAcademicSig) {
                try {
                  const parsed = JSON.parse(rawJson);
                  if (parsed && typeof parsed === "object") {
                    lastAcademicSig = rawJson;
                    const cleanSettings = saveLocalAcademicSettings(parsed);
                    setAcademicSettings(cleanSettings);
                  }
                } catch {
                  // Ignore parse errors
                }
              }
            }
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "subject_mappings");
      }
    );

    return () => {
      cancelled = true;
      if (unsubTeachers) unsubTeachers();
      unsubRecords();
      unsubMappings();
    };
  }, []);

  // บันทึกสถานะตารางจัดสอนแทนปัจจุบันลงทั้งเครื่อง (localStorage) และฐานข้อมูลกลาง (Cloud Firestore)
  const saveLocalDraft = (nextState: LivePlannerWorkspaceState) => {
    hasUserModifiedPlannerRef.current = true;
    const stateWithClient: LivePlannerWorkspaceState = {
      ...nextState,
      clientWriteId: clientWriteIdRef.current,
    };
    saveLocalPlannerState(stateWithClient);
    const header = buildCombinedTeacherHeader(nextState.absentTeacherIds);
    void saveLiveWorkspaceToCloud(stateWithClient, header);
  };

  // บันทึกหรืออัปเดตใบสอนแทนรวมลงฐานข้อมูลประวัติอัตโนมัติ พร้อมยุบรวมใบย่อยของวันเดียวกันที่เป็น subset เข้าเป็นใบเดียว
  const persistCombinedRecordToDatabase = async (
    targetAbsentIds: string[],
    targetDate: string,
    targetDefaultReason: string,
    targetTeacherReasons: Record<string, string>,
    targetStudentName: string,
    targetIncludeSupervision: boolean,
    targetAssignments: Record<string, string>,
    explicitRecordIdToReplace?: string
  ) => {
    const cleanIds = targetAbsentIds.filter((id) => !isTeacherExemptFromNeedingSubstitute(id));
    if (cleanIds.length === 0) return;
    const combinedHeader = buildCombinedTeacherHeader(cleanIds);
    if (!combinedHeader) return;
    const idsPart = cleanIds.join("-");
    const recordId = `rec_${idsPart}_${targetDate.replace(/[^0-9]/g, "")}`;
    const selectedTeachersForSummary = cleanIds
      .map((id) => teachers.find((t) => String(t.id) === String(id)))
      .filter((t): t is TeacherRecord => Boolean(t));
    const combinedReasonSummary = formatCombinedReasonsSummary(
      selectedTeachersForSummary,
      targetDefaultReason,
      targetTeacherReasons
    );

    const obsoleteSameDateRecords = savedRecords.filter((r) => {
      if (r.recordId === recordId) return false;
      if (explicitRecordIdToReplace && r.recordId === explicitRecordIdToReplace) return true;
      if (r.selectedDate !== targetDate) return false;
      const rIds = extractRecordTeacherIds(r);
      return rIds.length > 0 && rIds.every((id) => cleanIds.includes(id));
    });

    let baseRecords = savedRecords;
    for (const oldRec of obsoleteSameDateRecords) {
      baseRecords = await removeSubstituteRecordFromDatabase(oldRec.recordId, baseRecords);
    }

    const updatedRecords = await upsertSubstituteRecordInDatabase(
      {
        recordId,
        absentTeacherId: combinedHeader.id,
        absentTeacherIds: [...cleanIds],
        absentTeacherName: combinedHeader.n,
        absentTeacherGroup: combinedHeader.pdfGroup,
        selectedDate: targetDate,
        reason: combinedReasonSummary,
        teacherReasons: { ...targetTeacherReasons },
        studentTeacherName: targetStudentName,
        includeSupervision: targetIncludeSupervision,
        assignments: targetAssignments,
      },
      baseRecords
    );
    setSavedRecords(updatedRecords);
  };

  // เปลี่ยนครูหลักจาก #ta (เมื่อเลือกครูใหม่ ให้ตั้งสถานะเริ่มต้นเป็น "ไปราชการ" เสมอ)
  const handlePrimaryTeacherChange = (newId: string) => {
    if (!newId) {
      setAbsentTeacherIds([]);
      setReason("ไปราชการ");
      setTeacherReasons({});
      setAssignments({});
      saveLocalDraft({
        absentTeacherIds: [],
        selectedDate,
        reason: "ไปราชการ",
        teacherReasons: {},
        studentTeacherName,
        includeSupervision,
        assignments: {},
      });
      return;
    }
    if (isTeacherExemptFromNeedingSubstitute(newId)) return;
    const rest = absentTeacherIds.slice(1).filter((id) => id !== newId);
    const nextIds = [newId, ...rest];
    const nextDefaultReason = nextIds.length === 1 ? "ไปราชการ" : reason || "ไปราชการ";
    const nextReasons: Record<string, string> = {
      ...teacherReasons,
      [newId]: "ไปราชการ",
    };
    const nextAssignments = autoAssignCombinedSubstitutes(
      nextIds,
      selectedDate,
      includeSupervision
    );
    setAbsentTeacherIds(nextIds);
    if (nextIds.length === 1) {
      setReason("ไปราชการ");
    }
    setTeacherReasons(nextReasons);
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds: nextIds,
      selectedDate,
      reason: nextDefaultReason,
      teacherReasons: nextReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // เพิ่มครูที่ลาเพิ่มเติมลงในตารางเดียวกัน (ตั้งสถานะครูที่เพิ่มใหม่เป็น "ไปราชการ" เสมอ และบันทึกอัตโนมัติทันที)
  const handleAddAbsentTeacher = (preferredTeacherId?: string) => {
    const usedIds = new Set(absentTeacherIds);
    let targetId = preferredTeacherId || "";
    if (isTeacherExemptFromNeedingSubstitute(targetId)) return;
    if (!targetId || usedIds.has(targetId)) {
      const nextAvailable = teachers.find(
        (t) => !usedIds.has(String(t.id)) && !isTeacherExemptFromNeedingSubstitute(t)
      );
      targetId = nextAvailable ? String(nextAvailable.id) : "";
    }
    if (!targetId || isTeacherExemptFromNeedingSubstitute(targetId)) return;

    const nextIds = [...absentTeacherIds, targetId];
    const nextReasons: Record<string, string> = { ...teacherReasons };
    absentTeacherIds.forEach((id) => {
      if (!nextReasons[id]) {
        nextReasons[id] = reason || "ไปราชการ";
      }
    });
    // เมื่อกดเลือกเพิ่มครู ให้ขึ้นสถานะ "ไปราชการ" ก่อนเสมอ
    nextReasons[targetId] = "ไปราชการ";

    const nextAssignments = reconcileCombinedSubstitutes(
      nextIds,
      selectedDate,
      assignments,
      includeSupervision
    );
    setAbsentTeacherIds(nextIds);
    setTeacherReasons(nextReasons);
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds: nextIds,
      selectedDate,
      reason,
      teacherReasons: nextReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });

    // บันทึกใบสอนแทนที่รวมครูใหม่ลงฐานข้อมูลอัตโนมัติและทันที
    void persistCombinedRecordToDatabase(
      nextIds,
      selectedDate,
      reason,
      nextReasons,
      studentTeacherName,
      includeSupervision,
      nextAssignments
    );

    const addedTeacher = teachers.find((t) => String(t.id) === String(targetId));
    setSaveToastMessage(
      `เพิ่ม "${addedTeacher ? `${addedTeacher.id} ${addedTeacher.n}` : targetId}" (ไปราชการ) และบันทึกใบสอนแทนอัตโนมัติเรียบร้อยแล้ว`
    );
    window.setTimeout(() => {
      setSaveToastMessage("");
    }, 3500);
  };

  // ลบครูออกจากตารางเดียวกัน (รองรับการลบจนเป็นหน้าว่างได้)
  const handleRemoveAbsentTeacher = (teacherIdToRemove: string) => {
    const oldCombinedRecordId = `rec_${absentTeacherIds.join("-")}_${selectedDate.replace(/[^0-9]/g, "")}`;
    const nextIds = absentTeacherIds.filter((id) => id !== teacherIdToRemove);
    const nextReasons: Record<string, string> = { ...teacherReasons };
    delete nextReasons[teacherIdToRemove];

    if (nextIds.length === 0) {
      setAbsentTeacherIds([]);
      setReason("ไปราชการ");
      setTeacherReasons({});
      setAssignments({});
      saveLocalDraft({
        absentTeacherIds: [],
        selectedDate,
        reason: "ไปราชการ",
        teacherReasons: {},
        studentTeacherName,
        includeSupervision,
        assignments: {},
      });
      return;
    }

    const nextAssignments = reconcileCombinedSubstitutes(
      nextIds,
      selectedDate,
      assignments,
      includeSupervision
    );
    setAbsentTeacherIds(nextIds);
    setTeacherReasons(nextReasons);
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds: nextIds,
      selectedDate,
      reason,
      teacherReasons: nextReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });

    if (savedRecords.some((r) => r.selectedDate === selectedDate)) {
      void persistCombinedRecordToDatabase(
        nextIds,
        selectedDate,
        reason,
        nextReasons,
        studentTeacherName,
        includeSupervision,
        nextAssignments,
        oldCombinedRecordId
      );
    }
  };

  // ล้างรายชื่อครูที่เลือกทั้งหมดกลับเป็นหน้าว่าง
  const handleClearAbsentTeachers = () => {
    setAbsentTeacherIds([]);
    setReason("ไปราชการ");
    setTeacherReasons({});
    setStudentTeacherName("");
    setAssignments({});
    saveLocalDraft({
      absentTeacherIds: [],
      selectedDate,
      reason: "ไปราชการ",
      teacherReasons: {},
      studentTeacherName: "",
      includeSupervision,
      assignments: {},
    });
  };

  // เปลี่ยนวันที่สอนแทน: เมื่อเปลี่ยนเป็นวันใหม่ ให้แสดงหน้าว่าง (ไม่ค้างรายชื่อครูที่เคยจัดจากวันเดิม)
  const handleDateChange = (newDate: string) => {
    if (newDate !== selectedDate) {
      setSelectedDate(newDate);
      setAbsentTeacherIds([]);
      setReason("ไปราชการ");
      setTeacherReasons({});
      setStudentTeacherName("");
      setAssignments({});
      saveLocalDraft({
        absentTeacherIds: [],
        selectedDate: newDate,
        reason: "ไปราชการ",
        teacherReasons: {},
        studentTeacherName: "",
        includeSupervision,
        assignments: {},
      });
      return;
    }
    const nextAssignments =
      absentTeacherIds.length > 0
        ? autoAssignCombinedSubstitutes(absentTeacherIds, newDate, includeSupervision)
        : {};
    setSelectedDate(newDate);
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate: newDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // เปลี่ยนเหตุผล / ภารกิจ (สำหรับกรณีครูคนเดียว หรือกดปุ่มตั้งให้เหมือนกันทุกคน)
  const handleReasonChange = (newReason: string) => {
    const nextReasons: Record<string, string> = { ...teacherReasons };
    absentTeacherIds.forEach((id) => {
      nextReasons[String(id)] = newReason;
    });
    setReason(newReason);
    setTeacherReasons(nextReasons);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason: newReason,
      teacherReasons: nextReasons,
      studentTeacherName,
      includeSupervision,
      assignments,
    });
    const currentRecId = `rec_${absentTeacherIds.join("-")}_${selectedDate.replace(/[^0-9]/g, "")}`;
    if (savedRecords.some((r) => r.recordId === currentRecId)) {
      void persistCombinedRecordToDatabase(
        absentTeacherIds,
        selectedDate,
        newReason,
        nextReasons,
        studentTeacherName,
        includeSupervision,
        assignments
      );
    }
  };

  // เปลี่ยนเหตุผลการลารายบุคคล (กรณีมีครูลาหลายท่านและเหตุผลไม่เหมือนกัน)
  const handleTeacherReasonChange = (teacherId: string, newReason: string) => {
    const key = String(teacherId);
    const nextReasons: Record<string, string> = {
      ...teacherReasons,
      [key]: newReason,
    };
    setTeacherReasons(nextReasons);
    const nextDefaultReason =
      absentTeacherIds.length === 1 && String(absentTeacherIds[0]) === key
        ? newReason
        : reason;
    if (nextDefaultReason !== reason) {
      setReason(nextDefaultReason);
    }
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason: nextDefaultReason,
      teacherReasons: nextReasons,
      studentTeacherName,
      includeSupervision,
      assignments,
    });
    const currentRecId = `rec_${absentTeacherIds.join("-")}_${selectedDate.replace(/[^0-9]/g, "")}`;
    if (savedRecords.some((r) => r.recordId === currentRecId)) {
      void persistCombinedRecordToDatabase(
        absentTeacherIds,
        selectedDate,
        nextDefaultReason,
        nextReasons,
        studentTeacherName,
        includeSupervision,
        assignments
      );
    }
  };

  // เปลี่ยนชื่อนักศึกษาฝึกสอนเพิ่มเติม
  const handleStudentTeacherNameChange = (newName: string) => {
    setStudentTeacherName(newName);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName: newName,
      includeSupervision,
      assignments,
    });
  };

  // เปลี่ยนตัวเลือกรวมคาบนิเทศสอน
  const handleIncludeSupervisionChange = (inc: boolean) => {
    const nextAssignments = autoAssignCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      inc
    );
    setIncludeSupervision(inc);
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision: inc,
      assignments: nextAssignments,
    });
  };

  // จัดอัตโนมัติใหม่ทั้งตาราง
  const handleResetAutoAssign = () => {
    const nextAssignments = autoAssignCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      includeSupervision
    );
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // เปลี่ยนผู้สอนแทนรายคาบในตารางเดียวกัน
  const handleAssignmentChange = (
    slotKey: string,
    periodIndex: number,
    value: string
  ) => {
    const next: Record<string, string> = {
      ...assignments,
      [slotKey]: value,
    };
    if (absentTeacherIds.length === 1) {
      next[String(periodIndex)] = value;
    }
    setAssignments(next);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: next,
    });
  };

  // ปรับช่วงเวลาการลา (ลาเต็มวัน / ลาครึ่งเช้า คาบ 1-4 / ลาครึ่งบ่าย คาบ 5-7)
  const handleApplyLeavePeriodMode = (
    mode: LeavePeriodMode,
    targetTeacherId?: number | string
  ) => {
    const nextAssignments = applyPartialDayLeaveFilter(
      absentTeacherIds,
      selectedDate,
      assignments,
      mode,
      targetTeacherId,
      includeSupervision
    );
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // แก้ไขกรณีผู้ใช้เลือกครูสอนแทนชนกันในคาบเดียวกันด้วยมือ ให้ระบบจัดคนไม่ชนกันให้อัตโนมัติ
  const handleResolveDoubleBooking = () => {
    const nextAssignments = reconcileCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      assignments,
      includeSupervision
    );
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // รวมรายชื่อครูที่ลาจากใบที่เคยบันทึกไว้ในวันเดียวกันเข้ากับหน้าจอปัจจุบัน และบันทึกลงฐานข้อมูลอัตโนมัติทันที
  const handleMergeSavedRecord = (record: SavedSubstituteRecord) => {
    const merged = mergeSubstituteWorkspaceWithRecord(
      absentTeacherIds,
      teacherReasons,
      assignments,
      record,
      selectedDate,
      includeSupervision,
      reason
    );
    setAbsentTeacherIds(merged.absentTeacherIds);
    setTeacherReasons(merged.teacherReasons);
    setAssignments(merged.assignments);
    saveLocalDraft({
      absentTeacherIds: merged.absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons: merged.teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: merged.assignments,
    });

    // บันทึกใบที่รวมแล้วลงฐานข้อมูลอัตโนมัติและทันที พร้อมแทนที่ใบย่อยเดิม
    void persistCombinedRecordToDatabase(
      merged.absentTeacherIds,
      selectedDate,
      reason,
      merged.teacherReasons,
      studentTeacherName,
      includeSupervision,
      merged.assignments,
      record.recordId
    );

    const mergedNames = merged.absentTeacherIds
      .map((id) => {
        const t = teachers.find((item) => String(item.id) === String(id));
        return t ? `${t.id} ${t.n}` : `รหัส ${id}`;
      })
      .join(", ");

    setSaveToastMessage(
      merged.addedTeacherIds.length > 0
        ? `รวมรายชื่อครูและบันทึกอัตโนมัติเรียบร้อยแล้ว (รวม ${merged.absentTeacherIds.length} ท่าน: ${mergedNames})`
        : `บันทึกและอัปเดตใบจัดสอนแทนเรียบร้อยแล้ว (${mergedNames})`
    );
    window.setTimeout(() => {
      setSaveToastMessage("");
    }, 4000);
  };

  const handleViewTeacherTimetable = (teacherIdOrIds: number | number[]) => {
    const ids = (Array.isArray(teacherIdOrIds) ? teacherIdOrIds : [teacherIdOrIds])
      .map(Number)
      .filter((id) => id > 0);
    setFocusTimetableTeacherIds(ids);
    setActiveTab("timetables");
  };

  const handleSelectTeacherFromDirectory = (teacherId: number) => {
    if (isTeacherExemptFromNeedingSubstitute(teacherId)) return;
    const idStr = String(teacherId);
    const nextIds = [idStr];
    const nextReasons: Record<string, string> = {
      ...teacherReasons,
      [idStr]: "ไปราชการ",
    };
    const nextAssignments = autoAssignCombinedSubstitutes(
      nextIds,
      selectedDate,
      includeSupervision
    );
    setAbsentTeacherIds(nextIds);
    setReason("ไปราชการ");
    setTeacherReasons(nextReasons);
    setAssignments(nextAssignments);
    setActiveTab("planner");
    saveLocalDraft({
      absentTeacherIds: nextIds,
      selectedDate,
      reason: "ไปราชการ",
      teacherReasons: nextReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // CRUD: เพิ่ม / แก้ไขครู (บันทึกลงฐานข้อมูลกลาง และเชื่อมโยงกับตารางจัดสอนแทน + รหัสวิชาทันที)
  const handleSaveTeacher = async (teacherRecord: TeacherRecord) => {
    const updated = await upsertTeacherInDatabase(teacherRecord, teachers);
    setTeachers(updated);

    // หากผู้ใช้กำหนดหรือแก้ไขชื่อวิชาในวงเล็บในช่องสรุปรายวิชา ให้ซิงก์เข้ากับฐานข้อมูลรหัสวิชา (subjectMappings) อัตโนมัติ
    const extractedSubjects = extractSubjectNamesFromCoursesSummary(
      teacherRecord.coursesSummary || []
    );
    let mappingsChanged = false;
    const nextMappings: Record<string, string> = { ...subjectMappings };
    Object.entries(extractedSubjects).forEach(([code, subjName]) => {
      const currentResolved = getSubjectNameFromCourse(
        code,
        teacherRecord.pdfGroup || teacherRecord.g,
        teacherRecord.id
      );
      if (subjName && subjName !== currentResolved) {
        nextMappings[code] = subjName;
        mappingsChanged = true;
      }
    });
    if (mappingsChanged) {
      const savedMappings = await saveSubjectMappingsToCloud(nextMappings);
      setSubjectMappings({ ...savedMappings });
    }

    const nextAssignments = reconcileCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      assignments,
      includeSupervision
    );
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
    setSaveToastMessage(
      `บันทึกตารางสอนของ "${teacherRecord.id} ${teacherRecord.n}" และซิงก์ข้อมูลทุกหน้าเรียบร้อยแล้ว`
    );
    window.setTimeout(() => {
      setSaveToastMessage("");
    }, 3500);
  };

  // CRUD: ลบครู (ลบจากฐานข้อมูลกลาง)
  const handleDeleteTeacher = async (teacherId: number) => {
    const updated = await removeTeacherFromDatabase(teacherId, teachers);
    setTeachers(updated);
    const nextIds = absentTeacherIds.filter((id) => id !== String(teacherId));
    const nextAssignments =
      nextIds.length > 0
        ? reconcileCombinedSubstitutes(
            nextIds,
            selectedDate,
            assignments,
            includeSupervision
          )
        : {};
    setAbsentTeacherIds(nextIds);
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds: nextIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // CRUD: กู้คืนข้อมูลเริ่มต้นจาก PDF ทั้ง 29 ท่าน (ครู 25 + นศ.ฝึกสอน 4)
  const handleResetDefaultTeachers = async () => {
    const updated = await syncAllTeachersToCloud(INITIAL_TEACHERS);
    setTeachers(updated);
    const nextAssignments = autoAssignCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      includeSupervision
    );
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });
  };

  // CRUD: บันทึกใบสอนแทนปัจจุบันลงฐานข้อมูลกลาง (เมื่อผู้ใช้กดปุ่มบันทึกประวัติ)
  const handleSaveCurrentSubstituteRecord = async () => {
    const combinedHeader = buildCombinedTeacherHeader(absentTeacherIds);
    if (!combinedHeader) return;
    const idsPart = absentTeacherIds.join("-");
    const recordId = `rec_${idsPart}_${selectedDate.replace(/[^0-9]/g, "")}`;
    const selectedTeachersForSummary = absentTeacherIds
      .map((id) => teachers.find((t) => String(t.id) === String(id)))
      .filter((t): t is TeacherRecord => Boolean(t));
    const combinedReasonSummary = formatCombinedReasonsSummary(
      selectedTeachersForSummary,
      reason,
      teacherReasons
    );
    const updatedRecords = await upsertSubstituteRecordInDatabase(
      {
        recordId,
        absentTeacherId: combinedHeader.id,
        absentTeacherIds: [...absentTeacherIds],
        absentTeacherName: combinedHeader.n,
        absentTeacherGroup: combinedHeader.pdfGroup,
        selectedDate,
        reason: combinedReasonSummary,
        teacherReasons: { ...teacherReasons },
        studentTeacherName,
        includeSupervision,
        assignments,
      },
      savedRecords
    );
    setSavedRecords(updatedRecords);
  };

  // CRUD: โหลดใบสอนแทนที่บันทึกไว้กลับมาแก้ไข/พิมพ์
  const handleLoadSubstituteRecord = (record: SavedSubstituteRecord) => {
    const extracted = extractRecordTeacherIds(record);
    const loadedIds =
      extracted.length > 0 ? extracted : [String(record.absentTeacherId)];
    const loadedAssignments = { ...record.assignments };
    const loadedReasons: Record<string, string> =
      record.teacherReasons && Object.keys(record.teacherReasons).length > 0
        ? { ...record.teacherReasons }
        : Object.fromEntries(loadedIds.map((id) => [String(id), record.reason || "ไปราชการ"]));
    setAbsentTeacherIds(loadedIds);
    setSelectedDate(record.selectedDate);
    setReason(record.reason);
    setTeacherReasons(loadedReasons);
    setStudentTeacherName(record.studentTeacherName);
    setIncludeSupervision(record.includeSupervision);
    setAssignments(loadedAssignments);
    setActiveTab("planner");
    saveLocalDraft({
      absentTeacherIds: loadedIds,
      selectedDate: record.selectedDate,
      reason: record.reason,
      teacherReasons: loadedReasons,
      studentTeacherName: record.studentTeacherName,
      includeSupervision: record.includeSupervision,
      assignments: loadedAssignments,
    });
  };

  // CRUD: ลบใบสอนแทนที่บันทึกไว้
  const handleDeleteSubstituteRecord = async (recordId: string) => {
    const updated = await removeSubstituteRecordFromDatabase(recordId, savedRecords);
    setSavedRecords(updated);
  };

  // CRUD: ล้างประวัติใบสอนแทนทั้งหมด (สำหรับเริ่มต้นภาคเรียน / ปีการศึกษาใหม่)
  const handleClearAllSubstituteRecords = async () => {
    const updated = await clearAllSubstituteRecordsFromDatabase(savedRecords);
    setSavedRecords(updated);
  };

  // CRUD: บันทึกผูกชื่อวิชาตามรหัสวิชา พร้อมซิงก์ชื่อวิชาในสรุปรายวิชาท้ายตารางสอนของครูทุกคนทันที
  const handleSaveSubjectMappings = async (newMappings: Record<string, string>) => {
    const updated = await saveSubjectMappingsToCloud(newMappings);
    setSubjectMappings({ ...updated });

    const { updatedTeachers, changedCount } = syncCoursesSummaryWithSubjectMappings(
      teachers,
      updated
    );
    if (changedCount > 0) {
      const syncedTeachers = await syncAllTeachersToCloud(updatedTeachers);
      setTeachers(syncedTeachers);
    }

    const nextAssignments = reconcileCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      assignments,
      includeSupervision
    );
    setAssignments(nextAssignments);
  };

  // CRUD: รีเซ็ตชื่อวิชาตามรหัสวิชาทั้งหมด
  const handleResetSubjectMappings = async () => {
    const updated = await saveSubjectMappingsToCloud({});
    setSubjectMappings({ ...updated });
    const nextAssignments = reconcileCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      assignments,
      includeSupervision
    );
    setAssignments(nextAssignments);
  };

  // CRUD: เปลี่ยนรหัสวิชาแบบกลุ่มในตารางสอนของครูทุกคน พร้อมอัปเดตชื่อวิชาที่ผูกไว้ในครั้งเดียว
  const handleBulkRenameCourseCodes = async (
    codeRenames: Record<string, string>,
    extraMappings?: Record<string, string>
  ): Promise<{ replacedSlotCount: number; affectedTeachersCount: number }> => {
    const { updatedTeachers, replacedSlotCount, affectedTeachersCount } =
      renameCourseCodesInTeachers(teachers, codeRenames);

    const nextMappings: Record<string, string> = { ...subjectMappings };
    Object.entries(codeRenames).forEach(([oldCode, newCode]) => {
      if (oldCode && newCode && oldCode !== newCode && nextMappings[oldCode]) {
        if (!nextMappings[newCode]) {
          nextMappings[newCode] = nextMappings[oldCode];
        }
        delete nextMappings[oldCode];
      }
    });

    if (extraMappings) {
      Object.entries(extraMappings).forEach(([code, name]) => {
        if (code.trim() && name.trim()) {
          nextMappings[code.trim()] = name.trim();
        }
      });
    }

    const updatedMappings = await saveSubjectMappingsToCloud(nextMappings);
    setSubjectMappings({ ...updatedMappings });

    const { updatedTeachers: finalTeachers, changedCount } =
      syncCoursesSummaryWithSubjectMappings(updatedTeachers, updatedMappings);

    if (affectedTeachersCount > 0 || changedCount > 0) {
      const syncedTeachers = await syncAllTeachersToCloud(finalTeachers);
      setTeachers(syncedTeachers);
    }

    const nextAssignments = reconcileCombinedSubstitutes(
      absentTeacherIds,
      selectedDate,
      assignments,
      includeSupervision
    );
    setAssignments(nextAssignments);
    saveLocalDraft({
      absentTeacherIds,
      selectedDate,
      reason,
      teacherReasons,
      studentTeacherName,
      includeSupervision,
      assignments: nextAssignments,
    });

    return { replacedSlotCount, affectedTeachersCount };
  };

  // CRUD: บันทึกปีการศึกษาและภาคเรียนลงฐานข้อมูลกลาง และปรับปีของวันที่จัดสอนแทนให้ตรงกับปีการศึกษาใหม่ทันที
  const handleSaveAcademicSettings = async (newSettings: AcademicSettings) => {
    const updated = await saveAcademicSettingsToCloud(newSettings);
    setAcademicSettings({ ...updated });

    // ปรับปีของวันที่ในหน้าจัดสอนแทนให้ตรงกับปีการศึกษาที่เลือก เพื่อให้ใบสอนแทนแสดง พ.ศ. ตรงกันทันที
    const nextDate = adjustDateToAcademicYear(selectedDate, updated.academicYear);
    if (nextDate !== selectedDate) {
      const nextAssignments = autoAssignCombinedSubstitutes(
        absentTeacherIds,
        nextDate,
        includeSupervision
      );
      setSelectedDate(nextDate);
      setAssignments(nextAssignments);
      saveLocalDraft({
        absentTeacherIds,
        selectedDate: nextDate,
        reason,
        teacherReasons,
        studentTeacherName,
        includeSupervision,
        assignments: nextAssignments,
      });
    }
  };

  const regularTeacherCount = teachers.filter((t) => !t.isStudentTeacher).length;
  const studentTeacherCount = teachers.filter((t) => Boolean(t.isStudentTeacher)).length;
  const semesterDisplayLabel =
    academicSettings.semester === "ฤดูร้อน"
      ? "ภาคฤดูร้อน"
      : `ภาคเรียนที่ ${academicSettings.semester}`;

  return (
    <div className="min-h-screen flex flex-col w-full overflow-x-hidden bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 transition-colors">
      <Header
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab !== "timetables") setFocusTimetableTeacherIds([]);
          setDatabaseFocusTarget(null);
          setActiveTab(tab);
        }}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        teacherCount={teachers.length}
        academicSettings={academicSettings}
      />

      <main className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-5 space-y-4">
        {/* แถบสรุปสถานะภาพรวมของโรงเรียน (ข้อมูลจริงจากฐานข้อมูล) */}
        <section
          aria-label="ภาพรวมข้อมูลระบบ"
          className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] grid grid-cols-2 lg:grid-cols-4 gap-3.5 lg:gap-0 lg:divide-x lg:divide-slate-200 dark:lg:divide-slate-800 print:hidden"
        >
          <div className="lg:pr-5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              บุคลากรในฐานข้อมูล
            </span>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums whitespace-nowrap">
              {teachers.length} ท่าน
              <span className="font-medium text-xs text-slate-500 dark:text-slate-400 ml-1.5">
                (ครู {regularTeacherCount} · นศ. {studentTeacherCount})
              </span>
            </span>
          </div>

          <div className="lg:px-5 flex flex-col items-start gap-0.5 min-w-0">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              ภาคเรียนที่ใช้งาน
            </span>
            <button
              type="button"
              onClick={() => setActiveTab("database")}
              className="text-sm font-bold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer tabular-nums whitespace-nowrap"
            >
              {semesterDisplayLabel} / {academicSettings.academicYear}
            </button>
          </div>

          <div className="lg:px-5 flex flex-col items-start gap-0.5 min-w-0">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              ใบสอนแทนที่บันทึก
            </span>
            <button
              type="button"
              onClick={() => {
                setDatabaseFocusTarget({
                  subTab: "records",
                  scrollToRecordsList: true,
                  nonce: Date.now(),
                });
                setActiveTab("database");
              }}
              title="คลิกเพื่อดูรายการใบสอนแทนที่บันทึกไว้ทั้งหมด"
              aria-label={`ดูรายการใบสอนแทนที่บันทึกไว้ทั้งหมด ${savedRecords.length} รายการ`}
              className="text-sm font-bold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer tabular-nums whitespace-nowrap text-left"
            >
              {savedRecords.length} รายการ
            </button>
          </div>

          <div className="lg:pl-5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              ผู้รับผิดชอบเอกสาร
            </span>
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate w-full">
              {academicSettings.plannerName}
            </span>
          </div>
        </section>

        {saveToastMessage && (
          <div
            role="status"
            className="px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm font-semibold flex items-center justify-between shadow-xs print:hidden"
          >
            <span>{saveToastMessage}</span>
            <button
              type="button"
              onClick={() => setSaveToastMessage("")}
              className="text-xs font-bold underline ml-3 cursor-pointer shrink-0"
            >
              ปิด
            </button>
          </div>
        )}
        {activeTab === "planner" && (
          <SubstitutePlanner
            teachers={teachers}
            academicSettings={academicSettings}
            absentTeacherIds={absentTeacherIds}
            onChangePrimaryTeacherId={handlePrimaryTeacherChange}
            onAddAbsentTeacher={handleAddAbsentTeacher}
            onRemoveAbsentTeacher={handleRemoveAbsentTeacher}
            onClearAbsentTeachers={handleClearAbsentTeachers}
            selectedDate={selectedDate}
            onChangeDate={handleDateChange}
            reason={reason}
            onChangeReason={handleReasonChange}
            teacherReasons={teacherReasons}
            onChangeTeacherReason={handleTeacherReasonChange}
            studentTeacherName={studentTeacherName}
            onChangeStudentTeacherName={handleStudentTeacherNameChange}
            assignments={assignments}
            onChangeAssignment={handleAssignmentChange}
            onApplyLeavePeriodMode={handleApplyLeavePeriodMode}
            onResolveDoubleBooking={handleResolveDoubleBooking}
            onMergeSavedRecord={handleMergeSavedRecord}
            onResetAutoAssign={handleResetAutoAssign}
            includeSupervision={includeSupervision}
            onChangeIncludeSupervision={handleIncludeSupervisionChange}
            onViewTeacherTimetable={handleViewTeacherTimetable}
            savedRecords={savedRecords}
            onSaveCurrentRecord={handleSaveCurrentSubstituteRecord}
            onLoadSavedRecord={handleLoadSubstituteRecord}
            onDeleteSavedRecord={handleDeleteSubstituteRecord}
            onOpenDatabaseTab={() => setActiveTab("database")}
          />
        )}

        {activeTab === "timetables" && (
          <MasterTimetableView
            teachers={teachers}
            academicSettings={academicSettings}
            initialFocusTeacherIds={focusTimetableTeacherIds}
            onClearFocusTeachers={() => setFocusTimetableTeacherIds([])}
            onBackToPlanner={() => setActiveTab("planner")}
            onSelectTeacherForSubstitute={handleSelectTeacherFromDirectory}
            onOpenAddTeacher={() => {
              setEditingTeacher(null);
              setEditingFocusCell(null);
              setEditorModalOpen(true);
            }}
            onOpenEditTeacher={(teacher, focusCell) => {
              setEditingTeacher(teacher);
              setEditingFocusCell(focusCell || null);
              setEditorModalOpen(true);
            }}
          />
        )}

        {activeTab === "free-finder" && (
          <FreeTeacherFinder
            teachers={teachers}
            academicSettings={academicSettings}
            onSelectTeacherForSubstitute={handleSelectTeacherFromDirectory}
          />
        )}

        {activeTab === "database" && (
          <DatabaseManagerView
            teachers={teachers}
            savedRecords={savedRecords}
            subjectMappings={subjectMappings}
            academicSettings={academicSettings}
            onSaveAcademicSettings={handleSaveAcademicSettings}
            onOpenAddTeacher={() => {
              setEditingTeacher(null);
              setEditingFocusCell(null);
              setEditorModalOpen(true);
            }}
            onOpenEditTeacher={(teacher) => {
              setEditingTeacher(teacher);
              setEditingFocusCell(null);
              setEditorModalOpen(true);
            }}
            onDeleteTeacher={handleDeleteTeacher}
            onResetDefaultTeachers={handleResetDefaultTeachers}
            onBulkSaveTeachers={async (nextTeachers) => {
              const updated = await syncAllTeachersToCloud(nextTeachers);
              setTeachers(updated);
              const nextAssignments = reconcileCombinedSubstitutes(
                absentTeacherIds,
                selectedDate,
                assignments,
                includeSupervision
              );
              setAssignments(nextAssignments);
              saveLocalDraft({
                absentTeacherIds,
                selectedDate,
                reason,
                teacherReasons,
                studentTeacherName,
                includeSupervision,
                assignments: nextAssignments,
              });
            }}
            onLoadSubstituteRecord={handleLoadSubstituteRecord}
            onDeleteSubstituteRecord={handleDeleteSubstituteRecord}
            onClearAllSubstituteRecords={handleClearAllSubstituteRecords}
            onViewTeacherTimetable={handleViewTeacherTimetable}
            onSaveSubjectMappings={handleSaveSubjectMappings}
            onResetSubjectMappings={handleResetSubjectMappings}
            onBulkRenameCourseCodes={handleBulkRenameCourseCodes}
            focusTarget={databaseFocusTarget}
          />
        )}
      </main>

      <footer className="mt-auto py-4 px-4 border-t border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-[#111827]/60 text-center text-xs text-slate-500 dark:text-slate-400 print:hidden">
        <div className="max-w-[1400px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-1.5">
          <p>
            ระบบจัดสอนแทน โรงเรียนวรคุณอุปถัมภ์ · {semesterDisplayLabel} ปีการศึกษา{" "}
            {academicSettings.academicYear}
          </p>
          <p className="font-medium text-slate-600 dark:text-slate-300">
            พัฒนาโดย นายธีระพงษ์ หาวัน
          </p>
        </div>
      </footer>

      {editorModalOpen && (
        <TeacherEditorModal
          initialTeacher={editingTeacher}
          existingIds={teachers.map((t) => t.id)}
          initialActiveCell={editingFocusCell}
          onClose={() => {
            setEditorModalOpen(false);
            setEditingTeacher(null);
            setEditingFocusCell(null);
          }}
          onSave={handleSaveTeacher}
        />
      )}
    </div>
  );
}
