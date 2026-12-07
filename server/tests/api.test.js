import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createFallbackFilmSummary,
  createFallbackPlan,
  getOverrides,
  validateInlineFilm,
} from '../routes/aiRecovery.js'
import { aggregateTrends } from '../routes/dashboard.js'

function makeEmptyTrendRows() {
  return Array.from({ length: 14 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    sleep_quality: null,
    fatigue_level: null,
    soreness_level: null,
    workout_minutes: 0,
    workout_count: 0,
  }))
}

test('readiness overrides validate ranges and normalize sore muscle groups', () => {
  assert.deepEqual(
    getOverrides({
      sleep_quality: 7,
      fatigue_level: 4,
      sore_muscles: ['Hamstrings', 'Hamstrings', 'Calves'],
      notes: 'Light tightness after practice.',
    }),
    {
      sleep_quality: 7,
      fatigue_level: 4,
      sore_muscles: ['Hamstrings', 'Calves'],
      notes: 'Light tightness after practice.',
    },
  )
  assert.equal(getOverrides({ sleep_quality: 11 }), null)
  assert.equal(getOverrides({ fatigue_level: 0 }), null)
  assert.equal(getOverrides({ sore_muscles: ['Neck'] }), null)
  assert.equal(getOverrides([]), null)
})

test('inline film validation trims content and rejects incomplete entries', () => {
  const film = validateInlineFilm({
    title: '  Third Down Review  ',
    opponent: '  Sample Opponent ',
    notes: '  Trips against Cover 3 on third-and-six. ',
    timestamps: [
      {
        time: ' Q2 04:10 ',
        observation: ' Slot receiver ran a shallow cross. ',
        correction: ' Communicate the coverage switch. ',
      },
    ],
  })

  assert.deepEqual(film, {
    title: 'Third Down Review',
    opponent: 'Sample Opponent',
    notes: 'Trips against Cover 3 on third-and-six.',
    timestamps: [
      {
        time: 'Q2 04:10',
        observation: 'Slot receiver ran a shallow cross.',
        correction: 'Communicate the coverage switch.',
      },
    ],
  })
  assert.equal(
    validateInlineFilm({ title: 'Empty', opponent: 'Opponent', notes: '  ' }),
    null,
  )
  assert.equal(
    validateInlineFilm({
      title: 'Bad timestamp',
      opponent: 'Opponent',
      notes: 'Valid notes',
      timestamps: [{ time: '00:01', observation: 4, correction: '' }],
    }),
    null,
  )
})

test('14-day trend aggregation computes daily readiness and summary values', () => {
  const rows = makeEmptyTrendRows()
  rows[7] = {
    ...rows[7],
    sleep_quality: '8',
    fatigue_level: '4',
    soreness_level: '2',
    workout_minutes: '30',
    workout_count: '1',
  }
  rows[13] = {
    ...rows[13],
    sleep_quality: '10',
    fatigue_level: '2',
    soreness_level: '1',
    workout_minutes: '45',
    workout_count: '2',
  }

  const result = aggregateTrends(rows, 'Hamstrings')

  assert.equal(result.dailyTrends.length, 14)
  assert.equal(result.dailyTrends[0].date, '2026-01-01')
  assert.equal(result.dailyTrends[7].readinessScore, 7.7)
  assert.equal(result.dailyTrends[7].label, 'Jan 8')
  assert.equal(result.dailyTrends[13].readinessScore, 9.3)
  assert.deepEqual(result.summary, {
    avgReadiness7d: 8.5,
    totalWorkouts14d: 3,
    totalMinutes14d: 75,
    topSoreArea: 'Hamstrings',
  })
  assert.equal(result.dailyTrends.some((day) => day.date.includes('T')), false)
})

test('14-day trend aggregation returns clean defaults for empty data', () => {
  const result = aggregateTrends(makeEmptyTrendRows())

  assert.equal(result.dailyTrends.length, 14)
  assert.equal(result.dailyTrends.every((day) => day.readinessScore === null), true)
  assert.equal(result.dailyTrends.every((day) => day.workoutCount === 0), true)
  assert.deepEqual(result.summary, {
    avgReadiness7d: null,
    totalWorkouts14d: 0,
    totalMinutes14d: 0,
    topSoreArea: 'None logged',
  })
})

test('recovery fallback tailors its plan to readiness and soreness', () => {
  const plan = createFallbackPlan(
    {
      sleep_quality: 4,
      fatigue_level: 8,
      sore_muscles: ['Hamstrings'],
      notes: '',
    },
    { workout_count: 5, total_minutes: 240 },
  )

  assert.equal(plan.readinessStatus, 'Recovery Focus')
  assert.match(plan.summary, /Hamstrings/)
  assert.equal(plan.mobilityDrills[0].targetArea, 'Hamstrings')
  assert.ok(plan.recoveryProtocol.some((step) => /sleep/i.test(step)))
  assert.match(plan.workloadGuidance, /low-intensity recovery/i)
})

test('film fallback identifies recorded tendencies and timestamp coaching points', () => {
  const film = validateInlineFilm({
    title: 'Third Down Review',
    opponent: 'Sample Opponent',
    notes: 'On 3rd-and-6, the offense used trips against Cover 3.',
    timestamps: [
      {
        time: 'Q2 04:10',
        observation: 'Trips formation on 3rd-and-6 against Cover 3.',
        correction: 'Communicate the coverage switch and match the shallow cross.',
      },
    ],
  })
  const summary = createFallbackFilmSummary(film)

  assert.match(summary.executiveSummary, /Sample Opponent/)
  assert.ok(summary.opponentTendencies.some((item) => /3rd and 6/i.test(item)))
  assert.ok(summary.opponentTendencies.some((item) => /trips/i.test(item)))
  assert.equal(summary.keyTimestamps[0].time, 'Q2 04:10')
  assert.match(summary.keyTimestamps[0].takeaway, /shallow cross/)
  assert.ok(summary.practiceFocusAreas.some((item) => /coverage switch/i.test(item)))
})
