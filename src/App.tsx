import { useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Calendar,
  Compass,
  Play,
  Radio,
  ShieldCheck,
  Trophy,
  Tv,
  Users,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import type { MatchDoc, TournamentDoc } from './types';
import {
  createCloudSingleMatch,
  createCloudTournament,
  subscribeMatch,
  subscribeMySingleMatches,
  subscribeMyTournaments,
  subscribeTournament,
  syncMatchAndTournament,
} from './services/firestoreService';
import {
  createEmptyInnings,
  generateShareCode,
} from './utils/cricketEngine';
import { MatchView } from './components/MatchView';
import { TournamentHub } from './components/TournamentHub';

type PageView =
  | 'home'
  | 'single_setup'
  | 'single_match'
  | 'tournament_entry'
  | 'tournament_hub'
  | 'watch_live';

const LOCAL_MATCH_KEY = 'tapeball_local_single_match_v1';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');

  const [view, setView] = useState<PageView>('home');

  // Admin saved cloud lists
  const [myTournaments, setMyTournaments] = useState<TournamentDoc[]>([]);
  const [mySingleMatches, setMySingleMatches] = useState<MatchDoc[]>([]);

  // Active Single Match (local or cloud)
  const [localMatch, setLocalMatch] = useState<MatchDoc | null>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_MATCH_KEY);
      return saved ? (JSON.parse(saved) as MatchDoc) : null;
    } catch {
      return null;
    }
  });
  const [activeMatchId, setActiveMatchId] = useState<string>('');
  const [cloudMatch, setCloudMatch] = useState<MatchDoc | null>(null);

  // Active Tournament (Admin or Viewer via OTP)
  const [activeTournamentOtp, setActiveTournamentOtp] = useState<string>('');
  const [activeTournament, setActiveTournament] = useState<TournamentDoc | null>(null);
  const [tournamentNotFound, setTournamentNotFound] = useState(false);

  // Single Match Setup Form
  const [smTeamA, setSmTeamA] = useState('');
  const [smTeamB, setSmTeamB] = useState('');
  const [smOvers, setSmOvers] = useState(6);
  const [smWickets, setSmWickets] = useState(10);
  const [smBatFirst, setSmBatFirst] = useState<'A' | 'B'>('A');
  const [smStreamUrl, setSmStreamUrl] = useState('');
  const [smBusy, setSmBusy] = useState(false);

  // Tournament Entry Mode
  const [tournamentModeTab, setTournamentModeTab] = useState<'admin' | 'viewer'>('admin');
  const [tName, setTName] = useState('');
  const [tTeamCount, setTTeamCount] = useState(4);
  const [tTeamNames, setTTeamNames] = useState<string[]>([
    'Lahore Strikers',
    'Karachi Kings',
    'Islamabad Tigers',
    'Peshawar Panthers',
  ]);
  const [tOvers, setTOvers] = useState(6);
  const [tWickets, setTWickets] = useState(10);
  const [tBusy, setTBusy] = useState(false);

  // OTP / Code Lookup Inputs
  const [otpInput, setOtpInput] = useState('');
  const [lookupError, setLookupError] = useState('');

  // Auth listener & redirect completion
  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      if (err && typeof err === 'object' && 'code' in err) {
        const code = String((err as { code?: string }).code || '');
        if (code === 'auth/unauthorized-domain') {
          setAuthError(
            `Domain "${window.location.hostname}" is not authorized in Firebase Authentication. Add it in Firebase Console → Authentication → Settings → Authorized domains.`
          );
        }
      }
    });
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Hash URL deep-linking (#watch=OTP or #match=CODE)
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#watch=')) {
        const otp = hash.replace('#watch=', '').trim().toUpperCase();
        if (otp.length >= 6) {
          setActiveTournamentOtp(otp);
          setActiveMatchId('');
          setView('tournament_hub');
        }
      } else if (hash.startsWith('#match=')) {
        const code = hash.replace('#match=', '').trim().toUpperCase();
        if (code.length >= 6) {
          setActiveMatchId(code);
          setView('single_match');
        }
      }
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  // Subscribe to signed-in user's tournaments & single matches
  useEffect(() => {
    if (!authReady || !user) {
      setMyTournaments([]);
      setMySingleMatches([]);
      return;
    }
    const unsubT = subscribeMyTournaments(user.uid, setMyTournaments);
    const unsubM = subscribeMySingleMatches(user.uid, setMySingleMatches);
    return () => {
      unsubT();
      unsubM();
    };
  }, [authReady, user]);

  // Subscribe to active Tournament by OTP
  useEffect(() => {
    if (!activeTournamentOtp) {
      setActiveTournament(null);
      setTournamentNotFound(false);
      return;
    }
    setTournamentNotFound(false);
    const unsub = subscribeTournament(activeTournamentOtp, (docData) => {
      if (!docData) {
        setActiveTournament(null);
        setTournamentNotFound(true);
      } else {
        setActiveTournament(docData);
        setTournamentNotFound(false);
      }
    });
    return unsub;
  }, [activeTournamentOtp]);

  // Subscribe to active Cloud Match
  useEffect(() => {
    if (!activeMatchId) {
      setCloudMatch(null);
      return;
    }
    const unsub = subscribeMatch(activeMatchId, (docData) => {
      setCloudMatch(docData);
    });
    return unsub;
  }, [activeMatchId]);

  // Persist local single match
  useEffect(() => {
    try {
      if (localMatch) {
        localStorage.setItem(LOCAL_MATCH_KEY, JSON.stringify(localMatch));
      }
    } catch {
      // ignore storage errors
    }
  }, [localMatch]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: string }).code || '')
          : '';
      if (code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(
            redirectErr instanceof Error ? redirectErr.message : 'Sign-in redirect failed'
          );
          return;
        }
      }
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Domain "${window.location.hostname}" is not authorized for Google Sign-In. Add "${window.location.hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`
        );
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleTeamCountChange = (count: number) => {
    const clamped = Math.max(2, Math.min(16, count));
    setTTeamCount(clamped);
    setTTeamNames((prev) => {
      const next = [...prev];
      while (next.length < clamped) {
        next.push(`Team ${next.length + 1}`);
      }
      return next.slice(0, clamped);
    });
  };

  const handleCreateSingleMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const teamA = smTeamA.trim();
    const teamB = smTeamB.trim();
    if (!teamA || !teamB || smBusy) return;
    const battingFirst = smBatFirst === 'A' ? teamA : teamB;

    if (user) {
      setSmBusy(true);
      try {
        const created = await createCloudSingleMatch(
          {
            teamA,
            teamB,
            battingFirst,
            oversLimit: smOvers,
            wicketsLimit: smWickets,
            streamUrl: smStreamUrl,
          },
          user
        );
        setActiveMatchId(created.id);
        setCloudMatch(created);
        setView('single_match');
      } finally {
        setSmBusy(false);
      }
    } else {
      const code = generateShareCode('SM');
      const bat2 = battingFirst === teamA ? teamB : teamA;
      const freshLocal: MatchDoc = {
        id: code,
        shareCode: code,
        mode: 'single',
        tournamentId: '',
        stage: 'single',
        ownerId: 'local',
        teamA,
        teamB,
        oversLimit: smOvers,
        wicketsLimit: smWickets,
        streamUrl: smStreamUrl.trim().slice(0, 300),
        status: 'live',
        currentInnings: 1,
        battingFirst,
        innings1: createEmptyInnings(battingFirst),
        innings2: createEmptyInnings(bat2),
        winner: '',
        resultText: '',
        ballEvents: [],
      };
      setActiveMatchId('');
      setLocalMatch(freshLocal);
      setView('single_match');
    }
  };

  const handleSyncLocalMatchToCloud = async () => {
    if (!localMatch) return;
    let activeUser = user;
    if (!activeUser) {
      try {
        const res = await signInWithPopup(auth, googleProvider);
        activeUser = res.user;
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: string }).code || '')
            : '';
        if (code === 'auth/unauthorized-domain') {
          setAuthError(
            `Domain "${window.location.hostname}" is not authorized for Google Sign-In. Add "${window.location.hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else {
          setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
        }
        return;
      }
    }
    const created = await createCloudSingleMatch(
      {
        teamA: localMatch.teamA,
        teamB: localMatch.teamB,
        battingFirst: localMatch.battingFirst,
        oversLimit: localMatch.oversLimit,
        wicketsLimit: localMatch.wicketsLimit,
        streamUrl: localMatch.streamUrl,
      },
      activeUser
    );
    const merged: MatchDoc = {
      ...created,
      status: localMatch.status,
      currentInnings: localMatch.currentInnings,
      innings1: localMatch.innings1,
      innings2: localMatch.innings2,
      winner: localMatch.winner,
      resultText: localMatch.resultText,
      ballEvents: localMatch.ballEvents,
    };
    await syncMatchAndTournament(merged, null);
    setLocalMatch(null);
    localStorage.removeItem(LOCAL_MATCH_KEY);
    setActiveMatchId(merged.id);
    setCloudMatch(merged);
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || tBusy) return;
    const cleanedNames = tTeamNames.map((n, i) => n.trim() || `Team ${i + 1}`);
    setTBusy(true);
    try {
      const created = await createCloudTournament(
        {
          name: tName.trim() || 'Tape-Ball Championship',
          teams: cleanedNames,
          oversPerMatch: tOvers,
          wicketsPerInnings: tWickets,
        },
        user
      );
      setActiveTournamentOtp(created.otpCode);
      setActiveTournament(created);
      setView('tournament_hub');
    } finally {
      setTBusy(false);
    }
  };

  const handleLookupCode = (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    const code = otpInput.trim().toUpperCase();
    if (code.length < 6) {
      setLookupError('Enter a valid 6-digit Tournament OTP or Match Share Code.');
      return;
    }
    if (code.startsWith('SM') || code.startsWith('TM') || code.startsWith('TB') || code.startsWith('SF') || code.startsWith('FIN')) {
      setActiveMatchId(code);
      setView('single_match');
    } else {
      setActiveTournamentOtp(code);
      setActiveMatchId('');
      setView('tournament_hub');
    }
  };

  const currentRenderedMatch = activeMatchId ? cloudMatch : localMatch;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              window.location.hash = '';
              setView('home');
            }}
            className="text-xl font-extrabold font-display tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            TapeBall Live
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => setView('home')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'home' ? 'text-emerald-700' : ''
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => setView('single_setup')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'single_setup' || (view === 'single_match' && currentRenderedMatch?.mode === 'single')
                  ? 'text-emerald-700'
                  : ''
              }`}
            >
              Single Match
            </button>
            <button
              type="button"
              onClick={() => setView('tournament_entry')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'tournament_entry' || view === 'tournament_hub' ? 'text-emerald-700' : ''
              }`}
            >
              Tournament
            </button>
            <button
              type="button"
              onClick={() => setView('watch_live')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'watch_live' ? 'text-emerald-700' : ''
              }`}
            >
              Watch Live
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out ({user.displayName?.split(' ')[0] || 'Admin'})
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 w-full">
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
            {authError}
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* HOME VIEW */}
        {view === 'home' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
            {/* Hero 2-Column Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
                <div className="space-y-4">
                  <p className="text-xs font-semibold text-emerald-700">
                    Stumps Speed · Cricbuzz Live Feed
                  </p>
                  <h1 className="text-3xl sm:text-5xl font-extrabold font-display tracking-tight text-slate-900 leading-[1.1] [text-wrap:balance]">
                    Tape-ball scoring & live tournaments, built for the ground.
                  </h1>
                  <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                    Score every ball in one tap without entering batsman or bowler names. Share a tournament OTP so players and fans in any country can follow live scores, commentary, streams, and NRR points tables.
                  </p>

                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setView('single_setup')}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                    >
                      <Play className="w-4 h-4" />
                      <span>Single Match</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('tournament_entry')}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl border border-slate-200 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 transition-colors"
                    >
                      <Trophy className="w-4 h-4 text-emerald-700" />
                      <span>Tournament Mode</span>
                    </button>
                  </div>
                </div>

                {/* Quick OTP / Share Code Joiner */}
                <form
                  onSubmit={handleLookupCode}
                  className="mt-8 pt-6 border-t border-slate-100 space-y-2"
                >
                  <label className="block text-xs font-semibold text-slate-700">
                    Viewer Mode — Enter Tournament OTP or Match Code
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      placeholder="e.g. 482915 or SM839201"
                      className="flex-1 min-h-[46px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono-num uppercase text-slate-900 placeholder:normal-case placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="submit"
                      className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      Watch Live
                    </button>
                  </div>
                  {lookupError && (
                    <p className="text-xs text-rose-600 font-medium">{lookupError}</p>
                  )}
                </form>
              </div>

              {/* Hero Stadium Artwork */}
              <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 min-h-[320px] lg:min-h-[440px]">
                <img
                  src="/src/assets/images/hero_tapeball_stadium_1796998967594.jpg"
                  alt="Floodlit tape-ball cricket night match"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 text-white space-y-2">
                  <p className="text-xs font-semibold text-emerald-400">
                    Real-Time Cloud Sync
                  </p>
                  <h2 className="text-xl sm:text-2xl font-bold">
                    0 · 1 · 2 · 3 · 4 · 6 Quick Scoring + Auto NRR Tie-Breaker
                  </h2>
                  <p className="text-sm text-slate-200 max-w-md">
                    If two winning teams finish tied on both Points and Net Run Rate, the app schedules a playoff rematch before the Semi-Finals.
                  </p>
                </div>
              </div>
            </section>

            {/* Quick Resume Cards (Local Match or Cloud Tournaments) */}
            {(localMatch || myTournaments.length > 0 || mySingleMatches.length > 0) && (
              <section className="space-y-4">
                <h2 className="text-xl font-bold text-slate-900">Your Recent Matches & Tournaments</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {localMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMatchId('');
                        setView('single_match');
                      }}
                      className="text-left p-5 bg-white border border-slate-200 rounded-2xl hover:border-emerald-600 transition-colors space-y-2"
                    >
                      <p className="text-xs text-slate-500">Local Single Match · {localMatch.oversLimit} Overs</p>
                      <p className="text-base font-bold text-slate-900">
                        {localMatch.teamA} vs {localMatch.teamB}
                      </p>
                      <p className="text-sm font-mono-num font-semibold text-emerald-700">
                        {localMatch.resultText ||
                          `${localMatch.innings1.battingTeam} ${localMatch.innings1.runs}/${localMatch.innings1.wickets}`}
                      </p>
                    </button>
                  )}

                  {myTournaments.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setActiveTournamentOtp(t.otpCode);
                        setView('tournament_hub');
                      }}
                      className="text-left p-5 bg-white border border-slate-200 rounded-2xl hover:border-emerald-600 transition-colors space-y-2"
                    >
                      <p className="text-xs text-slate-500 font-mono-num">
                        Tournament · OTP {t.otpCode} · {t.teams.length} Teams
                      </p>
                      <p className="text-base font-bold text-slate-900">{t.name}</p>
                      <p className="text-sm font-semibold text-emerald-700 capitalize">
                        {t.champion ? `Champion: ${t.champion}` : `${t.status} stage · Manage Admin`}
                      </p>
                    </button>
                  ))}

                  {mySingleMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setActiveMatchId(m.id);
                        setView('single_match');
                      }}
                      className="text-left p-5 bg-white border border-slate-200 rounded-2xl hover:border-emerald-600 transition-colors space-y-2"
                    >
                      <p className="text-xs text-slate-500 font-mono-num">
                        Cloud Match · {m.shareCode} · {m.oversLimit} Overs
                      </p>
                      <p className="text-base font-bold text-slate-900">
                        {m.teamA} vs {m.teamB}
                      </p>
                      <p className="text-sm font-semibold text-emerald-700">
                        {m.resultText || 'Open Live Scorer'}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* SINGLE MATCH SETUP */}
        {view === 'single_setup' && (
          <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
              <div>
                <p className="text-xs font-semibold text-emerald-700">Single Match</p>
                <h1 className="mt-1 text-2xl font-bold text-slate-900">Quick Tape-Ball Match Setup</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Enter two team names, overs, and wickets. No batsman or bowler names needed.
                </p>
              </div>

              <form onSubmit={handleCreateSingleMatch} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Team 1 Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={50}
                      value={smTeamA}
                      onChange={(e) => setSmTeamA(e.target.value)}
                      placeholder="e.g. Street Kings"
                      className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Team 2 Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={50}
                      value={smTeamB}
                      onChange={(e) => setSmTeamB(e.target.value)}
                      placeholder="e.g. Night Riders"
                      className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                {/* Overs & Wickets */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Overs per Innings
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {[4, 5, 6, 8, 10, 12].map((ov) => (
                        <button
                          key={ov}
                          type="button"
                          onClick={() => setSmOvers(ov)}
                          className={`min-h-[40px] px-3 rounded-lg text-xs font-mono-num font-semibold border transition-colors ${
                            smOvers === ov
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {ov}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={smOvers}
                      onChange={(e) => setSmOvers(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono-num text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Wickets per Innings
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {[5, 6, 8, 10].map((wk) => (
                        <button
                          key={wk}
                          type="button"
                          onClick={() => setSmWickets(wk)}
                          className={`min-h-[40px] px-3 rounded-lg text-xs font-mono-num font-semibold border transition-colors ${
                            smWickets === wk
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {wk}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={smWickets}
                      onChange={(e) => setSmWickets(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono-num text-slate-900"
                    />
                  </div>
                </div>

                {/* Batting First */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Batting First
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setSmBatFirst('A')}
                      className={`min-h-[46px] px-4 py-2 rounded-xl border text-sm font-semibold truncate transition-colors ${
                        smBatFirst === 'A'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {smTeamA.trim() || 'Team 1'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSmBatFirst('B')}
                      className={`min-h-[46px] px-4 py-2 rounded-xl border text-sm font-semibold truncate transition-colors ${
                        smBatFirst === 'B'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {smTeamB.trim() || 'Team 2'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Optional Live Stream Link (YouTube Live / Stream URL)
                  </label>
                  <input
                    type="url"
                    value={smStreamUrl}
                    onChange={(e) => setSmStreamUrl(e.target.value)}
                    placeholder="https://youtube.com/live/..."
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={smBusy || !smTeamA.trim() || !smTeamB.trim()}
                  className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-40 transition-colors"
                >
                  {smBusy ? 'Starting Match...' : 'Start Live Scoring'}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* SINGLE OR TOURNAMENT MATCH VIEW */}
        {view === 'single_match' && (
          currentRenderedMatch ? (
            <MatchView
              match={currentRenderedMatch}
              canScore={
                currentRenderedMatch.ownerId === 'local' ||
                Boolean(user && user.uid === currentRenderedMatch.ownerId)
              }
              isCloudSynced={currentRenderedMatch.ownerId !== 'local'}
              onUpdateMatch={async (updated) => {
                if (updated.ownerId === 'local') {
                  setLocalMatch(updated);
                } else {
                  setCloudMatch(updated);
                  await syncMatchAndTournament(
                    updated,
                    updated.mode === 'tournament' ? activeTournament : null
                  );
                }
              }}
              onSyncToCloud={
                currentRenderedMatch.ownerId === 'local'
                  ? handleSyncLocalMatchToCloud
                  : undefined
              }
              onBack={() => {
                if (currentRenderedMatch.mode === 'tournament' && activeTournament) {
                  setView('tournament_hub');
                } else {
                  setView('home');
                }
              }}
              onStartNewSingleMatch={() => {
                setActiveMatchId('');
                setLocalMatch(null);
                localStorage.removeItem(LOCAL_MATCH_KEY);
                setView('single_setup');
              }}
            />
          ) : (
            <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-3">
              <p className="text-base font-bold text-slate-900">Loading Match Scorecard...</p>
              <p className="text-sm text-slate-500">
                Connecting to live match code <span className="font-mono-num">{activeMatchId}</span>.
              </p>
              <button
                type="button"
                onClick={() => setView('home')}
                className="min-h-[44px] px-5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800"
              >
                Back Home
              </button>
            </div>
          )
        )}

        {/* TOURNAMENT ENTRY (ADMIN MODE OR VIEWER MODE) */}
        {view === 'tournament_entry' && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-emerald-700">Tournament Mode</p>
                <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900">
                  Admin Control or Global Viewer Mode
                </h1>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setTournamentModeTab('admin')}
                  className={`min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    tournamentModeTab === 'admin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Admin Mode
                </button>
                <button
                  type="button"
                  onClick={() => setTournamentModeTab('viewer')}
                  className={`min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    tournamentModeTab === 'viewer'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Viewer Mode
                </button>
              </div>
            </div>

            {tournamentModeTab === 'viewer' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 max-w-xl space-y-5">
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-slate-900">Enter Tournament OTP</h2>
                  <p className="text-sm text-slate-600">
                    Ask the tournament admin for the 6-digit OTP to watch live scores, commentary, schedule, and NRR points table from anywhere in the world.
                  </p>
                </div>
                <form onSubmit={handleLookupCode} className="space-y-4">
                  <input
                    type="text"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="Enter 6-digit OTP (e.g. 482915)"
                    className="w-full min-h-[50px] px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-lg font-mono-num tracking-widest uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {lookupError && (
                    <p className="text-xs text-rose-600 font-medium">{lookupError}</p>
                  )}
                  <button
                    type="submit"
                    className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                  >
                    Open Live Tournament
                  </button>
                </form>
              </div>
            ) : !user ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl space-y-4">
                <ShieldCheck className="w-10 h-10 text-emerald-700 mx-auto" />
                <h2 className="text-xl font-bold text-slate-900">Sign In to Manage Tournaments</h2>
                <p className="text-sm text-slate-600">
                  Admin Mode syncs your tournament OTP, manual fixtures, live scoring, and NRR standings to the cloud so viewers anywhere can watch in real time.
                </p>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                >
                  Continue with Google (Admin)
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleCreateTournament}
                  className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
                >
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Create New Tournament</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      You will receive a shareable 6-digit OTP and manually choose every match fixture.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Tournament Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={tName}
                      onChange={(e) => setTName(e.target.value)}
                      placeholder="e.g. Ramazan Night Tape-Ball Cup"
                      className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Number of Teams
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={16}
                        value={tTeamCount}
                        onChange={(e) => handleTeamCountChange(Number(e.target.value) || 2)}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono-num text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Overs / Match
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={tOvers}
                        onChange={(e) => setTOvers(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono-num text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Wickets / Innings
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={tWickets}
                        onChange={(e) => setTWickets(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono-num text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Team Names ({tTeamCount})
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {tTeamNames.map((name, idx) => (
                        <input
                          key={idx}
                          type="text"
                          required
                          maxLength={50}
                          value={name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTTeamNames((prev) =>
                              prev.map((item, i) => (i === idx ? val : item))
                            );
                          }}
                          placeholder={`Team ${idx + 1}`}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={tBusy || !tName.trim()}
                    className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-40 transition-colors"
                  >
                    {tBusy ? 'Creating Tournament...' : 'Create Tournament & Generate OTP'}
                  </button>
                </form>

                {/* Admin Existing Tournaments */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">Your Tournaments</h2>
                    <Users className="w-4 h-4 text-slate-400" />
                  </div>
                  {myTournaments.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No tournaments created yet. Fill out the form to get your first shareable OTP.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {myTournaments.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveTournamentOtp(t.otpCode);
                            setView('tournament_hub');
                          }}
                          className="w-full py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 rounded-lg px-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">{t.name}</p>
                            <p className="text-xs text-slate-500 font-mono-num">
                              OTP: {t.otpCode} · {t.teams.length} Teams · {t.fixtures.length} Matches
                            </p>
                          </div>
                          <span className="text-xs font-semibold text-emerald-700 shrink-0">
                            Open
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TOURNAMENT HUB (ADMIN & VIEWER) */}
        {view === 'tournament_hub' && (
          activeTournament ? (
            <TournamentHub
              tournament={activeTournament}
              user={user}
              onOpenMatch={(matchId) => {
                setActiveMatchId(matchId);
                setView('single_match');
              }}
              onMatchStarted={(created) => {
                setActiveMatchId(created.id);
                setCloudMatch(created);
                setView('single_match');
              }}
              onBack={() => {
                window.location.hash = '';
                setActiveTournamentOtp('');
                setView('tournament_entry');
              }}
            />
          ) : tournamentNotFound ? (
            <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
              <h2 className="text-xl font-bold text-slate-900">Tournament OTP Not Found</h2>
              <p className="text-sm text-slate-600">
                No tournament exists for OTP <span className="font-mono-num font-bold">{activeTournamentOtp}</span>. Double-check the 6-digit code with your tournament admin.
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveTournamentOtp('');
                  setView('watch_live');
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold"
              >
                Try Another OTP
              </button>
            </div>
          ) : (
            <div className="max-w-md mx-auto px-4 py-16 text-center space-y-2">
              <p className="text-base font-bold text-slate-900">Connecting to Tournament...</p>
              <p className="text-sm text-slate-500 font-mono-num">OTP: {activeTournamentOtp}</p>
            </div>
          )
        )}

        {/* WATCH LIVE VIEW */}
        {view === 'watch_live' && (
          <div className="max-w-xl mx-auto px-4 sm:px-6 py-10">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="flex items-center gap-3">
                <Tv className="w-6 h-6 text-emerald-700" />
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Watch Live Match or Tournament</h1>
                  <p className="text-xs text-slate-500">
                    Works across any country with a Tournament OTP or Match Share Code.
                  </p>
                </div>
              </div>

              <form onSubmit={handleLookupCode} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tournament OTP or Match Code
                  </label>
                  <input
                    type="text"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="e.g. 482915 or SM839201"
                    className="w-full min-h-[50px] px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base font-mono-num uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                {lookupError && (
                  <p className="text-xs text-rose-600 font-medium">{lookupError}</p>
                )}
                <button
                  type="submit"
                  className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                >
                  Open Live Feed
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (<= 15% viewport height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 h-14">
        <button
          type="button"
          onClick={() => setView('home')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            view === 'home' ? 'text-emerald-700' : 'text-slate-500'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={() => setView('single_setup')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            view === 'single_setup' || (view === 'single_match' && currentRenderedMatch?.mode === 'single')
              ? 'text-emerald-700'
              : 'text-slate-500'
          }`}
        >
          <Radio className="w-5 h-5" />
          <span>Single</span>
        </button>
        <button
          type="button"
          onClick={() => setView('tournament_entry')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            view === 'tournament_entry' || view === 'tournament_hub'
              ? 'text-emerald-700'
              : 'text-slate-500'
          }`}
        >
          <Calendar className="w-5 h-5" />
          <span>Tournament</span>
        </button>
        <button
          type="button"
          onClick={() => setView('watch_live')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            view === 'watch_live' ? 'text-emerald-700' : 'text-slate-500'
          }`}
        >
          <Tv className="w-5 h-5" />
          <span>Watch</span>
        </button>
      </nav>
    </div>
  );
}
