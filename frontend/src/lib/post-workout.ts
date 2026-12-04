// @ts-nocheck
// Post-workout "How did you feel?" check-in and next-day adjustments.
//
// Stored directly on the finished workout (`w.feeling`, `w.postAction`, `w.restDates`) so
// field-by-field sync (sync-merge.js) merges it cleanly without new sync maps. Progression reads
// `w.postAction` from the last session (progression.js), and scheduled rest days sit in
// `S.dayPlan[iso] = 'rest'` so Weekly plans, Rotations/Queues, Home, Calendar, Widgets and
// missed-day nudges all respect them uniformly.
import { isoOf } from './format.js'
import { stampWorkout } from './sync-merge.js'
import { sameWorkout } from './workout-date.js'

export type PostWorkoutFeeling = 'strong' | 'good' | 'tired' | 'exhausted'
export type PostWorkoutAction = 'increase' | 'keep' | 'rest1' | 'rest2'

export const POST_WORKOUT_FEELINGS = [
  { id: 'strong', label: 'Strong', icon: 'bolt', color: 'var(--green)', defaultAction: 'increase' },
  { id: 'good', label: 'Good', icon: 'checkCircle', color: 'var(--acc)', defaultAction: 'keep' },
  { id: 'tired', label: 'Tired', icon: 'moon', color: 'var(--orange)', defaultAction: 'rest1' },
  { id: 'exhausted', label: 'Beat up', icon: 'warning', color: 'var(--red)', defaultAction: 'rest2' },
] as const

export const POST_WORKOUT_ACTIONS = [
  { id: 'increase', label: 'Increase next time', restDays: 0 },
  { id: 'keep', label: 'Keep plan', restDays: 0 },
  { id: 'rest1', label: 'Rest 1 day', restDays: 1 },
  { id: 'rest2', label: 'Rest 2 days', restDays: 2 },
] as const

const FEELING_BY_ID = Object.fromEntries(POST_WORKOUT_FEELINGS.map(f => [f.id, f]))
const ACTION_BY_ID = Object.fromEntries(POST_WORKOUT_ACTIONS.map(a => [a.id, a]))
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return isoOf(d)
}

export const isPostWorkoutFeeling = (v: unknown): v is PostWorkoutFeeling =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(FEELING_BY_ID, v)

export const isPostWorkoutAction = (v: unknown): v is PostWorkoutAction =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(ACTION_BY_ID, v)

export const feelingMeta = (feeling: unknown) =>
  isPostWorkoutFeeling(feeling) ? FEELING_BY_ID[feeling] : null

export const actionMeta = (action: unknown) =>
  isPostWorkoutAction(action) ? ACTION_BY_ID[action] : null

export function defaultActionForFeeling(feeling: unknown): PostWorkoutAction {
  return feelingMeta(feeling)?.defaultAction ?? 'keep'
}

export function restDaysForAction(action: unknown): number {
  return actionMeta(action)?.restDays ?? 0
}

/**
 * Record the user's post-workout feeling and apply (or revert) any scheduled rest days in
 * `S.dayPlan`. Mutates `S` in place inside `useStore.update(s => ...)`.
 *
 * When `applyRest` is true (live finish flow), switching from Rest 1–2 days back to Keep/Increase
 * removes only the `'rest'` entries in `S.dayPlan` that this check-in wrote (`rec.restDates`),
 * leaving pre-existing manual overrides and logged workouts intact.
 */
export function applyPostWorkoutFeedback(
  S: any,
  workout: any,
  { feeling, action, applyRest = true }: { feeling: PostWorkoutFeeling | null; action?: PostWorkoutAction | null; applyRest?: boolean },
  now = Date.now(),
) {
  if (!S || !Array.isArray(S.workouts) || !workout) return null
  const target = typeof workout === 'object' ? workout : { id: workout }
  const rec = S.workouts.find(x => x && sameWorkout(x, target))
  if (!rec) return null

  if (applyRest && S.dayPlan && typeof S.dayPlan === 'object' && Array.isArray(rec.restDates)) {
    for (const iso of rec.restDates) {
      if (S.dayPlan[iso] === 'rest') delete S.dayPlan[iso]
    }
  }

  if (feeling == null) {
    delete rec.feeling
    delete rec.postAction
    if (applyRest) delete rec.restDates
    stampWorkout(rec, now)
    return rec
  }

  if (!isPostWorkoutFeeling(feeling)) return null
  const nextAction = isPostWorkoutAction(action) ? action : defaultActionForFeeling(feeling)
  rec.feeling = feeling
  rec.postAction = nextAction

  if (applyRest) {
    const days = restDaysForAction(nextAction)
    const added: string[] = []
    if (days > 0 && typeof rec.d === 'string' && ISO_RE.test(rec.d)) {
      if (!S.dayPlan || typeof S.dayPlan !== 'object') S.dayPlan = {}
      const loggedDays = new Set(S.workouts.map(w => w?.d).filter(Boolean))
      for (let i = 1; i <= days; i++) {
        const iso = addDays(rec.d, i)
        if (S.dayPlan[iso] !== undefined || loggedDays.has(iso)) continue
        S.dayPlan[iso] = 'rest'
        added.push(iso)
      }
    }
    if (added.length) rec.restDates = added
    else delete rec.restDates
  }

  stampWorkout(rec, now)
  return rec
}
