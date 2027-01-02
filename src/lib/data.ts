import { mergeAllowed } from './allowed'
import { useQuery } from '@tanstack/react-query'
import { ids } from './supabase'
import { fetchAll } from './fetchAll'
import { OFFLINE } from './powersync'
import { useAllowedValuesLocal, useEnrollmentsLocal, useSetupLocal } from './local'

export type Lang = 'en' | 'hi' | 'ta' | 'as'
export type Option = { value: string; label: string }
type AllowedRow = { list_name: string; value: string; label_en: string; label_hi: string | null; label_ta: string | null; label_as: string | null; sort_order: number | null; client_id: string | null; is_active: boolean | null }

/** Without generated types, supabase-js can't tell one-to-one embeds from lists, so results are cast here. */
function unwrap<T>(r: { data: unknown; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

/** Dropdown choices for the given lists, in the chosen language (English when a label is missing). */
function useAllowedValuesOnline(lists: string[], lang: Lang) {
  const q = useQuery({
    queryKey: ['allowed_value', lists.join(',')],
    queryFn: async () => mergeAllowed(unwrap<AllowedRow[]>(await ids().from('allowed_value')
      .select('list_name, value, label_en, label_hi, label_ta, label_as, sort_order, client_id, is_active')
      .in('list_name', lists).order('sort_order'))),
    staleTime: 60 * 60 * 1000,
  })
  const options = (list: string): Option[] =>
    (q.data ?? []).filter(r => r.list_name === list)
      .map(r => ({ value: r.value, label: (lang !== 'en' && r[`label_${lang}`]) || r.label_en }))
  const label = (list: string, value: string | null | undefined) =>
    value ? options(list).find(o => o.value === value)?.label ?? value : '—'
  return { ...q, options, label }
}

export type Period = { id: string; name: string; period_type: string; start_date: string; end_date: string }
export type Site = { id: string; name: string }
export type Cohort = { id: string; name: string; site_id: string; grade: string | null; time_period_id: string; program_id: string | null }

/** Programs, sites, academic years and groups for the signed-in client. */
function useSetupOnline(clientId: string | undefined) {
  return useQuery({
    enabled: !!clientId,
    queryKey: ['setup', clientId],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const [periods, sites, cohorts, programs] = await Promise.all([
        ids().from('time_period').select('id, name, period_type, start_date, end_date').eq('client_id', clientId!).order('start_date'),
        ids().from('site').select('id, name').eq('client_id', clientId!).eq('status', 'active').order('name'),
        ids().from('cohort').select('id, name, site_id, grade, time_period_id, program_id').eq('client_id', clientId!).order('name'),
        ids().from('program').select('id, name').eq('client_id', clientId!).order('name'),
      ])
      const p = unwrap<Period[]>(periods)
      const today = new Date().toISOString().slice(0, 10)
      const years = p.filter(x => x.period_type === 'academic_year')
      const currentYear = years.find(x => x.start_date <= today && today <= x.end_date) ?? years.at(-1) ?? null
      return {
        periods: p, years, currentYear,
        sites: unwrap<Site[]>(sites),
        cohorts: unwrap<Cohort[]>(cohorts),
        programs: unwrap<{ id: string; name: string }[]>(programs),
      }
    },
  })
}

export type EnrollmentRow = {
  id: string; status: string; stage: string; grade: string | null; enrolled_on: string | null; cohort_id: string | null
  person: { id: string; external_id: string | null; gender: string | null; birth_year: number | null; site_id: string | null; person_pii: { full_name: string | null } | null }
}

/** Beneficiary enrollments for one year: the phone only loads the chosen period. */
function useEnrollmentsOnline(clientId: string | undefined, periodId: string | undefined) {
  return useQuery({
    enabled: !!clientId && !!periodId,
    queryKey: ['enrollments', clientId, periodId],
    queryFn: () => fetchAll<EnrollmentRow>((from, to) => ids().from('enrollment')
      .select('id, status, stage, grade, enrolled_on, cohort_id, person:person_id(id, external_id, gender, birth_year, site_id, person_pii(full_name))', { count: 'exact' })
      .eq('client_id', clientId!).eq('time_period_id', periodId!).eq('role', 'beneficiary')
      .order('enrolled_on', { ascending: false }).order('id').range(from, to)),
  })
}

export const fmtDate = (d: string | null | undefined) => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

// Offline mode reads the on-device copy; otherwise Supabase directly. Chosen once at build time, so hook order never changes.
export const useAllowedValues = OFFLINE ? useAllowedValuesLocal : useAllowedValuesOnline
export const useSetup = OFFLINE ? useSetupLocal : useSetupOnline
export const useEnrollments = OFFLINE ? useEnrollmentsLocal : useEnrollmentsOnline
