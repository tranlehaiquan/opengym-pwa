import { describe, expect, it } from 'vitest'
import {
  applyPostWorkoutFeedback,
  defaultActionForFeeling,
  restDaysForAction,
} from './post-workout.js'
import { effectiveRoutineIds, nextTrainingDay } from './history.js'
import { mergeStates } from './sync-merge.js'

const baseState = () => ({
  unit: 'kg',
  routines: [{ id: 'r1', name: 'Push A', ex: [{ id: '0025', sets: 3, reps: 5, weight: 60 }] }],
  week: { 0: ['r1'], 1: ['r1'], 2: ['r1'], 3: ['r1'], 4: ['r1'], 5: ['r1'], 6: ['r1'] },
  dayPlan: {},
  workouts: [{ id: 'w1', d: '2026-10-05', start: 1000, end: 2000, entries: [] }],
})

describe('post-workout feeling & rest-day scheduling', () => {
  it('maps feelings to default actions and rest-day counts', () => {
    expect(defaultActionForFeeling('strong')).toBe('increase')
    expect(defaultActionForFeeling('good')).toBe('keep')
    expect(defaultActionForFeeling('tired')).toBe('rest1')
    expect(defaultActionForFeeling('exhausted')).toBe('rest2')
    expect(restDaysForAction('increase')).toBe(0)
    expect(restDaysForAction('keep')).toBe(0)
    expect(restDaysForAction('rest1')).toBe(1)
    expect(restDaysForAction('rest2')).toBe(2)
  })

  it('schedules 1 or 2 rest days in S.dayPlan and updates effectiveRoutineIds + nextTrainingDay', () => {
    const st = baseState()
    const w = applyPostWorkoutFeedback(st, 'w1', { feeling: 'exhausted', action: 'rest2' }, 5000)
    expect(w.feeling).toBe('exhausted')
    expect(w.postAction).toBe('rest2')
    expect(w.restDates).toEqual(['2026-10-06', '2026-10-07'])
    expect(w._ts).toBe(5000)
    expect(st.dayPlan).toEqual({ '2026-10-06': 'rest', '2026-10-07': 'rest' })

    expect(effectiveRoutineIds(st, '2026-10-06', '2026-10-05')).toEqual([])
    expect(effectiveRoutineIds(st, '2026-10-07', '2026-10-05')).toEqual([])
    expect(effectiveRoutineIds(st, '2026-10-08', '2026-10-05')).toEqual(['r1'])
    expect(nextTrainingDay(st, '2026-10-05')?.iso).toBe('2026-10-08')
  })

  it('works in queue / rotation mode too without dropping sessions', () => {
    const st = {
      ...baseState(),
      week: {},
      queue: { ids: ['r1'], since: 3000, startsOn: '2026-10-06', label: 'Push loop' },
    }
    applyPostWorkoutFeedback(st, 'w1', { feeling: 'tired', action: 'rest1' })
    expect(effectiveRoutineIds(st, '2026-10-06', '2026-10-06')).toEqual([])
    expect(effectiveRoutineIds(st, '2026-10-07', '2026-10-07')).toEqual(['r1'])
  })

  it('reverts only its own auto-rest dates when switching to keep/increase, preserving manual overrides and logged days', () => {
    const st = baseState()
    st.dayPlan['2026-10-06'] = 'rest' // pre-existing manual rest day
    st.workouts.push({ id: 'w2', d: '2026-10-07', start: 3000, end: 4000, entries: [] })

    // Asking for 2 rest days starting 2026-10-06 skips 10-06 (manual) and 10-07 (already logged)
    applyPostWorkoutFeedback(st, 'w1', { feeling: 'exhausted', action: 'rest2' })
    expect(st.workouts[0].restDates).toBeUndefined()
    expect(st.dayPlan['2026-10-06']).toBe('rest')
    expect(st.dayPlan['2026-10-07']).toBeUndefined()

    // Now test a clean 2-day rest followed by toggling back to good/keep
    const st2 = baseState()
    st2.dayPlan['2026-10-06'] = 'rest' // pre-existing manual rest
    applyPostWorkoutFeedback(st2, 'w1', { feeling: 'exhausted', action: 'rest2' })
    expect(st2.workouts[0].restDates).toEqual(['2026-10-07'])
    applyPostWorkoutFeedback(st2, 'w1', { feeling: 'good', action: 'keep' })
    expect(st2.dayPlan['2026-10-06']).toBe('rest') // preserved!
    expect(st2.dayPlan['2026-10-07']).toBeUndefined() // reverted!
    expect(st2.workouts[0].restDates).toBeUndefined()
  })

  it('supports applyRest: false for historical edits without modifying S.dayPlan', () => {
    const st = baseState()
    applyPostWorkoutFeedback(st, 'w1', { feeling: 'tired', action: 'rest1', applyRest: false })
    expect(st.workouts[0].feeling).toBe('tired')
    expect(st.workouts[0].postAction).toBe('rest1')
    expect(st.dayPlan).toEqual({})
  })

  it('clears feedback when feeling is null and merges cleanly via sync-merge', () => {
    const st = baseState()
    applyPostWorkoutFeedback(st, 'w1', { feeling: 'strong' }, 6000)
    const older = baseState()
    const merged = mergeStates(st, older)
    expect(merged.workouts[0].feeling).toBe('strong')
    expect(merged.workouts[0].postAction).toBe('increase')

    applyPostWorkoutFeedback(st, 'w1', { feeling: null }, 7000)
    expect(st.workouts[0].feeling).toBeUndefined()
    expect(st.workouts[0].postAction).toBeUndefined()
  })
})
