import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeKpis,
  getSchedule,
  parseAiRequest,
} from './services/api';
import { apiRequest, loadServerSession, SERVER_MODE, uploadMeetingRecording } from './services/serverApi';
import { findMeetingOptions, getMeetingRequestResult, placementKey } from './services/planner';
import { mergeImportedRequests } from './services/plannerImport';
import { PlanningView } from './components/PlanningView';
import { LoginView } from './components/LoginView';
import { getSession, signOut } from './services/accounts';
import { compareTasks, localDate } from './services/analytics';
import { getTasks, saveTasks } from './services/tasks';
import { getMeetingReports, getReportTaskId, startMeetingReport } from './services/meetingReports';
import { AdminView } from './components/AdminView';
import { AnalyticsView } from './components/AnalyticsView';
import { SupportAssistant } from './components/SupportAssistant';
import { askSupport } from './services/support';
import { RecordingsView } from './components/RecordingsView';
import { createRoomInvite, getHostedRoom, getUnscheduledRooms, openHostedRoom, readRoomInvite, saveRoomInvitees } from './services/roomInvites';
import { MeetingDetails } from './components/MeetingDetails';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { KpiCards } from './components/KpiCards';
import { AiControls } from './components/AiControls';
import { TimelineGrid } from './components/TimelineGrid';
import { ConflictsPanel } from './components/ConflictsPanel';
import {
  FinanceView,
  HomeOverview,
  RequestsView,
  SettingsSupportView,
} from './components/SecondaryViews';

const MeetingRoom = lazy(() => import('./components/MeetingRoom').then(({ MeetingRoom }) => ({ default: MeetingRoom })));

const DEFAULT_TABS = [
  { id: 'tab-schedule', title: 'Расписание · 09.12', type: 'schedule', section: 'calendar' },
  {
    id: 'tab-req3',
    title: 'Конфликт: REQ-3',
    type: 'conflict',
    section: 'calendar',
    conflictId: 'REQ-3',
  },
];

const WORKSPACE_KEY = 'forum-erp.planner.v1';

function loadWorkspace(initialData) {
  try {
    const saved = JSON.parse(localStorage.getItem(WORKSPACE_KEY) || 'null');
    if (Array.isArray(saved?.meetings) && Array.isArray(saved.requests)) return saved;
  } catch {
    // Start with the bundled schedule when there is no readable saved workspace.
  }
  return { meetings: initialData.meetings, requests: initialData.requests };
}

export default function App() {
  const initialData = useMemo(() => getSchedule(), []);

  const [user, setUser] = useState(getSession);
  const [tasks, setTasks] = useState(() => SERVER_MODE ? [] : getTasks());
  const [reports, setReports] = useState(() => SERVER_MODE ? {} : getMeetingReports());
  const [authLoading, setAuthLoading] = useState(SERVER_MODE);
  const [serverIssue, setServerIssue] = useState('');
  const [onlineRoom, setOnlineRoom] = useState(null);
  const [roomError, setRoomError] = useState('');
  const [serverRooms, setServerRooms] = useState([]);
  const [openedMeeting, setOpenedMeeting] = useState(null);
  const [roomInvite, setRoomInvite] = useState(() => readRoomInvite(window.location.href));
  const canManageAccounts = user?.role === 'manager';

  const [workspace, setWorkspace] = useState(() => SERVER_MODE ? { meetings: [], requests: [] } : loadWorkspace(initialData));
  const employees = workspace.employees || initialData.employees;
  const rooms = workspace.rooms || initialData.rooms;
  const { meetings, requests } = workspace;
  const [plannerNotice, setPlannerNotice] = useState('');
  const activeJobs = Object.values(reports).some(({ status }) => ['queued', 'transcribing', 'summarizing'].includes(status));

  const [activeSection, setActiveSection] = useState('calendar');
  const [selectedFilter, setSelectedFilter] = useState(null);
  const [viewMode, setViewMode] = useState('rooms');

  const [tabs, setTabs] = useState(DEFAULT_TABS);
  const [activeTabId, setActiveTabId] = useState('tab-schedule');
  const [focusedConflictId, setFocusedConflictId] = useState('REQ-3');

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [lastParsedRequest, setLastParsedRequest] = useState(null);
  const [meetingAnswer, setMeetingAnswer] = useState(null);
  const [diplomatMessage, setDiplomatMessage] = useState('После применения варианта здесь появится текст о запланированных изменениях.');
  const [notifications, setNotifications] = useState([]);

  const aiInputRef = useRef(null);

  useEffect(() => {
    const updateInvite = () => setRoomInvite(readRoomInvite(window.location.href));
    window.addEventListener('hashchange', updateInvite);
    return () => window.removeEventListener('hashchange', updateInvite);
  }, []);

  useEffect(() => {
    if (!SERVER_MODE) return;
    let active = true;
    loadServerSession().then((account) => { if (active) setUser(account); })
      .catch((error) => { if (active) setServerIssue(error.message); })
      .finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!SERVER_MODE || !user) return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const [calendar, nextTasks, nextReports, nextRooms] = await Promise.all(
          ['/schedule', '/tasks', '/recordings', '/rooms'].map((path) => apiRequest(path, { signal: controller.signal }))
        );
        if (controller.signal.aborted) return;
        setWorkspace((previous) => previous.version > calendar.version ? previous : calendar);
        setTasks(nextTasks);
        setReports(nextReports);
        setServerRooms(nextRooms);
        setServerIssue('');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 401) setUser(null);
        else setServerIssue(error.message);
      }
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
    };
  }, [user]);

  useEffect(() => {
    if (!SERVER_MODE || !user || !activeJobs) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      apiRequest('/recordings', { signal: controller.signal })
        .then((next) => { if (!controller.signal.aborted) setReports(next); })
        .catch((error) => { if (!controller.signal.aborted && error.status === 401) setUser(null); });
    }, 2000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [user, activeJobs]);

  useEffect(() => {
    if (!SERVER_MODE || !user || !roomInvite?.id) return;
    const controller = new AbortController();
    setRoomError('');
    apiRequest(`/rooms/${roomInvite.id}`, { signal: controller.signal })
      .then((room) => { if (!controller.signal.aborted) setOnlineRoom(room); })
      .catch((error) => { if (!controller.signal.aborted) setRoomError(error.message); });
    return () => controller.abort();
  }, [user, roomInvite?.id]);

  useEffect(() => {
    if (SERVER_MODE) return;
    try {
      localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace));
    } catch {
      setPlannerNotice('Не удалось сохранить изменения для следующего открытия сайта.');
    }
  }, [workspace]);

  const plannerInput = useMemo(() => ({
    workday: initialData.workday, employees, rooms, meetings,
    managedMeetingIds: initialData.managedMeetingIds, allRequests: requests, version: workspace.version,
  }), [initialData, employees, rooms, meetings, requests, workspace.version]);

  const conflicts = useMemo(() => requests.map((request) => {
    const booked = meetings.find((meeting) => (meeting.sourceRequest || meeting.id) === request.id);
    const common = { ...request, requestId: request.id };
    if (booked) return { ...common, resolved: true, resolvedLabel: `${booked.start}–${booked.end}` };
    const { reason, status } = getMeetingRequestResult(plannerInput, request);
    return {
      ...common,
      resolved: false,
      reason: reason || 'Есть подходящие слоты. Выберите вариант для календаря.',
      options: status === 'invalid' ? [] : findMeetingOptions(plannerInput, request),
    };
  }), [meetings, requests, plannerInput]);

  const kpi = useMemo(
    () => computeKpis(meetings, employees, rooms, conflicts, requests.length),
    [meetings, employees, rooms, conflicts, requests.length]
  );

  const applySchedule = async (schedule, change, serverChoice) => {
    const ids = new Set(schedule.map((meeting) => meeting.id));
    if (ids.size !== schedule.length || meetings.some((meeting) => !ids.has(meeting.id))) {
      setPlannerNotice('Вариант не применён. В календаре должны сохраниться все существующие встречи.');
      return;
    }
    const current = new Set(meetings.map(placementKey));
    let result;
    if (SERVER_MODE) {
      try {
        result = await apiRequest('/schedule/apply', { method: 'POST', body: { ...serverChoice, version: workspace.version } });
      } catch (error) {
        if (error.status === 409) {
          const latest = await apiRequest('/schedule').catch(() => null);
          if (latest) setWorkspace(latest);
        }
        setPlannerNotice(error.message);
        setServerIssue(error.message);
        return;
      }
      setServerIssue('');
    }
    const changed = (result?.meetings || schedule).filter((meeting) => !current.has(placementKey(meeting)));
    if (result) setWorkspace(result);
    if (!changed.length) return;
    if (!result) setWorkspace((previous) => ({ ...previous, meetings: schedule }));
    const message = `Изменения календаря: ${changed.map((meeting) => `«${meeting.title}» ${meeting.start}–${meeting.end}`).join(', ')}.`;
    setPlannerNotice(message);
    setDiplomatMessage(change ? `${message} ${change}` : message);
    setNotifications((previous) => [message, ...previous.slice(0, 6)]);
  };

  const handleApplyCompromise = (requestId, optionId) => {
    const option = conflicts.find((conflict) => conflict.requestId === requestId)?.options?.find((item) => item.id === optionId);
    if (!option) return;
    const updates = [option.meeting, ...option.moves.map(({ meeting }) => meeting)];
    const updatedIds = new Set(updates.map((item) => item.id));
    applySchedule([...meetings.filter((meeting) => !updatedIds.has(meeting.id)), ...updates], option.change, { request_id: requestId, option_id: optionId });
  };

  const addRequest = async (request) => {
    try {
      if (SERVER_MODE) {
        const result = await apiRequest('/meeting-requests', { method: 'POST', body: request });
        setWorkspace(result);
      } else {
        setWorkspace((previous) => ({ ...previous, requests: [request, ...previous.requests] }));
      }
      setPlannerNotice('');
      return true;
    } catch (error) {
      setPlannerNotice(error.message);
      setServerIssue(error.message);
      return false;
    }
  };

  const importRequests = async (rows) => {
    if (SERVER_MODE) {
      const result = await apiRequest('/meeting-requests/import', { method: 'POST', body: { requests: rows } });
      setWorkspace(result.workspace);
      setPlannerNotice('');
      return result;
    }
    const result = mergeImportedRequests(requests, rows);
    setWorkspace((previous) => ({ ...previous, requests: result.requests }));
    setPlannerNotice('');
    return result;
  };

  const handleSubmitAiRequest = async (userText) => {
    setMeetingAnswer(null);
    const question = userText.toLowerCase().replaceAll('ё', 'е');
    const bookingCommand = /^(?:(?:пожалуйста|можешь)[, ]+)?(?:поставь|назначь|запланируй|создай|добавь|организуй)\s+(?:новую\s+)?(?:встреч|созвон|заявк)|^(?:найди|подбери)\s+(?:слот|время)\s+для/u.test(question);
    const meetingDetails = /(?:на|длительностью)\s+\d+\s*(?:мин|час)/u.test(question) && /(?:с\s+\S+|[eе]\d+|онлайн|гибрид)/u.test(question);
    const isQuestion = /\?\s*$|^(?:скажи|расскажи|покажи|какие|какой|где|что|как|сравни|почему)(?:\s|$)/u.test(question);
    if (!bookingCommand && (!meetingDetails || isQuestion)) {
      setLastParsedRequest(null);
      setMeetingAnswer(await askSupport(userText, { canManageAccounts }));
      return;
    }
    const parsed = SERVER_MODE
      ? await apiRequest('/parse', { method: 'POST', body: { text: userText }, signal: AbortSignal.timeout(15000) })
      : parseAiRequest(userText);
    if (!await addRequest(parsed)) throw new Error('Заявку не удалось сохранить. Попробуйте ещё раз.');
    setLastParsedRequest(parsed);
    handleSelectSection('planner');
  };

  const handleSelectSection = (sectionId) => {
    if (sectionId === 'admin' && !canManageAccounts) return;
    setActiveSection(sectionId);
    if (sectionId === 'ai') {
      setActiveSection('calendar');
      window.setTimeout(() => {
        aiInputRef.current?.focus();
      }, 40);
      return;
    }

    if (sectionId === 'calendar') {
      setActiveTabId('tab-schedule');
      return;
    }

    const tabTitleMap = {
      home: 'Главная · Обзор',
      requests: 'Заявки и конфликты',
      planner: 'Умный планировщик',
      analytics: 'Аналитика',
      recordings: 'Записи встреч',
      admin: 'Управление доступом',
      finance: 'Финансы и ФОТ',
      settings: 'Настройки ERP',
      support: 'Поддержка',
    };
    const tabId = `tab-${sectionId}`;
    setTabs((prev) => {
      if (prev.some((t) => t.id === tabId)) return prev;
      return [
        ...prev,
        {
          id: tabId,
          title: tabTitleMap[sectionId] || sectionId,
          type: sectionId,
          section: sectionId,
        },
      ];
    });
    setActiveTabId(tabId);
  };

  const handleSelectTab = (tab) => {
    if (tab.section === 'admin' && !canManageAccounts) return;
    setActiveTabId(tab.id);
    setActiveSection(tab.section || 'calendar');
    if (tab.conflictId) {
      setFocusedConflictId(tab.conflictId);
      setSelectedFilter(null);
    }
  };

  const handleCloseTab = (tabId) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId && next.length > 0) {
        const fallback = next[next.length - 1];
        setActiveTabId(fallback.id);
        setActiveSection(fallback.section || 'calendar');
      }
      return next;
    });
  };

  const handleAddTab = () => {
    setActiveSection('calendar');
    setActiveTabId('tab-schedule');
    setSelectedFilter(null);
    window.setTimeout(() => {
      aiInputRef.current?.focus();
    }, 40);
  };

  const handleSelectFilter = (filter) => {
    setSelectedFilter(filter);
    if (filter?.type === 'room') setViewMode('rooms');
    if (filter?.type === 'employee') setViewMode('employees');
  };

  const handleLogout = async () => {
    try {
      await signOut();
    } catch (error) {
      setServerIssue(error.message);
      return;
    }
    setUser(null);
    setOpenedMeeting(null);
    clearRoomInvite();
    setTabs((previous) => previous.filter((tab) => tab.section !== 'admin'));
    setActiveSection('calendar');
    setActiveTabId('tab-schedule');
    setSelectedFilter(null);
    setMobileSidebarOpen(false);
  };

  const updateTasks = (next) => {
    saveTasks(next);
    setTasks(next);
  };

  const createTask = async (task) => {
    if (!SERVER_MODE) {
      if (!tasks.some((item) => item.id === task.id)) updateTasks([...tasks, task]);
      return;
    }
    const saved = await apiRequest('/tasks', { method: 'POST', body: task });
    setTasks((previous) => [...previous.filter((item) => item.id !== saved.id), saved]);
  };

  const toggleTask = async (id) => {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    try {
      if (!SERVER_MODE) {
        updateTasks(tasks.map((item) => item.id === id ? { ...item, done: !item.done } : item));
      } else {
        const saved = await apiRequest(`/tasks/${encodeURIComponent(id)}?done=${!task.done}`, { method: 'PATCH' });
        setTasks((previous) => previous.map((item) => item.id === id ? saved : item));
      }
    } catch (error) {
      setServerIssue(error.message);
    }
  };

  const openMeeting = (meeting, view = 'overview') => setOpenedMeeting({ meeting, view });
  const openMeetingReport = (id) => {
    const meeting = meetings.find((item) => item.id === id) || reports[id]?.meeting;
    if (meeting) openMeeting(meeting, 'report');
    else handleSelectSection('recordings');
  };

  const clearRoomInvite = () => {
    if (readRoomInvite(window.location.href)) {
      const url = new URL(window.location.href);
      url.hash = '';
      window.history.replaceState(null, '', url.href);
    }
    setRoomInvite(null);
    setOnlineRoom(null);
  };

  const closeRoom = () => {
    clearRoomInvite();
    setSelectedFilter(null);
    handleSelectSection('recordings');
  };

  const openRoom = async (meeting) => {
    let roomId;
    if (SERVER_MODE) {
      try {
        const room = await apiRequest('/rooms', { method: 'POST', body: { id: meeting.id, title: meeting.title, date: meeting.date } });
        setOnlineRoom(room);
        roomId = room.id;
        const nextRooms = await apiRequest('/rooms').catch(() => null);
        if (nextRooms) setServerRooms(nextRooms);
      } catch (error) {
        setServerIssue(error.message);
        return;
      }
    } else {
      roomId = openHostedRoom(meeting, user.login);
    }
    const url = createRoomInvite(window.location.href, roomId, meeting);
    window.history.replaceState(null, '', url);
    setOpenedMeeting(null);
    setRoomInvite(readRoomInvite(url));
  };

  const startUnscheduledMeeting = (title) => openRoom({
    id: `CALL-${crypto.randomUUID()}`,
    title,
    date: localDate(),
    priority: 3,
    format: 'online',
    start: '',
    end: '',
    participants: [],
  });

  const handleStartReport = async (meeting, file) => {
    if (SERVER_MODE) {
      const report = await uploadMeetingRecording(meeting.id, file);
      setReports((previous) => ({ ...previous, [meeting.id]: report }));
      return;
    }
    const report = await startMeetingReport(meeting, meeting.date || initialData.workday.date, file);
    setReports((previous) => ({ ...previous, [meeting.id]: report }));
  };

  const handleAddReportTask = (meetingId, actionId, fields) => {
    const id = getReportTaskId(meetingId, actionId);
    if (SERVER_MODE) return createTask({ ...fields, id, meetingId, done: false });
    const current = getTasks();
    if (current.some((task) => task.id === id)) {
      setTasks(current);
      return;
    }
    updateTasks([...current, { ...fields, id, meetingId, done: false }]);
  };

  if (authLoading) return <p className="p-5 text-sm text-[#A1A1A6]">Подключаемся к серверу…</p>;
  if (!user) return <LoginView onLogin={setUser} />;

  if (roomInvite) {
    if (SERVER_MODE && onlineRoom?.id !== roomInvite.id) {
      return (
        <div className="space-y-3 p-5">
          <p role="status">{roomError || 'Открываем комнату…'}</p>
          <button type="button" onClick={closeRoom} className="rounded-full border border-[#414145] px-3 py-2 text-sm">К записям</button>
        </div>
      );
    }
    const hosted = SERVER_MODE ? onlineRoom : getHostedRoom(roomInvite.meetingId);
    const verifiedRoom = hosted?.id === roomInvite.id ? hosted : null;
    const meeting = meetings.find((item) => item.id === roomInvite.meetingId)
      || verifiedRoom?.meeting
      || {
        id: roomInvite.meetingId,
        title: roomInvite.title,
        date: localDate(),
        priority: 3,
        format: 'online',
        start: '',
        end: '',
        participants: [],
      };

    return (
      <Suspense fallback={<p className="p-5 text-sm text-[#A1A1A6]">Открываем комнату…</p>}>
      <MeetingRoom
        key={roomInvite.id}
        meeting={meeting}
        user={user}
        employees={employees}
        inviteUrl={createRoomInvite(verifiedRoom?.inviteBaseUrl || window.location.href, roomInvite.id, meeting)}
        isHost={SERVER_MODE ? Boolean(verifiedRoom?.isHost) : verifiedRoom?.organizer === user.login}
        initialInvitees={verifiedRoom?.invitees || meeting.participants}
        onInviteesChange={(ids) => SERVER_MODE
          ? apiRequest(`/rooms/${roomInvite.id}/invitees`, { method: 'PUT', body: ids })
          : saveRoomInvitees(meeting.id, roomInvite.id, user.login, ids)}
        onConnect={SERVER_MODE && verifiedRoom?.rtcAvailable
          ? () => apiRequest(`/rooms/${roomInvite.id}/connect`, { method: 'POST' })
          : undefined}
        onClose={closeRoom}
        onSave={async (file) => {
          await handleStartReport(meeting, file);
          closeRoom();
          openMeeting(meeting, 'report');
        }}
      />
      </Suspense>
    );
  }

  const selectedMeeting = openedMeeting?.meeting.isExternal
    ? openedMeeting.meeting
    : meetings.find((meeting) => meeting.id === openedMeeting?.meeting.id)
      || reports[openedMeeting?.meeting.id]?.meeting;

  return (
    <div className="h-full w-full flex bg-[#121212] text-[#F5F5F5] overflow-hidden">
      <Sidebar
        activeSection={activeSection}
        canManageAccounts={canManageAccounts}
        onSelectSection={handleSelectSection}
        rooms={rooms}
        employees={employees}
        selectedFilter={selectedFilter}
        onSelectFilter={handleSelectFilter}
        unresolvedCount={kpi.unresolvedConflicts}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopBar
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onAddTab={handleAddTab}
          onResetFilters={() => {
            setSelectedFilter(null);
            setActiveSection('calendar');
            setActiveTabId('tab-schedule');
          }}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          notifications={notifications}
          onLogout={handleLogout}
          user={user}
        />

        {/* Main Workspace Canvas */}
        <main className="flex-1 overflow-y-auto bg-[#181818] p-3 sm:p-4 lg:p-5">
          <div className="max-w-[1640px] mx-auto space-y-3.5">
            {serverIssue && <p role="alert" className="rounded-lg border border-[#654A26] p-3 text-sm text-amber-300">{serverIssue}</p>}
            {activeSection === 'home' && (
              <HomeOverview
                kpi={kpi}
                conflicts={conflicts}
                onNavigate={handleSelectSection}
              />
            )}

            {activeSection === 'requests' && (
              <RequestsView
                requests={requests}
                meetings={meetings}
                conflicts={conflicts}
                onOpenTimeline={() => handleSelectSection('calendar')}
                onOpenPlanner={() => handleSelectSection('planner')}
              />
            )}

            {activeSection === 'planner' && (
              <PlanningView input={plannerInput} onCreateRequest={addRequest} onImportRequests={importRequests} onApplySchedule={applySchedule}
                onOpenCalendar={() => { setSelectedFilter(null); handleSelectSection('calendar'); }} notice={plannerNotice} />
            )}

            {activeSection === 'analytics' && (
              <AnalyticsView
                workday={initialData.workday}
                meetings={meetings}
                tasks={tasks}
                reports={reports}
                employees={employees}
                rooms={rooms}
                requests={requests}
                conflicts={conflicts}
                onOpenMeeting={openMeeting}
                onOpenRequests={() => handleSelectSection('requests')}
                onCreateTask={(task) => createTask(task).catch((error) => setServerIssue(error.message))}
                onToggleTask={toggleTask}
              />
            )}

            {activeSection === 'recordings' && (
              <RecordingsView
                workday={initialData.workday}
                meetings={meetings}
                reports={reports}
                onOpenMeeting={openMeeting}
                onOpenRoom={openRoom}
                onCreateMeeting={startUnscheduledMeeting}
                unscheduledRooms={SERVER_MODE ? serverRooms : getUnscheduledRooms(user.login)}
              />
            )}

            {activeSection === 'admin' && canManageAccounts && <AdminView />}

            {activeSection === 'finance' && (
              <FinanceView employees={employees} meetings={meetings} />
            )}

            {activeSection === 'settings' && <SettingsSupportView mode="settings" />}

            <div hidden={activeSection !== 'support'} className="space-y-4">
              <SupportAssistant
                active={activeSection === 'support'}
                canManageAccounts={canManageAccounts}
                onNavigate={handleSelectSection}
                onOpenMeetingReport={openMeetingReport}
              />
              <details className="max-w-4xl rounded-xl border border-[#303030] bg-[#222222]">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Контрольные сценарии расписания</summary>
                <SettingsSupportView mode="support" />
              </details>
            </div>

            {activeSection === 'calendar' && (
              <>
                <KpiCards
                  kpi={kpi}
                  meetingsCount={meetings.length}
                  onOpenConflicts={() => handleSelectSection('requests')}
                />

                <AiControls
                  inputRef={aiInputRef}
                  onSubmitAiRequest={handleSubmitAiRequest}
                  lastParsedRequest={lastParsedRequest}
                  meetingAnswer={meetingAnswer}
                  onOpenMeetingReport={openMeetingReport}
                  onOpenPlanner={() => handleSelectSection('planner')}
                />

                <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-3.5 items-start">
                  <TimelineGrid
                    viewMode={viewMode}
                    onChangeViewMode={setViewMode}
                    rooms={rooms}
                    employees={employees}
                    meetings={meetings}
                    onOpenMeeting={openMeeting}
                    onOpenRoom={openRoom}
                    onOpenRecordings={() => handleSelectSection('recordings')}
                    selectedFilter={selectedFilter}
                    onClearFilter={() => setSelectedFilter(null)}
                  />

                  <ConflictsPanel
                    conflicts={conflicts}
                    focusedConflictId={focusedConflictId}
                    onSelectConflict={setFocusedConflictId}
                    onApplyCompromise={handleApplyCompromise}
                    diplomatMessage={diplomatMessage}
                  />
                </div>
              </>
            )}
          </div>
        </main>
      </div>
      {selectedMeeting && (
        <MeetingDetails
          key={selectedMeeting.id}
          meeting={selectedMeeting}
          initialView={openedMeeting.view}
          report={reports[selectedMeeting.id]}
          isArchived={!selectedMeeting.isExternal && !meetings.some((meeting) => meeting.id === selectedMeeting.id)}
          onOpenRoom={() => openRoom(selectedMeeting)}
          onStartReport={(file) => handleStartReport(selectedMeeting, file)}
          onRetryReport={SERVER_MODE ? async (jobId) => {
            const report = await apiRequest(`/jobs/${jobId}/retry`, { method: 'POST' });
            setReports((previous) => ({ ...previous, [selectedMeeting.id]: { ...previous[selectedMeeting.id], ...report } }));
          } : undefined}
          onAddReportTask={(actionId, task) => handleAddReportTask(selectedMeeting.id, actionId, task)}
          meetings={meetings}
          employees={employees}
          rooms={rooms}
          request={requests.find((request) => request.id === (selectedMeeting.sourceRequest || selectedMeeting.id))}
          tasks={tasks.filter((task) => task.meetingId === selectedMeeting.id).sort(compareTasks)}
          onClose={() => setOpenedMeeting(null)}
        />
      )}
    </div>
  );
}
