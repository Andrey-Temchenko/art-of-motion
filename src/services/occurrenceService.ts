import {kyivStartToUtc, shiftDate, toKyivDate, weekdayOf} from '@/lib/utils/kyivTime';

import {getRepositories} from '@/repositories';
import type {RepositoryRegistry} from '@/repositories';
import type {RawSlotTemplateData} from '@/repositories/types';

import {createOccurrenceSlot, occurrenceRefusal} from './slotService';
import type {ProcessedUpcomingOccurrence} from './types';
import {DomainError} from './types';

interface Occurrence {
  templateId: string;
  /** A Kyiv date, `YYYY-MM-DD`. */
  date: string;
}

/**
 * The occurrences that active templates offer from today for that many weeks, soonest first. A day
 * that already has a slot is settled: it is left out even when the slot was moved or cancelled.
 */
export async function getUpcomingOccurrences(
  weeksAhead: number = 6,
  now = new Date(),
  repos = getRepositories()
): Promise<ProcessedUpcomingOccurrence[]> {
  const templates = (await repos.slotTemplate.getAllSlotTemplates()).filter(t => t.is_active);
  if (templates.length === 0) return [];

  const today = toKyivDate(now);
  const lastDate = shiftDate(today, weeksAhead * 7);
  const settled = await repos.slotTemplate.getSettledOccurrences(
    templates.map(t => t.id),
    today
  );
  const settledKeys = new Set(settled.map(o => `${o.slot_template_id} ${o.occurrence_date}`));
  const occurrences: ProcessedUpcomingOccurrence[] = [];

  for (let date = today; date <= lastDate; date = shiftDate(date, 1)) {
    for (const template of templates) {
      const isSettled = settledKeys.has(`${template.id} ${date}`);
      if (!isSettled && isOffered(template, date, now)) occurrences.push(toOccurrence(template, date));
    }
  }

  return occurrences;
}

/**
 * Creates the slot an occurrence stands for, from the template as it is now. Whether the day is
 * already settled is for the database to say: it allows one slot per template and day (ADR-0003).
 */
export async function confirmOccurrence(
  {templateId, date}: Occurrence,
  now = new Date(),
  repos = getRepositories()
): Promise<void> {
  const template = await repos.slotTemplate.getSlotTemplate(templateId);
  if (!template || !isOffered(template, date, now)) throw occurrenceRefusal();

  try {
    await createOccurrenceSlot(
      {
        workout_type_id: template.workout_type_id,
        location: template.location,
        kyiv_start: kyivStartOf(template, date),
        duration_minutes: template.duration_minutes,
        max_capacity: template.max_capacity,
        price: template.price,
        cancellation_deadline_hours: template.cancellation_deadline_hours
      },
      {slot_template_id: templateId, occurrence_date: date},
      repos
    );
  } catch (error) {
    // A confirmed occurrence usually still has its slot at the same time, so the overlap is found
    // first. Overlapping its own slot means "already confirmed", not "another slot is in the way".
    const isOverlap = error instanceof DomainError && error.code === 'OVERLAP';
    if (isOverlap && (await isSettled({templateId, date}, repos))) throw occurrenceRefusal();
    throw error;
  }
}

// helper methods

async function isSettled({templateId, date}: Occurrence, repos: RepositoryRegistry): Promise<boolean> {
  const settled = await repos.slotTemplate.getSettledOccurrences([templateId], date);
  return settled.some(o => o.occurrence_date === date);
}

/** Whether the template offers the date, as far as the template itself says: a slot may already exist for it. */
function isOffered(template: RawSlotTemplateData, date: string, now: Date): boolean {
  return (
    template.is_active &&
    weekdayOf(date) === template.day_of_week &&
    date >= template.recurrence_start_date &&
    (template.recurrence_end_date === null || date <= template.recurrence_end_date) &&
    now < kyivStartToUtc(kyivStartOf(template, date))
  );
}

/** The Kyiv time the template starts at, `HH:mm`; the database gives it with seconds. */
function startTimeOf(template: RawSlotTemplateData): string {
  return template.start_time_local.slice(0, 5);
}

function kyivStartOf(template: RawSlotTemplateData, date: string): string {
  return `${date}T${startTimeOf(template)}`;
}

function toOccurrence(template: RawSlotTemplateData, date: string): ProcessedUpcomingOccurrence {
  return {
    templateId: template.id,
    occurrenceDate: date,
    start_time_local: startTimeOf(template),
    workout_title_key: template.workout_type.title,
    location: template.location,
    max_capacity: template.max_capacity,
    price: template.price,
    cancellation_deadline_hours: template.cancellation_deadline_hours
  };
}
