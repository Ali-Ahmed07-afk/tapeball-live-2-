import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Play,
  Radio,
  RotateCcw,
  Tv,
  Zap,
} from 'lucide-react';
import type { MatchDoc } from '../types';
import {
  calcRunRate,
  formatOvers,
  getEmbedStreamUrl,
  recordDelivery,
  startSecondInnings,
  startSuperOver,
  undoLastDelivery,
} from '../utils/cricketEngine';

interface MatchViewProps {
  match: MatchDoc;
  canScore: boolean;
  isCloudSynced: boolean;
  onUpdateMatch: (updated: MatchDoc) => Promise<void> | void;
  onBack: () => void;
  onSyncToCloud?: () => Promise<void>;
  onStartNewSingleMatch?: () => void;
}

export function MatchView({
  match,
  canScore,
  isCloudSynced,
  onUpdateMatch,
  onBack,
  onSyncToCloud,
  onStartNewSingleMatch,
}: MatchViewProps) {
  const [copied, setCopied] = useState(false);
  const [editingStream, setEditingStream] = useState(false);
  const [streamDraft, setStreamDraft] = useState(match.streamUrl || '');
  const [viewTab, setViewTab] = useState<'commentary' | 'stream'>('commentary');
  const [superOverBatFirst, setSuperOverBatFirst] = useState(match.innings2.battingTeam);

  const isSuperOverActive = Boolean(match.superOver?.active);
  const so = match.superOver;

  const activeInnings = isSuperOverActive && so
    ? so.currentInnings === 1
      ? so.innings1
      : so.innings2
    : match.currentInnings === 1
    ? match.innings1
    : match.innings2;

  const firstInnings = isSuperOverActive && so ? so.innings1 : match.innings1;
  const activeCurrentInningsNum = isSuperOverActive && so ? so.currentInnings : match.currentInnings;
  const activeOversLimit = isSuperOverActive && so ? so.oversLimit : match.oversLimit;
  const activeWicketsLimit = isSuperOverActive && so ? so.wicketsLimit : match.wicketsLimit;
  const activeStatus = isSuperOverActive && so ? so.status : match.status;

  const target = firstInnings.runs + 1;
  const runsNeeded = Math.max(0, target - activeInnings.runs);
  const ballsRemaining = Math.max(0, activeOversLimit * 6 - activeInnings.legalBalls);
  const crr = calcRunRate(activeInnings.runs, activeInnings.legalBalls);
  const rrr =
    activeCurrentInningsNum === 2 && ballsRemaining > 0
      ? (runsNeeded / (ballsRemaining / 6)).toFixed(2)
      : '—';

  const recentBalls = useMemo(() => {
    if (isSuperOverActive && so) {
      return so.ballEvents.filter((b) => b.innings === so.currentInnings).slice(-12);
    }
    return match.ballEvents.filter((b) => b.innings === match.currentInnings).slice(-12);
  }, [isSuperOverActive, so, match.ballEvents, match.currentInnings]);

  const reversedCommentary = useMemo(() => {
    const soEvents = so?.ballEvents ? [...so.ballEvents].reverse() : [];
    const mainEvents = [...match.ballEvents].reverse();
    return [...soEvents, ...mainEvents];
  }, [match.ballEvents, so?.ballEvents]);

  const streamInfo = useMemo(() => getEmbedStreamUrl(match.streamUrl), [match.streamUrl]);

  const handleCopyCode = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#match=${match.shareCode}`;
    try {
      await navigator.clipboard.writeText(
        isCloudSynced ? `${match.shareCode} (${shareUrl})` : match.shareCode
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleScoreTap = (runsOffBat: number, extraType: 'none' | 'wide' | 'noball', isWicket: boolean) => {
    if (!canScore) return;
    const next = recordDelivery(match, { runsOffBat, extraType, isWicket });
    onUpdateMatch(next);
  };

  const handleUndo = () => {
    if (!canScore) return;
    const next = undoLastDelivery(match);
    onUpdateMatch(next);
  };

  const handleStartSecond = () => {
    if (!canScore) return;
    const next = startSecondInnings(match);
    onUpdateMatch(next);
  };

  const handleLaunchSuperOver = () => {
    if (!canScore) return;
    const next = startSuperOver(match, superOverBatFirst);
    onUpdateMatch(next);
  };

  const handleSaveStream = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateMatch({
      ...match,
      streamUrl: streamDraft.trim().slice(0, 300),
    });
    setEditingStream(false);
    if (streamDraft.trim()) {
      setViewTab('stream');
    }
  };

  const stageLabel =
    match.stage === 'single'
      ? 'Single Match'
      : match.stage === 'tiebreaker'
      ? 'Tie-Breaker Playoff'
      : match.stage === 'semifinal'
      ? 'Semi-Final'
      : match.stage === 'final'
      ? 'Grand Final'
      : 'League Match';

  const hasAnyBalls =
    match.ballEvents.length > 0 || Boolean(match.superOver && match.superOver.ballEvents.length > 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[44px] px-3 py-2 text-sm font-semibold text-slate-700 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{match.mode === 'tournament' ? 'Back to Tournament' : 'Back'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-3">
          {isCloudSynced ? (
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-500" />}
              <span>{copied ? 'Copied Match Link' : `Share Code: ${match.shareCode}`}</span>
            </button>
          ) : (
            onSyncToCloud && (
              <button
                type="button"
                onClick={onSyncToCloud}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Radio className="w-4 h-4" />
                <span>Publish Live Share Link</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Main Broadcast Scoreboard + Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Scoreboard + Scoring Controls */}
        <div className="lg:col-span-7 space-y-6">
          {/* Broadcast Scoreboard Card */}
          <section className="bg-slate-900 text-white rounded-2xl p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <span>{stageLabel}</span>
                {isSuperOverActive && so && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-amber-400">
                      Super Over{so.round > 1 ? ` Round ${so.round}` : ''}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{activeOversLimit} Over{activeOversLimit > 1 ? 's' : ''}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{activeWicketsLimit} Wickets</span>
              </div>
              <div className="flex items-center gap-1.5 font-semibold">
                {activeStatus === 'live' && (
                  <span className="inline-flex items-center gap-1.5 text-rose-400">
                    <Radio className="w-3.5 h-3.5" />
                    <span>LIVE</span>
                  </span>
                )}
                {activeStatus === 'innings_break' && (
                  <span className="text-amber-400">INNINGS BREAK</span>
                )}
                {activeStatus === 'super_over_break' && (
                  <span className="text-amber-400">SUPER OVER READY</span>
                )}
                {match.status === 'completed' && (
                  <span className="text-emerald-400">COMPLETED</span>
                )}
              </div>
            </div>

            {/* Teams & Active Score */}
            <div className="mt-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-800">
              <div>
                <p className="text-sm text-slate-400 font-medium">
                  {match.teamA} vs {match.teamB}
                </p>
                <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {activeInnings.battingTeam}
                </h1>
                {activeCurrentInningsNum === 2 && (
                  <p className="mt-1 text-sm text-slate-300 font-mono-num">
                    {firstInnings.battingTeam}: {firstInnings.runs}/{firstInnings.wickets} ({formatOvers(firstInnings.legalBalls)} ov)
                  </p>
                )}
                {isSuperOverActive && (
                  <p className="mt-1 text-xs text-slate-400 font-mono-num">
                    Main Match Tied: {match.innings1.battingTeam} {match.innings1.runs}/{match.innings1.wickets} · {match.innings2.battingTeam} {match.innings2.runs}/{match.innings2.wickets}
                  </p>
                )}
              </div>

              <div className="sm:text-right">
                <div className="text-4xl sm:text-5xl font-extrabold font-mono-num tracking-tight text-white">
                  {activeInnings.runs}/{activeInnings.wickets}
                </div>
                <div className="mt-1 text-sm text-slate-300 font-mono-num">
                  {formatOvers(activeInnings.legalBalls)} / {activeOversLimit}.0 ov · CRR {crr}
                </div>
              </div>
            </div>

            {/* Chase Target / Result Strip */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              {match.status === 'completed' ? (
                <p className="font-semibold text-emerald-400">{match.resultText}</p>
              ) : match.status === 'super_over_break' ? (
                <p className="font-semibold text-amber-400">{match.resultText}</p>
              ) : activeCurrentInningsNum === 2 ? (
                <p className="text-slate-200 font-mono-num">
                  Need <span className="font-bold text-white">{runsNeeded}</span> runs in{' '}
                  <span className="font-bold text-white">{ballsRemaining}</span> balls · Target {target} · RRR {rrr}
                </p>
              ) : (
                <p className="text-slate-300 font-mono-num">
                  {isSuperOverActive ? 'Super Over 1st Innings' : '1st Innings'} · Extras:{' '}
                  {activeInnings.wides + activeInnings.noBalls} (WD {activeInnings.wides}, NB {activeInnings.noBalls})
                </p>
              )}

              {canScore && (
                <button
                  type="button"
                  onClick={() => setEditingStream((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>{match.streamUrl ? 'Edit Stream Link' : 'Add Live Stream URL'}</span>
                </button>
              )}
            </div>

            {/* Recent Balls Strip */}
            <div className="mt-4 pt-4 border-t border-slate-800 flex items-center gap-2 overflow-x-auto">
              <span className="text-xs text-slate-400 shrink-0 mr-1">Recent:</span>
              {recentBalls.length === 0 ? (
                <span className="text-xs text-slate-500">No balls bowled yet</span>
              ) : (
                recentBalls.map((ball) => (
                  <span
                    key={ball.id}
                    className={`inline-flex items-center justify-center min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold font-mono-num shrink-0 ${
                      ball.isWicket
                        ? 'bg-rose-600 text-white'
                        : ball.runsOffBat === 6
                        ? 'bg-emerald-600 text-white'
                        : ball.runsOffBat === 4
                        ? 'bg-sky-600 text-white'
                        : ball.extraType !== 'none'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-800 text-slate-200'
                    }`}
                  >
                    {ball.label}
                  </span>
                ))
              )}
            </div>

            {/* Inline Stream URL Editor for Admin/Scorer */}
            {canScore && editingStream && (
              <form onSubmit={handleSaveStream} className="mt-4 pt-4 border-t border-slate-800 flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={streamDraft}
                  onChange={(e) => setStreamDraft(e.target.value)}
                  placeholder="Paste YouTube Live or stream URL (https://...)"
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Save Stream
                </button>
              </form>
            )}
          </section>

          {/* Super Over Trigger Banner when Tied */}
          {match.status === 'super_over_break' && (
            <section className="bg-amber-50 border border-amber-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Zap className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Match Tied — 1-Over Super Over Required
                  </h2>
                  <p className="mt-1 text-sm text-slate-700 font-mono-num">
                    {match.innings1.battingTeam} {match.innings1.runs}/{match.innings1.wickets} ·{' '}
                    {match.innings2.battingTeam} {match.innings2.runs}/{match.innings2.wickets}. Play a 1-over (2 wickets) Super Over to decide the winner.
                  </p>
                </div>
              </div>

              {canScore ? (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Batting First in Super Over
                    </label>
                    <div className="grid grid-cols-2 gap-2.5 max-w-md">
                      {[match.teamA, match.teamB].map((team) => (
                        <button
                          key={team}
                          type="button"
                          onClick={() => setSuperOverBatFirst(team)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-semibold truncate transition-colors ${
                            superOverBatFirst === team
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {team}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleLaunchSuperOver}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-amber-700 text-white text-sm font-semibold hover:bg-amber-800 transition-colors"
                    >
                      <Zap className="w-4 h-4" />
                      <span>
                        Start Super Over{so && so.round > 0 ? ` (Round ${so.round + 1})` : ''}
                      </span>
                    </button>
                    {hasAnyBalls && (
                      <button
                        type="button"
                        onClick={handleUndo}
                        className="inline-flex items-center gap-1.5 min-h-[48px] px-4 py-2 rounded-xl border border-amber-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Undo Last Ball</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs font-semibold text-amber-800">
                  Waiting for scorer to start the 1-over Super Over...
                </p>
              )}
            </section>
          )}

          {/* Innings Break (Main Match OR Super Over) */}
          {canScore && activeStatus === 'innings_break' && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
              <h2 className="text-xl font-bold text-slate-900">
                {isSuperOverActive ? 'Super Over 1st Innings Complete' : '1st Innings Complete'}
              </h2>
              <p className="text-sm text-slate-600 font-mono-num">
                {firstInnings.battingTeam} scored {firstInnings.runs}/{firstInnings.wickets} in {formatOvers(firstInnings.legalBalls)} overs.{' '}
                {(isSuperOverActive && so ? so.innings2.battingTeam : match.innings2.battingTeam)} needs{' '}
                <span className="font-bold text-slate-900">{target}</span> runs to win.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleStartSecond}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    Start {isSuperOverActive ? 'Super Over 2nd Innings' : `2nd Innings (${match.innings2.battingTeam})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1.5 min-h-[48px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Undo</span>
                </button>
              </div>
            </section>
          )}

          {/* Scorer Tap Pad */}
          {canScore && activeStatus === 'live' && match.status === 'live' && (
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  {isSuperOverActive ? 'Super Over — Tap to Score' : 'Tap to Score'}
                </h2>
                <span className="text-xs text-slate-500">
                  {activeInnings.battingTeam} batting · {activeOversLimit - Math.floor(activeInnings.legalBalls / 6)} ov max
                </span>
              </div>

              {/* Runs Pad: 0, 1, 2, 3, 4, 6 */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {[0, 1, 2, 3, 4, 6].map((runs) => (
                  <button
                    key={runs}
                    type="button"
                    onClick={() => handleScoreTap(runs, 'none', false)}
                    className={`min-h-[56px] rounded-xl font-mono-num text-xl font-bold transition-transform active:scale-[0.97] border ${
                      runs === 6
                        ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                        : runs === 4
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {runs}
                  </button>
                ))}
              </div>

              {/* Extras, Wicket, Undo */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleScoreTap(0, 'wide', false)}
                  className="min-h-[48px] px-3 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm font-semibold hover:bg-amber-100 transition-colors active:scale-[0.98]"
                >
                  Wide (+1)
                </button>
                <button
                  type="button"
                  onClick={() => handleScoreTap(0, 'noball', false)}
                  className="min-h-[48px] px-3 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm font-semibold hover:bg-amber-100 transition-colors active:scale-[0.98]"
                >
                  No Ball (+1)
                </button>
                <button
                  type="button"
                  onClick={() => handleScoreTap(0, 'none', true)}
                  className="min-h-[48px] px-3 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors active:scale-[0.98]"
                >
                  Wicket (OUT)
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!hasAnyBalls && !isSuperOverActive}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Undo</span>
                </button>
              </div>
            </section>
          )}

          {/* Completed Match Summary */}
          {match.status === 'completed' && (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-emerald-700">Final Result</p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">{match.resultText}</h2>
                  <p className="mt-1 text-sm text-slate-600 font-mono-num">
                    {match.innings1.battingTeam} {match.innings1.runs}/{match.innings1.wickets} ({formatOvers(match.innings1.legalBalls)}) ·{' '}
                    {match.innings2.battingTeam} {match.innings2.runs}/{match.innings2.wickets} ({formatOvers(match.innings2.legalBalls)})
                  </p>
                  {so && so.ballEvents.length > 0 && (
                    <p className="mt-1 text-xs font-semibold text-amber-700 font-mono-num">
                      Super Over: {so.innings1.battingTeam} {so.innings1.runs}/{so.innings1.wickets} · {so.innings2.battingTeam} {so.innings2.runs}/{so.innings2.wickets}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {canScore && hasAnyBalls && (
                    <button
                      type="button"
                      onClick={handleUndo}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Undo Last Ball</span>
                    </button>
                  )}
                  {match.mode === 'tournament' ? (
                    <button
                      type="button"
                      onClick={onBack}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                    >
                      Back to Tournament
                    </button>
                  ) : (
                    onStartNewSingleMatch && (
                      <button
                        type="button"
                        onClick={onStartNewSingleMatch}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                      >
                        New Match
                      </button>
                    )
                  )}
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Live Commentary & Live Stream */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setViewTab('commentary')}
                className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  viewTab === 'commentary'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live Commentary
              </button>
              <button
                type="button"
                onClick={() => setViewTab('stream')}
                className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  viewTab === 'stream'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live Stream
              </button>
            </div>
            <span className="text-xs text-slate-500 font-mono-num">
              {reversedCommentary.length} balls
            </span>
          </div>

          {viewTab === 'stream' ? (
            <div className="p-5">
              {streamInfo.type === 'iframe' ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
                  <iframe
                    src={streamInfo.url}
                    title={`${match.teamA} vs ${match.teamB} Live Stream`}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : streamInfo.type === 'link' ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-3">
                  <Tv className="w-8 h-8 text-emerald-700 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900">External Live Stream Available</p>
                  <p className="text-xs text-slate-600 break-all">{streamInfo.url}</p>
                  <a
                    href={streamInfo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors"
                  >
                    <span>Open Stream</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              ) : (
                <div className="py-12 px-4 text-center space-y-2">
                  <Tv className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">No video stream attached</p>
                  <p className="text-xs text-slate-500">
                    {canScore
                      ? 'Tap "Add Live Stream URL" on the scoreboard to embed a YouTube Live stream for viewers.'
                      : 'The scorer has not attached a video stream yet. Follow ball-by-ball commentary instead.'}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100">
              {reversedCommentary.length === 0 ? (
                <div className="py-12 px-5 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-800">Waiting for first delivery</p>
                  <p className="text-xs text-slate-500">
                    Ball-by-ball commentary appears here automatically as the scorer taps runs.
                  </p>
                </div>
              ) : (
                reversedCommentary.map((ball) => (
                  <div key={ball.id} className="p-4 flex items-start gap-3">
                    <span
                      className={`inline-flex items-center justify-center min-w-[34px] h-8 px-2 rounded-lg text-xs font-bold font-mono-num shrink-0 ${
                        ball.isWicket
                          ? 'bg-rose-600 text-white'
                          : ball.runsOffBat === 6
                          ? 'bg-emerald-700 text-white'
                          : ball.runsOffBat === 4
                          ? 'bg-sky-600 text-white'
                          : ball.extraType !== 'none'
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {ball.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-800 leading-relaxed">{ball.commentary}</p>
                      <p className="mt-1 text-xs text-slate-400 font-mono-num">
                        {ball.id.startsWith('so') ? 'Super Over · ' : ''}Innings {ball.innings} · Over {ball.overNum}.{ball.ballInOver}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
