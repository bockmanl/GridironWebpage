import { Router } from 'express'
import pool from '../src/db/pool.js'

/*
 * AI-assisted scaffolding: the 14-day aggregation logic was reviewed and tested
 * against the dashboard response contract.
 */
const router = Router()
const demoUserId = '00000000-0000-0000-0000-000000000001'
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function roundOne(value) {
  return value === null || value === undefined
    ? null
    : Math.round(Number(value) * 10) / 10
}

function toShortDate(date) {
  const [, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2020, month - 1, day, 12)))
}

export function aggregateTrends(rows, topSoreArea = 'None logged') {
  const dailyTrends = rows.map((row) => {
    const sleepQuality = roundOne(row.sleep_quality)
    const fatigueLevel = roundOne(row.fatigue_level)
    const sorenessLevel = roundOne(row.soreness_level)
    const readinessScore =
      sleepQuality === null || fatigueLevel === null
        ? null
        : roundOne(
            Math.max(
              1,
              Math.min(
                10,
                (sleepQuality + (11 - fatigueLevel) + (10 - (sorenessLevel ?? 0))) / 3,
              ),
            ),
          )
    return {
      date: row.date,
      label: toShortDate(row.date),
      readinessScore,
      sleepQuality,
      fatigueLevel,
      sorenessLevel,
      workoutMinutes: Number(row.workout_minutes ?? 0),
      workoutCount: Number(row.workout_count ?? 0),
    }
  })
  const lastSevenDays = dailyTrends
    .slice(-7)
    .filter((trend) => trend.readinessScore !== null)
  const avgReadiness7d = lastSevenDays.length
    ? roundOne(
        lastSevenDays.reduce((sum, trend) => sum + trend.readinessScore, 0) /
          lastSevenDays.length,
      )
    : null

  return {
    dailyTrends,
    summary: {
      avgReadiness7d,
      totalWorkouts14d: dailyTrends.reduce(
        (sum, trend) => sum + trend.workoutCount,
        0,
      ),
      totalMinutes14d: dailyTrends.reduce(
        (sum, trend) => sum + trend.workoutMinutes,
        0,
      ),
      topSoreArea: topSoreArea ?? 'None logged',
    },
  }
}

router.get('/trends', async (request, response, next) => {
  const requestedUserId = request.query.userId
  let userId = demoUserId
  if (requestedUserId !== undefined) {
    if (requestedUserId === '1') {
      userId = demoUserId
    } else if (
      typeof requestedUserId === 'string' &&
      uuidPattern.test(requestedUserId)
    ) {
      userId = requestedUserId
    } else {
      return response.status(400).json({ error: 'userId must be 1 or a valid user ID.' })
    }
  }

  try {
    const [trendResult, soreAreaResult] = await Promise.all([
      pool.query(
        `WITH days AS (
           SELECT generate_series(
             CURRENT_DATE - INTERVAL '13 days',
             CURRENT_DATE,
             INTERVAL '1 day'
           )::date AS day
         )
         SELECT
           to_char(days.day, 'YYYY-MM-DD') AS date,
           readiness.sleep_quality,
           readiness.fatigue_level,
           readiness.soreness_level,
           workouts.workout_minutes,
           workouts.workout_count
         FROM days
         LEFT JOIN LATERAL (
           SELECT
             AVG(sleep_quality)::float8 AS sleep_quality,
             AVG(fatigue_level)::float8 AS fatigue_level,
             AVG(COALESCE(cardinality(sore_muscles), 0))::float8 AS soreness_level
           FROM readiness_logs
           WHERE user_id = $1
             AND logged_at >= days.day::timestamp
             AND logged_at < days.day::timestamp + INTERVAL '1 day'
         ) AS readiness ON TRUE
         LEFT JOIN LATERAL (
           SELECT
             COALESCE(SUM(duration_minutes), 0)::int AS workout_minutes,
             COUNT(*)::int AS workout_count
           FROM workouts
           WHERE user_id = $1
             AND started_at >= days.day::timestamp
             AND started_at < days.day::timestamp + INTERVAL '1 day'
         ) AS workouts ON TRUE
         ORDER BY days.day`,
        [userId],
      ),
      pool.query(
        `SELECT sore_area, COUNT(*)::int AS area_count
         FROM readiness_logs
         CROSS JOIN LATERAL unnest(COALESCE(sore_muscles, '{}'::text[])) AS sore_area
         WHERE user_id = $1
           AND logged_at >= CURRENT_DATE - INTERVAL '13 days'
           AND logged_at < CURRENT_DATE + INTERVAL '1 day'
         GROUP BY sore_area
         ORDER BY area_count DESC, sore_area ASC
         LIMIT 1`,
        [userId],
      ),
    ])

    return response.json(
      aggregateTrends(
        trendResult.rows,
        soreAreaResult.rows[0]?.sore_area ?? 'None logged',
      ),
    )
  } catch (error) {
    return next(error)
  }
})

export default router
