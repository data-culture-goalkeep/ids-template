import { QueryClient } from '@tanstack/react-query'
import { OFFLINE } from './powersync'

// In offline mode most lookups read the device copy, so they must run even with no connection.
// TanStack Query otherwise pauses every query while offline.
export const qc = new QueryClient({ defaultOptions: {
  queries: { retry: 1, refetchOnWindowFocus: false, networkMode: OFFLINE ? 'always' : 'online' },
  mutations: { networkMode: OFFLINE ? 'always' : 'online' },
} })
