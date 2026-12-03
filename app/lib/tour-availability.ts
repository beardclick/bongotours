import { ensureDatabase } from '../../db/runtime';
import { tours } from '../data';

export type AvailabilityRule = {
  id: string;
  start: string;
  end: string;
  scope: 'all' | 'tour' | 'category' | 'destination';
  targets: string[];
  note: string;
};
export const validAvailabilityDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0,10) === value;

export async function getAvailabilityRules(): Promise<AvailabilityRule[]> {
  const db = await ensureDatabase();
  const row = await db.prepare("SELECT value FROM settings WHERE key='tour_availability'").first<{value:string}>();
  return row ? JSON.parse(row.value) as AvailabilityRule[] : [];
}

export async function tourBlockedRanges(slug: string) {
  const db = await ensureDatabase();
  const row = await db.prepare('SELECT category_id,destination_id FROM tours WHERE slug=?').bind(slug)
    .first<{category_id:number|null;destination_id:number|null}>();
  let categoryId = row?.category_id;
  if (!row) {
    const demo = tours.find(tour=>tour.slug===slug);
    if (demo) categoryId = (await db.prepare('SELECT id FROM categories WHERE name=?').bind(demo.category).first<{id:number}>())?.id;
  }
  const rules = await getAvailabilityRules();
  return rules.filter(rule=>rule.scope==='all' ||
    (rule.scope==='tour' && rule.targets.includes(slug)) ||
    (rule.scope==='category' && categoryId!=null && rule.targets.includes(String(categoryId))) ||
    (rule.scope==='destination' && row?.destination_id!=null && rule.targets.includes(String(row.destination_id))))
    .map(({start,end})=>({start,end}));
}

export async function assertTourAvailable(slug: string, date: string) {
  const ranges = await tourBlockedRanges(slug);
  if (ranges.some(range=>date>=range.start && date<=range.end)) {
    throw new Error('El tour no está disponible en la fecha seleccionada. Elige otra fecha.');
  }
}
