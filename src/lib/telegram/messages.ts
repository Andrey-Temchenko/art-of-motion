import {DATE_FORMATS} from '@/constants/dateFormats';

import {formatKyivMoment} from '@/lib/utils/kyivTime';
import {getLocationLabel} from '@/lib/utils/locations';
import {getWorkoutLabel} from '@/lib/utils/workouts';

// Russian for every client: the admin reads the messages. Not through getDictionary, which is `server-only`.
import ru from '@/locales/generated/ru.json';

export function formatBookingCreatedMessage(params: {
  clientName: string;
  clientPhone: string | null;
  workout: string;
  club: string;
  startTime: string; // ISO string from DB
}): string {
  const dateStr = formatKyivMoment(params.startTime, DATE_FORMATS.DATETIME_SHORT);

  return [
    '🟢 <b>Новая запись</b>',
    '',
    `<b>${getWorkoutLabel(ru, params.workout)}</b>`,
    '',
    `📅 ${dateStr}`,
    `📍 ${getLocationLabel(ru, params.club)}`,
    '',
    `👤 ${params.clientName}${params.clientPhone ? ` (${params.clientPhone})` : ''}`
  ].join('\n');
}

export function formatBookingCancelledMessage(params: {
  clientName: string;
  workout: string;
  club: string;
  startTime: string; // ISO string from DB
}): string {
  const dateStr = formatKyivMoment(params.startTime, DATE_FORMATS.DATETIME_SHORT);

  return [
    '🔴 <b>Отмена записи</b>',
    '',
    `<b>${getWorkoutLabel(ru, params.workout)}</b>`,
    '',
    `📅 ${dateStr}`,
    `📍 ${getLocationLabel(ru, params.club)}`,
    '',
    `👤 ${params.clientName}`
  ].join('\n');
}
