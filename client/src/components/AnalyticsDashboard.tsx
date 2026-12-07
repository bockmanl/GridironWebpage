import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { apiRequest } from '../api'
import './AnalyticsDashboard.css'

interface DailyTrend {
  date: string
  dateLabel: string
  readinessScore: number | null
  sleepQuality: number | null
  fatigueLevel: number | null
  sorenessLevel: number | null
  workoutMinutes: number
  workoutCount: number
}

interface DashboardTrends {
  dailyTrends: DailyTrend[]
  summary: {
    avgReadiness7d: number | null
    totalWorkouts14d: number
    totalMinutes14d: number
    topSoreArea: string
  }
}

const recoveryLines = [
  { key: 'readinessScore', name: 'Readiness', color: '#6546b8' },
  { key: 'sleepQuality', name: 'Sleep quality', color: '#4d9b78' },
  { key: 'fatigueLevel', name: 'Fatigue', color: '#d99a3d' },
  { key: 'sorenessLevel', name: 'Soreness', color: '#d66c7b' },
] as const

function AnalyticsDashboard() {
  const [dashboard, setDashboard] = useState<DashboardTrends | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryToken, setRetryToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    void apiRequest<DashboardTrends>('/api/dashboard/trends')
      .then((result) => {
        if (cancelled) return
        setDashboard(result)
        setError('')
      })
      .catch((requestError: unknown) => {
        if (!cancelled) {
          setError(requestError instanceof Error ? requestError.message : 'Could not load recovery trends.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [retryToken])

  const hasEntries = dashboard?.dailyTrends.some(
    (day) => day.readinessScore !== null || day.workoutCount > 0,
  ) ?? false

  return (
    <div className="analytics-dashboard page-stack">
      <section className="page-hero analytics-hero">
        <p className="eyebrow">RECOVERY / TRAINING INSIGHTS</p>
        <h1>Small trends. Stronger seasons.</h1>
        <p>See how your readiness, soreness, and training load are moving over the last two weeks.</p>
        <span className="analytics-window-badge">LAST 14 DAYS</span>
      </section>

      {loading ? (
        <div className="analytics-loading" role="status" aria-live="polite">
          <span className="analytics-spinner" aria-hidden="true" />
          <span>Loading your recovery trends...</span>
        </div>
      ) : error ? (
        <div className="analytics-error notice error-notice" role="alert">
          <span>{error}</span>
          <button
            className="secondary-button compact-button"
            type="button"
            onClick={() => {
              setError('')
              setLoading(true)
              setRetryToken((current) => current + 1)
            }}
          >
            Try again
          </button>
        </div>
      ) : dashboard ? (
        <>
          <section className="analytics-kpi-grid" aria-label="14-day summary">
            <article className="analytics-kpi-card">
              <span className="analytics-kpi-icon readiness-icon" aria-hidden="true">✦</span>
              <p>7-DAY AVG READINESS</p>
              <strong>{dashboard.summary.avgReadiness7d ?? '—'}<small>/ 10</small></strong>
              <span className="analytics-kpi-caption">Based on your latest check-ins</span>
            </article>
            <article className="analytics-kpi-card">
              <span className="analytics-kpi-icon workout-icon" aria-hidden="true">↗</span>
              <p>14-DAY WORKOUTS</p>
              <strong>{dashboard.summary.totalWorkouts14d}</strong>
              <span className="analytics-kpi-caption">Sessions logged</span>
            </article>
            <article className="analytics-kpi-card">
              <span className="analytics-kpi-icon volume-icon" aria-hidden="true">◷</span>
              <p>TRAINING VOLUME</p>
              <strong>{dashboard.summary.totalMinutes14d}<small> min</small></strong>
              <span className="analytics-kpi-caption">Total training time</span>
            </article>
            <article className="analytics-kpi-card">
              <span className="analytics-kpi-icon soreness-icon" aria-hidden="true">◎</span>
              <p>PRIMARY SORENESS FOCUS</p>
              <strong className="analytics-kpi-area">{dashboard.summary.topSoreArea}</strong>
              <span className="analytics-kpi-caption">Most selected muscle group</span>
            </article>
          </section>

          {!hasEntries && (
            <section className="analytics-empty" role="status">
              <span className="analytics-empty-mark" aria-hidden="true">+</span>
              <strong>Your trend line starts with a check-in.</strong>
              <p>
                Log readiness and workouts in Recovery &amp; Workouts to see your daily recovery
                and training patterns here.
              </p>
            </section>
          )}

          <section className="analytics-chart-grid" aria-label="Recovery and training charts">
            <article className="analytics-chart-card">
              <div className="analytics-chart-heading">
                <div>
                  <p className="eyebrow">DAILY RECOVERY</p>
                  <h2>14-Day Recovery Trend</h2>
                </div>
                <span className="analytics-chart-icon" aria-hidden="true">⌁</span>
              </div>
              <div className="analytics-chart-frame">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dashboard.dailyTrends} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                    <CartesianGrid stroke="#eeebf3" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tickLine={false}
                      axisLine={false}
                      interval={1}
                      tick={{ fill: '#777487', fontSize: 10 }}
                    />
                    <YAxis
                      domain={[0, 10]}
                      ticks={[0, 2, 4, 6, 8, 10]}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: '#777487', fontSize: 10 }}
                    />
                    <Tooltip
                      labelFormatter={(label) => `Date: ${label}`}
                      contentStyle={{
                        border: '1px solid #e8e5ef',
                        borderRadius: 10,
                        boxShadow: '0 8px 24px rgba(38, 31, 65, 0.1)',
                      }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      height={34}
                      iconType="circle"
                      wrapperStyle={{ fontSize: 11, paddingTop: 6 }}
                    />
                    {recoveryLines.map((line) => (
                      <Line
                        key={line.key}
                        type="monotone"
                        dataKey={line.key}
                        name={line.name}
                        stroke={line.color}
                        strokeWidth={2.5}
                        dot={{ r: 2 }}
                        activeDot={{ r: 4 }}
                        connectNulls={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="analytics-chart-card">
              <div className="analytics-chart-heading">
                <div>
                  <p className="eyebrow">DAILY TRAINING LOAD</p>
                  <h2>14-Day Training Volume</h2>
                </div>
                <span className="analytics-chart-icon workout-chart-icon" aria-hidden="true">▥</span>
              </div>
              <div className="analytics-chart-frame">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashboard.dailyTrends} margin={{ top: 8, right: 8, bottom: 4, left: -12 }}>
                    <CartesianGrid stroke="#eeebf3" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tickLine={false}
                      axisLine={false}
                      interval={1}
                      tick={{ fill: '#777487', fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="minutes"
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                      tick={{ fill: '#777487', fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="sessions"
                      orientation="right"
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                      width={28}
                      tick={{ fill: '#777487', fontSize: 10 }}
                    />
                    <Tooltip
                      labelFormatter={(label) => `Date: ${label}`}
                      contentStyle={{
                        border: '1px solid #e8e5ef',
                        borderRadius: 10,
                        boxShadow: '0 8px 24px rgba(38, 31, 65, 0.1)',
                      }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      height={34}
                      iconType="circle"
                      wrapperStyle={{ fontSize: 11, paddingTop: 6 }}
                    />
                    <Bar
                      yAxisId="minutes"
                      dataKey="workoutMinutes"
                      name="Minutes"
                      fill="#6546b8"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={18}
                    />
                    <Bar
                      yAxisId="sessions"
                      dataKey="workoutCount"
                      name="Sessions"
                      fill="#4d9b78"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={18}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>
          </section>
        </>
      ) : null}
    </div>
  )
}

export default AnalyticsDashboard
