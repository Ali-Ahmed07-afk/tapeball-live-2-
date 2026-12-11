import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Play,
  Plus,
  Radio,
  Trophy,
} from 'lucide-react';
import type { MatchDoc, TournamentDoc, TournamentFixture } from '../types';
import {
  computeStandings,
  findPendingTieBreakers,
  formatOvers,
  generateOtpCode,
} from '../utils/cricketEngine';
import {
  startTournamentMatchInCloud,
  updateTournamentState,
} from '../services/firestoreService';

interface TournamentHubProps {
  tournament: TournamentDoc;
  user: User | null;
  onOpenMatch: (matchId: string) => void;
  onMatchStarted: (match: MatchDoc) => void;
  onBack: () => void;
}

export function TournamentHub({
  tournament,
  user,
  onOpenMatch,
  onMatchStarted,
  onBack,
}: TournamentHubProps) {
  const isAdminOwner = Boolean(user && user.uid === tournament.ownerId);

  const [activeTab, setActiveTab] = useState<'schedule' | 'standings'>('schedule');
  const [teamA, setTeamA] = useState(tournament.teams[0] || '');
  const [teamB, setTeamB] = useState(tournament.teams[1] || '');
  const [manualStage, setManualStage] = useState<'league' | 'semifinal' | 'final' | 'tiebreaker'>('league');
  const [copiedOtp, setCopiedOtp] = useState(false);
  const [startingIndex, setStartingIndex] = useState<number | null>(null);
  const [battingFirstChoice, setBattingFirstChoice] = useState('');
  const [streamUrlInput, setStreamUrlInput] = useState('');
  const [busy, setBusy] = useState(false);

  const standings = useMemo(
    () => computeStandings(tournament.teams, tournament.fixtures),
    [tournament.teams, tournament.fixtures]
  );

  const pendingTieBreakers = useMemo(
    () => findPendingTieBreakers(standings, tournament.fixtures),
    [standings, tournament.fixtures]
  );

  const leagueMatches = tournament.fixtures.filter((f) => f.stage === 'league');
  const semiFinalMatches = tournament.fixtures.filter((f) => f.stage === 'semifinal');
  const finalMatch = tournament.fixtures.find((f) => f.stage === 'final');
  const hasSemiFinals = semiFinalMatches.length > 0;
  const hasFinal = Boolean(finalMatch);
  const completedSemis = semiFinalMatches.filter(
    (f) => f.status === 'completed' && f.winner && f.winner !== 'TIED'
  );
  const canGenerateFinal =
    !hasFinal &&
    ((completedSemis.length >= 2) ||
      (tournament.teams.length < 4 &&
        leagueMatches.some((f) => f.status === 'completed') &&
        pendingTieBreakers.length === 0));

  const handleCopyOtp = async () => {
    const shareLink = `${window.location.origin}${window.location.pathname}#watch=${tournament.otpCode}`;
    try {
      await navigator.clipboard.writeText(
        `Tournament OTP: ${tournament.otpCode} | Watch Live: ${shareLink}`
      );
      setCopiedOtp(true);
      setTimeout(() => setCopiedOtp(false), 2000);
    } catch {
      setCopiedOtp(false);
    }
  };

  const handleAddFixture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminOwner || !teamA || !teamB || teamA === teamB || busy) return;
    if (tournament.fixtures.length >= 64) return;
    setBusy(true);
    try {
      const prefix =
        manualStage === 'semifinal'
          ? 'SF'
          : manualStage === 'final'
          ? 'FIN'
          : manualStage === 'tiebreaker'
          ? 'TB'
          : 'TM';
      const newFixture: TournamentFixture = {
        matchId: `${prefix}${tournament.otpCode}_${generateOtpCode(4)}`,
        teamA,
        teamB,
        stage: manualStage,
        status: 'scheduled',
        innings1Runs: 0,
        innings1Wickets: 0,
        innings1LegalBalls: 0,
        innings1BattingTeam: teamA,
        innings2Runs: 0,
        innings2Wickets: 0,
        innings2LegalBalls: 0,
        innings2BattingTeam: teamB,
        oversLimit: tournament.oversPerMatch,
        wicketsLimit: tournament.wicketsPerInnings,
        winner: '',
        resultText: '',
      };
      await updateTournamentState(tournament.id, {
        fixtures: [...tournament.fixtures, newFixture],
        status:
          manualStage === 'semifinal' || manualStage === 'final'
            ? 'knockouts'
            : manualStage === 'tiebreaker'
            ? 'tiebreaker'
            : tournament.status,
        champion: tournament.champion,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleTieBreaker = async (pair: { teamA: string; teamB: string }) => {
    if (!isAdminOwner || busy) return;
    const alreadyScheduled = tournament.fixtures.some(
      (fx) =>
        fx.stage === 'tiebreaker' &&
        fx.status !== 'completed' &&
        ((fx.teamA === pair.teamA && fx.teamB === pair.teamB) ||
          (fx.teamA === pair.teamB && fx.teamB === pair.teamA))
    );
    if (alreadyScheduled) return;

    setBusy(true);
    try {
      const tieFixture: TournamentFixture = {
        matchId: `TB${tournament.otpCode}_${generateOtpCode(4)}`,
        teamA: pair.teamA,
        teamB: pair.teamB,
        stage: 'tiebreaker',
        status: 'scheduled',
        innings1Runs: 0,
        innings1Wickets: 0,
        innings1LegalBalls: 0,
        innings1BattingTeam: pair.teamA,
        innings2Runs: 0,
        innings2Wickets: 0,
        innings2LegalBalls: 0,
        innings2BattingTeam: pair.teamB,
        oversLimit: tournament.oversPerMatch,
        wicketsLimit: tournament.wicketsPerInnings,
        winner: '',
        resultText: '',
      };
      await updateTournamentState(tournament.id, {
        fixtures: [...tournament.fixtures, tieFixture],
        status: 'tiebreaker',
        champion: tournament.champion,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSemiFinals = async () => {
    if (!isAdminOwner || busy || pendingTieBreakers.length > 0 || standings.length < 4) return;
    setBusy(true);
    try {
      const sf1: TournamentFixture = {
        matchId: `SF1_${tournament.otpCode}_${generateOtpCode(3)}`,
        teamA: standings[0].team,
        teamB: standings[3].team,
        stage: 'semifinal',
        status: 'scheduled',
        innings1Runs: 0,
        innings1Wickets: 0,
        innings1LegalBalls: 0,
        innings1BattingTeam: standings[0].team,
        innings2Runs: 0,
        innings2Wickets: 0,
        innings2LegalBalls: 0,
        innings2BattingTeam: standings[3].team,
        oversLimit: tournament.oversPerMatch,
        wicketsLimit: tournament.wicketsPerInnings,
        winner: '',
        resultText: '',
      };
      const sf2: TournamentFixture = {
        matchId: `SF2_${tournament.otpCode}_${generateOtpCode(3)}`,
        teamA: standings[1].team,
        teamB: standings[2].team,
        stage: 'semifinal',
        status: 'scheduled',
        innings1Runs: 0,
        innings1Wickets: 0,
        innings1LegalBalls: 0,
        innings1BattingTeam: standings[1].team,
        innings2Runs: 0,
        innings2Wickets: 0,
        innings2LegalBalls: 0,
        innings2BattingTeam: standings[2].team,
        oversLimit: tournament.oversPerMatch,
        wicketsLimit: tournament.wicketsPerInnings,
        winner: '',
        resultText: '',
      };
      await updateTournamentState(tournament.id, {
        fixtures: [...tournament.fixtures, sf1, sf2],
        status: 'knockouts',
        champion: tournament.champion,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleFinal = async () => {
    if (!isAdminOwner || busy || !canGenerateFinal) return;
    const finalistA =
      completedSemis.length >= 2 ? completedSemis[0].winner : standings[0].team;
    const finalistB =
      completedSemis.length >= 2 ? completedSemis[1].winner : standings[1].team;

    setBusy(true);
    try {
      const finalFixture: TournamentFixture = {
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
      };
      await updateTournamentState(tournament.id, {
        fixtures: [...tournament.fixtures, finalFixture],
        status: 'knockouts',
        champion: tournament.champion,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminOwner || !user || startingIndex === null || busy) return;
    const fx = tournament.fixtures[startingIndex];
    const batFirst = battingFirstChoice || fx.teamA;
    setBusy(true);
    try {
      const created = await startTournamentMatchInCloud(
        tournament,
        startingIndex,
        batFirst,
        streamUrlInput,
        user
      );
      setStartingIndex(null);
      setStreamUrlInput('');
      onMatchStarted(created);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[44px] px-3 py-2 text-sm font-semibold text-slate-700 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-500">
            {isAdminOwner ? 'Admin Mode' : 'Viewer Mode'}
          </span>
          <button
            type="button"
            onClick={handleCopyOtp}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
          >
            {copiedOtp ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-500" />}
            <span className="font-mono-num">
              {copiedOtp ? 'Copied OTP & Link' : `OTP: ${tournament.otpCode}`}
            </span>
          </button>
        </div>
      </div>

      {/* Tournament Hero Banner */}
      <section className="bg-slate-900 text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span>{tournament.teams.length} Teams</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{tournament.oversPerMatch} Overs</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{tournament.wicketsPerInnings} Wickets</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{tournament.status} Stage</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{tournament.name}</h1>
          {tournament.champion ? (
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-400">
              <Trophy className="w-4 h-4" />
              <span>Champions: {tournament.champion}</span>
            </p>
          ) : (
            <p className="text-sm text-slate-300">
              Share OTP <span className="font-mono-num font-bold text-white">{tournament.otpCode}</span> with players and viewers anywhere in the world.
            </p>
          )}
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <img
            src="/src/assets/images/tournament_trophy_emblem_1796998967691.jpg"
            alt="Championship Trophy"
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-xl object-cover border border-slate-700 shrink-0"
          />
        </div>
      </section>

      {/* Semi-Final Tie-Breaker Alert */}
      {pendingTieBreakers.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Tie-Breaker Rematch Required Before Semi-Finals
              </h2>
              <p className="mt-1 text-sm text-slate-700">
                {pendingTieBreakers
                  .map(
                    (p) =>
                      `${p.teamA} & ${p.teamB} are tied on ${p.points} pts and ${p.nrr >= 0 ? '+' : ''}${p.nrr.toFixed(3)} NRR`
                  )
                  .join(' · ')}
                . A playoff rematch must be completed before Semi-Finals can begin.
              </p>
            </div>
          </div>

          {isAdminOwner && (
            <div className="flex flex-wrap gap-2 shrink-0">
              {pendingTieBreakers.map((pair) => (
                <button
                  key={`${pair.teamA}_${pair.teamB}`}
                  type="button"
                  disabled={busy}
                  onClick={() => handleScheduleTieBreaker(pair)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-700 text-white text-sm font-semibold hover:bg-amber-800 transition-colors whitespace-nowrap"
                >
                  Schedule Rematch: {pair.teamA} vs {pair.teamB}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Knockout Bracket Overview */}
      {(hasSemiFinals || hasFinal) && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Knockout Bracket</h2>
            <span className="text-xs text-slate-500">
              Semi-Final winners automatically advance to the Grand Final
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1].map((sfIdx) => {
              const sf = semiFinalMatches[sfIdx];
              return (
                <div
                  key={sfIdx}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5"
                >
                  <p className="text-xs font-semibold text-slate-500">
                    Semi-Final {sfIdx + 1}
                  </p>
                  {sf ? (
                    <>
                      <p className="text-sm font-bold text-slate-900">
                        {sf.teamA} vs {sf.teamB}
                      </p>
                      <p className="text-xs font-semibold text-emerald-700">
                        {sf.winner ? `Winner: ${sf.winner}` : sf.status === 'live' ? 'Match Live' : 'Scheduled'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">Not scheduled</p>
                  )}
                </div>
              );
            })}

            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
              <p className="text-xs font-semibold text-emerald-800">Grand Final</p>
              {finalMatch ? (
                <>
                  <p className="text-sm font-bold text-slate-900">
                    {finalMatch.teamA} vs {finalMatch.teamB}
                  </p>
                  <p className="text-xs font-semibold text-emerald-700">
                    {finalMatch.winner
                      ? `Champion: ${finalMatch.winner}`
                      : finalMatch.status === 'live'
                      ? 'Final Live'
                      : 'Ready to Start'}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-bold text-slate-900">
                    {completedSemis[0]?.winner || 'SF1 Winner'} vs{' '}
                    {completedSemis[1]?.winner || 'SF2 Winner'}
                  </p>
                  <p className="text-xs text-slate-600">
                    Auto-schedules when both Semi-Finals complete
                  </p>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Segmented Navigation + Admin Knockout Triggers */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('schedule')}
            className={`min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'schedule'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Schedule & Live ({tournament.fixtures.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('standings')}
            className={`min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'standings'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Points Table (NRR)
          </button>
        </div>

        {isAdminOwner && (
          <div className="flex flex-wrap items-center gap-2.5">
            {tournament.teams.length >= 4 && !hasSemiFinals && leagueMatches.some((m) => m.status === 'completed') && (
              <button
                type="button"
                disabled={pendingTieBreakers.length > 0 || busy}
                onClick={handleGenerateSemiFinals}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {pendingTieBreakers.length > 0
                  ? 'Resolve Tie-Breaker First'
                  : 'Generate Semi-Finals'}
              </button>
            )}

            {canGenerateFinal && (
              <button
                type="button"
                disabled={busy}
                onClick={handleScheduleFinal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                Schedule Grand Final
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Content */}
      {activeTab === 'standings' ? (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Points Table</h2>
            <span className="text-xs text-slate-500">
              {tournament.teams.length >= 4 ? 'Top 4 qualify for Semi-Finals' : 'Top 2 qualify for Final'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Pos</th>
                  <th className="py-3 px-4">Team</th>
                  <th className="py-3 px-3 text-right">P</th>
                  <th className="py-3 px-3 text-right">W</th>
                  <th className="py-3 px-3 text-right">L</th>
                  <th className="py-3 px-3 text-right">T</th>
                  <th className="py-3 px-3 text-right">Pts</th>
                  <th className="py-3 px-4 text-right">NRR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {standings.map((row, idx) => {
                  const cutoff = tournament.teams.length >= 4 ? 4 : 2;
                  const isQualifyingZone = idx < cutoff;
                  return (
                    <tr
                      key={row.team}
                      className={`hover:bg-slate-50 transition-colors ${
                        idx === cutoff - 1 ? 'border-b-2 border-emerald-200' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono-num text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {row.team}
                        {isQualifyingZone && (
                          <span className="ml-2 text-xs font-medium text-emerald-700">Q</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-slate-700">{row.played}</td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-slate-700">{row.won}</td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-slate-700">{row.lost}</td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-slate-700">{row.tied}</td>
                      <td className="py-3.5 px-3 text-right font-mono-num font-bold text-slate-900">{row.points}</td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono-num font-semibold ${
                          row.nrr > 0
                            ? 'text-emerald-700'
                            : row.nrr < 0
                            ? 'text-rose-600'
                            : 'text-slate-600'
                        }`}
                      >
                        {row.nrr >= 0 ? `+${row.nrr.toFixed(3)}` : row.nrr.toFixed(3)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Admin Manual Fixture Picker */}
          {isAdminOwner && (
            <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Manual Match Maker</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Choose any two teams to schedule a match on the ground.
                </p>
              </div>
              <form onSubmit={handleAddFixture} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Team 1
                  </label>
                  <select
                    value={teamA}
                    onChange={(e) => setTeamA(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {tournament.teams.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Team 2
                  </label>
                  <select
                    value={teamB}
                    onChange={(e) => setTeamB(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {tournament.teams.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Match Stage
                  </label>
                  <select
                    value={manualStage}
                    onChange={(e) =>
                      setManualStage(e.target.value as 'league' | 'semifinal' | 'final' | 'tiebreaker')
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="league">League Match</option>
                    <option value="tiebreaker">Tie-Breaker Rematch</option>
                    <option value="semifinal">Semi-Final</option>
                    <option value="final">Grand Final</option>
                  </select>
                </div>

                {teamA === teamB && (
                  <p className="text-xs text-rose-600 font-medium">
                    Select two different teams.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={teamA === teamB || busy}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-40 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Match to Schedule</span>
                </button>
              </form>
            </section>
          )}

          {/* Fixture List */}
          <section className={`${isAdminOwner ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-2xl overflow-hidden`}>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Match Schedule</h2>
              <span className="text-xs text-slate-500">Live updates sync automatically</span>
            </div>

            {tournament.fixtures.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">No matches scheduled yet</p>
                <p className="text-xs text-slate-500">
                  {isAdminOwner
                    ? 'Use the Manual Match Maker to pick Team 1 vs Team 2 and start scoring.'
                    : 'The tournament admin has not added fixtures yet. Stay on this page for live updates.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {tournament.fixtures.map((fx, index) => {
                  const stageName =
                    fx.stage === 'tiebreaker'
                      ? 'Tie-Breaker Rematch'
                      : fx.stage === 'semifinal'
                      ? 'Semi-Final'
                      : fx.stage === 'final'
                      ? 'Grand Final'
                      : `Match ${index + 1}`;

                  return (
                    <div key={fx.matchId} className="p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-slate-700">{stageName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{fx.oversLimit} ov</span>
                            <span aria-hidden="true">·</span>
                            {fx.status === 'live' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                                <Radio className="w-3 h-3" />
                                <span>LIVE</span>
                              </span>
                            ) : fx.status === 'completed' ? (
                              <span className="font-semibold text-emerald-700">Completed</span>
                            ) : (
                              <span>Scheduled</span>
                            )}
                          </div>

                          <h3 className="text-base font-bold text-slate-900">
                            {fx.teamA} vs {fx.teamB}
                          </h3>

                          {(fx.status === 'live' || fx.status === 'completed') && (
                            <p className="text-xs text-slate-600 font-mono-num">
                              {fx.innings1BattingTeam}: {fx.innings1Runs}/{fx.innings1Wickets} ({formatOvers(fx.innings1LegalBalls)})
                              {fx.innings2LegalBalls > 0 || fx.innings2Runs > 0
                                ? ` · ${fx.innings2BattingTeam}: ${fx.innings2Runs}/${fx.innings2Wickets} (${formatOvers(fx.innings2LegalBalls)})`
                                : ''}
                            </p>
                          )}

                          {fx.resultText && (
                            <p className="text-xs font-semibold text-emerald-700">{fx.resultText}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {fx.status === 'scheduled' && isAdminOwner && (
                            <button
                              type="button"
                              onClick={() => {
                                setStartingIndex(index);
                                setBattingFirstChoice(fx.teamA);
                              }}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                            >
                              <Play className="w-4 h-4" />
                              <span>Start & Score</span>
                            </button>
                          )}

                          {fx.status === 'live' && isAdminOwner && (
                            <button
                              type="button"
                              onClick={() => onOpenMatch(fx.matchId)}
                              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                            >
                              Resume Scoring
                            </button>
                          )}

                          {(fx.status === 'live' || fx.status === 'completed') && !isAdminOwner && (
                            <button
                              type="button"
                              onClick={() => onOpenMatch(fx.matchId)}
                              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors"
                            >
                              Watch Score & Commentary
                            </button>
                          )}

                          {fx.status === 'completed' && isAdminOwner && (
                            <button
                              type="button"
                              onClick={() => onOpenMatch(fx.matchId)}
                              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors"
                            >
                              View Scorecard
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Start Match Inline Toss / Stream Setup */}
                      {startingIndex === index && isAdminOwner && (
                        <form
                          onSubmit={handleConfirmStartMatch}
                          className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                        >
                          <p className="text-xs font-semibold text-slate-700">
                            Quick Toss & Stream Setup
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs text-slate-600 mb-1">
                                Batting First
                              </label>
                              <select
                                value={battingFirstChoice}
                                onChange={(e) => setBattingFirstChoice(e.target.value)}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                              >
                                <option value={fx.teamA}>{fx.teamA}</option>
                                <option value={fx.teamB}>{fx.teamB}</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs text-slate-600 mb-1">
                                Optional Live Stream URL
                              </label>
                              <input
                                type="url"
                                value={streamUrlInput}
                                onChange={(e) => setStreamUrlInput(e.target.value)}
                                placeholder="https://youtube.com/live/..."
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={busy}
                              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                            >
                              Launch Live Scorer
                            </button>
                            <button
                              type="button"
                              onClick={() => setStartingIndex(null)}
                              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-100 transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
