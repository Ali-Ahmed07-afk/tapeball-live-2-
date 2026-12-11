import type {
  BallEvent,
  ExtraType,
  InningsSummary,
  MatchDoc,
  StandingsRow,
  SuperOverState,
  TieBreakerPair,
  TournamentFixture,
} from '../types';

export function formatOvers(legalBalls: number): string {
  const overs = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${overs}.${balls}`;
}

export function calcRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return (runs / (legalBalls / 6)).toFixed(2);
}

export function createEmptyInnings(battingTeam: string): InningsSummary {
  return {
    battingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    wides: 0,
    noBalls: 0,
  };
}

export function generateOtpCode(length = 6): string {
  const digits = '0123456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += digits[Math.floor(Math.random() * digits.length)];
  }
  return out;
}

export function generateShareCode(prefix = 'SM'): string {
  return `${prefix}${generateOtpCode(6)}`;
}

const DOT_LINES = [
  'Tight tape-ball yorker, dug out cleanly back to the bowler.',
  'Sharp pace off the surface, swings past the outside edge.',
  'Good length delivery, defended solidly into the leg side.',
  'Slower cutter fools the batter, dot ball pressure builds.',
];

const SINGLE_LINES = [
  'Pushed into the gap at cover for a brisk single.',
  'Tucked off the pads to deep square leg, quick single taken.',
  'Driven cleanly down to long-off for one.',
];

const TWO_LINES = [
  'Placed in the deep gap, rapid running brings back two!',
  'Flicked wide of mid-wicket, easy couple of runs.',
];

const THREE_LINES = [
  'Raced across the outfield, fielded near the rope — three runs!',
  'Timed into deep cover, batters sprint back for three.',
];

const FOUR_LINES = [
  'FOUR! Cracked past extra cover, bulleted across the turf!',
  'FOUR! Short ball pulled fiercely through mid-wicket to the fence!',
  'FOUR! Driven straight down the ground, zero chance for the fielder!',
];

const SIX_LINES = [
  'SIX! Launchpad activated — tape-ball sails way over long-on!',
  'SIX! Huge maximum over deep mid-wicket, crowd goes wild!',
  'SIX! Clean swing off the meat of the bat, cleared the boundary with ease!',
];

const WICKET_LINES = [
  'OUT! Timber! Clean through the gate and the stumps light up!',
  'OUT! High in the air and safely pouched in the deep!',
  'OUT! Skids low and beats the bat — huge breakthrough!',
];

function pickLine(lines: string[], seed: number): string {
  return lines[seed % lines.length];
}

export function buildCommentary(
  overLabel: string,
  battingTeam: string,
  runsOffBat: number,
  extraType: ExtraType,
  isWicket: boolean,
  seed: number,
  prefix = ''
): string {
  const tag = prefix ? `${prefix} · ` : '';
  if (extraType === 'wide') {
    return `${tag}${overLabel} (${battingTeam}) — Wide ball! Strays down the leg side, +1 extra.`;
  }
  if (extraType === 'noball') {
    return `${tag}${overLabel} (${battingTeam}) — No ball! Overstepped on the crease, +1 run & free hit energy.`;
  }
  if (isWicket) {
    return `${tag}${overLabel} (${battingTeam}) — ${pickLine(WICKET_LINES, seed)}`;
  }
  if (runsOffBat === 6) return `${tag}${overLabel} (${battingTeam}) — ${pickLine(SIX_LINES, seed)}`;
  if (runsOffBat === 4) return `${tag}${overLabel} (${battingTeam}) — ${pickLine(FOUR_LINES, seed)}`;
  if (runsOffBat === 3) return `${tag}${overLabel} (${battingTeam}) — ${pickLine(THREE_LINES, seed)}`;
  if (runsOffBat === 2) return `${tag}${overLabel} (${battingTeam}) — ${pickLine(TWO_LINES, seed)}`;
  if (runsOffBat === 1) return `${tag}${overLabel} (${battingTeam}) — ${pickLine(SINGLE_LINES, seed)}`;
  return `${tag}${overLabel} (${battingTeam}) — ${pickLine(DOT_LINES, seed)}`;
}

export function recomputeMatchFromEvents(
  match: MatchDoc,
  events: BallEvent[]
): MatchDoc {
  const team1 = match.battingFirst;
  const team2 = match.teamA === team1 ? match.teamB : match.teamA;

  const inn1 = createEmptyInnings(team1);
  const inn2 = createEmptyInnings(team2);

  let currentInnings: 1 | 2 = 1;
  let status: MatchDoc['status'] = 'live';
  let winner = '';
  let resultText = '';

  for (const ev of events) {
    const targetInn = ev.innings === 1 ? inn1 : inn2;
    targetInn.runs += ev.totalRuns;
    if (ev.extraType === 'wide') {
      targetInn.wides += 1;
    } else if (ev.extraType === 'noball') {
      targetInn.noBalls += 1;
    } else {
      targetInn.legalBalls += 1;
      if (ev.isWicket) {
        targetInn.wickets += 1;
      }
    }
    if (ev.innings === 2) {
      currentInnings = 2;
    }
  }

  const maxBalls = match.oversLimit * 6;
  const inn1Done = inn1.legalBalls >= maxBalls || inn1.wickets >= match.wicketsLimit;

  if (events.some((e) => e.innings === 2) || match.currentInnings === 2) {
    if (inn1Done) {
      currentInnings = 2;
    }
  }

  if (currentInnings === 1) {
    status = inn1Done ? 'innings_break' : 'live';
  } else {
    const target = inn1.runs + 1;
    if (inn2.runs >= target) {
      status = 'completed';
      winner = team2;
      const wicketsLeft = Math.max(1, match.wicketsLimit - inn2.wickets);
      resultText = `${team2} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn2.legalBalls >= maxBalls || inn2.wickets >= match.wicketsLimit) {
      if (inn1.runs > inn2.runs) {
        status = 'completed';
        winner = team1;
        const margin = inn1.runs - inn2.runs;
        resultText = `${team1} won by ${margin} run${margin === 1 ? '' : 's'}`;
      } else {
        status = 'super_over_break';
        winner = '';
        resultText = 'Scores Tied — 1-Over Super Over Required';
      }
    } else {
      status = 'live';
    }
  }

  return {
    ...match,
    currentInnings,
    status,
    innings1: inn1,
    innings2: inn2,
    winner,
    resultText,
    ballEvents: events,
  };
}

export function recomputeSuperOver(
  match: MatchDoc,
  so: SuperOverState,
  events: BallEvent[]
): MatchDoc {
  const team1 = so.battingFirst;
  const team2 = match.teamA === team1 ? match.teamB : match.teamA;

  const inn1 = createEmptyInnings(team1);
  const inn2 = createEmptyInnings(team2);

  let currentInnings: 1 | 2 = 1;
  let soStatus: MatchDoc['status'] = 'live';
  let matchStatus: MatchDoc['status'] = 'live';
  let winner = '';
  let resultText = `Super Over (Round ${so.round})`;

  for (const ev of events) {
    const targetInn = ev.innings === 1 ? inn1 : inn2;
    targetInn.runs += ev.totalRuns;
    if (ev.extraType === 'wide') {
      targetInn.wides += 1;
    } else if (ev.extraType === 'noball') {
      targetInn.noBalls += 1;
    } else {
      targetInn.legalBalls += 1;
      if (ev.isWicket) {
        targetInn.wickets += 1;
      }
    }
    if (ev.innings === 2) {
      currentInnings = 2;
    }
  }

  const maxBalls = so.oversLimit * 6;
  const inn1Done = inn1.legalBalls >= maxBalls || inn1.wickets >= so.wicketsLimit;

  if (events.some((e) => e.innings === 2) || so.currentInnings === 2) {
    if (inn1Done) {
      currentInnings = 2;
    }
  }

  if (currentInnings === 1) {
    soStatus = inn1Done ? 'innings_break' : 'live';
    matchStatus = 'live';
  } else {
    const target = inn1.runs + 1;
    if (inn2.runs >= target) {
      soStatus = 'completed';
      matchStatus = 'completed';
      winner = team2;
      const wicketsLeft = Math.max(1, so.wicketsLimit - inn2.wickets);
      resultText = `Match Tied · ${team2} won Super Over by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn2.legalBalls >= maxBalls || inn2.wickets >= so.wicketsLimit) {
      if (inn1.runs > inn2.runs) {
        soStatus = 'completed';
        matchStatus = 'completed';
        winner = team1;
        const margin = inn1.runs - inn2.runs;
        resultText = `Match Tied · ${team1} won Super Over by ${margin} run${margin === 1 ? '' : 's'}`;
      } else {
        soStatus = 'super_over_break';
        matchStatus = 'super_over_break';
        winner = '';
        resultText = `Super Over Round ${so.round} Tied — Next Super Over Required`;
      }
    } else {
      soStatus = 'live';
      matchStatus = 'live';
    }
  }

  return {
    ...match,
    status: matchStatus,
    winner,
    resultText,
    superOver: {
      ...so,
      active: matchStatus !== 'super_over_break',
      currentInnings,
      status: soStatus,
      innings1: inn1,
      innings2: inn2,
      ballEvents: events,
    },
  };
}

export function startSuperOver(match: MatchDoc, battingFirstOverride?: string): MatchDoc {
  if (match.status !== 'super_over_break') return match;
  const defaultBatFirst = match.innings2.battingTeam;
  const bat1 = battingFirstOverride || defaultBatFirst;
  const bat2 = match.teamA === bat1 ? match.teamB : match.teamA;
  const nextRound = (match.superOver?.round || 0) + 1;

  const newSo: SuperOverState = {
    active: true,
    round: nextRound,
    status: 'live',
    currentInnings: 1,
    battingFirst: bat1,
    oversLimit: 1,
    wicketsLimit: Math.min(2, match.wicketsLimit),
    innings1: createEmptyInnings(bat1),
    innings2: createEmptyInnings(bat2),
    ballEvents: [],
  };

  return {
    ...match,
    status: 'live',
    winner: '',
    resultText: `Super Over (Round ${nextRound})`,
    superOver: newSo,
  };
}

export function recordDelivery(
  match: MatchDoc,
  action: { runsOffBat: number; extraType: ExtraType; isWicket: boolean }
): MatchDoc {
  // Super Over active scoring
  if (match.superOver?.active) {
    const so = match.superOver;
    if (so.status !== 'live' || so.ballEvents.length >= 100) return match;

    const inn = so.currentInnings === 1 ? so.innings1 : so.innings2;
    const isLegal = action.extraType === 'none';
    const nextBallCount = isLegal ? inn.legalBalls + 1 : inn.legalBalls;
    const overNum = isLegal ? Math.floor((nextBallCount - 1) / 6) : Math.floor(inn.legalBalls / 6);
    const ballInOver = isLegal ? ((nextBallCount - 1) % 6) + 1 : (inn.legalBalls % 6) + 1;
    const overLabel = `${overNum}.${ballInOver}`;

    const totalRuns =
      action.extraType === 'wide' || action.extraType === 'noball'
        ? 1 + action.runsOffBat
        : action.runsOffBat;

    let label = String(action.runsOffBat);
    if (action.extraType === 'wide') label = 'WD';
    else if (action.extraType === 'noball') label = 'NB';
    else if (action.isWicket) label = 'W';

    const event: BallEvent = {
      id: `so${so.round}_${Date.now()}_${so.ballEvents.length}`,
      innings: so.currentInnings,
      overNum,
      ballInOver,
      runsOffBat: action.runsOffBat,
      totalRuns,
      extraType: action.extraType,
      isWicket: action.isWicket,
      label,
      commentary: buildCommentary(
        overLabel,
        inn.battingTeam,
        action.runsOffBat,
        action.extraType,
        action.isWicket,
        so.ballEvents.length + totalRuns,
        `Super Over${so.round > 1 ? ` R${so.round}` : ''}`
      ),
    };

    return recomputeSuperOver(match, so, [...so.ballEvents, event]);
  }

  // Main match scoring
  if (match.status === 'completed' || match.status === 'innings_break' || match.status === 'super_over_break') {
    return match;
  }
  if (match.ballEvents.length >= 400) {
    return match;
  }

  const inn = match.currentInnings === 1 ? match.innings1 : match.innings2;
  const isLegal = action.extraType === 'none';
  const nextBallCount = isLegal ? inn.legalBalls + 1 : inn.legalBalls;
  const overNum = isLegal ? Math.floor((nextBallCount - 1) / 6) : Math.floor(inn.legalBalls / 6);
  const ballInOver = isLegal ? ((nextBallCount - 1) % 6) + 1 : (inn.legalBalls % 6) + 1;
  const overLabel = `${overNum}.${ballInOver}`;

  const totalRuns =
    action.extraType === 'wide' || action.extraType === 'noball'
      ? 1 + action.runsOffBat
      : action.runsOffBat;

  let label = String(action.runsOffBat);
  if (action.extraType === 'wide') label = 'WD';
  else if (action.extraType === 'noball') label = 'NB';
  else if (action.isWicket) label = 'W';

  const event: BallEvent = {
    id: `${Date.now()}_${match.ballEvents.length}`,
    innings: match.currentInnings,
    overNum,
    ballInOver,
    runsOffBat: action.runsOffBat,
    totalRuns,
    extraType: action.extraType,
    isWicket: action.isWicket,
    label,
    commentary: buildCommentary(
      overLabel,
      inn.battingTeam,
      action.runsOffBat,
      action.extraType,
      action.isWicket,
      match.ballEvents.length + totalRuns
    ),
  };

  return recomputeMatchFromEvents(match, [...match.ballEvents, event]);
}

export function undoLastDelivery(match: MatchDoc): MatchDoc {
  if (match.superOver?.active && match.superOver.ballEvents.length > 0) {
    const so = match.superOver;
    const trimmed = so.ballEvents.slice(0, -1);
    const hadSecond = trimmed.some((e) => e.innings === 2);
    return recomputeSuperOver(
      match,
      {
        ...so,
        currentInnings: hadSecond ? 2 : 1,
      },
      trimmed
    );
  }

  if (match.superOver?.active && match.superOver.ballEvents.length === 0) {
    return {
      ...match,
      status: 'super_over_break',
      winner: '',
      resultText: 'Scores Tied — 1-Over Super Over Required',
      superOver: {
        ...match.superOver,
        active: false,
        status: 'super_over_break',
        round: Math.max(0, match.superOver.round - 1),
      },
    };
  }

  if (match.ballEvents.length === 0) return match;
  const trimmed = match.ballEvents.slice(0, -1);
  const hadSecondInnings = trimmed.some((e) => e.innings === 2);
  const base: MatchDoc = {
    ...match,
    currentInnings: hadSecondInnings ? 2 : 1,
  };
  return recomputeMatchFromEvents(base, trimmed);
}

export function startSecondInnings(match: MatchDoc): MatchDoc {
  if (match.superOver?.active && match.superOver.status === 'innings_break') {
    return {
      ...match,
      status: 'live',
      superOver: {
        ...match.superOver,
        currentInnings: 2,
        status: 'live',
      },
    };
  }
  if (match.status !== 'innings_break') return match;
  return {
    ...match,
    currentInnings: 2,
    status: 'live',
  };
}

export function computeStandings(
  teams: string[],
  fixtures: TournamentFixture[]
): StandingsRow[] {
  const map = new Map<string, StandingsRow>();
  for (const t of teams) {
    map.set(t, {
      team: t,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      points: 0,
      nrr: 0,
      runsFor: 0,
      ballsFaced: 0,
      runsAgainst: 0,
      ballsBowled: 0,
    });
  }

  for (const fx of fixtures) {
    if (fx.stage !== 'league' || fx.status !== 'completed') continue;
    const bat1 = map.get(fx.innings1BattingTeam);
    const bat2 = map.get(fx.innings2BattingTeam);
    if (!bat1 || !bat2) continue;

    bat1.played += 1;
    bat2.played += 1;

    const maxBalls = fx.oversLimit * 6;
    const bat1EffectiveBalls =
      fx.innings1Wickets >= fx.wicketsLimit ? maxBalls : fx.innings1LegalBalls;
    const bat2EffectiveBalls =
      fx.innings2Wickets >= fx.wicketsLimit ? maxBalls : fx.innings2LegalBalls;

    bat1.runsFor += fx.innings1Runs;
    bat1.ballsFaced += bat1EffectiveBalls;
    bat1.runsAgainst += fx.innings2Runs;
    bat1.ballsBowled += bat2EffectiveBalls;

    bat2.runsFor += fx.innings2Runs;
    bat2.ballsFaced += bat2EffectiveBalls;
    bat2.runsAgainst += fx.innings1Runs;
    bat2.ballsBowled += bat1EffectiveBalls;

    if (fx.winner === 'TIED') {
      bat1.tied += 1;
      bat2.tied += 1;
      bat1.points += 1;
      bat2.points += 1;
    } else if (fx.winner === bat1.team) {
      bat1.won += 1;
      bat1.points += 2;
      bat2.lost += 1;
    } else if (fx.winner === bat2.team) {
      bat2.won += 1;
      bat2.points += 2;
      bat1.lost += 1;
    }
  }

  const rows = Array.from(map.values()).map((row) => {
    const forRate = row.ballsFaced > 0 ? row.runsFor / (row.ballsFaced / 6) : 0;
    const againstRate = row.ballsBowled > 0 ? row.runsAgainst / (row.ballsBowled / 6) : 0;
    const rawNrr = forRate - againstRate;
    return {
      ...row,
      nrr: Math.round(rawNrr * 1000) / 1000,
    };
  });

  // Sort by Points DESC, NRR DESC, Wins DESC, Tie-breaker wins DESC
  const tieWins = new Map<string, number>();
  for (const fx of fixtures) {
    if (fx.stage === 'tiebreaker' && fx.status === 'completed' && fx.winner && fx.winner !== 'TIED') {
      tieWins.set(fx.winner, (tieWins.get(fx.winner) || 0) + 1);
    }
  }

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (Math.abs(b.nrr - a.nrr) > 0.0001) return b.nrr - a.nrr;
    const bTie = tieWins.get(b.team) || 0;
    const aTie = tieWins.get(a.team) || 0;
    if (bTie !== aTie) return bTie - aTie;
    if (b.won !== a.won) return b.won - a.won;
    return a.team.localeCompare(b.team);
  });

  return rows;
}

/**
 * Detects any pair of winning teams (points > 0) whose Points AND NRR are identical
 * and who do not yet have a resolved tie-breaker rematch before the semi-finals.
 */
export function findPendingTieBreakers(
  standings: StandingsRow[],
  fixtures: TournamentFixture[]
): TieBreakerPair[] {
  const pairs: TieBreakerPair[] = [];
  for (let i = 0; i < standings.length; i++) {
    for (let j = i + 1; j < standings.length; j++) {
      const a = standings[i];
      const b = standings[j];
      if (a.points <= 0) continue;
      if (a.points === b.points && Math.abs(a.nrr - b.nrr) < 0.0005) {
        const hasResolvedTiebreaker = fixtures.some(
          (fx) =>
            fx.stage === 'tiebreaker' &&
            fx.status === 'completed' &&
            fx.winner !== 'TIED' &&
            ((fx.teamA === a.team && fx.teamB === b.team) ||
              (fx.teamA === b.team && fx.teamB === a.team))
        );
        if (!hasResolvedTiebreaker) {
          pairs.push({
            teamA: a.team,
            teamB: b.team,
            points: a.points,
            nrr: a.nrr,
          });
        }
      }
    }
  }
  return pairs;
}

export function getEmbedStreamUrl(rawUrl: string): { type: 'iframe' | 'link' | 'none'; url: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { type: 'none', url: '' };
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v) return { type: 'iframe', url: `https://www.youtube.com/embed/${v}` };
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'live' || parts[0] === 'shorts' || parts[0] === 'embed') && parts[1]) {
        return { type: 'iframe', url: `https://www.youtube.com/embed/${parts[1]}` };
      }
    }
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id) return { type: 'iframe', url: `https://www.youtube.com/embed/${id}` };
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { type: 'link', url: trimmed };
    }
  } catch {
    return { type: 'none', url: '' };
  }
  return { type: 'none', url: '' };
}
