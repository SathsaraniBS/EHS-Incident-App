'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Award, TrendingUp, Search, User, ArrowRight, ListChecks } from 'lucide-react';
import { useSections } from './sectionsData';

// ---------- helpers ----------
const percent = (actual: number, allocated: number) =>
  allocated > 0 ? Math.round((actual / allocated) * 100) : 0;

type SectionStatus = 'not-started' | 'in-progress' | 'completed';

const getStatus = (evaluated: number, total: number): SectionStatus => {
  if (evaluated <= 0) return 'not-started';
  if (evaluated < total) return 'in-progress';
  return 'completed';
};

const STATUS_STYLE: Record<SectionStatus, { label: string; className: string }> = {
  'not-started': { label: 'Not started', className: 'bg-slate-100 text-slate-500 border-slate-200' },
  'in-progress': { label: 'In progress', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  completed: { label: 'Completed', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

// >= 90 green, 75-89 amber, < 75 red
const scoreColor = (p: number) =>
  p >= 90 ? 'text-emerald-600' : p >= 75 ? 'text-amber-600' : 'text-rose-600';

export default function SectionsAuditPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const { sections, cycle, loading, error } = useSections();

  const q = searchTerm.toLowerCase();
  const filteredSections = sections.filter(
    (item) => item.name.toLowerCase().includes(q) || item.responsible.toLowerCase().includes(q)
  );

  // ---------- KPI calculations ----------
  // Only sections that have at least one evaluated item count towards the score,
  // so un-audited sections no longer drag the overall % down to 4%.
  const startedSections = sections.filter((s) => s.evaluatedItems > 0);

  const totalSections = sections.length;
  const completedSections = sections.filter(
    (s) => getStatus(s.evaluatedItems, s.totalItems) === 'completed'
  ).length;
  const inProgressSections = sections.filter(
    (s) => getStatus(s.evaluatedItems, s.totalItems) === 'in-progress'
  ).length;
  const notStartedSections = totalSections - completedSections - inProgressSections;

  const itemsEvaluated = sections.reduce((acc, s) => acc + s.evaluatedItems, 0);
  const itemsTotal = sections.reduce((acc, s) => acc + s.totalItems, 0);
  const progressPct = percent(itemsEvaluated, itemsTotal);

  const totalAllocatedAll = sections.reduce((acc, s) => acc + s.allocatedScore, 0);
  const evaluatedAllocated = startedSections.reduce((acc, s) => acc + s.evaluatedAllocatedScore, 0);
  const evaluatedActual = startedSections.reduce((acc, s) => acc + s.actualScore, 0);

  // Overall HCE % = average of the section percentages (same method as the Excel dashboard)
  const overallPct =
    startedSections.length > 0
      ? Math.round(
          startedSections.reduce((acc, s) => acc + percent(s.actualScore, s.evaluatedAllocatedScore), 0) /
            startedSections.length
        )
      : null;

  if (loading) {
    return <div className="w-full min-h-screen bg-slate-50 p-8 text-sm text-slate-500">Loading sections…</div>;
  }

  if (error) {
    return (
      <div className="w-full min-h-screen bg-slate-50 p-8">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          <p className="font-semibold">Could not load the sections audit.</p>
          <p className="mt-1">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-slate-50 text-slate-900 p-4 lg:p-8 space-y-6 overflow-x-hidden">
      {/* Header */}
      <div className="border-b border-slate-200 pb-5">
        <div className="flex items-center gap-2 text-red-600 text-xs sm:text-sm font-semibold tracking-wider uppercase">
          <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          <span>Bondville EHS Division</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">Sections Audit Dashboard</h1>
        <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
          Audit Period: {cycle ? cycle.label : 'No audit cycle created yet'} | Select any section to inspect granular
          audit metrics & checklists.
        </p>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Audit Progress */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wide">
            <span>Audit Progress</span>
            <ListChecks className="w-5 h-5 text-red-600" />
          </div>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">
            {itemsEvaluated} <span className="text-lg font-semibold text-slate-400">/ {itemsTotal} items</span>
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-red-600 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="text-xs text-slate-400 mt-2 block">
            {completedSections} completed · {inProgressSections} in progress · {notStartedSections} not started
          </span>
        </div>

        {/* Allocated Marks (evaluated sections only) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wide">
            <span>Allocated Marks</span>
            <Award className="w-5 h-5 text-indigo-600" />
          </div>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">{evaluatedAllocated} pts</p>
          <span className="text-xs text-slate-400 mt-1 block">
            Items evaluated so far (full benchmark: {totalAllocatedAll} pts)
          </span>
        </div>

        {/* Actual Marks */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wide">
            <span>Actual Marks</span>
            <TrendingUp className="w-5 h-5 text-amber-600" />
          </div>
          <p className="text-3xl font-extrabold text-amber-600 mt-2">{evaluatedActual} pts</p>
          <span className="text-xs text-slate-400 mt-1 block">Realized on evaluated items</span>
        </div>

        {/* Overall % */}
        <div className="bg-gradient-to-br from-red-900 to-zinc-900 border border-red-800 rounded-xl p-5 shadow-md text-white">
          <div className="flex items-center justify-between text-red-200 text-xs font-semibold uppercase tracking-wide">
            <span>Overall HCE Score %</span>
            <Award className="w-5 h-5 text-red-400" />
          </div>
          <p className="text-3xl font-extrabold text-white mt-2">{overallPct === null ? '—' : `${overallPct}%`}</p>
          <span className="text-xs text-red-200/80 mt-1 block">
            {overallPct === null
              ? 'No section evaluated yet'
              : `Average of ${startedSections.length} of ${totalSections} sections evaluated`}
          </span>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-4 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
        <div className="relative w-full sm:max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by section name or responsible person..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-4 py-2 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 transition"
          />
        </div>
        <div className="text-xs font-medium text-slate-500 hidden sm:block">
          Showing <span className="font-bold text-slate-800">{filteredSections.length}</span> of {sections.length}{' '}
          sections
        </div>
      </div>

      {/* Score legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
        <span className="font-semibold text-slate-600">Score legend:</span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> 90% and above
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> 75–89%
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Below 75%
        </span>
      </div>

      {/* Sections Grid Cards */}
      {filteredSections.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No sections match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredSections.map((sec) => {
            const status = getStatus(sec.evaluatedItems, sec.totalItems);
            const notStarted = status === 'not-started';
            const sectionPct = percent(sec.actualScore, sec.evaluatedAllocatedScore);
            const badge = STATUS_STYLE[status];

            return (
              <Link
                key={sec.id}
                href={`/sections/${sec.slug}`}
                className="group bg-white hover:border-red-500/60 border border-slate-200 rounded-xl p-5 transition-all duration-300 shadow-sm hover:shadow-xl flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-md bg-red-50 text-red-700 border border-red-200">
                      Section #{sec.id}
                    </span>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-medium text-slate-700">{sec.responsible}</span>
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-red-600 transition tracking-tight">
                      {sec.name}
                    </h3>
                    <span
                      className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 bg-slate-50 p-3.5 rounded-lg border border-slate-100">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Allocated Score:</span>
                    <span className="font-mono font-semibold text-slate-800">{sec.allocatedScore} pts</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Actual Score:</span>
                    <span className="font-mono font-semibold text-amber-600">{sec.actualScore} pts</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Items evaluated:</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {sec.evaluatedItems} / {sec.totalItems}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs pt-1 border-t border-slate-200/60">
                    <span className="text-slate-500 font-medium">Achievement:</span>
                    {notStarted ? (
                      <span className="font-mono font-bold text-slate-400">Not evaluated</span>
                    ) : (
                      <span className={`font-mono font-bold ${scoreColor(sectionPct)}`}>{sectionPct}%</span>
                    )}
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between text-xs font-semibold text-red-600 group-hover:text-red-700">
                  <span>View Audit Checklist</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}