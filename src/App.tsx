import React, { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { ExternalLink, LogIn } from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { Layout, type NavSection } from './components/Layout';
import { DashboardProfileView } from './components/DashboardProfileView';
import { PracticeCenterView } from './components/PracticeCenterView';
import { StyleProfileView } from './components/StyleProfileView';
import { KnowledgeVaultView } from './components/KnowledgeVaultView';
import { ReviewCenterView } from './components/ReviewCenterView';
import { AnalyticsView } from './components/AnalyticsView';
import { AiCoachDrawer } from './components/AiCoachDrawer';
import { ContinuousPlayerBar } from './components/ContinuousPlayerBar';
import {
  buildEssayPlaylist,
  usePlaylistSpeechReader,
} from './services/ttsService';
import {
  createEssayFromPrompt,
  ensureUserProfile,
} from './services/firestoreService';
import { isDueForReview } from './services/srsEngine';
import type {
  CoachConversation,
  CoachRole,
  Essay,
  EssayPrompt,
  EssayReview,
  EssayVersion,
  ExtractionProposal,
  KnowledgeItem,
  Language,
  LearningProgress,
  ReviewRecord,
  ReviewSchedule,
  UserProfile,
  WritingProfile,
} from './types';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showIframeSignInLink, setShowIframeSignInLink] = useState(false);

  const [activeSection, setActiveSection] = useState<NavSection>('profile');
  const [activeLanguage, setActiveLanguage] = useState<Language>('zh');
  const [selectedEssayId, setSelectedEssayId] = useState<string | null>(null);

  // Coach Drawer state
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachRole, setCoachRole] = useState<CoachRole>('thinking');
  const [coachContextSnap, setCoachContextSnap] = useState<string | undefined>(
    undefined
  );
  const [coachContextId, setCoachContextId] = useState<string | undefined>(
    undefined
  );

  // Real-time Firestore state (all 12 collections)
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [customPrompts, setCustomPrompts] = useState<EssayPrompt[]>([]);
  const [essays, setEssays] = useState<Essay[]>([]);
  const [versions, setVersions] = useState<EssayVersion[]>([]);
  const [reviews, setReviews] = useState<EssayReview[]>([]);
  const [writingProfiles, setWritingProfiles] = useState<WritingProfile[]>([]);
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItem[]>([]);
  const [proposals, setProposals] = useState<ExtractionProposal[]>([]);
  const [reviewSchedules, setReviewSchedules] = useState<ReviewSchedule[]>([]);
  const [reviewRecords, setReviewRecords] = useState<ReviewRecord[]>([]);
  const [learningProgressList, setLearningProgressList] = useState<
    LearningProgress[]
  >([]);
  const [coachConversations, setCoachConversations] = useState<
    CoachConversation[]
  >([]);

  useEffect(() => {
    // Normalize 127.0.0.1 to localhost for Firebase Auth redirect allowlist
    const standaloneUrl = new URL(window.location.href);
    if (standaloneUrl.hostname === '127.0.0.1') {
      standaloneUrl.hostname = 'localhost';
      window.location.replace(standaloneUrl.toString());
      return;
    }

    let unsubs: Unsubscribe[] = [];

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubs.forEach((u) => u());
      unsubs = [];
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setUserProfile(null);
        setCustomPrompts([]);
        setEssays([]);
        setVersions([]);
        setReviews([]);
        setWritingProfiles([]);
        setKnowledgeItems([]);
        setProposals([]);
        setReviewSchedules([]);
        setReviewRecords([]);
        setLearningProgressList([]);
        setCoachConversations([]);
        return;
      }

      const uid = currentUser.uid;
      ensureUserProfile(
        uid,
        currentUser.displayName || '學習者',
        currentUser.email
      ).catch((err) => console.error('Profile init failed:', err));

      // Subscribe to user profile document
      const unsubUser = onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setUserProfile({
              id: snap.id,
              ...(snap.data() as Omit<UserProfile, 'id'>),
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
      );
      unsubs.push(unsubUser);

      const subscribeOwned = <T,>(
        colName: string,
        setter: React.Dispatch<React.SetStateAction<T[]>>
      ) => {
        const q = query(collection(db, colName), where('ownerId', '==', uid));
        const unsub = onSnapshot(
          q,
          (snap) => {
            setter(
              snap.docs.map(
                (d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, colName)
        );
        unsubs.push(unsub);
      };

      subscribeOwned<EssayPrompt>('essay_prompts', setCustomPrompts);
      subscribeOwned<Essay>('essays', setEssays);
      subscribeOwned<EssayVersion>('essay_versions', setVersions);
      subscribeOwned<EssayReview>('essay_reviews', setReviews);
      subscribeOwned<WritingProfile>('writing_profiles', setWritingProfiles);
      subscribeOwned<KnowledgeItem>('knowledge_items', setKnowledgeItems);
      subscribeOwned<ExtractionProposal>('extraction_proposals', setProposals);
      subscribeOwned<ReviewSchedule>('review_schedules', setReviewSchedules);
      subscribeOwned<ReviewRecord>('review_records', setReviewRecords);
      subscribeOwned<LearningProgress>(
        'learning_progress',
        setLearningProgressList
      );
      subscribeOwned<CoachConversation>(
        'coach_conversations',
        setCoachConversations
      );
    });

    return () => {
      unsubs.forEach((u) => u());
      unsubAuth();
    };
  }, []);

  const handleSignIn = async (): Promise<string | null> => {
    if (auth.currentUser) return auth.currentUser.uid;
    setAuthError(null);
    setShowIframeSignInLink(false);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user.uid;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        window.self !== window.top ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowIframeSignInLink(true);
      }
      setAuthError('Google 登入視窗被瀏覽器攔截或已關閉，請重試或在新分頁開啟登入。');
      return null;
    }
  };

  const activeWritingProfile = useMemo(
    () => writingProfiles.find((p) => p.language === activeLanguage) || null,
    [writingProfiles, activeLanguage]
  );

  const dueReviewCount = useMemo(
    () =>
      reviewSchedules.filter(
        (s) =>
          knowledgeItems.some((k) => k.id === s.knowledgeItemId) &&
          isDueForReview(s)
      ).length,
    [reviewSchedules, knowledgeItems]
  );

  const pendingProposalCount = useMemo(
    () => proposals.filter((p) => p.status === 'pending').length,
    [proposals]
  );

  const handleStartDiagnostic = async (prompt: EssayPrompt) => {
    const uid = user?.uid || (await handleSignIn());
    if (!uid) return;
    const created = await createEssayFromPrompt(
      uid,
      prompt,
      userProfile?.preferredRubricMode || 'gsat',
      true
    );
    setSelectedEssayId(created.id);
    setActiveSection('practice');
  };

  const handleOpenEssay = (essayId: string) => {
    const found = essays.find((e) => e.id === essayId);
    if (found) setActiveLanguage(found.language);
    setSelectedEssayId(essayId);
    setActiveSection('practice');
  };

  const handleOpenCoach = (
    role: CoachRole = 'thinking',
    snapshot?: string,
    contextId?: string
  ) => {
    setCoachRole(role);
    setCoachContextSnap(snapshot);
    setCoachContextId(contextId);
    setCoachOpen(true);
  };

  const coachContextType: 'global' | 'essay' | 'knowledge' | 'review' | 'style' =
    activeSection === 'practice' && selectedEssayId
      ? 'essay'
      : activeSection === 'knowledge'
      ? 'knowledge'
      : activeSection === 'review'
      ? 'review'
      : activeSection === 'style'
      ? 'style'
      : 'global';

  const playlistReader = usePlaylistSpeechReader();

  const zhPlaylistCount = useMemo(
    () => buildEssayPlaylist('zh', essays, reviews).length,
    [essays, reviews]
  );
  const enPlaylistCount = useMemo(
    () => buildEssayPlaylist('en', essays, reviews).length,
    [essays, reviews]
  );

  const handleStartLoopPlayback = (targetLang: Language) => {
    const tracks = buildEssayPlaylist(targetLang, essays, reviews);
    if (tracks.length === 0) return;
    playlistReader.startPlaylist(targetLang, tracks, 0);
  };

  // Keep learningProgressList referenced so live sync stays active for future widgets
  void learningProgressList;

  return (
    <Layout
      activeSection={activeSection}
      onSelectSection={(sec) => {
        setActiveSection(sec);
        if (sec !== 'practice') setSelectedEssayId(null);
      }}
      activeLanguage={activeLanguage}
      onSelectLanguage={(lang) => {
        setActiveLanguage(lang);
        setSelectedEssayId(null);
      }}
      userDisplayName={user?.displayName || user?.email}
      isSignedIn={Boolean(user)}
      authReady={authReady}
      onSignIn={handleSignIn}
      onSignOut={() => signOut(auth)}
      onOpenCoach={() => handleOpenCoach()}
      dueReviewCount={dueReviewCount}
      pendingProposalCount={pendingProposalCount}
    >
      {/* Auth Error / Iframe Fallback */}
      {(authError || showIframeSignInLink) && (
        <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>{authError}</span>
          {showIframeSignInLink && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#1E3A5F] underline"
            >
              Open in Browser to Sign In
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Soft Sign-in Banner (no blocking login wall) */}
      {authReady && !user && (
        <div className="mb-5 p-4 rounded-xl bg-white border border-[#1E3A5F]/25 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#18181B]">
              使用 Google 登入，長期保存你的個人寫作風格、歷次作文與間隔複習進度
            </h2>
            <p className="text-xs text-[#52525B] mt-0.5">
              你可以先瀏覽歷屆學測題庫與平台功能；開始寫作、AI 深度批改或收藏素材時會引導登入，確保個人資料獨立隔離。
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignIn}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>立即使用 Google 登入</span>
          </button>
        </div>
      )}

      {activeSection === 'profile' && (
        <DashboardProfileView
          language={activeLanguage}
          userId={user?.uid || null}
          userProfile={userProfile}
          writingProfile={activeWritingProfile}
          essays={essays}
          reviews={reviews}
          knowledgeItems={knowledgeItems}
          reviewSchedules={reviewSchedules}
          reviewRecords={reviewRecords}
          zhPlaylistCount={zhPlaylistCount}
          enPlaylistCount={enPlaylistCount}
          onStartLoopPlayback={handleStartLoopPlayback}
          onStartDiagnostic={handleStartDiagnostic}
          onOpenEssay={handleOpenEssay}
          onGoToSection={(sec) => setActiveSection(sec)}
          onOpenCoach={(role) => handleOpenCoach(role)}
          onRequireAuth={handleSignIn}
        />
      )}

      {activeSection === 'practice' && (
        <PracticeCenterView
          language={activeLanguage}
          ownerId={user?.uid || null}
          preferredRubricMode={userProfile?.preferredRubricMode || 'gsat'}
          writingProfile={activeWritingProfile}
          customPrompts={customPrompts}
          essays={essays}
          versions={versions}
          reviews={reviews}
          proposals={proposals}
          knowledgeItems={knowledgeItems}
          reviewSchedules={reviewSchedules}
          selectedEssayId={selectedEssayId}
          onSelectEssayId={setSelectedEssayId}
          zhPlaylistCount={zhPlaylistCount}
          enPlaylistCount={enPlaylistCount}
          onStartLoopPlayback={handleStartLoopPlayback}
          onRequireAuth={handleSignIn}
          onReviewImported={(review, updatedProfile) => {
            setReviews((prev) =>
              prev.some((r) => r.id === review.id) ? prev : [review, ...prev]
            );
            setWritingProfiles((prev) => {
              const filtered = prev.filter(
                (p) => p.language !== updatedProfile.language
              );
              return [...filtered, updatedProfile];
            });
          }}
          onOpenCoach={(role, snap, eid) => handleOpenCoach(role, snap, eid)}
        />
      )}

      {activeSection === 'style' && (
        <StyleProfileView
          language={activeLanguage}
          writingProfile={activeWritingProfile}
          onGoToPractice={() => setActiveSection('practice')}
          onOpenCoach={(role, snap) => handleOpenCoach(role, snap)}
        />
      )}

      {activeSection === 'knowledge' && (
        <KnowledgeVaultView
          language={activeLanguage}
          ownerId={user?.uid || null}
          knowledgeItems={knowledgeItems}
          reviewSchedules={reviewSchedules}
          proposals={proposals}
          onRequireAuth={handleSignIn}
          onOpenCoach={(role, snap) => handleOpenCoach(role, snap)}
        />
      )}

      {activeSection === 'review' && (
        <ReviewCenterView
          ownerId={user?.uid || null}
          knowledgeItems={knowledgeItems}
          reviewSchedules={reviewSchedules}
          reviewRecords={reviewRecords}
          onGoToVault={() => setActiveSection('knowledge')}
          onRequireAuth={handleSignIn}
        />
      )}

      {activeSection === 'analytics' && (
        <AnalyticsView
          language={activeLanguage}
          essays={essays}
          reviews={reviews}
          writingProfile={activeWritingProfile}
          reviewSchedules={reviewSchedules}
          reviewRecords={reviewRecords}
          onGoToPractice={() => setActiveSection('practice')}
        />
      )}

      <AiCoachDrawer
        open={coachOpen}
        onClose={() => setCoachOpen(false)}
        language={activeLanguage}
        initialRole={coachRole}
        contextType={coachContextType}
        contextId={coachContextId}
        contextSnapshot={coachContextSnap}
        writingProfile={activeWritingProfile}
        recentReviews={reviews}
        conversations={coachConversations}
        onRequireAuth={handleSignIn}
      />

      <ContinuousPlayerBar
        status={playlistReader.status}
        language={playlistReader.language}
        tracks={playlistReader.tracks}
        trackIndex={playlistReader.trackIndex}
        currentTrack={playlistReader.currentTrack}
        chunkIndex={playlistReader.chunkIndex}
        totalChunks={playlistReader.totalChunks}
        currentChunkText={playlistReader.currentChunkText}
        errorMessage={playlistReader.errorMessage}
        rate={playlistReader.rate}
        onChangeRate={playlistReader.setRate}
        voices={playlistReader.voices}
        selectedVoiceURI={playlistReader.selectedVoiceURI}
        onChangeVoice={playlistReader.setSelectedVoiceURI}
        onPause={playlistReader.pause}
        onResume={playlistReader.resume}
        onStop={playlistReader.stop}
        onNext={playlistReader.nextTrack}
        onPrev={playlistReader.prevTrack}
        onJumpToTrack={playlistReader.jumpToTrack}
      />
    </Layout>
  );
}

export default App;
