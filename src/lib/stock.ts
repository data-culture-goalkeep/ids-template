import { saveRows, todayIso, uuid, type Change } from './store'
import { OFFLINE } from './powersync'
import { track } from './analytics'

export type Item = { id: string; name: string; item_type: string | null; category: string | null; unit: string | null; unit_price: number | null
  attributes: { reorder_level?: number; retired?: boolean } | null }
export type Movement = { id: string; inventory_item_id: string; site_id: string | null; recipient_person_id: string | null; recipient_site_id: string | null
  movement_type: string; quantity: number; moved_on: string | null; attributes: { note?: string; counted?: number; from_site_id?: string; pair_id?: string } | null; created_at?: string | null; created_by?: string | null; updated_at?: string | null; last_updated_by?: string | null }

/**
 * How each kind of movement changes a school's stock. A stock count stores the difference it found (plus or minus),
 * with the number counted kept in attributes.counted.
 */
const SIGN: Record<string, 1 | -1> = { received: 1, returned: 1, dispatched: -1, issued: -1, damaged: -1, lost: -1 }
export const effect = (m: Movement) => m.movement_type === 'stock_check' ? m.quantity : (SIGN[m.movement_type] ?? 0) * m.quantity

/** Stock on hand per school and item, from every movement recorded. */
export function balances(ms: Movement[]) {
  const b = new Map<string, number>()
  for (const m of ms) if (m.site_id) b.set(`${m.site_id}|${m.inventory_item_id}`, (b.get(`${m.site_id}|${m.inventory_item_id}`) ?? 0) + effect(m))
  return (site: string, item: string) => b.get(`${site}|${item}`) ?? 0
}
export const isLow = (onHand: number, item: Item) => item.attributes?.reorder_level != null && onHand <= item.attributes.reorder_level

export type MoveKind = 'received' | 'dispatched' | 'damaged' | 'lost' | 'returned' | 'stock_check'
export type MoveForm = { kind: MoveKind | ''; item: string; site: string; to_site: string; quantity: string; moved_on: string; note: string }

/** Entry rules for a movement (messages are i18n keys). Stock going out can't exceed what the school has. */
export function moveProblems(f: MoveForm, onHand: number) {
  const e: Record<string, string> = {}
  if (!f.kind) e.kind = 'v.moveKind'
  if (!f.item) e.item = 'v.item'
  if (!f.site) e.site = 'v.school'
  if (f.kind === 'dispatched' && !f.to_site) e.to_site = 'v.toSchool'
  if (f.kind === 'dispatched' && f.to_site && f.to_site === f.site) e.to_site = 'v.sameSchool'
  if (!f.moved_on) e.moved_on = 'v.date'
  else if (f.moved_on > todayIso()) e.moved_on = 'v.notFuture'
  const n = Number(f.quantity)
  if (f.quantity.trim() === '' || !Number.isInteger(n)) e.quantity = 'v.wholeNumber'
  else if (f.kind === 'stock_check' ? n < 0 : n <= 0) e.quantity = f.kind === 'stock_check' ? 'v.notNegative' : 'v.positive'
  else if (['dispatched', 'damaged', 'lost'].includes(f.kind) && n > onHand) e.quantity = 'v.moreThanStock'
  if ((f.kind === 'damaged' || f.kind === 'lost') && !f.note.trim()) e.note = 'v.moveNote'
  return e
}

/** Records a movement. Sending to another school writes both sides, so each school's stock stays right. */
export async function saveMove(f: MoveForm, onHand: number, clientId: string) {
  const n = Number(f.quantity), note = f.note.trim() || undefined
  const base = { client_id: clientId, inventory_item_id: f.item, moved_on: f.moved_on }
  const changes: Change[] = []
  if (f.kind === 'stock_check') {
    changes.push({ table: 'stock_movement', op: 'insert', row: { id: uuid(), ...base, site_id: f.site, movement_type: 'stock_check', quantity: n - onHand, attributes: { counted: n, note } } })
  } else if (f.kind === 'dispatched') {
    const out = uuid(), into = uuid()
    changes.push({ table: 'stock_movement', op: 'insert', row: { id: out, ...base, site_id: f.site, recipient_site_id: f.to_site, movement_type: 'dispatched', quantity: n, attributes: { note, pair_id: into } } })
    changes.push({ table: 'stock_movement', op: 'insert', row: { id: into, ...base, site_id: f.to_site, movement_type: 'received', quantity: n, attributes: { from_site_id: f.site, note, pair_id: out } } })
  } else {
    changes.push({ table: 'stock_movement', op: 'insert', row: { id: uuid(), ...base, site_id: f.site, movement_type: f.kind, quantity: n, attributes: { note } } })
  }
  await saveRows(changes)
  track('stock_moved', { kind: f.kind, online: navigator.onLine, offline_mode: OFFLINE })
}

/** Hands an item to students: one "issued" movement per student, from their school's stock. */
export async function distribute(itemId: string, siteId: string, given: Record<string, number>, on: string, clientId: string) {
  const changes: Change[] = Object.entries(given).filter(([, q]) => q > 0).map(([person, q]) => ({ table: 'stock_movement', op: 'insert',
    row: { id: uuid(), client_id: clientId, inventory_item_id: itemId, site_id: siteId, recipient_person_id: person, movement_type: 'issued', quantity: q, moved_on: on } }))
  await saveRows(changes)
  track('items_distributed', { students: changes.length, online: navigator.onLine, offline_mode: OFFLINE })
  return changes.length
}

/** The other half of a transfer between schools (the "in" row for an "out" row, or the reverse). */
export function transferPair(m: Movement, all: Movement[]) {
  if (m.attributes?.pair_id) return all.find(x => x.id === m.attributes!.pair_id) ?? null
  if (m.movement_type === 'dispatched') return all.find(x => x.id !== m.id && x.movement_type === 'received' && x.site_id === m.recipient_site_id && x.attributes?.from_site_id === m.site_id
    && x.inventory_item_id === m.inventory_item_id && x.moved_on === m.moved_on && x.quantity === m.quantity) ?? null
  if (m.movement_type === 'received' && m.attributes?.from_site_id) return all.find(x => x.id !== m.id && x.movement_type === 'dispatched' && x.site_id === m.attributes!.from_site_id && x.recipient_site_id === m.site_id
    && x.inventory_item_id === m.inventory_item_id && x.moved_on === m.moved_on && x.quantity === m.quantity) ?? null
  return null
}

export type EditForm = { moved_on: string; quantity: string; note: string }

/**
 * Entry rules when correcting a movement. `without` is what the school would hold if this movement had never happened,
 * so going out can't take stock below zero and a count is turned back into the difference it found.
 */
export function editProblems(m: Movement, f: EditForm, without: number) {
  const e: Record<string, string> = {}
  if (!f.moved_on) e.moved_on = 'v.date'
  else if (f.moved_on > todayIso()) e.moved_on = 'v.notFuture'
  const n = Number(f.quantity)
  if (f.quantity.trim() === '' || !Number.isInteger(n)) e.quantity = 'v.wholeNumber'
  else if (m.movement_type === 'stock_check' ? n < 0 : n <= 0) e.quantity = m.movement_type === 'stock_check' ? 'v.notNegative' : 'v.positive'
  else if (SIGN[m.movement_type] === -1 && n > without) e.quantity = 'v.moreThanStock'
  if ((m.movement_type === 'damaged' || m.movement_type === 'lost') && !f.note.trim()) e.note = 'v.moveNote'
  return e
}

/** Saves a corrected movement; a transfer's other half gets the same date and quantity. */
export async function saveEdit(m: Movement, f: EditForm, without: number, all: Movement[]) {
  const n = Number(f.quantity), note = f.note.trim() || undefined
  const attributes = { ...(m.attributes ?? {}), note, ...(m.movement_type === 'stock_check' ? { counted: n } : {}) }
  const quantity = m.movement_type === 'stock_check' ? n - without : n
  const changes: Change[] = [{ table: 'stock_movement', op: 'update', row: { id: m.id, moved_on: f.moved_on, quantity, attributes } }]
  const pair = transferPair(m, all)
  if (pair) changes.push({ table: 'stock_movement', op: 'update', row: { id: pair.id, moved_on: f.moved_on, quantity: n, attributes: { ...(pair.attributes ?? {}), note } } })
  await saveRows(changes)
  track('stock_move_edited', { kind: m.movement_type, online: navigator.onLine, offline_mode: OFFLINE })
}
