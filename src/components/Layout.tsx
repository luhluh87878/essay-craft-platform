import React from 'react';
import {
  BookOpen,
  Compass,
  Feather,
  FolderKanban,
  LineChart,
  LogIn,
  LogOut,
  MessageSquareText,
  Repeat,
  UserCircle2,
} from 'lucide-react';
import type { Language } from '../types';

export type NavSection =
  | 'profile'
  | 'practice'
  | 'style'
  | 'knowledge'
  | 'review'
  | 'analytics';

interface LayoutProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  activeLanguage: Language;
  onSelectLanguage: (lang: Language) => void;
  userDisplayName?: string | null;
  isSignedIn: boolean;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenCoach: () => void;
  dueReviewCount: number;
  pendingProposalCount: number;
  children: React.ReactNode;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'profile', label: '個人學習檔案', shortLabel: '檔案', icon: UserCircle2 },
  { id: 'practice', label: '作文練習中心', shortLabel: '寫作', icon: Feather },
  { id: 'style', label: '個人寫作風格', shortLabel: '風格', icon: Compass },
  { id: 'knowledge', label: '知識與素材庫', shortLabel: '素材', icon: FolderKanban },
  { id: 'review', label: '間隔複習中心', shortLabel: '複習', icon: Repeat },
  { id: 'analytics', label: '成長數據分析', shortLabel: '成長', icon: LineChart },
];

export const Layout: React.FC<LayoutProps> = ({
  activeSection,
  onSelectSection,
  activeLanguage,
  onSelectLanguage,
  userDisplayName,
  isSignedIn,
  authReady,
  onSignIn,
  onSignOut,
  onOpenCoach,
  dueReviewCount,
  pendingProposalCount,
  children,
}) => {
  const accentText =
    activeLanguage === 'zh' ? 'text-[#9A3412]' : 'text-[#0F5156]';
  const accentBg =
    activeLanguage === 'zh' ? 'bg-[#9A3412]' : 'bg-[#0F5156]';

  return (
    <div className="min-h-screen flex bg-[#FAFAF8] text-[#18181B]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-[#E5E4DF] bg-white sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-[#E5E4DF]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#1E3A5F] text-white flex items-center justify-center font-serif-zh font-semibold text-lg">
              文
            </div>
            <div>
              <h1 className="font-serif-zh text-base font-bold tracking-wide text-[#18181B]">
                文脈 EssayCraft
              </h1>
              <p className="text-[11px] text-[#71717A]">
                個人化國英作文養成平台
              </p>
            </div>
          </div>
        </div>

        {/* Language Segmented Control */}
        <div className="px-4 pt-4 pb-2">
          <div className="text-[11px] font-medium text-[#71717A] uppercase tracking-wider px-1 mb-1.5">
            當前學習語科
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F4F3EF] border border-[#E5E4DF]">
            <button
              type="button"
              onClick={() => onSelectLanguage('zh')}
              className={`py-1.5 text-xs font-medium rounded-md transition cursor-pointer ${
                activeLanguage === 'zh'
                  ? 'bg-white text-[#9A3412] shadow-2xs border border-[#E5E4DF]'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              國文寫作
            </button>
            <button
              type="button"
              onClick={() => onSelectLanguage('en')}
              className={`py-1.5 text-xs font-medium rounded-md transition cursor-pointer ${
                activeLanguage === 'en'
                  ? 'bg-white text-[#0F5156] shadow-2xs border border-[#E5E4DF]'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              英文寫作
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const badge =
              item.id === 'review' && dueReviewCount > 0
                ? dueReviewCount
                : item.id === 'knowledge' && pendingProposalCount > 0
                ? pendingProposalCount
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${
                  isActive
                    ? 'bg-[#F4F3EF] text-[#18181B] border border-[#E5E4DF]'
                    : 'text-[#52525B] hover:bg-[#FAFAF8] hover:text-[#18181B] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 ${
                      isActive ? accentText : 'text-[#71717A]'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {badge > 0 && (
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full text-white ${accentBg}`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Cross-Module AI Coach Trigger */}
        <div className="px-4 py-3 border-t border-[#E5E4DF]">
          <button
            type="button"
            onClick={onOpenCoach}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-sm font-medium transition cursor-pointer"
          >
            <MessageSquareText className="w-4 h-4" />
            <span>開啟 AI 個人寫作教練</span>
          </button>
        </div>

        {/* Account Footer */}
        <div className="px-4 py-3 border-t border-[#E5E4DF] bg-[#FAFAF8]">
          {!authReady ? (
            <span className="text-xs text-[#71717A]">檢查登入狀態...</span>
          ) : isSignedIn ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#18181B] truncate">
                  {userDisplayName || '已登入使用者'}
                </p>
                <p className="text-[11px] text-[#71717A]">個人資料同步中</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="p-1.5 rounded-md text-[#71717A] hover:text-[#18181B] hover:bg-white border border-transparent hover:border-[#E5E4DF] cursor-pointer"
                title="登出"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] hover:bg-[#1E3A5F]/5 text-xs font-semibold cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>使用 Google 登入</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile & Tablet Top Header */}
        <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5E4DF] px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1E3A5F] text-white flex items-center justify-center font-serif-zh font-semibold text-base shrink-0">
              文
            </div>
            <span className="font-serif-zh font-bold text-sm truncate">
              文脈 EssayCraft
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex p-0.5 rounded-lg bg-[#F4F3EF] border border-[#E5E4DF]">
              <button
                type="button"
                onClick={() => onSelectLanguage('zh')}
                className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  activeLanguage === 'zh'
                    ? 'bg-white text-[#9A3412]'
                    : 'text-[#52525B]'
                }`}
              >
                國文
              </button>
              <button
                type="button"
                onClick={() => onSelectLanguage('en')}
                className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  activeLanguage === 'en'
                    ? 'bg-white text-[#0F5156]'
                    : 'text-[#52525B]'
                }`}
              >
                英文
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenCoach}
              className="p-2 rounded-lg bg-[#1E3A5F] text-white cursor-pointer"
              title="AI 寫作教練"
            >
              <MessageSquareText className="w-4 h-4" />
            </button>

            {isSignedIn ? (
              <button
                type="button"
                onClick={onSignOut}
                className="p-2 rounded-lg border border-[#E5E4DF] text-[#52525B] cursor-pointer"
                title="登出"
              >
                <LogOut className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="px-2.5 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium cursor-pointer"
              >
                登入
              </button>
            )}
          </div>
        </header>

        {/* Desktop Contextual Sub-header */}
        <div className="hidden lg:flex items-center justify-between px-8 h-14 border-b border-[#E5E4DF] bg-white/80 backdrop-blur sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <BookOpen className={`w-4 h-4 ${accentText}`} />
            <span className="text-sm font-semibold text-[#18181B]">
              {NAV_ITEMS.find((n) => n.id === activeSection)?.label}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[#F4F3EF] border border-[#E5E4DF] text-[#52525B]">
              {activeLanguage === 'zh' ? '國文寫作獨立模式' : '英文寫作獨立模式'}
            </span>
          </div>
          <div className="text-xs text-[#71717A]">
            目標：培養可長期累積、保留個人辨識度的高分寫作能力
          </div>
        </div>

        {/* Main Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-12">
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E4DF] px-1 py-1.5 grid grid-cols-6 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const badge =
              item.id === 'review' && dueReviewCount > 0
                ? dueReviewCount
                : item.id === 'knowledge' && pendingProposalCount > 0
                ? pendingProposalCount
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`relative flex flex-col items-center justify-center py-1 rounded-md text-[10px] font-medium cursor-pointer ${
                  isActive ? accentText : 'text-[#71717A]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span>{item.shortLabel}</span>
                {badge > 0 && (
                  <span
                    className={`absolute top-0.5 right-2 min-w-4 h-4 px-1 rounded-full text-[9px] text-white flex items-center justify-center ${accentBg}`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
