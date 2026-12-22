import { useEffect, useEffectEvent, useState } from 'react';
import { CalendarClock, Download, Save } from 'lucide-react';
import api from '../../services/api';
import { apiErrorMessage } from '../../utils/apiErrors';
import { formatLocalDateTime } from '../../utils/dateTime';

const FIELD = 'mt-1 block w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 focus:border-accent focus:ring-accent';
const REFRESH_INTERVAL_MS = 30 * 1000;
const LABEL = 'block text-sm font-medium text-gray-700 dark:text-gray-200';

// Name of a day, 0 = Sunday (2023-01-01 was a Sunday).
const weekdayName = (day, language) => new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + day)));

export default function ScheduledBackups({ ui, language, pushNotice, formatBytes }) {
  const copy = ui.admin.backup;
  const [schedule, setSchedule] = useState(null);
  const [form, setForm] = useState(null);
  const [failed, setFailed] = useState(null);
  const [saving, setSaving] = useState(false);

  const show = (data) => {
    setSchedule(data);
    setForm({ ...data.settings, copies: String(data.settings.copies) });
  };
  const load = useEffectEvent(async () => {
    try {
      show((await api.get('/backups/schedule')).data);
    } catch (error) {
      setFailed(apiErrorMessage(error, ui, copy.scheduleLoadFailed));
    }
  });
  // Keeps the state and the list of copies current, without touching unsaved settings.
  const refresh = useEffectEvent(async () => {
    try {
      setSchedule((await api.get('/backups/schedule')).data);
    } catch {
      // Tried again at the next interval.
    }
  });
  useEffect(() => {
    load();
    const timer = setInterval(() => refresh(), REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      show((await api.put('/backups/schedule', { ...form, copies: Number(form.copies) })).data);
      pushNotice('success', copy.scheduleSaved);
    } catch (error) {
      pushNotice('error', apiErrorMessage(error, ui, copy.scheduleSaveFailed));
    } finally {
      setSaving(false);
    }
  };

  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));
  const formatDate = (value) => formatLocalDateTime(value, { locale: language, timeZone: schedule.timeZone });

  return (
    <section className="mt-6 rounded-3xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 shadow-xs">
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white">
          <CalendarClock className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-dark dark:text-gray-100">{copy.scheduleTitle}</h2>
          {schedule && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 wrap-anywhere">{copy.scheduleHelp.replace('{directory}', schedule.directory)}</p>}
        </div>
      </div>

      {failed && <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">{failed}</p>}

      {schedule && (
        <>
          <p className="mt-6 rounded-2xl border border-amber-100 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-950 dark:text-amber-200">
            {copy.schedulePrivacy}
          </p>

          <form onSubmit={save} className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <label className={LABEL}>
              {copy.scheduleFrequency}
              <select value={form.frequency} onChange={(event) => set('frequency', event.target.value)} className={FIELD}>
                <option value="off">{copy.scheduleOff}</option>
                <option value="daily">{copy.scheduleDaily}</option>
                <option value="weekly">{copy.scheduleWeekly}</option>
              </select>
            </label>
            <label className={LABEL}>
              {copy.scheduleWeekday}
              <select value={form.weekday} onChange={(event) => set('weekday', Number(event.target.value))} disabled={form.frequency !== 'weekly'} className={`${FIELD} disabled:opacity-50`}>
                {[1, 2, 3, 4, 5, 6, 0].map((day) => <option key={day} value={day}>{weekdayName(day, language)}</option>)}
              </select>
            </label>
            <label className={LABEL}>
              {copy.scheduleTime.replace('{timeZone}', schedule.timeZone)}
              <input type="time" required value={form.time} onChange={(event) => set('time', event.target.value)} disabled={form.frequency === 'off'} className={`${FIELD} disabled:opacity-50`} />
            </label>
            <label className={LABEL}>
              {copy.scheduleCopies}
              <input type="number" required min="1" max="90" value={form.copies} onChange={(event) => set('copies', event.target.value)} disabled={form.frequency === 'off'} className={`${FIELD} disabled:opacity-50`} />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-dark px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {copy.scheduleSave}
            </button>
          </form>

          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm text-gray-700 dark:text-gray-200">
            <dt className="text-gray-500 dark:text-gray-400">{copy.scheduleLastSuccess}</dt>
            <dd>{schedule.lastSuccessAt ? formatDate(schedule.lastSuccessAt) : copy.scheduleNever}</dd>
            <dt className="text-gray-500 dark:text-gray-400">{copy.scheduleNextRun}</dt>
            <dd>{schedule.running ? copy.scheduleRunning : schedule.nextRunAt ? formatDate(schedule.nextRunAt) : copy.scheduleNotPlanned}</dd>
            {schedule.lastError && (
              <>
                <dt className="text-gray-500 dark:text-gray-400">{copy.scheduleLastError}</dt>
                <dd className="text-red-600 dark:text-red-400 wrap-anywhere">{formatDate(schedule.lastErrorAt)}: {schedule.lastError}</dd>
              </>
            )}
          </dl>

          <h3 className="mt-6 text-sm font-semibold text-dark dark:text-gray-100">{copy.scheduleFiles}</h3>
          {schedule.folderError && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{copy.scheduleFolderError.replace('{code}', schedule.folderError)}</p>}
          {!schedule.folderError && schedule.files.length === 0 && <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{copy.scheduleNoFiles}</p>}
          {schedule.files.length > 0 && (
            <ul className="mt-2 max-h-72 divide-y divide-gray-100 dark:divide-gray-800 overflow-y-auto rounded-2xl border border-gray-100 dark:border-gray-800">
              {schedule.files.map((file) => (
                <li key={file.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-200">
                  <span>{formatDate(file.createdAt)} <span className="text-gray-500 dark:text-gray-400">· {formatBytes(file.bytes)}</span></span>
                  <a
                    href={`/api/backups/scheduled/${encodeURIComponent(file.name)}`}
                    download={file.name}
                    aria-label={`${copy.scheduleDownload}: ${formatDate(file.createdAt)}`}
                    className="inline-flex items-center gap-1.5 font-medium text-gray-600 dark:text-gray-300 hover:text-dark dark:hover:text-white"
                  >
                    <Download className="h-4 w-4" />
                    {copy.scheduleDownload}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
