import { addDays } from "./dates";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const END_WORD = "\\b(?:expir(?:es?|ing|ation)|ends?|ending|valid\\s+(?:through|thru|until|till)|through|thru|until)\\b(?:\\s+(?:on|date))?[:\\s]*(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\\.?,?\\s+)?";
const NUMERIC = new RegExp(`${END_WORD}(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])`, "i");
const NAMED = new RegExp(`${END_WORD}(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d\\d))?`, "i");

/** The real calendar date, or null for "2/30". */
function calendar(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d.toISOString().slice(0, 10) : null;
}

/** Whether a stated last day makes sense for an email sent on `sent`: up to two days before it, or half a year after. */
export const plausibleEnd = (date: string, sent: string): boolean => date >= addDays(sent, -2) && date <= addDays(sent, 180);

/**
 * A last day written out in the deal's own words ("expires 12/22", "ends Jan 3rd"), for when the model
 * copied the words but left the date field empty. A date without a year is the one that fits the day
 * the email was sent (YYYY-MM-DD). Returns null when there is none, or when it makes no sense.
 */
export function statedEnd(text: string, sent: string): { date: string; phrase: string } | null {
  const n = NUMERIC.exec(text);
  const m = n ?? NAMED.exec(text);
  if (!m) return null;
  const month = n ? Number(m[1]) : MONTHS.indexOf(m[1].toLowerCase()) + 1;
  const sentYear = Number(sent.slice(0, 4));
  const years = m[3] ? [m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])] : [sentYear, sentYear + 1, sentYear - 1];
  for (const y of years) {
    const date = calendar(y, month, Number(m[2]));
    if (date && plausibleEnd(date, sent)) return { date, phrase: m[0].trim() };
  }
  return null;
}
