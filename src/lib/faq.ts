import 'server-only';
// Official AI Week content for the Google Chat assistant. Built from the same source the site renders,
// so the assistant answers from exactly what the site shows. Served at GET /api/faq.
// §1: the site is games only; the schedule and booth bookings live on the booking platform (BOOKING_URL).
import { ACTIVITIES, DAYS, GAMES, KIND_LABEL, SITE, formatWindow, getDay } from './event';
import { CHALLENGE_POINTS_LABEL as CHALLENGE_POINTS, DAILY_CHAMPION, GAME_MAX_POINTS, GAME_POINTS_LABELS, SOLUTION_TOOL_LABEL, VP_POINTS, type SolutionTool } from './points';
import { BOOKING_URL, HOT_SEAT_CLOSES_AT } from './windows';


export function buildFaq() {
  const schedule = ACTIVITIES.filter((a) => a.dayNumber !== null).map((a) => {
    const day = getDay(a.dayNumber)!;
    return {
      id: a.id,
      day: `${day.weekday} ${day.date}`,
      time: `${formatWindow(a)}${a.start ? ' IST' : ''}`,
      item: a.name,
      type: KIND_LABEL[a.kind],
      details: [a.note, a.description].filter(Boolean).join(' '),
    };
  });
  return {
    event: { name: SITE.name, subtitle: SITE.subtitle, dates: SITE.dates, timezone: 'IST', tagline: SITE.tagline, contact: SITE.contact },
    days: DAYS.map((d) => ({ day: `${d.weekday} ${d.date}` })),
    schedule,
    scheduleAndBookings: BOOKING_URL || null,
    gameNights: {
      rule: `Each game opens at 21:30 and closes at 16:00 the next day (The Hot Seat on Friday closes at ${HOT_SEAT_CLOSES_AT} the same night). Play solo, from your desk, any time in that window.`,
      games: schedule.filter((s) => s.type === KIND_LABEL.game),
    },
    dailyChallenge: {
      rule: 'One per day, Mon–Thu: 5 quick questions, 30 seconds each, one try. Monday’s unlocks when the kickoff ends; Tue–Thu at 6:00 pm. Each closes at 4:00 pm the next day.',
      points: CHALLENGE_POINTS,
    },
    points: {
      dailyChallenge: CHALLENGE_POINTS,
      gameNights: `Each game turns how well you did into 0–${GAME_MAX_POINTS} points (not your rank).`,
      perGame: GAMES.map((g) => ({ game: g.name, points: GAME_POINTS_LABELS[g.id] })),
      notPoints: 'Booth visits and the kickoff earn no individual points.',
      vpBoard: {
        rule: 'VP points are separate from individual points. Game and challenge points do not roll up.',
        boothScan: `${VP_POINTS.scan} per new booth QR scan by a lead, manager, director or VP, to their VP.`,
        solutions: Object.entries(VP_POINTS.solution).map(([t, n]) => `${SOLUTION_TOOL_LABEL[t as SolutionTool]}: ${n}`),
        boothBaseline: `${VP_POINTS.baseline} per solution built before AI Week, to its owner VP.`,
      },
    },
    awards: [
      { award: 'Top 3 on the leaderboard', rule: 'The 3 people with the most points across the week.' },
      { award: 'Daily Champion (Mon–Thu)', rule: DAILY_CHAMPION.rule },
      { award: 'Game Champions', rule: `The top scorer on each of the ${GAMES.length} games (raw game score; on a tie, whoever got there first).` },
      { award: 'Best Team Commitment', rule: 'Coming in January: awarded at the 30-day check to the team that moved the most adopted solutions into use.' },
    ],
    awardsAnnounced: 'Friday 11 December',
  };
}
