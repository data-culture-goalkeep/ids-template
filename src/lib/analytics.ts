import posthog from 'posthog-js'

/**
 * Usage analytics and error tracking (PostHog, US cloud). Personal data stays out:
 * - text on the page, element attributes and form inputs are masked, so names and phone numbers never leave the device;
 * - session recording is off;
 * - staff are identified by their IDS user ID, with client and roles, never their email;
 * - page addresses keep only the path (/participant/<record id>), so "who opened which record" is answerable without names.
 * With no key set (local development, previews without the variable), nothing is sent.
 */
const key = import.meta.env.VITE_POSTHOG_KEY as string | undefined
const host = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ?? 'https://us.i.posthog.com'
let on = false

export function initAnalytics() {
  if (!key || on) return
  posthog.init(key, {
    api_host: host,
    defaults: '2025-05-24',
    capture_pageview: 'history_change',
    person_profiles: 'identified_only',
    autocapture: true,
    mask_all_text: true,
    mask_all_element_attributes: true,
    mask_personal_data_properties: true,
    disable_session_recording: true,
    capture_exceptions: true,
    before_send: event => {
      if (!event) return event
      const p = event.properties ?? {}
      for (const k of ['$current_url', '$referrer', '$initial_current_url']) {
        if (typeof p[k] === 'string') p[k] = String(p[k]).split(/[?#]/)[0]
      }
      return event
    },
  })
  on = true
}

export function identifyUser(u: { id: string; client_id: string; client_name?: string | null; roles: string[] }) {
  if (!on) return
  posthog.identify(u.id, { client_id: u.client_id, client_name: u.client_name ?? undefined, roles: u.roles.join(', ') })
  posthog.group('client', u.client_id, { name: u.client_name ?? undefined })
}

export function resetUser() { if (on) posthog.reset() }

/** Named actions that matter for the product, beyond page views. Never pass names, phone numbers or free text. */
export function track(event: 'enrollment_created' | 'enrollment_updated' | 'language_changed' | 'sync_completed' | 'session_saved' | 'assessment_saved' | 'case_opened' | 'follow_up_logged' | 'follow_up_updated' | 'case_closed' | 'indicator_values_saved' | 'stock_moved' | 'items_distributed' | 'transaction_saved' | 'transaction_reviewed' | 'stock_move_edited' | 'org_added' | 'org_updated' | 'visit_added' | 'visit_updated' | 'feedback_added' | 'feedback_updated' | 'content_added' | 'content_updated' | 'content_shared' | 'content_marked' | 'staff_added' | 'staff_updated' | 'assignment_added' | 'assignment_ended' | 'user_added' | 'user_updated' | 'job_opening_saved' | 'candidate_added' | 'placement_moved' | 'retention_logged', props?: Record<string, string | number | boolean>) {
  if (on) posthog.capture(event, props)
}
