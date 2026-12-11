import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { MatchDoc, TournamentDoc, TournamentFixture, TournamentStatus } from '../types';
import { createEmptyInnings, generateOtpCode } from '../utils/cricketEngine';

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export async function createCloudTournament(
  params: {
    name: string;
    teams: string[];
    oversPerMatch: number;
    wicketsPerInnings: number;
  },
  user: User
): Promise<TournamentDoc> {
  let otp = generateOtpCode(6);
  for (let attempt = 0; attempt < 5; attempt++) {
    const checkSnap = await getDoc(doc(db, 'tournaments', otp));
    if (!checkSnap.exists()) break;
    otp = generateOtpCode(6);
  }

  const cleanTeams = params.teams
    .map((t) => clampString(t, 50))
    .filter(Boolean)
    .slice(0, 16);

  const payload = {
    id: otp,
    otpCode: otp,
    name: clampString(params.name, 80) || 'Tape-Ball Cup',
    ownerId: user.uid,
    oversPerMatch: Math.max(1, Math.min(50, Math.round(params.oversPerMatch))),
    wicketsPerInnings: Math.max(1, Math.min(10, Math.round(params.wicketsPerInnings))),
    teams: cleanTeams,
    fixtures: [] as TournamentFixture[],
    status: 'league' as TournamentStatus,
    champion: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `tournaments/${otp}`;
  try {
    await setDoc(doc(db, 'tournaments', otp), payload);
    return {
      ...payload,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeTournament(
  otpCode: string,
  onData: (tournament: TournamentDoc | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const cleanOtp = otpCode.trim().toUpperCase();
  const path = `tournaments/${cleanOtp}`;
  return onSnapshot(
    doc(db, 'tournaments', cleanOtp),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as TournamentDoc);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeMyTournaments(
  uid: string,
  onData: (list: TournamentDoc[]) => void
): Unsubscribe {
  const path = 'tournaments';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(20));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as TournamentDoc);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMySingleMatches(
  uid: string,
  onData: (list: MatchDoc[]) => void
): Unsubscribe {
  const path = 'matches';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(20));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as MatchDoc)
        .filter((m) => m.mode === 'single');
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateTournamentState(
  tournamentId: string,
  updates: {
    fixtures: TournamentFixture[];
    status: TournamentStatus;
    champion: string;
  }
): Promise<void> {
  const path = `tournaments/${tournamentId}`;
  try {
    await updateDoc(doc(db, 'tournaments', tournamentId), {
      fixtures: updates.fixtures.slice(0, 64),
      status: updates.status,
      champion: clampString(updates.champion, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCloudSingleMatch(
  params: {
    teamA: string;
    teamB: string;
    battingFirst: string;
    oversLimit: number;
    wicketsLimit: number;
    streamUrl: string;
  },
  user: User
): Promise<MatchDoc> {
  const code = `SM${generateOtpCode(6)}`;
  const teamA = clampString(params.teamA, 50);
  const teamB = clampString(params.teamB, 50);
  const bat1 = clampString(params.battingFirst, 50);
  const bat2 = bat1 === teamA ? teamB : teamA;

  const payload = {
    id: code,
    shareCode: code,
    mode: 'single' as const,
    tournamentId: '',
    stage: 'single' as const,
    ownerId: user.uid,
    teamA,
    teamB,
    oversLimit: Math.max(1, Math.min(50, Math.round(params.oversLimit))),
    wicketsLimit: Math.max(1, Math.min(10, Math.round(params.wicketsLimit))),
    streamUrl: clampString(params.streamUrl, 300),
    status: 'live' as const,
    currentInnings: 1 as const,
    battingFirst: bat1,
    innings1: createEmptyInnings(bat1),
    innings2: createEmptyInnings(bat2),
    winner: '',
    resultText: '',
    ballEvents: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `matches/${code}`;
  try {
    await setDoc(doc(db, 'matches', code), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function startTournamentMatchInCloud(
  tournament: TournamentDoc,
  fixtureIndex: number,
  battingFirst: string,
  streamUrl: string,
  user: User
): Promise<MatchDoc> {
  const fx = tournament.fixtures[fixtureIndex];
  const bat1 = clampString(battingFirst, 50);
  const bat2 = bat1 === fx.teamA ? fx.teamB : fx.teamA;

  const matchPayload = {
    id: fx.matchId,
    shareCode: fx.matchId,
    mode: 'tournament' as const,
    tournamentId: tournament.id,
    stage: fx.stage,
    ownerId: user.uid,
    teamA: fx.teamA,
    teamB: fx.teamB,
    oversLimit: fx.oversLimit,
    wicketsLimit: fx.wicketsLimit,
    streamUrl: clampString(streamUrl, 300),
    status: 'live' as const,
    currentInnings: 1 as const,
    battingFirst: bat1,
    innings1: createEmptyInnings(bat1),
    innings2: createEmptyInnings(bat2),
    winner: '',
    resultText: '',
    ballEvents: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const nextFixtures = tournament.fixtures.map((item, idx) =>
    idx === fixtureIndex
      ? {
          ...item,
          status: 'live' as const,
          innings1BattingTeam: bat1,
          innings2BattingTeam: bat2,
        }
      : item
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'matches', fx.matchId), matchPayload);
  batch.update(doc(db, 'tournaments', tournament.id), {
    fixtures: nextFixtures,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return matchPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matches/${fx.matchId}`);
  }
}

export async function syncMatchAndTournament(
  match: MatchDoc,
  tournament: TournamentDoc | null
): Promise<void> {
  const batch = writeBatch(db);
  const matchRef = doc(db, 'matches', match.id);
  const matchUpdatePayload: Record<string, unknown> = {
    status: match.status,
    currentInnings: match.currentInnings,
    battingFirst: match.battingFirst,
    innings1: match.innings1,
    innings2: match.innings2,
    winner: clampString(match.winner, 60),
    resultText: clampString(match.resultText, 160),
    ballEvents: match.ballEvents.slice(0, 400),
    streamUrl: clampString(match.streamUrl, 300),
    oversLimit: match.oversLimit,
    wicketsLimit: match.wicketsLimit,
    updatedAt: serverTimestamp(),
  };

  if (match.superOver) {
    matchUpdatePayload.superOver = {
      ...match.superOver,
      ballEvents: match.superOver.ballEvents.slice(0, 100),
    };
  }

  batch.update(matchRef, matchUpdatePayload);

  if (match.mode === 'tournament' && tournament) {
    let nextFixtures = tournament.fixtures.map((fx) => {
      if (fx.matchId !== match.id) return fx;
      return {
        ...fx,
        status: match.status === 'completed' ? ('completed' as const) : ('live' as const),
        innings1Runs: match.innings1.runs,
        innings1Wickets: match.innings1.wickets,
        innings1LegalBalls: match.innings1.legalBalls,
        innings1BattingTeam: match.innings1.battingTeam,
        innings2Runs: match.innings2.runs,
        innings2Wickets: match.innings2.wickets,
        innings2LegalBalls: match.innings2.legalBalls,
        innings2BattingTeam: match.innings2.battingTeam,
        winner: clampString(match.winner, 60),
        resultText: clampString(match.resultText, 160),
      };
    });

    // Auto-create Grand Final once both Semi-Finals finish with winners
    const completedSemis = nextFixtures.filter(
      (fx) => fx.stage === 'semifinal' && fx.status === 'completed' && fx.winner && fx.winner !== 'TIED'
    );
    const hasFinal = nextFixtures.some((fx) => fx.stage === 'final');
    if (completedSemis.length === 2 && !hasFinal && nextFixtures.length < 64) {
      const finalistA = completedSemis[0].winner;
      const finalistB = completedSemis[1].winner;
      nextFixtures = [
        ...nextFixtures,
        {
          matchId: `FIN_${tournament.otpCode}_${generateOtpCode(3)}`,
          teamA: finalistA,
          teamB: finalistB,
          stage: 'final',
          status: 'scheduled',
          innings1Runs: 0,
          innings1Wickets: 0,
          innings1LegalBalls: 0,
          innings1BattingTeam: finalistA,
          innings2Runs: 0,
          innings2Wickets: 0,
          innings2LegalBalls: 0,
          innings2BattingTeam: finalistB,
          oversLimit: tournament.oversPerMatch,
          wicketsLimit: tournament.wicketsPerInnings,
          winner: '',
          resultText: '',
        },
      ];
    }

    let nextStatus = tournament.status;
    let nextChampion = tournament.champion;
    if (match.stage === 'final' && match.status === 'completed' && match.winner && match.winner !== 'TIED') {
      nextStatus = 'completed';
      nextChampion = match.winner;
    }

    batch.update(doc(db, 'tournaments', tournament.id), {
      fixtures: nextFixtures,
      status: nextStatus,
      champion: clampString(nextChampion, 80),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${match.id}`);
  }
}

export function subscribeMatch(
  matchId: string,
  onData: (match: MatchDoc | null) => void
): Unsubscribe {
  const cleanId = matchId.trim().toUpperCase();
  const path = `matches/${cleanId}`;
  return onSnapshot(
    doc(db, 'matches', cleanId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as MatchDoc);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}
