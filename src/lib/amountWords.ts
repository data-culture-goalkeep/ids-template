import type { Lang } from './data'

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function under100(n: number) { return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}` }
function under1000(n: number) {
  const h = Math.floor(n / 100), r = n % 100
  return [h ? `${ONES[h]} Hundred` : '', r ? under100(r) : ''].filter(Boolean).join(' ')
}

// Unit words for the Indian system, used by every language. English spells the digits out too;
// the other languages keep digits and only name the units ("2 लाख 50 हज़ार"), since spelled-out
// Hindi, Tamil and Assamese numbers need a reviewed word list.
const UNITS: Record<Lang, { crore: string; lakh: string; thousand: string; paise: string; and: string }> = {
  en: { crore: 'Crore', lakh: 'Lakh', thousand: 'Thousand', paise: 'Paise', and: 'and' },
  hi: { crore: 'करोड़', lakh: 'लाख', thousand: 'हज़ार', paise: 'पैसे', and: 'और' },
  ta: { crore: 'கோடி', lakh: 'லட்சம்', thousand: 'ஆயிரம்', paise: 'பைசா', and: 'மற்றும்' },
  as: { crore: 'কোটি', lakh: 'লাখ', thousand: 'হাজাৰ', paise: 'পইচা', and: 'আৰু' },
}

/** A rupee amount in words on the Indian system (lakh, crore), e.g. 25000 → "Twenty Five Thousand".
 *  Returns null for blank, zero-length or unreadable input, so callers can just skip the line. */
export function amountInWords(value: string | number | null | undefined, lang: Lang = 'en'): string | null {
  const s = String(value ?? '').replace(/[,\s₹]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const [whole, frac] = s.split('.')
  let n = Number(whole)
  if (!Number.isSafeInteger(n) || n > 99_99_99_99_999) return null
  const paise = frac ? Number(frac.padEnd(2, '0')) : 0
  const u = UNITS[lang] ?? UNITS.en
  const word = (k: number) => (lang === 'en' ? (k < 1000 ? under1000(k) : String(k)) : String(k))
  const parts: string[] = []
  const crore = Math.floor(n / 1_00_00_000); n %= 1_00_00_000
  const lakh = Math.floor(n / 1_00_000); n %= 1_00_000
  const thousand = Math.floor(n / 1000); n %= 1000
  if (crore) parts.push(`${lang === 'en' && crore >= 1000 ? amountInWords(crore, 'en') : word(crore)} ${u.crore}`)
  if (lakh) parts.push(`${word(lakh)} ${u.lakh}`)
  if (thousand) parts.push(`${word(thousand)} ${u.thousand}`)
  if (n) parts.push(word(n))
  let out = parts.join(' ') || (lang === 'en' ? 'Zero' : '0')
  if (paise) out += ` ${u.and} ${lang === 'en' ? under100(paise) : paise} ${u.paise}`
  return out
}
