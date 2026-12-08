'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CalendarCheck,
  ClipboardCheck,
  FileWarning,
  RefreshCw,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { api, formatDate, statusBadge, type Audit, type NCReport, type Summary } from '@/lib/compliance';

/* ------------------------------ date helpers ------------------------------ */
// Dates from the API are plain "YYYY-MM-DD". Parse them as local dates so the
// day never shifts because of the time zone.

const parseDay = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

const startOfToday = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
};

const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86_400_000);

const agoLabel = (iso: string | null | undefined, today: Date) => {
  if (!iso) return '';
  const d = daysBetween(parseDay(iso), today);
  if (d <= 0) return 'Today';
  return d === 1 ? '1 day ago' : `${d} days ago`;
};

const UPCOMING_DAYS = 30;

const isOverdue = (a: Audit, today: Date) =>
  (a.status === 'Scheduled' && parseDay(a.scheduled_date) < today) ||
  (a.status === 'In Progress' && !!a.end_date && parseDay(a.end_date) < today);

/* --------------------------------- page --------------------------------- */

export default function ComplianceDashboard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [audits, setAudits] = useState<Audit[] | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [auditsError, setAuditsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    // Load both in parallel. If one fails the other is still shown.
    const [s, a] = await Promise.allSettled([api<Summary>('summary'), api<Audit[]>('audits')]);

    if (s.status === 'fulfilled') {
      setSummary(s.value);
      setSummaryError('');
    } else {
      setSummaryError(s.reason instanceof Error ? s.reason.message : 'Failed to load the summary.');
    }

    if (a.status === 'fulfilled') {
      setAudits(a.value);
      setAuditsError('');
    } else {
      setAuditsError(a.reason instanceof Error ? a.reason.message : 'Failed to load the audit schedule.');
    }

    setUpdatedAt(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const today = useMemo(() => startOfToday(), [updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const schedule = useMemo(() => {
    if (!audits) return { overdue: [] as Audit[], upcoming: [] as Audit[] };
    const limit = new Date(today);
    limit.setDate(limit.getDate() + UPCOMING_DAYS);
    const byDate = (x: Audit, y: Audit) => parseDay(x.scheduled_date).getTime() - parseDay(y.scheduled_date).getTime();

    const open = audits.filter((a) => a.status !== 'Closed');
    const overdue = open.filter((a) => isOverdue(a, today)).sort(byDate);
    const upcoming = open
      .filter((a) => !isOverdue(a, today))
      .filter((a) => {
        const d = parseDay(a.scheduled_date);
        return d >= today && d <= limit;
      })
      .sort(byDate);
    return { overdue, upcoming };
  }, [audits, today]);

  const overdueCount = schedule.overdue.length;
  const showSkeleton = loading && !summary;

  return (
    <div className="w-full min-h-screen bg-slate-50 text-slate-800 p-4 lg:p-8 space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2 text-red-600 text-xs sm:text-sm font-semibold tracking-wider uppercase">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>Bondville EHS Division</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">Compliance Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">Audit schedule and non-conformance overview.</p>
        </div>
        <div className="flex items-center gap-3 self-start">
          {updatedAt && (
            <span className="text-xs text-slate-500">
              Updated {updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-100 transition disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 text-slate-500 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </header>

      {summaryError && <ErrorBanner text={summaryError} what="summary" />}
      {auditsError && <ErrorBanner text={auditsError} what="audit schedule" />}

      {/* KPI cards: each one opens the matching list */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          href="/compliance/nc"
          label="Pending NC Acknowledged"
          icon={AlertTriangle}
          tone="text-amber-600"
          loading={showSkeleton}
          value={summary ? String(summary.pending_nc_count) : '—'}
          hint="Waiting for acknowledgement"
        />
        <KpiCard
          href="/compliance/audits"
          label="Pending Audits"
          icon={ClipboardCheck}
          tone="text-indigo-600"
          loading={showSkeleton}
          value={summary ? String(summary.pending_audits_count) : '—'}
          hint={audits ? (overdueCount > 0 ? `${overdueCount} overdue` : 'None overdue') : ''}
          hintTone={overdueCount > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'}
        />
        <KpiCard
          href="/compliance/nc"
          label="Open NCs (progress < 100%)"
          icon={FileWarning}
          tone="text-red-600"
          loading={showSkeleton}
          value={summary ? String(summary.open_nc_count) : '—'}
          hint="Corrective action still in progress"
        />
        <KpiCard
          href="/compliance/audits"
          label="Last Audited Date"
          icon={CalendarCheck}
          tone="text-emerald-600"
          loading={showSkeleton}
          value={summary ? formatDate(summary.last_audited_date) : '—'}
          valueSize="text-2xl"
          hint={summary?.last_audited_date ? agoLabel(summary.last_audited_date, today) : ''}
        />
      </div>

      {/* Pending NC acknowledged */}
      <Section
        title="Pending NC Acknowledged"
        count={summary?.pending_ncs.length ?? 0}
        unit="items"
        defaultOpen={(summary?.pending_ncs.length ?? 0) > 0}
      >
        {summary && summary.pending_ncs.length > 0 ? (
          <NCTable rows={summary.pending_ncs} mode="pending" today={today} />
        ) : (
          <Empty text={summary ? 'No pending NC acknowledgements.' : 'Nothing to show yet.'} />
        )}
      </Section>

      {/* Audit schedule */}
      <Section
        title={`Audit Schedule (overdue and next ${UPCOMING_DAYS} days)`}
        count={overdueCount + schedule.upcoming.length}
        unit="audits"
        defaultOpen
        alert={overdueCount > 0}
      >
        {audits && overdueCount + schedule.upcoming.length > 0 ? (
          <ScheduleTable rows={[...schedule.overdue, ...schedule.upcoming]} today={today} />
        ) : (
          <Empty text={audits ? `No audits are overdue or due in the next ${UPCOMING_DAYS} days.` : 'Nothing to show yet.'} />
        )}
      </Section>

      {/* Recent NC acknowledged */}
      <Section title="Recent NC Acknowledged" count={summary?.recent_acknowledged.length ?? 0} unit="items" defaultOpen>
        {summary && summary.recent_acknowledged.length > 0 ? (
          <NCTable rows={summary.recent_acknowledged} mode="recent" today={today} />
        ) : (
          <Empty text={summary ? 'No acknowledged NCs yet.' : 'Nothing to show yet.'} />
        )}
      </Section>
    </div>
  );
}

/* ------------------------------- components ------------------------------- */

function ErrorBanner({ text, what }: { text: string; what: string }) {
  const expired = /not authenticated|expired|invalid/i.test(text);
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs sm:text-sm text-rose-700">
      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
      <span>
        Could not load the {what}: {text}
        {expired && (
          <>
            {' '}
            <Link href="/login" className="font-semibold underline">
              Sign in again
            </Link>
          </>
        )}
      </span>
    </div>
  );
}

function KpiCard({
  href,
  label,
  icon: Icon,
  tone,
  value,
  hint,
  hintTone = 'text-slate-400',
  valueSize = 'text-3xl',
  loading,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  tone: string;
  value: string;
  hint: string;
  hintTone?: string;
  valueSize?: string;
  loading: boolean;
}) {
  return (
    <Link
      href={href}
      className="block rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-red-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
    >
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
        <span>{label}</span>
        <Icon className={`h-5 w-5 ${tone}`} aria-hidden="true" />
      </div>
      {loading ? (
        <div className="mt-3 h-8 w-16 animate-pulse rounded bg-slate-200" aria-busy="true" />
      ) : (
        <p className={`mt-2 ${valueSize} font-extrabold text-slate-900`}>{value}</p>
      )}
      <p className={`mt-1 min-h-[1rem] text-xs ${hintTone}`}>{hint}</p>
    </Link>
  );
}

function Section({
  title,
  count,
  unit,
  defaultOpen,
  alert,
  children,
}: {
  title: string;
  count: number;
  unit: string;
  defaultOpen: boolean;
  alert?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4">
        <h2 className="text-base font-bold text-slate-900">{title}</h2>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            alert ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {count} {unit}
        </span>
      </summary>
      <div className="border-t border-slate-100 p-3">{children}</div>
    </details>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="py-8 text-center text-sm text-slate-500">{text}</div>;
}

const TH = 'px-4 py-3';
const THEAD = 'text-[11px] sm:text-xs uppercase font-semibold text-slate-500 border-b border-slate-200';
const TABLE = 'w-full border-collapse text-left text-xs sm:text-sm text-slate-700';

function ViewLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
    >
      {label}
    </Link>
  );
}

function NCTable({ rows, mode, today }: { rows: NCReport[]; mode: 'pending' | 'recent'; today: Date }) {
  return (
    <div className="overflow-x-auto">
      <table className={TABLE}>
        <thead className={THEAD}>
          <tr>
            <th className={TH}>Audit ID</th>
            <th className={TH}>Factory</th>
            <th className={TH}>Status</th>
            {mode === 'pending' ? (
              <>
                <th className={TH}>Raised</th>
                <th className={TH}>Waiting</th>
              </>
            ) : (
              <>
                <th className={TH}>Acknowledged</th>
                <th className={TH}>Progress</th>
              </>
            )}
            <th className={`${TH} text-right`}>Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((n) => {
            const label = n.acknowledged_on ? 'Acknowledged' : n.status;
            const waiting = n.raised_on ? daysBetween(parseDay(n.raised_on), today) : null;
            const waitTone = waiting === null ? '' : waiting > 30 ? 'text-rose-600 font-bold' : waiting > 7 ? 'text-amber-600 font-semibold' : '';
            return (
              <tr key={n.id} className="hover:bg-slate-50/80">
                <td className="px-4 py-3 font-mono font-bold text-red-600">#{n.audit_code}</td>
                <td className="px-4 py-3">{n.factory_name}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-md border px-2 py-0.5 text-xs font-bold ${statusBadge(label)}`}>{label}</span>
                </td>
                {mode === 'pending' ? (
                  <>
                    <td className="px-4 py-3">{formatDate(n.raised_on)}</td>
                    <td className={`px-4 py-3 tabular-nums ${waitTone}`}>
                      {waiting === null ? '—' : waiting <= 0 ? 'Today' : `${waiting} ${waiting === 1 ? 'day' : 'days'}`}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-4 py-3">{formatDate(n.acknowledged_on)}</td>
                    <td className="px-4 py-3 tabular-nums">{n.progress}%</td>
                  </>
                )}
                <td className="px-4 py-3 text-right">
                  <ViewLink href="/compliance/nc" label="View NC" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ScheduleTable({ rows, today }: { rows: Audit[]; today: Date }) {
  return (
    <div className="overflow-x-auto">
      <table className={TABLE}>
        <thead className={THEAD}>
          <tr>
            <th className={TH}>Audit ID</th>
            <th className={TH}>Factory</th>
            <th className={TH}>Type</th>
            <th className={TH}>Auditor</th>
            <th className={TH}>Scheduled</th>
            <th className={TH}>Status</th>
            <th className={TH}>Timing</th>
            <th className={`${TH} text-right`}>Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((a) => {
            const overdue = isOverdue(a, today);
            const diff = daysBetween(today, parseDay(a.scheduled_date)); // negative = in the past
            const timing = overdue
              ? { text: `Overdue by ${Math.abs(a.status === 'In Progress' && a.end_date ? daysBetween(today, parseDay(a.end_date)) : diff)} d`, cls: 'bg-rose-50 text-rose-700 border-rose-200' }
              : diff === 0
                ? { text: 'Today', cls: 'bg-amber-50 text-amber-700 border-amber-200' }
                : { text: `In ${diff} ${diff === 1 ? 'day' : 'days'}`, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
            return (
              <tr key={a.id} className="hover:bg-slate-50/80">
                <td className="px-4 py-3 font-mono font-bold text-red-600">#{a.audit_code}</td>
                <td className="px-4 py-3">{a.factory_name}</td>
                <td className="px-4 py-3">{a.audit_type}</td>
                <td className="px-4 py-3">{a.auditor_name || '—'}</td>
                <td className="px-4 py-3">{formatDate(a.scheduled_date)}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-md border px-2 py-0.5 text-xs font-bold ${statusBadge(a.status)}`}>{a.status}</span>
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-md border px-2 py-0.5 text-xs font-bold ${timing.cls}`}>{timing.text}</span>
                </td>
                <td className="px-4 py-3 text-right">
                  <ViewLink href="/compliance/audits" label="View Audit" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}