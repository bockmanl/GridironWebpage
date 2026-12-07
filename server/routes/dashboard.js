import { Router } from 'express'
import pool from '../src/db/pool.js'

const router = Router()
const userId = '00000000-0000-0000-0000-000000000001'

const dailyTrendsQuery = `
  WITH date_window AS (
    SELECT generate_series(
      CURRENT_DATE - INTERVAL '13 days',
      CURRENT_DATE,
      INTERVAL '1 day'
    )::date AS day
  ),
  readiness_by_day AS (
    SELECT
      logged_at::date AS day,
      AVG(readiness_score)::numeric AS stored_readiness_score,
      AVG(sleep_quality)::numeric AS sleep_quality,
      AVG(fatigue_level)::numeric AS fatigue_level,
      -- Convert six selected muscle groups to a 0-10 fallback soreness level.
      AVG(
        COALESCE(
          soreness_level::numeric,
          cardinality(COALESCE(sore_muscles, ARRAY[]::text[])) * 10.0 / 6
        )
      )::numeric AS soreness_level
    FROM readiness_logs
    WHERE user_id = $1
      AND logged_at >= CURRENT_DATE - INTERVAL '13 days'
      AND logged_at < CURRENT_DATE + INTERVAL '1 day'
    GROUP BY logged_at::date
  ),
  workouts_by_day AS (
    SELECT
      started_at::date AS day,
      COUNT(*)::integer AS workout_count,
      COALESCE(SUM(duration_minutes), 0)::integer AS workout_minutes
    FROM workouts
    WHERE user_id = $1
      AND started_at >= CURRENT_DATE - INTERVAL '13 days'
      AND started_at < CURRENT_DATE + INTERVAL '1 day'
    GROUP BY started_at::date
  )
  SELECT
    TO_CHAR(date_window.day, 'YYYY-MM-DD') AS date,
    readiness_by_day.stored_readiness_score,
    readiness_by_day.sleep_quality,
    readiness_by_day.fatigue_level,
    readiness_by_day.soreness_level,
    COALESCE(workouts_by_day.workout_minutes, 0) AS workout_minutes,
    COALESCE(workouts_by_day.workout_count, 0) AS workout_count
  FROM date_window
  LEFT JOIN readiness_by_day ON readiness_by_day.day = date_window.day
  LEFT JOIN workouts_by_day ON workouts_by_day.day = date_window.day
  ORDER BY date_window.day
`

const topSoreAreaQuery = `
  SELECT sore_area AS area
  FROM readiness_logs
  CROSS JOIN LATERAL unnest(COALESCE(sore_muscles, ARRAY[]::text[])) AS muscles(sore_area)
  WHERE user_id = $1
    AND logged_at >= CURRENT_DATE - INTERVAL '13 days'
    AND logged_at < CURRENT_DATE + INTERVAL '1 day'
  GROUP BY sore_area
  ORDER BY COUNT(*) DESC, sore_area ASC
  LIMIT 1
`

function numberOrNull(value) {
  if (value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function roundToOne(value) {
  return Math.round(value * 10) / 10
}

function roundedNumberOrNull(value) {
  const number = numberOrNull(value)
  return number === null ? null : roundToOne(number)
}

function readinessScore(row) {
  const storedScore = numberOrNull(row.stored_readiness_score)
  if (storedScore !== null) return roundToOne(storedScore)

  const sleepQuality = numberOrNull(row.sleep_quality)
  const fatigueLevel = numberOrNull(row.fatigue_level)
  const sorenessLevel = numberOrNull(row.soreness_level)
  const components = [
    sleepQuality,
    fatigueLevel === null ? null : 11 - fatigueLevel,
    sorenessLevel === null ? null : 10 - sorenessLevel,
  ].filter((value) => value !== null)

  if (!components.length) return null
  return roundToOne(components.reduce((total, value) => total + value, 0) / components.length)
}

function shortDateLabel(date) {
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)))
}

router.get('/trends', async (_request, response, next) => {
  try {
    const [dailyResult, soreAreaResult] = await Promise.all([
      pool.query(dailyTrendsQuery, [userId]),
      pool.query(topSoreAreaQuery, [userId]),
    ])

    const dailyTrends = dailyResult.rows.map((row) => ({
      date: row.date,
      dateLabel: shortDateLabel(row.date),
      readinessScore: readinessScore(row),
      sleepQuality: roundedNumberOrNull(row.sleep_quality),
      fatigueLevel: roundedNumberOrNull(row.fatigue_level),
      sorenessLevel: roundedNumberOrNull(row.soreness_level),
      workoutMinutes: Number(row.workout_minutes),
      workoutCount: Number(row.workout_count),
    }))

    const readinessScores7d = dailyTrends
      .slice(-7)
      .map((day) => day.readinessScore)
      .filter((score) => score !== null)
    const avgReadiness7d = readinessScores7d.length
      ? roundToOne(readinessScores7d.reduce((total, score) => total + score, 0) / readinessScores7d.length)
      : null

    return response.json({
      dailyTrends,
      summary: {
        avgReadiness7d,
        totalWorkouts14d: dailyTrends.reduce((total, day) => total + day.workoutCount, 0),
        totalMinutes14d: dailyTrends.reduce((total, day) => total + day.workoutMinutes, 0),
        topSoreArea: soreAreaResult.rows[0]?.area ?? 'None logged',
      },
    })
  } catch (error) {
    return next(error)
  }
})

export default router
