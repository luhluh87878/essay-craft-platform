// Long-term personal writing style engine (EMA + evidence accumulation) and real LearningProgress aggregator.

const EMA_ALPHA = 0.25;

function ema(prev, current, count) {
  if (count <= 1 || typeof prev !== 'number') return Math.round(current);
  return Math.round(prev * (1 - EMA_ALPHA) + current * EMA_ALPHA);
}

export async function updateWritingProfileAndProgress({
  db,
  ownerId,
  language,
  essay,
  reviewDoc,
  styleObservation,
}) {
  const nowIso = new Date().toISOString();
  const profileId = `${ownerId}_${language}`;
  const profileRef = db.collection('writing_profiles').doc(profileId);
  const existingSnap = await profileRef.get();
  const existing = existingSnap.exists ? existingSnap.data() : null;

  const prevCount = existing?.analyzedEssayCount || 0;
  const nextCount = prevCount + 1;

  // Confidence stage: never pretend to have established style with < 3 essays
  let confidenceStage = 'preliminary';
  if (nextCount >= 6) confidenceStage = 'established';
  else if (nextCount >= 3) confidenceStage = 'emerging';

  const prevDims = existing?.dimensions || styleObservation.dimensions;
  const nextDims = {
    thoughtDepth: ema(prevDims.thoughtDepth, styleObservation.dimensions.thoughtDepth, nextCount),
    structureAbility: ema(prevDims.structureAbility, styleObservation.dimensions.structureAbility, nextCount),
    languageExpression: ema(prevDims.languageExpression, styleObservation.dimensions.languageExpression, nextCount),
    literaryExpression: ema(prevDims.literaryExpression, styleObservation.dimensions.literaryExpression, nextCount),
    contentSpecificity: ema(prevDims.contentSpecificity, styleObservation.dimensions.contentSpecificity, nextCount),
    personalVoice: ema(prevDims.personalVoice, styleObservation.dimensions.personalVoice, nextCount),
  };

  // Preserve original innate traits from early drafts (first 3 essays lock baseline traits)
  let innateTraits = Array.isArray(existing?.innateTraits) ? [...existing.innateTraits] : [];
  if (nextCount <= 3 || innateTraits.length < 3) {
    for (const trait of styleObservation.observedInnateTraits || []) {
      if (trait && !innateTraits.includes(trait) && innateTraits.length < 5) {
        innateTraits.push(trait);
      }
    }
  }

  // Cultivated strengths only accumulate after essay #2 (separate from innate baseline)
  let cultivatedStrengths = Array.isArray(existing?.cultivatedStrengths)
    ? [...existing.cultivatedStrengths]
    : [];
  if (nextCount >= 2) {
    for (const st of styleObservation.observedCultivatedStrengths || []) {
      if (st && !cultivatedStrengths.includes(st) && !innateTraits.includes(st)) {
        cultivatedStrengths.push(st);
      }
    }
    cultivatedStrengths = cultivatedStrengths.slice(-6);
  }

  // Recurring issues: track counts across essays
  const issueMap = new Map(
    (existing?.recurringIssues || []).map((i) => [i.tag, { ...i }])
  );
  for (const tag of reviewDoc.errorCategoriesDetected || []) {
    const prev = issueMap.get(tag);
    if (prev) {
      prev.count += 1;
      prev.lastSeenAt = nowIso;
    } else {
      issueMap.set(tag, {
        tag,
        description: `曾出現於《${essay.title}》等文章的批改診斷中。`,
        count: 1,
        lastSeenAt: nowIso,
      });
    }
  }
  const recurringIssues = Array.from(issueMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // Strong essay types average
  const typeMap = new Map(
    (existing?.strongEssayTypes || []).map((t) => [t.essayType, { ...t }])
  );
  const existingType = typeMap.get(essay.essayType);
  if (existingType) {
    const total = existingType.averageScore * existingType.count + reviewDoc.overallScore;
    existingType.count += 1;
    existingType.averageScore = Math.round(total / existingType.count);
  } else {
    typeMap.set(essay.essayType, {
      essayType: essay.essayType,
      averageScore: reviewDoc.overallScore,
      count: 1,
    });
  }
  const strongEssayTypes = Array.from(typeMap.values()).sort(
    (a, b) => b.averageScore - a.averageScore
  );

  // Evolution log (keep last 20 entries)
  const evolutionHistory = [
    ...(existing?.evolutionHistory || []),
    {
      date: nowIso,
      essayId: essay.id,
      essayTitle: essay.title,
      summary: styleObservation.evolutionNote,
      dimensions: nextDims,
    },
  ].slice(-20);

  const recommendedDirections =
    (styleObservation.recommendedDirections || []).length > 0
      ? styleObservation.recommendedDirections.slice(0, 4)
      : existing?.recommendedDirections || [];

  const stagePrefix =
    confidenceStage === 'preliminary'
      ? `【初步分析 · 基於 ${nextCount} 篇】`
      : confidenceStage === 'emerging'
      ? `【風格形成中 · 基於 ${nextCount} 篇】`
      : `【穩定個人風格 · 基於 ${nextCount} 篇】`;

  const styleSummary = `${stagePrefix}${
    innateTraits.length > 0 ? `你的原有寫作特色傾向「${innateTraits.slice(0, 2).join('、')}」。` : ''
  }${
    cultivatedStrengths.length > 0
      ? `經過近期練習，已逐步建立「${cultivatedStrengths.slice(0, 2).join('、')}」等優勢。`
      : '隨著更多文章累積，系統將持續區分你的原有特色與後天成長。'
  }${
    recurringIssues[0]
      ? `目前最值得優先複習與改善的重複問題為「${recurringIssues[0].tag}」。`
      : ''
  }`;

  const updatedProfile = {
    ownerId,
    language,
    confidenceStage,
    analyzedEssayCount: nextCount,
    dimensions: nextDims,
    innateTraits,
    cultivatedStrengths,
    recurringIssues,
    strongEssayTypes,
    evolutionHistory,
    recommendedDirections,
    styleSummary: styleSummary.slice(0, 2000),
    updatedAt: nowIso,
  };

  await profileRef.set(updatedProfile);

  // Update LearningProgress snapshot from real essays + reviews
  const progressRef = db.collection('learning_progress').doc(profileId);
  const prevProgSnap = await progressRef.get();
  const prevProg = prevProgSnap.exists ? prevProgSnap.data() : null;

  const dimRecord = {};
  for (const d of reviewDoc.dimensionScores || []) {
    dimRecord[d.key] = d.score;
  }

  const nextHistory = [
    ...(prevProg?.scoreHistory || []),
    {
      essayId: essay.id,
      title: essay.title,
      essayType: essay.essayType,
      date: nowIso,
      overallScore: reviewDoc.overallScore,
      ...(reviewDoc.examEquivalentScore
        ? {
            examScore: reviewDoc.examEquivalentScore.score,
            examMax: reviewDoc.examEquivalentScore.maxScore,
          }
        : {}),
      dimensions: dimRecord,
    },
  ].slice(-40);

  const errorTrendByTag = { ...(prevProg?.errorTrendByTag || {}) };
  for (const tag of reviewDoc.errorCategoriesDetected || []) {
    const arr = Array.isArray(errorTrendByTag[tag]) ? [...errorTrendByTag[tag]] : [];
    arr.push({ essayId: essay.id, date: nowIso, count: 1 });
    errorTrendByTag[tag] = arr.slice(-20);
  }

  const weekLabel = nowIso.slice(0, 10);
  const weeklyActivity = [...(prevProg?.weeklyActivity || [])];
  const existingDay = weeklyActivity.find((w) => w.weekLabel === weekLabel);
  if (existingDay) {
    existingDay.essayCount += 1;
    existingDay.words += essay.wordCount || 0;
  } else {
    weeklyActivity.push({
      weekLabel,
      essayCount: 1,
      words: essay.wordCount || 0,
    });
  }

  await progressRef.set({
    ownerId,
    language,
    totalEssays: nextCount,
    totalWordsWritten: (prevProg?.totalWordsWritten || 0) + (essay.wordCount || 0),
    scoreHistory: nextHistory,
    errorTrendByTag,
    reviewStats: prevProg?.reviewStats || {
      totalReviews: 0,
      correctCount: 0,
      masteredCount: 0,
    },
    weeklyActivity: weeklyActivity.slice(-24),
    updatedAt: nowIso,
  });

  // Mark onboarding diagnostic complete if applicable
  if (essay.isDiagnostic) {
    const userRef = db.collection('users').doc(ownerId);
    const userSnap = await userRef.get();
    if (userSnap.exists) {
      const prevStatus = userSnap.data()?.onboardingStatus || {};
      await userRef.update({
        onboardingStatus: {
          ...prevStatus,
          ...(language === 'zh'
            ? { zhCompleted: true, zhDiagnosticEssayId: essay.id }
            : { enCompleted: true, enDiagnosticEssayId: essay.id }),
        },
        updatedAt: nowIso,
      });
    }
  }

  return { id: profileId, ...updatedProfile };
}
