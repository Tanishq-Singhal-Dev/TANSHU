import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API = (import.meta.env.VITE_API_BASE_URL || 'https://tanshu.onrender.com').replace(/\/$/, '');
const storedId = localStorage.getItem('campuspulse-user-id') || '';
const icons = { sparkle: '✳', pin: '⌖', calendar: '▦', ticket: '▣', chart: '▥', search: '⌕', arrow: '↗', bolt: 'ϟ' };

async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return body;
}

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.value)) return payload.value;
  if (Array.isArray(payload?.items)) return payload.items;
  return [];
}

function App() {
  const [events, setEvents] = useState([]);
  const [selectedId, setSelectedId] = useState(() => new URLSearchParams(location.search).get('event') || '');
  const [eventDetails, setEventDetails] = useState(null);
  const [attendees, setAttendees] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [userId, setUserId] = useState(storedId);
  const [role, setRole] = useState('Student');
  const [section, setSection] = useState('Discover');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All events');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [apiState, setApiState] = useState('connecting');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const result = await request('/api/events');
      setApiState('connected');
      const list = normalizeList(result);
      setEvents(list);
      setSelectedId(current => current && list.some(event => event.id === current) ? current : list[0]?.id || '');
      setNotice(null);
    } catch (error) {
      setApiState('offline');
      setNotice({ type: 'error', text: `Couldn’t load events: ${error.message}` });
    } finally { setLoading(false); }
  }, []);

  const loadMySpots = useCallback(async () => {
    if (!userId.trim()) { setRegistrations([]); return; }
    try {
      const result = await request(`/api/me/registrations?user_id=${encodeURIComponent(userId.trim())}`);
      setRegistrations(normalizeList(result));
    } catch (error) {
      setRegistrations([]);
      setNotice({ type: 'error', text: `Couldn’t load your spots: ${error.message}` });
    }
  }, [userId]);

  useEffect(() => { loadEvents(); }, [loadEvents]);
  useEffect(() => { localStorage.setItem('campuspulse-user-id', userId); }, [userId]);
  useEffect(() => { if (userId.trim()) loadMySpots(); else setRegistrations([]); }, [loadMySpots, userId]);
  useEffect(() => {
    if (!selectedId) { setEventDetails(null); setAttendees(null); return; }
    let active = true;
    setDetailLoading(true);
    setAttendees(null);
    request(`/api/events/${encodeURIComponent(selectedId)}`)
      .then(result => { if (active) setEventDetails(result); })
      .catch(error => { if (active) setNotice({ type: 'error', text: `Couldn’t load event details: ${error.message}` }); })
      .finally(() => { if (active) setDetailLoading(false); });
    if (role !== 'Student') {
      request(`/api/events/${encodeURIComponent(selectedId)}/registrations`)
        .then(result => { if (active) setAttendees(normalizeList(result)); })
        .catch(error => { if (active) { setAttendees(null); if (error.status !== 403) setNotice({ type: 'error', text: `Attendee list: ${error.message}` }); } });
    }
    return () => { active = false; };
  }, [selectedId, role]);

  const selectedEvent = eventDetails || events.find(event => event.id === selectedId);
  const registeredEventIds = useMemo(() => new Set(registrations.map(row => row.event_id || row.event?.id)), [registrations]);
  const visibleEvents = useMemo(() => events.filter(event => {
    const matchesQuery = event.title?.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === 'All events' || (filter === 'Open spots' && !['closed', 'full'].includes(event.status?.toLowerCase())) || (filter === 'My spots' && registeredEventIds.has(event.id));
    const matchesOrganizer = section !== 'Owned by me' || event.organizer_id === userId.trim();
    return matchesQuery && matchesFilter && matchesOrganizer;
  }), [events, query, filter, registeredEventIds, section, userId]);
  const selectedIsRegistered = registeredEventIds.has(selectedId);
  const occupied = attendees?.length ?? 0;
  const fill = selectedEvent?.capacity ? Math.min(100, Math.round(occupied / selectedEvent.capacity * 100)) : 0;

  async function register() {
    if (!userId.trim()) { setNotice({ type: 'error', text: 'Enter the user ID used by the event service to save a spot. There is no sign-in screen.' }); return; }
    if (!selectedId) return;
    setBusy(true);
    try {
      await request('/api/registrations', { method: 'POST', body: JSON.stringify({ user_id: userId.trim(), event_id: selectedId }) });
      setNotice({ type: 'success', text: 'You’re on the list. Your spot is saved!' });
      await loadMySpots();
      if (role !== 'Student') {
        const rows = await request(`/api/events/${encodeURIComponent(selectedId)}/registrations`);
        setAttendees(normalizeList(rows));
      }
    } catch (error) {
      setNotice({ type: error.status === 409 ? 'info' : 'error', text: error.status === 409 ? 'Looks like this spot is already taken, or the event is full.' : `Registration couldn’t be completed: ${error.message}` });
    } finally { setBusy(false); }
  }

  function showSection(value) {
    setSection(value);
    if (value === 'Discover') setFilter('All events');
    if (value === 'My spots') setFilter('My spots');
    if (value === 'Owned by me') setFilter('All events');
  }

  const title = section === 'My spots' ? 'Your next campus moments' : section === 'Owned by me' ? 'Organizer overview' : 'Find your people. Find your thing.';
  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top" onClick={() => showSection('Discover')}><span className="brand-mark">{icons.sparkle}</span><span>Campus<span className="brand-accent">Pulse</span></span></a>
      <nav className="main-nav" aria-label="Main navigation">
        <button className={section === 'Discover' ? 'nav-link active' : 'nav-link'} onClick={() => showSection('Discover')}>Discover</button>
        <button className={section === 'My spots' ? 'nav-link active' : 'nav-link'} onClick={() => showSection('My spots')}>My spots <span className="nav-count">{registrations.length || ''}</span></button>
        <button className={section === 'Owned by me' ? 'nav-link active' : 'nav-link'} onClick={() => showSection('Owned by me')}>Organizer view</button>
      </nav>
      <div className="top-actions">
        <span className="connection"><span className={apiState === 'connected' ? 'online-dot' : apiState === 'offline' ? 'offline-dot' : 'connecting-dot'} /> {apiState === 'connected' ? 'API connected' : apiState === 'offline' ? 'API unavailable' : 'Connecting to API'}</span>
        <label className="identity"><span className="avatar">{userId ? 'Y' : '＋'}</span><input aria-label="User ID" value={userId} onChange={e => setUserId(e.target.value)} placeholder="User ID" /></label>
      </div>
    </header>

    <main id="top" className="page-wrap">
      <section className="welcome-row">
        <div><div className="eyebrow"><span>{icons.pin}</span> YOUR CAMPUS, IN GOOD COMPANY</div><h1>{title}</h1><p className="subhead">Little moments make the best campus memories. See what’s happening around you.</p></div>
        <div className="welcome-meta"><span className="date-pill"><span>◷</span> {new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</span><button className="sync-button" onClick={loadEvents} disabled={loading}><span className={loading ? 'sync-icon spinning' : 'sync-icon'}>↻</span> Sync events</button></div>
      </section>

      {notice && <div className={`notice ${notice.type}`} role="status"><span>{notice.type === 'success' ? '✓' : 'i'}</span>{notice.text}<button onClick={() => setNotice(null)} aria-label="Dismiss">×</button></div>}

      <section className="hero-card">
        <div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/>
        <div className="hero-copy"><div className="hero-label"><span className="live-dot"/> CAMPUS SPOTLIGHT</div><h2>Make room for<br/>something <em>unexpected.</em></h2><p>From late-night ideas to new friends, your next favorite memory is closer than you think.</p><button className="hero-button" onClick={() => { const first = events.find(e => !['closed','full'].includes(e.status?.toLowerCase())); if (first) setSelectedId(first.id); }}>Explore what’s on <span>↗</span></button></div>
        <div className="hero-art" aria-hidden="true"><div className="sun"/><div className="hill hill-back"/><div className="hill hill-front"/><div className="hero-sticker sticker-a">✳</div><div className="hero-sticker sticker-b">✦</div><div className="hero-note">good things<br/>happen here <span>↗</span></div></div>
        <div className="hero-side-label">YOUR CAMPUS • YOUR COMMUNITY</div>
      </section>

      <section className="content-grid">
        <div className="events-column">
          <div className="section-heading"><div><div className="eyebrow muted">A LITTLE SOMETHING FOR EVERYONE</div><h2>{section === 'My spots' ? 'Your saved spots' : section === 'Owned by me' ? 'Events & community' : 'Explore events'}</h2></div><div className="event-total"><strong>{visibleEvents.length}</strong><span> events to explore</span></div></div>
          <div className="toolbar"><div className="searchbox"><span>{icons.search}</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search events, clubs, ideas..." aria-label="Search events"/><kbd>⌘ K</kbd></div><div className="filters">{['All events', 'Open spots', 'My spots'].map(item => <button key={item} onClick={() => { setFilter(item); if (item === 'My spots') loadMySpots(); }} className={filter === item ? 'filter active' : 'filter'}>{item}</button>)}</div></div>
          {loading ? <div className="loading-state"><span className="loader"/> Gathering good things for you…</div> : visibleEvents.length ? <div className="event-list">{visibleEvents.map((event, index) => <EventCard key={event.id} event={event} index={index} selected={event.id === selectedId} registered={registeredEventIds.has(event.id)} onClick={() => setSelectedId(event.id)}/>)}</div> : <div className="empty-state"><span>✳</span><h3>No events in this corner yet</h3><p>Try a different search or check back soon.</p></div>}
        </div>

        <aside className="right-rail">
          <div className="detail-card">
            <div className="detail-top"><div className="eyebrow muted">EVENT DETAILS <span className="api-tag">GET /api/events/{'{id}'}</span></div><button className="more-button" aria-label="Event actions">···</button></div>
            {detailLoading ? <div className="detail-loading"><span className="loader"/> Loading details…</div> : selectedEvent ? <>
              <div className={`detail-art art-${Math.abs((selectedEvent.title || '').length) % 4}`}><span className="art-label">CAMPUS PULSE <b>✳</b></span><div className="art-shape shape-one"/><div className="art-shape shape-two"/><span className="art-emoji">{artFor(selectedEvent.title)}</span><span className="art-scribble">make<br/>a day of it</span></div>
              <div className="detail-body"><div className="status-line"><span className={['closed','full'].includes(selectedEvent.status?.toLowerCase()) ? 'status closed' : 'status'}><i/>{selectedEvent.status || 'Open'}</span><span className="api-tag">GET /api/events</span></div><h3>{selectedEvent.title}</h3><div className="detail-meta"><span>◷ &nbsp;Coming up on campus</span><span>⌖ &nbsp;Campus venue</span></div>
                <div className="capacity-box"><div className="capacity-top"><span>Capacity <b>{selectedEvent.capacity ?? '—'}</b></span><span>{role === 'Student' ? 'Open until full' : attendees ? `${occupied} registered` : 'Count unavailable'}</span></div><div className="progress"><span style={{ width: `${attendees ? fill : 0}%` }}/></div><div className="capacity-foot"><span>{attendees ? `${fill}% of capacity` : role === 'Student' ? 'Public attendee count unavailable' : 'Attendee totals shown when available'}</span><span>{role === 'Student' ? 'Seats' : 'Capacity'}</span></div></div>
                <div className="detail-actions"><button className="register-button" disabled={busy || selectedIsRegistered || ['closed','full'].includes(selectedEvent.status?.toLowerCase())} onClick={register}>{busy ? 'Saving your spot…' : selectedIsRegistered ? '✓  You’re registered' : 'Save me a spot'} <span>{icons.arrow}</span></button><button className="share-button" onClick={() => navigator.clipboard?.writeText(`${location.origin}/?event=${selectedEvent.id}`)}>↗</button></div>
                {role !== 'Student' && <div className="attendee-section"><div className="attendee-heading"><b>Attendee list</b><span className="api-tag">GET /api/events/{'{id}'}/registrations</span></div>{attendees?.length ? attendees.slice(0, 5).map((row, i) => <div className="attendee" key={row.id || row.user_id}><span className="attendee-avatar">{i + 1}</span><span>Attendee {String(i + 1).padStart(2, '0')}</span><span className="attendee-check">✓</span></div>) : <p className="attendee-empty">{attendees ? 'No one has registered yet.' : 'Attendee details are unavailable for this event.'}</p>}</div>}
              </div>
            </> : <div className="detail-loading">Choose an event to see more.</div>}
          </div>
          <div className="my-spots-card"><div className="mini-icon">{icons.ticket}</div><div><b>My spots</b><p>{userId ? `${registrations.length} event${registrations.length === 1 ? '' : 's'} saved for you` : 'Add an attendee ID to see your registrations.'}</p></div><button onClick={() => showSection('My spots')} aria-label="View my spots">↗</button></div>
          {role === 'Admin' && <div className="report-card"><div className="eyebrow muted">CAMPUS SNAPSHOT <span className="api-tag">GET /api/events</span></div><div className="report-stats"><div><strong>{events.length}</strong><span>Total events</span></div><div><strong>{registrations.length}</strong><span>Your registrations</span></div></div><div className="report-note">Registration counts are available for events you can view as an organizer.</div></div>}
        </aside>
      </section>
      <footer className="footer"><span>CampusPulse <b>✳</b></span><span>Made for campus, made for you.</span><span className="footer-api"><i/> Connected to tanshu.onrender.com</span></footer>
    </main>

    <div className="role-switch" aria-label="Choose a view"><span>VIEW AS</span>{['Student','Organizer','Admin'].map(name => <button className={role === name ? 'selected' : ''} key={name} onClick={() => setRole(name)}>{name}</button>)}</div>
  </div>;
}

function indexFrom(value = '') { return [...value].reduce((sum, char) => sum + char.charCodeAt(0), 0); }
function artFor(title = '') { const options = ['✦', '◒', '✿', '☼', '✳']; return options[indexFrom(title) % options.length]; }
function EventCard({ event, index, selected, registered, onClick }) {
  const tones = ['peach', 'lavender', 'mint', 'yellow'];
  const closed = ['closed', 'full'].includes(event.status?.toLowerCase());
  return <button className={`event-card ${selected ? 'selected' : ''}`} onClick={onClick}>
    <span className={`event-thumb ${tones[index % tones.length]}`}><span className="thumb-symbol">{artFor(event.title)}</span><span className="thumb-tape"/></span>
    <span className="event-info"><span className="event-kicker">{event.status || 'Upcoming'} <span>·</span> CAMPUS EVENT</span><strong>{event.title}</strong><span className="event-description">A fresh idea, a new skill, and good people to share it with.</span><span className="event-detail-line"><span>◷ &nbsp;Coming soon</span><span>⌖ &nbsp;Campus</span></span></span>
    <span className="event-side"><span className={closed ? 'status closed' : 'status'}><i/>{closed ? 'Full' : registered ? 'Joined' : 'Open'}</span><span className="capacity-small">{event.capacity ?? '—'} <small>spots</small></span><span className="event-arrow">↗</span></span>
  </button>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
