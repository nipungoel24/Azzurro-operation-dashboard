'use client';

import React, { useState } from 'react';
import ErrorCard from './ErrorCard';

const PROPERTY_SHORT = {
  'Potts Point': 'PP', 'Surry Hills': 'Flinders', 'Darling Harbour': 'Allen',
  'Central Sydney': 'Central', 'The Pyrmont Budget Hotel': 'Pyrmont', 'Olympic Hotel': 'Olympic',
};

const PYRMONT_ALIASES = ['Pyrmont', 'Pyrmont Budget', 'The Pyrmont Budget Hotel', '11 Pyrmont Bridge'];

function isPyrmontProperty(name) {
  return PYRMONT_ALIASES.some(alias => name && name.toLowerCase().includes(alias.toLowerCase()));
}

function resolvePropertyAlias(responsePropName, filterName) {
  if (responsePropName === filterName) return true;
  if (isPyrmontProperty(responsePropName) && isPyrmontProperty(filterName)) return true;
  return false;
}

function normaliseLegacyEmptyRooms(legacyEmptyRooms) {
  if (!legacyEmptyRooms || !Array.isArray(legacyEmptyRooms) || legacyEmptyRooms.length === 0) return [];
  return legacyEmptyRooms.map(r => ({
    roomId: r.roomId || null,
    roomName: r.roomName || '',
    roomTypeName: r.roomTypeName || 'Unknown',
    totalBeds: r.totalBeds || 1,
    emptyBedCount: r.emptyBedCount || 1,
    occupiedBedCount: r.occupiedBedCount || 0,
    emptyBeds: r.emptyBeds || [{ bedName: r.roomName }],
    _partialVacancy: r._partialVacancy || false,
  }));
}

function deriveDataSuspect(prop) {
  if (!prop) return false;
  if (prop.apiSuspect || prop.roomsSuspect || prop.authFailed) return true;
  if (prop.fetchError && (!prop.fullyEmptyRooms || prop.fullyEmptyRooms.length === 0) && (!prop.roomsWithVacancies || prop.roomsWithVacancies.length === 0) && (!prop.emptyBeds || prop.emptyBeds.length === 0)) return true;
  return false;
}

function shouldUseLegacyFallback(prop) {
  if (!prop) return false;
  const hasNewRooms = (prop.fullyEmptyRooms && prop.fullyEmptyRooms.length > 0) || (prop.roomsWithVacancies && prop.roomsWithVacancies.length > 0);
  if (hasNewRooms) return false;
  return Array.isArray(prop.emptyRooms) && prop.emptyRooms.length > 0;
}

function getNormalizedFullyEmptyRooms(prop) {
  if (!prop) return [];
  if (!shouldUseLegacyFallback(prop)) return prop.fullyEmptyRooms || [];
  const legacy = normaliseLegacyEmptyRooms(prop.emptyRooms);
  return legacy.filter(r => !r._partialVacancy);
}

function getNormalizedRoomsWithVacancies(prop) {
  if (!prop) return [];
  if (!shouldUseLegacyFallback(prop)) return prop.roomsWithVacancies || [];
  const legacy = normaliseLegacyEmptyRooms(prop.emptyRooms);
  return legacy.filter(r => r._partialVacancy);
}

const DEFAULT_CHECKLIST = [
  'Check bunk beds by tugging them; confirm there are no loose screws or noise',
  'Confirm AC is OFF', 'Confirm pest spray is DONE',
  'Confirm Room and Bed are CLEAN', 'Confirm lights are OFF',
];

export default function EmptyRoomsLive({ darkMode, cachedData, initialLoading, refreshing, fetchError, onRefresh }) {
  const [viewMode, setViewMode] = useState('emptyRooms');
  const [filterProperty, setFilterProperty] = useState('All');
  const [expandedRoom, setExpandedRoom] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  const [lastSync, setLastSync] = useState(null);

  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskPreview, setTaskPreview] = useState(null);
  const [taskLoading, setTaskLoading] = useState(false);
  const [taskConfig, setTaskConfig] = useState({ date: new Date().toISOString().split('T')[0], taskCategory: 'overnight_maintenance', shift: 'overnight' });

  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [whatsAppData, setWhatsAppData] = useState(null);
  const [whatsAppLoading, setWhatsAppLoading] = useState(false);
  const [whatsAppEditMode, setWhatsAppEditMode] = useState(false);
  const [whatsAppEdited, setWhatsAppEdited] = useState('');

  const [checklistDate, setChecklistDate] = useState(new Date().toISOString().split('T')[0]);
  const [checklistRooms, setChecklistRooms] = useState([]);
  const [checklistRoomInput, setChecklistRoomInput] = useState('');

  const roomsData = cachedData;

  const handleSync = async () => {
    setSyncing(true); setError(null);
    try {
      const res = await fetch('/api/empty-rooms/sync', { method: 'POST' }); const data = await res.json();
      if (data.success) { setLastSync(new Date()); if (onRefresh) await onRefresh(true); } else setError(data.error);
    } catch (err) { setError(err.message); } finally { setSyncing(false); }
  };

  const handlePrepareWhatsApp = async () => {
    setWhatsAppLoading(true); setError(null);
    try {
      const propertyNames = filterProperty === 'All' ? null : [filterProperty];
      const res = await fetch('/api/empty-rooms/whatsapp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertyNames }) });
      const data = await res.json();
      if (data.success) { setWhatsAppData(data); setWhatsAppEdited(data.message); setWhatsAppEditMode(false); setShowWhatsAppModal(true); } else setError(data.error);
    } catch (err) { setError(err.message); } finally { setWhatsAppLoading(false); }
  };

  const handleCopyWhatsApp = async () => {
    try { await navigator.clipboard.writeText(whatsAppEditMode ? whatsAppEdited : whatsAppData?.message || ''); alert('Message copied!'); } catch {
      const ta = document.createElement('textarea'); ta.value = whatsAppEditMode ? whatsAppEdited : whatsAppData?.message || ''; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); alert('Message copied!');
    }
  };

  const handleOpenWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(whatsAppEditMode ? whatsAppEdited : whatsAppData?.message || '')}`, '_blank');
  };

  const handlePreviewTasks = async (propertyName) => {
    setTaskLoading(true); setError(null);
    try {
      const res = await fetch('/api/empty-rooms/generate-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertyNames: propertyName === 'All' ? ['All'] : [propertyName], taskCategory: taskConfig.taskCategory, shift: taskConfig.shift, dateStr: taskConfig.date, preview: true }) });
      const data = await res.json();
      if (data.success) { setTaskPreview(data); setShowTaskModal(true); } else setError(data.error);
    } catch (err) { setError(err.message); } finally { setTaskLoading(false); }
  };

  const handleConfirmGenerateTasks = async () => {
    setSyncing(true); setError(null);
    try {
      const res = await fetch('/api/empty-rooms/generate-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertyNames: filterProperty === 'All' ? ['All'] : [filterProperty], taskCategory: taskConfig.taskCategory, shift: taskConfig.shift, dateStr: taskConfig.date, preview: false }) });
      const data = await res.json();
      if (data.success) { alert(`Created ${data.count} task(s).`); setShowTaskModal(false); setTaskPreview(null); } else setError(data.error);
    } catch (err) { setError(err.message); } finally { setSyncing(false); }
  };

  const normalizedData = !roomsData ? [] : roomsData.map(p => ({
    ...p,
    dataSuspect: deriveDataSuspect(p),
    fullyEmptyRooms: getNormalizedFullyEmptyRooms(p),
    roomsWithVacancies: getNormalizedRoomsWithVacancies(p),
  }));
  const filteredData = !normalizedData.length ? [] : filterProperty === 'All' ? normalizedData : normalizedData.filter(p => resolvePropertyAlias(p.propertyName, filterProperty) || p.propertyName === filterProperty);
  const properties = !normalizedData.length ? [] : normalizedData.map(p => p.propertyName);
  const toggleExpand = (key) => { setExpandedRoom(prev => prev === key ? null : key); };
  const hasSuspectData = filteredData.some(p => p.dataSuspect && (!p.fullyEmptyRooms || p.fullyEmptyRooms.length === 0) && (!p.roomsWithVacancies || p.roomsWithVacancies.length === 0));
  const allDataSuspect = filteredData.length > 0 && filteredData.every(p => p.dataSuspect);

  const handleAddChecklistRoom = () => {
    const input = checklistRoomInput.trim(); const selectedProp = filterProperty === 'All' ? properties[0] || '' : filterProperty;
    if (!input || !selectedProp) return;
    if (checklistRooms.some(r => r.roomNumber === input && r.property === selectedProp && r.date === checklistDate)) { setError('Room already in checklist'); return; }
    setChecklistRooms(prev => [...prev, { id: `local-${Date.now()}`, roomNumber: input, property: selectedProp, date: checklistDate, ac: 'Off', pest: 'Pending', clean: 'Pending', light: 'Off' }]);
    setChecklistRoomInput('');
  };

  const handleChecklistToggle = (id, field, value) => { setChecklistRooms(prev => prev.map(r => r.id === id ? { ...r, [field]: value } : r)); };
  const handleDeleteChecklistRoom = (id) => { setChecklistRooms(prev => prev.filter(r => r.id !== id)); };

  const handlePopulateFromLive = () => {
    const newRooms = [];
    for (const prop of filteredData) {
      for (const room of (prop.fullyEmptyRooms || [])) {
        if (!checklistRooms.some(r => r.roomNumber === room.roomName && r.property === prop.propertyName && r.date === checklistDate))
          newRooms.push({ id: `live-${prop.propertyId}-${room.roomName}`, roomNumber: room.roomName, property: prop.propertyName, date: checklistDate, ac: 'Off', pest: 'Pending', clean: 'Pending', light: 'Off' });
      }
    }
    if (newRooms.length === 0) { setError('All rooms already in checklist for this date'); return; }
    setChecklistRooms(prev => [...prev, ...newRooms]);
  };

  const totalFullyEmptyRooms = filteredData.reduce((s, p) => s + (p.fullyEmptyRooms || []).length, 0);
  const totalEmptyBeds = filteredData.reduce((s, p) => s + (p.emptyBeds || []).length, 0);
  const totalRoomsWithVacancies = filteredData.reduce((s, p) => s + (p.roomsWithVacancies || []).length, 0);

  function naturalSortRoom(a, b) {
    const numA = parseInt((a.roomName || '').replace(/\D/g, ''), 10) || 0;
    const numB = parseInt((b.roomName || '').replace(/\D/g, ''), 10) || 0;
    return numA - numB;
  }

  return (
    <div className="space-y-6">
      <section className={`rounded-[28px] border p-5 shadow-sm backdrop-blur-xl md:p-6 ${darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70'}`}>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
            <div className="flex items-center gap-3">
              <div>
                <h3 className="text-2xl font-black font-serif-display tracking-tight text-slate-900 dark:text-slate-100">Empty Rooms — Live</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Real-time empty room data from Cloudbeds. Auto-updates every 60s.</p>
              </div>
              {refreshing && (<span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 px-2.5 py-1 text-[10px] font-bold text-indigo-400 animate-pulse"><svg className="h-3 w-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>Updating...</span>)}
            </div>
            <div className="flex items-center gap-3">
              {lastSync && <span className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Synced: {lastSync.toLocaleTimeString()}</span>}
              <button onClick={handleSync} disabled={syncing || refreshing} className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50">{syncing ? (<><svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>Syncing...</>) : 'Sync Now'}</button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400 mr-1">View Mode</span>
            <div className={`flex rounded-xl border p-1 ${darkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-slate-50'}`}>
              {['emptyRooms', 'emptyBeds', 'checklist'].map(mode => (
                <button key={mode} onClick={() => setViewMode(mode)} className={`rounded-lg px-4 py-1.5 text-xs font-bold transition-all ${viewMode === mode ? (darkMode ? 'bg-slate-100 text-slate-900' : 'bg-slate-900 text-white') : (darkMode ? 'text-slate-400' : 'text-slate-500')}`}>
                  {mode === 'emptyRooms' ? 'Empty Rooms' : mode === 'emptyBeds' ? 'Empty Beds' : 'Checklist'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4">
          <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Property Filter</span>
          <div className="mt-3 flex gap-2.5 overflow-x-auto pb-1">
            <button onClick={() => setFilterProperty('All')} className={`whitespace-nowrap rounded-xl px-4 py-2 text-[13px] font-semibold transition-all ${filterProperty === 'All' ? (darkMode ? 'bg-slate-100 text-slate-900' : 'bg-slate-900 text-white') : (darkMode ? 'bg-slate-800/70 text-slate-300' : 'bg-slate-100/85 text-slate-600')}`}>All</button>
            {properties.map(prop => (<button key={prop} onClick={() => setFilterProperty(prop)} className={`whitespace-nowrap rounded-xl px-4 py-2 text-[13px] font-semibold transition-all ${filterProperty === prop ? (darkMode ? 'bg-slate-100 text-slate-900' : 'bg-slate-900 text-white') : (darkMode ? 'bg-slate-800/70 text-slate-300' : 'bg-slate-100/85 text-slate-600')}`}>{PROPERTY_SHORT[prop] || prop}</button>))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400"><span className="text-[10px]">{totalFullyEmptyRooms}</span> fully empty rooms</div>
          {totalRoomsWithVacancies > 0 && (<div className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-amber-500 dark:border-amber-500/30"><span className="text-[10px]">{totalRoomsWithVacancies}</span> partially available rooms</div>)}
          <div className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400"><span className="text-[10px]">{totalEmptyBeds}</span> empty beds</div>
          <div className="flex-1" />
          <button onClick={() => handlePreviewTasks(filterProperty)} disabled={taskLoading || syncing || totalFullyEmptyRooms === 0} className="inline-flex items-center gap-2 rounded-xl bg-indigo-500/10 px-4 py-2 text-xs font-bold text-indigo-400 hover:bg-indigo-500/20 disabled:opacity-30" title={hasSuspectData && totalFullyEmptyRooms === 0 ? 'Disabled: room-level data is incomplete or suspect. Sync Now to refresh.' : totalFullyEmptyRooms === 0 ? 'No empty rooms found' : ''}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
            Create Daily Empty-Room Checks
          </button>
          <button onClick={handlePrepareWhatsApp} disabled={whatsAppLoading || (totalFullyEmptyRooms === 0 && totalRoomsWithVacancies === 0)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-2 text-xs font-bold text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-30" title={hasSuspectData && totalFullyEmptyRooms === 0 && totalRoomsWithVacancies === 0 ? 'Disabled: room-level data is incomplete or suspect. Sync Now to refresh.' : totalFullyEmptyRooms === 0 && totalRoomsWithVacancies === 0 ? 'No empty rooms or vacancies found' : ''}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
            Prepare WhatsApp Update
          </button>
        </div>
      </section>

      {error && (
        <div className={`rounded-2xl border p-4 flex items-start gap-3 ${darkMode ? 'border-rose-500/30 bg-rose-500/10 text-rose-400' : 'border-rose-200 bg-rose-50 text-rose-600'}`}>
          <svg className="w-5 h-5 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          <div className="flex-1 min-w-0"><p className="text-sm font-semibold">Error</p><p className="text-xs mt-1 break-words">{error}</p></div>
          <button onClick={() => setError(null)} className="text-lg leading-none opacity-50 hover:opacity-100">&times;</button>
        </div>
      )}

      {fetchError ? (
        <ErrorCard message="We could not connect to the service right now. Please try again shortly." onRetry={() => onRefresh && onRefresh(true)} darkMode={darkMode} />
      ) : initialLoading && !roomsData ? (
        <div className={`rounded-[28px] border border-dashed p-10 text-center ${darkMode ? 'border-slate-800 bg-[#15181d]/65' : 'border-slate-200 bg-white/65'}`}>
          <svg className="mx-auto h-8 w-8 animate-spin text-indigo-500" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
          <p className="mt-4 text-sm text-slate-400">Loading empty rooms data...</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* EMPTY ROOMS view */}
          {viewMode === 'emptyRooms' && filteredData.map(prop => (
            <section key={prop.propertyId} className={`rounded-[28px] border p-5 md:p-6 shadow-sm ${darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70'}`}>
              <div className="flex items-center justify-between mb-4">
                <div><h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">{PROPERTY_SHORT[prop.propertyName]} — {prop.propertyName}</h4>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400 mt-1">
                    <span>Capacity: {prop.capacity}{prop.propertyType === 'hostel' ? ' beds' : ' rooms'}</span>
                    {prop.occupancy != null ? <span>Occupied: {prop.occupiedBeds}</span> : <span className="text-amber-500">Occupied: unknown</span>}
                    {prop.bedsLeft != null ? <span>Available: {prop.bedsLeft}</span> : <span className="text-amber-500">Available: unknown</span>}
                    {prop.occupancy != null ? <span>Occupancy: {prop.occupancy.toFixed(1)}%</span> : <span className="text-amber-500">Occupancy: unknown</span>}
                  </div>
                  <div className="flex gap-3 text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                    <span>Fully empty rooms: {(prop.fullyEmptyRooms || []).length}</span>
                    <span>Rooms with vacant beds: {(prop.roomsWithVacancies || []).length}</span>
                  </div>
                </div>
                {(prop.apiSuspect || prop.roomsSuspect || prop.authFailed || prop.dataSuspect) && (
                  <div className="flex flex-col items-end gap-1">
                    <span className={`text-[10px] px-2 py-1 rounded-full font-bold ${prop.authFailed ? 'bg-red-500/10 text-red-400' : prop.dataSuspect ? 'bg-amber-500/10 text-amber-500' : 'bg-amber-500/10 text-amber-500'}`}>
                      {prop.authFailed ? 'Auth Failed' : prop.dataSuspect ? 'Data Suspect' : 'API Suspect'}
                    </span>
                    {prop.fetchError && <span className={`text-[9px] px-2 py-0.5 rounded-full max-w-[200px] truncate ${darkMode ? 'bg-red-500/5 text-red-400/70' : 'bg-red-50 text-red-500'}`} title={prop.fetchError}>{prop.fetchError.length > 60 ? prop.fetchError.slice(0, 60) + '...' : prop.fetchError}</span>}
                  </div>
                )}
              </div>
              {(prop.fullyEmptyRooms && prop.fullyEmptyRooms.length > 0) ? (
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {[...prop.fullyEmptyRooms].sort(naturalSortRoom).map((room, i) => {
                    const roomKey = `${prop.propertyId}:${room.roomName}`; const isExpanded = expandedRoom === roomKey;
                    const isHotelRoom = prop.propertyType === 'hotel';
                    const hasCapacity = room.roomCapacity != null && room.roomCapacity > 0;
                    const effectiveTotal = hasCapacity ? room.roomCapacity : room.totalBeds;
                    const isFullyEmpty = hasCapacity ? room.emptyBedCount >= room.roomCapacity : (room.emptyBedCount === room.totalBeds);

                    return (
                      <div key={i} className={`rounded-xl border p-3 transition-all cursor-pointer ${darkMode ? 'border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/10' : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100'}`} onClick={() => toggleExpand(roomKey)}>
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{room.roomName}</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">{room.roomTypeName}{hasCapacity && !isHotelRoom ? ` — ${effectiveTotal}-person room` : ''}</p>
                          </div>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-emerald-500 text-white">
                            {isHotelRoom ? 'Room available' : hasCapacity ? `${room.emptyBedCount} of ${effectiveTotal} beds available` : `${room.emptyBedCount} bed${room.emptyBedCount !== 1 ? 's' : ''} available`}
                          </span>
                        </div>
                        {room.notes && (
                          <div className="mt-1 text-[9px] text-amber-500 italic">{room.notes}</div>
                        )}
                        {isExpanded && (
                          <div className="mt-3 pt-3 border-t border-emerald-500/20 space-y-2">
                            {!isHotelRoom && (room.emptyBeds || []).length > 0 && (
                              <>
                                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Available beds</p>
                                <div className="flex flex-wrap gap-1">{(room.emptyBeds || []).map((bed, bi) => (<span key={bi} className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono">{bed.bedName}</span>))}</div>
                              </>
                            )}
                            <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-400">
                              {hasCapacity && <span>Room capacity: {effectiveTotal}</span>}
                              <span>Empty: {room.emptyBedCount}</span>
                              <span>Occupied: {room.occupiedBedCount}</span>
                              <span>Room ID: {room.roomId || 'N/A'}</span>
                            </div>
                          </div>
                        )}
                        {!isExpanded && !isHotelRoom && (room.emptyBeds || []).length > 0 && (
                          <div className="mt-2">
                            {(room.emptyBeds || []).length <= 5
                              ? <span className="text-[10px] text-slate-400">View {room.emptyBeds.length} available bed{room.emptyBeds.length !== 1 ? 's' : ''}</span>
                              : <span className="text-[10px] text-slate-400">View all {room.emptyBeds.length} available beds</span>
                            }
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : prop.dataSuspect && prop.fullyEmptyRooms && prop.fullyEmptyRooms.length === 0 && prop.roomsWithVacancies && prop.roomsWithVacancies.length === 0 ? (
                <div className={`rounded-xl border p-4 ${darkMode ? 'border-amber-500/20 bg-amber-500/5' : 'border-amber-100 bg-amber-50'}`}>
                  <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">Availability summary received, but room-level details could not be determined.</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-amber-500/80 dark:text-amber-400/70">
                    <span>Available reported: {prop.bedsLeft != null ? prop.bedsLeft : (prop.summary?.dashboardAvailable != null ? prop.summary.dashboardAvailable : 'N/A')}</span>
                    <span>Detailed rooms found: {(prop.fullyEmptyRooms || []).length + (prop.roomsWithVacancies || []).length}</span>
                    {prop.summary && <span>Capacity: {prop.summary.capacity}</span>}
                  </div>
                </div>
              ) : prop.roomSummary ? (
                <div className={`rounded-xl border p-4 ${darkMode ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200 bg-slate-50'}`}><p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{prop.roomSummary}</p></div>
              ) : (
                <p className={`text-sm text-center py-4 ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                  {prop.authFailed ? 'Cloudbeds auth failed. Set API keys in environment.' : prop.fetchError ? prop.fetchError : prop.apiSuspect || prop.dataSuspect ? 'Unable to determine empty rooms — API data suspect. Try Sync Now.' : 'No empty rooms reported.'}
                </p>
              )}
              {prop.roomsWithVacancies && prop.roomsWithVacancies.length > 0 && (
                <div className="mt-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-500 mb-2">Partially available rooms ({prop.roomsWithVacancies.length})</p>
                  <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {[...prop.roomsWithVacancies].sort(naturalSortRoom).map((room, i) => {
                      const hasCapacity = room.roomCapacity != null && room.roomCapacity > 0;
                      const effectiveTotal = hasCapacity ? room.roomCapacity : room.totalBeds;
                      return (
                        <div key={i} className={`rounded-lg border px-2 py-1.5 text-center text-[10px] ${darkMode ? 'border-amber-500/20 bg-amber-500/5' : 'border-amber-200 bg-amber-50'}`}>
                          <span className="font-bold text-slate-700 dark:text-slate-300">{room.roomName}</span>
                          <span className="ml-1 text-amber-500">{hasCapacity ? `${room.emptyBedCount} of ${effectiveTotal} beds available` : `${room.emptyBedCount} bed${room.emptyBedCount !== 1 ? 's' : ''} available`}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          ))}

          {/* EMPTY BEDS view */}
          {viewMode === 'emptyBeds' && filteredData.map(prop => {
            const isHotel = prop.propertyType === 'hotel';
            return (
            <section key={prop.propertyId} className={`rounded-[28px] border p-5 md:p-6 shadow-sm ${darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70'}`}>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">{PROPERTY_SHORT[prop.propertyName]} — {prop.propertyName}</h4>
                  <div className="flex gap-3 text-xs text-slate-400 mt-1">
                    <span>Empty beds: {prop.emptyBeds?.length || 0}</span>
                    <span>Capacity: {prop.capacity}</span>
                    <span>Fully empty rooms: {(prop.fullyEmptyRooms || []).length}</span>
                    <span>Partially available: {prop.roomsWithVacancies?.length || 0}</span>
                  </div>
                </div>
              </div>
              {prop.emptyBeds && prop.emptyBeds.length > 0 ? (
                <div className="space-y-3">
                  {(() => {
                    const grouped = {};
                    for (const bed of prop.emptyBeds) { const key = bed.roomName || 'Unknown'; if (!grouped[key]) grouped[key] = { roomName: key, beds: [], roomTypeName: bed.roomTypeName || 'Unknown' }; grouped[key].beds.push(bed); }
                    return [...Object.values(grouped)].sort(naturalSortRoom).map((group, gi) => {
                      const fullRoom = (prop.fullyEmptyRooms || []).find(r => r.roomName === group.roomName);
                      const partialRoom = (prop.roomsWithVacancies || []).find(r => r.roomName === group.roomName);
                      const contextRoom = fullRoom || partialRoom;
                      const isFullEmpty = !!fullRoom;
                      const hasCapacity = contextRoom?.roomCapacity != null && contextRoom.roomCapacity > 0;
                      const effectiveTotal = hasCapacity ? contextRoom.roomCapacity : (contextRoom?.totalBeds || group.beds.length);
                      return (
                        <div key={gi} className={`rounded-xl border p-3 ${darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-100 bg-slate-50'}`}>
                          <div className="flex items-center justify-between mb-2">
                            <div>
                              <span className="font-bold text-sm text-slate-800 dark:text-slate-200">{group.roomName}</span>
                              <span className="text-[10px] text-slate-400 ml-2">{group.roomTypeName}</span>
                            </div>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${isFullEmpty ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'}`}>
                              {isHotel && isFullEmpty ? 'Room available' : isFullEmpty ? 'Fully empty' : 'Partially available'}
                            </span>
                          </div>
                          {contextRoom && (
                            <div className="flex gap-2 text-[10px] text-slate-400 mb-2">
                              {hasCapacity && <span>Capacity: {effectiveTotal}</span>}
                              <span>Empty: {contextRoom.emptyBedCount}</span>
                              <span>Occupied: {contextRoom.occupiedBedCount}</span>
                              {hasCapacity && !isHotel && <span className="font-semibold text-slate-500">{contextRoom.emptyBedCount} of {effectiveTotal} beds available</span>}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1.5">{group.beds.map((bed, bi) => (<span key={bi} className="text-[10px] px-2 py-1 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono">{bed.bedName}</span>))}</div>
                        </div>
                      );
                    });
                  })()}
                </div>
              ) : (<p className={`text-sm text-center py-4 ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>{prop.authFailed ? 'Cloudbeds auth failed.' : prop.fetchError ? prop.fetchError : 'No empty beds reported.'}</p>)}
            </section>
          );})}

          {/* CHECKLIST view */}
          {viewMode === 'checklist' && (
            <section className={`rounded-[28px] border p-5 md:p-6 shadow-sm ${darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70'}`}>
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between"><div><h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">Daily Empty Room Checklist</h4><p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Track AC, pest spray, cleaning, and lights room by room</p></div><input type="date" value={checklistDate} onChange={e => setChecklistDate(e.target.value)} className={`rounded-2xl border px-4 py-2.5 text-sm font-semibold outline-none ${darkMode ? 'border-slate-700 bg-slate-900/80 text-slate-100 focus:border-indigo-400' : 'border-slate-200 bg-white text-slate-800 focus:border-indigo-500'}`} /></div>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Add Room Number</label>
                    <div className="mt-1 flex gap-2">
                      <input type="text" value={checklistRoomInput} onChange={e => setChecklistRoomInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddChecklistRoom(); } }} placeholder="e.g. 204" className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-semibold outline-none ${darkMode ? 'border-slate-700 bg-slate-900/80 text-slate-100 placeholder:text-slate-500 focus:border-indigo-400' : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:border-indigo-500'}`} />
                      <button onClick={handleAddChecklistRoom} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-500">+ Add</button>
                    </div>
                  </div>
                  <button onClick={handlePopulateFromLive} className="mt-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-[11px] font-semibold text-indigo-500 dark:border-indigo-500/30 hover:bg-indigo-500/5" title="Populate from live empty room data">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg> Populate from Live Data
                  </button>
                </div>
              </div>
              <div className="mt-5 space-y-4">
                {checklistRooms.length === 0 ? (
                  <div className={`rounded-2xl border border-dashed p-8 text-center ${darkMode ? 'border-slate-800 bg-[#15181d]/65' : 'border-slate-200 bg-white/65'}`}><svg className="mx-auto h-10 w-10 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg><h4 className="mt-3 text-base font-bold text-slate-500 dark:text-slate-400">No rooms logged yet</h4><p className="mt-1 text-sm text-slate-400">Add room numbers manually or populate from live data</p></div>
                ) : (
                  checklistRooms.map((room) => {
                    const hasDanger = room.ac === 'On' || room.light === 'On';
                    return (
                      <article key={room.id} className={`rounded-[24px] border p-4 shadow-sm backdrop-blur-xl transition-colors ${hasDanger ? (darkMode ? 'border-rose-500/30 bg-rose-500/10' : 'border-rose-200 bg-rose-50/90') : (darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70')}`}>
                        <div className="flex flex-col gap-4">
                          <div className="flex items-center justify-between">
                            <div><p className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Room Number</p><h4 className="mt-1 text-xl font-black font-serif-display text-slate-900 dark:text-slate-100">{room.roomNumber}</h4><p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{room.property} &bull; {room.date}</p></div>
                            <button onClick={() => handleDeleteChecklistRoom(room.id)} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${darkMode ? 'border-rose-500/25 text-rose-300 hover:bg-rose-500/10' : 'border-rose-200 text-rose-600 hover:bg-rose-50'}`}><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg> Delete</button>
                          </div>
                          <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
                            {[
                              { label: 'AC', field: 'ac', options: [{ value: 'Off', label: 'Off' }, { value: 'On', label: 'On' }], dangerValue: 'On', activeTone: 'safe' },
                              { label: 'Pest Spray', field: 'pest', options: [{ value: 'Pending', label: 'Pending' }, { value: 'Done', label: 'Done' }], activeTone: 'pending' },
                              { label: 'Clean', field: 'clean', options: [{ value: 'Pending', label: 'Pending' }, { value: 'Done', label: 'Done' }], activeTone: 'pending' },
                              { label: 'Light', field: 'light', options: [{ value: 'Off', label: 'Off' }, { value: 'On', label: 'On' }], dangerValue: 'On', activeTone: 'safe' },
                            ].map(({ label, field, options, dangerValue, activeTone }) => {
                              const isDangerActive = room[field] === dangerValue;
                              const tone = isDangerActive ? 'danger' : room[field] === 'Pending' ? 'pending' : activeTone;
                              return (
                                <div key={field} className="min-w-0">
                                  <p className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.2em] text-slate-400">{label}</p>
                                  <div className={`flex rounded-xl border p-0.5 ${darkMode ? 'border-slate-700 bg-slate-800/60' : 'border-slate-200/80 bg-white/70'}`}>
                                    {options.map(opt => {
                                      const isActive = room[field] === opt.value;
                                      const activeClass = tone === 'danger' ? 'bg-rose-500 text-white border-rose-500' : tone === 'pending' ? 'bg-amber-400/90 text-amber-950 border-amber-400' : 'bg-emerald-500 text-white border-emerald-500';
                                      const inactiveClass = darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-700';
                                      return (<button key={opt.value} type="button" onClick={() => handleChecklistToggle(room.id, field, opt.value)} className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-all ${isActive ? activeClass : `border-transparent ${inactiveClass}`}`}>{opt.label}</button>);
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {viewMode !== 'checklist' && filteredData.length > 0 && hasSuspectData && allDataSuspect && (
            <div className={`rounded-[28px] border p-6 text-center ${darkMode ? 'border-amber-500/20 bg-amber-500/5' : 'border-amber-200 bg-amber-50'}`}>
              <svg className="mx-auto h-12 w-12 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
              <h4 className="mt-4 text-lg font-black font-serif-display text-amber-600 dark:text-amber-400">Availability Summary Only</h4>
              <p className="mt-2 text-sm text-amber-600/80 dark:text-amber-400/80 max-w-md mx-auto">Availability summary received, but room-level details could not be determined. Tonight reservation fetch or room inventory may have failed.</p>
              {filteredData.map(prop => (
                <div key={prop.propertyId} className="mt-3 inline-flex items-center gap-3 rounded-xl border px-4 py-2 text-xs font-semibold text-amber-600 dark:text-amber-400 dark:border-amber-500/30">
                  <span>{PROPERTY_SHORT[prop.propertyName] || prop.propertyName}</span>
                  <span className="text-amber-500">Available reported: {prop.bedsLeft != null ? prop.bedsLeft : (prop.summary?.dashboardAvailable != null ? prop.summary.dashboardAvailable : 'N/A')}</span>
                  <span className="text-amber-500">Detailed rooms found: {(prop.fullyEmptyRooms || []).length + (prop.roomsWithVacancies || []).length}</span>
                </div>
              ))}
              <p className="mt-4 text-xs text-amber-500/70 dark:text-amber-400/60">Create Daily Empty-Room Checks and Prepare WhatsApp Update are disabled until detailed room data is available. Try Sync Now to refresh.</p>
            </div>
          )}

          {viewMode !== 'checklist' && filteredData.length > 0 && !allDataSuspect && filteredData.every(p => (p.fullyEmptyRooms || []).length === 0 && (p.roomsWithVacancies || []).length === 0) && (
            <div className={`rounded-[28px] border border-dashed p-10 text-center ${darkMode ? 'border-slate-800 bg-[#15181d]/65' : 'border-slate-200 bg-white/65'}`}><svg className="mx-auto h-12 w-12 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg><h4 className="mt-4 text-lg font-black font-serif-display text-slate-900 dark:text-slate-100">All Properties Full</h4><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No empty rooms or partially available beds found.</p></div>
          )}

          {viewMode !== 'checklist' && filteredData.length > 0 && !allDataSuspect && hasSuspectData && (
            <div className={`rounded-[28px] border border-dashed p-6 text-center ${darkMode ? 'border-amber-500/15 bg-amber-500/[0.03]' : 'border-amber-200 bg-amber-50/50'}`}>
              <svg className="mx-auto h-10 w-10 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <p className="mt-3 text-sm text-amber-600/80 dark:text-amber-400/80 max-w-md mx-auto">Some properties have suspect or incomplete data. Room-level actions are disabled for those properties.</p>
            </div>
          )}
        </div>
      )}

      {showTaskModal && taskPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={() => { setShowTaskModal(false); setTaskPreview(null); }}>
          <div className={`rounded-[28px] border p-6 w-full max-w-lg mx-4 shadow-2xl max-h-[85vh] overflow-y-auto ${darkMode ? 'border-white/10 bg-[#1a1d23]' : 'border-white/70 bg-white'}`} onClick={e => e.stopPropagation()}>
            <h3 className="text-xl font-black font-serif-display text-slate-900 dark:text-slate-100">Create Daily Empty-Room Checks</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Preview before generating tasks</p>
            <div className="mt-4 space-y-3">
              <div><label className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Date</label><input type="date" value={taskConfig.date} onChange={e => setTaskConfig(prev => ({ ...prev, date: e.target.value }))} className={`mt-1 w-full rounded-xl border px-4 py-2 text-sm ${darkMode ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-800'}`} /></div>
              <div><label className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Task Category</label><select value={taskConfig.taskCategory} onChange={e => setTaskConfig(prev => ({ ...prev, taskCategory: e.target.value }))} className={`mt-1 w-full rounded-xl border px-4 py-2 text-sm ${darkMode ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-800'}`}><option value="overnight_maintenance">Overnight Maintenance</option><option value="cockroach_spraying">Overnight Pest Control</option><option value="ac_check">Overnight AC Check</option><option value="empty_room_check">Daily Empty-Room Check</option></select></div>
              <div><label className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Shift</label><select value={taskConfig.shift} onChange={e => setTaskConfig(prev => ({ ...prev, shift: e.target.value }))} className={`mt-1 w-full rounded-xl border px-4 py-2 text-sm ${darkMode ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-800'}`}><option value="overnight">Overnight</option><option value="night">Night</option><option value="afternoon">Afternoon</option><option value="morning">Morning</option></select></div>
              <div className={`rounded-xl border p-3 ${darkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-100 bg-slate-50'}`}><p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">Checklist:</p>{DEFAULT_CHECKLIST.map((item, i) => (<div key={i} className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400 py-0.5"><span className="text-emerald-500 mt-0.5">&#10003;</span><span>{item}</span></div>))}</div>
              <div className={`rounded-xl border p-3 ${darkMode ? 'border-slate-700 bg-slate-800/50' : 'border-slate-100 bg-slate-50'}`}><p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{taskPreview.newTasksCount} new task{taskPreview.newTasksCount !== 1 ? 's' : ''} to create</p>{taskPreview.existingDuplicates > 0 && <p className="text-xs text-amber-500 mt-1">{taskPreview.existingDuplicates} already exist (will be skipped)</p>}<div className="mt-2 space-y-1 max-h-32 overflow-y-auto">{taskPreview.plannedTasks.map((t, i) => (<div key={i} className={`flex items-center gap-2 text-[10px] px-2 py-1 rounded ${t.alreadyExists ? 'bg-amber-500/5 text-amber-400' : 'bg-emerald-500/5 text-emerald-400'}`}><span>{t.alreadyExists ? '\u26A0' : '\u2713'}</span><span>{t.propertyName}: {t.roomName} ({t.emptyBedCount}{t.totalBeds != null && t.totalBeds > 0 ? ` of ${t.totalBeds}` : ''} empty)</span></div>))}</div></div>
            </div>
            <div className="mt-5 flex gap-3 justify-end"><button onClick={() => { setShowTaskModal(false); setTaskPreview(null); }} className="rounded-xl border px-4 py-2 text-sm font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400">Cancel</button><button onClick={handleConfirmGenerateTasks} disabled={syncing || taskPreview.newTasksCount === 0} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-50">{syncing ? 'Creating...' : `Generate ${taskPreview.newTasksCount} Tasks`}</button></div>
          </div>
        </div>
      )}

      {showWhatsAppModal && whatsAppData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={() => { setShowWhatsAppModal(false); setWhatsAppData(null); }}>
          <div className={`rounded-[28px] border p-6 w-full max-w-lg mx-4 shadow-2xl max-h-[85vh] overflow-y-auto ${darkMode ? 'border-white/10 bg-[#1a1d23]' : 'border-white/70 bg-white'}`} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between"><div><h3 className="text-xl font-black font-serif-display text-slate-900 dark:text-slate-100">WhatsApp Update</h3><p className="text-xs text-slate-400 mt-0.5">{whatsAppData.dateLabel}</p></div><button onClick={() => setWhatsAppEditMode(!whatsAppEditMode)} className={`text-[10px] px-2 py-1 rounded-lg font-bold ${whatsAppEditMode ? 'bg-indigo-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>{whatsAppEditMode ? 'Editing' : 'Edit'}</button></div>
            <div className={`mt-4 rounded-xl border p-4 whitespace-pre-wrap text-sm font-mono ${darkMode ? 'border-slate-700 bg-slate-800/50 text-slate-200' : 'border-slate-100 bg-slate-50 text-slate-700'}`}>{whatsAppEditMode ? (<textarea value={whatsAppEdited} onChange={e => setWhatsAppEdited(e.target.value)} rows={12} className="w-full bg-transparent border-none outline-none resize-none text-sm font-mono text-current" />) : whatsAppEdited}</div>
            <div className="mt-5 flex gap-3 justify-end"><button onClick={() => { setShowWhatsAppModal(false); setWhatsAppData(null); }} className="rounded-xl border px-4 py-2 text-sm font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400">Cancel</button><button onClick={handleCopyWhatsApp} className="inline-flex items-center gap-2 rounded-xl bg-slate-500/10 px-4 py-2 text-sm font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-500/20"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>Copy Message</button><button onClick={handleOpenWhatsApp} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-500"><svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>Open WhatsApp</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
