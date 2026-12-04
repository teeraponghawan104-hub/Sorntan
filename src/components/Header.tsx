import React from "react";
import { CalendarCheck, Table2, Users, Database, Moon, Sun, Calendar } from "lucide-react";
import { LEFT_SCHOOL_LOGO_URL } from "../utils/exportDoc";
import { AcademicSettings, DEFAULT_ACADEMIC_SETTINGS } from "../utils/databaseStore";

export type ActiveTab = "planner" | "timetables" | "free-finder" | "database";

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  teacherCount?: number;
  academicSettings?: AcademicSettings;
}

const NAV_ITEMS: { id: ActiveTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "planner", label: "จัดสอนแทน", shortLabel: "จัดสอนแทน", icon: CalendarCheck },
  { id: "timetables", label: "ตารางสอน", shortLabel: "ตารางสอน", icon: Table2 },
  { id: "free-finder", label: "เช็คครูว่าง", shortLabel: "เช็คครูว่าง", icon: Users },
  { id: "database", label: "ฐานข้อมูล", shortLabel: "ฐานข้อมูล", icon: Database },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  darkMode,
  onToggleDarkMode,
  academicSettings = DEFAULT_ACADEMIC_SETTINGS,
}) => {
  const semesterLabel =
    academicSettings.semester === "ฤดูร้อน"
      ? "ภาคฤดูร้อน"
      : `ภาคเรียนที่ ${academicSettings.semester}`;

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0D1321]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/90 px-4 sm:px-6 lg:px-8 w-full print:hidden">
      <div className="max-w-[1400px] mx-auto">
        {/* Desktop 3-Zone Top Bar */}
        <div className="h-15 sm:h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Crest & Title */}
          <button
            type="button"
            onClick={() => onSelectTab("planner")}
            className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-left cursor-pointer group"
          >
            <img
              id="lg"
              src={LEFT_SCHOOL_LOGO_URL}
              alt="ตราโรงเรียนวรคุณอุปถัมภ์"
              referrerPolicy="no-referrer"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-white p-0.5 ring-1 ring-slate-200/90 dark:ring-slate-700/90 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-[15px] font-bold leading-tight tracking-tight text-slate-900 dark:text-slate-50 truncate group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                ระบบจัดสอนแทน
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                โรงเรียนวรคุณอุปถัมภ์
              </p>
            </div>
          </button>

          {/* Zone 2 (Desktop): Clean Editorial Underline Tabs */}
          <nav
            aria-label="เมนูหลัก"
            className="hidden lg:flex items-center gap-1 h-full"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative h-full inline-flex items-center gap-2 px-4 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "text-blue-700 dark:text-blue-400"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? "text-blue-700 dark:text-blue-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-blue-700 dark:bg-blue-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Minimal Term Shortcut & Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab("database")}
              title="ตั้งค่าภาคเรียนและปีการศึกษา"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              <span className="tabular-nums">
                {semesterLabel} / {academicSettings.academicYear}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              title={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors shrink-0 cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600 shrink-0" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Compact Sub-Nav Strip */}
        <nav
          aria-label="เมนูหลักมือถือ"
          className="grid grid-cols-4 lg:hidden gap-1 pb-2.5"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap min-w-0 cursor-pointer ${
                  isActive
                    ? "bg-blue-700 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
