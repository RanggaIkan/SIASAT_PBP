import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  LockOpen,
  LoaderCircle,
  MapPin,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import api from '../../lib/api';
import { getLecturerSessionMaterialPreviewUrl, openLecturerSessionMaterial } from '../../lib/assignmentFiles';
import { uploadSessionMaterial, validateSessionMaterialFile } from '../../lib/sessionMaterialUpload';
import {
  formatDayName,
  formatTimeHm,
  formatWibDateTime,
  formatWibTime,
} from '../../lib/datetime';
import { parseApiError } from '../../lib/apiError';
import ClassGradebook from './ClassGradebook';
import {
  AlertBanner,
  Card,
  EmptyState,
  LoadingButton,
  Modal,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { PdfViewer } from '../../components/ui/PdfViewer';

function extractPayload(res) {
  return res?.data?.data ?? res?.data ?? null;
}

function extractList(payload, key) {
  if (Array.isArray(payload)) return payload;
  if (key && Array.isArray(payload?.[key])) return payload[key];
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function formatTimeRange(start, end) {
  return `${formatTimeHm(start)}–${formatTimeHm(end)}`;
}

function formatDateId(dateStr) {
  if (!dateStr) return '—';
  const parsed = new Date(`${String(dateStr).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

function todayDateInput() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function LecturerClassDetailPage() {
  const { classId } = useParams();
  const location = useLocation();
  const activeView = location.pathname.endsWith('/attendance')
    ? 'attendance'
    : location.pathname.endsWith('/grades')
      ? 'grades'
      : 'participants';
  const backDestination = {
    participants: { to: '/lecturer/classes', label: 'Kelas Diampu' },
    attendance: { to: '/lecturer/attendance', label: 'Presensi' },
    grades: { to: '/lecturer/grades', label: 'Penilaian Kelas' },
  }[activeView];

  const [classInfo, setClassInfo] = useState(null);
  const [loadingClassInfo, setLoadingClassInfo] = useState(true);

  const [participants, setParticipants] = useState([]);
  const [loadingParticipants, setLoadingParticipants] = useState(true);
  const [participantsError, setParticipantsError] = useState(null);

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionsError, setSessionsError] = useState(null);
  const [sessionActionError, setSessionActionError] = useState(null);
  const [sessionSuccess, setSessionSuccess] = useState('');

  // Session modals
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState(null);
  const [sessionDateInput, setSessionDateInput] = useState(todayDateInput());
  const [sessionTopicInput, setSessionTopicInput] = useState('');
  const [sessionMaterialMode, setSessionMaterialMode] = useState('none');
  const [sessionMaterialUrlInput, setSessionMaterialUrlInput] = useState('');
  const [sessionMaterialFileInput, setSessionMaterialFileInput] = useState(null);
  const [sessionMaterialUpload, setSessionMaterialUpload] = useState(null);
  const [openingMaterialSessionId, setOpeningMaterialSessionId] = useState(null);
  const [materialPreview, setMaterialPreview] = useState(null);
  const [savingSession, setSavingSession] = useState(false);
  const [sessionModalError, setSessionModalError] = useState(null);
  const [sessionMaterialLocalError, setSessionMaterialLocalError] = useState('');

  useEffect(() => () => {
    if (materialPreview?.local && materialPreview.url) URL.revokeObjectURL(materialPreview.url);
  }, [materialPreview]);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingSession, setDeletingSession] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState(null);

  const [reopenTarget, setReopenTarget] = useState(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopeningSession, setReopeningSession] = useState(false);
  const [reopenModalError, setReopenModalError] = useState(null);

  const [statusBusyId, setStatusBusyId] = useState(null);

  // Rekap Presensi modal
  const [recapSession, setRecapSession] = useState(null);
  const [recapData, setRecapData] = useState(null);
  const [loadingRecap, setLoadingRecap] = useState(false);
  const [recapError, setRecapError] = useState(null);
  const [updatingStudentId, setUpdatingStudentId] = useState(null);
  const [recapSuccess, setRecapSuccess] = useState('');

  const headerReqRef = useRef(0);
  const participantsReqRef = useRef(0);
  const sessionsReqRef = useRef(0);
  const recapReqRef = useRef(0);

  const mergeClassInfo = useCallback((incoming) => {
    if (!incoming) return;
    setClassInfo((prev) => ({
      ...(prev || {}),
      ...incoming,
      course: incoming.course ?? prev?.course,
      semester: incoming.semester ?? prev?.semester,
    }));
  }, []);

  const fetchClassHeader = useCallback(async () => {
    const reqId = ++headerReqRef.current;
    setLoadingClassInfo(true);
    try {
      const res = await api.get('/lecturer/classes');
      if (reqId !== headerReqRef.current) return null;
      const list = extractList(extractPayload(res), 'classes');
      const matched = list.find((c) => String(c.id) === String(classId));
      if (matched) mergeClassInfo(matched);
      return matched ?? null;
    } catch {
      // Header fallback handled by tab responses
      return null;
    } finally {
      if (reqId === headerReqRef.current) {
        setLoadingClassInfo(false);
      }
    }
  }, [classId, mergeClassInfo]);

  const fetchParticipants = useCallback(async () => {
    const reqId = ++participantsReqRef.current;
    setLoadingParticipants(true);
    setParticipantsError(null);
    try {
      const res = await api.get(`/lecturer/classes/${classId}/participants`);
      if (reqId !== participantsReqRef.current) return;
      const payload = extractPayload(res);
      if (payload?.course_class) mergeClassInfo(payload.course_class);
      setParticipants(extractList(payload, 'participants'));
    } catch (err) {
      if (reqId !== participantsReqRef.current) return;
      setParticipantsError(err);
    } finally {
      if (reqId === participantsReqRef.current) {
        setLoadingParticipants(false);
      }
    }
  }, [classId, mergeClassInfo]);

  const fetchSessions = useCallback(async ({ silent = false } = {}) => {
    const reqId = ++sessionsReqRef.current;
    if (!silent) {
      setLoadingSessions(true);
    }
    setSessionsError(null);
    try {
      const res = await api.get(`/lecturer/classes/${classId}/sessions`);
      if (reqId !== sessionsReqRef.current) return;
      const payload = extractPayload(res);
      if (payload?.course_class) mergeClassInfo(payload.course_class);
      setSessions(extractList(payload, 'sessions'));
    } catch (err) {
      if (reqId !== sessionsReqRef.current) return;
      setSessionsError(err);
    } finally {
      if (reqId === sessionsReqRef.current && !silent) {
        setLoadingSessions(false);
      }
    }
  }, [classId, mergeClassInfo]);

  useEffect(() => {
    let active = true;

    async function loadView() {
      const header = await fetchClassHeader();
      if (!active) return;
      if (activeView === 'participants') {
        fetchParticipants();
      } else if (header?.semester?.is_active === true) {
        fetchSessions();
      } else {
        setLoadingSessions(false);
      }
    }

    loadView();
    return () => {
      active = false;
      headerReqRef.current += 1;
      participantsReqRef.current += 1;
      sessionsReqRef.current += 1;
      recapReqRef.current += 1;
    };
  }, [activeView, fetchClassHeader, fetchParticipants, fetchSessions]);

  const isActiveSemester = classInfo?.semester?.is_active === true;

  // Tab 2 handlers
  const openCreateSessionModal = () => {
    setEditingSession(null);
    setSessionDateInput(todayDateInput());
    setSessionTopicInput('');
    setSessionMaterialMode('none');
    setSessionMaterialUrlInput('');
    setSessionMaterialFileInput(null);
    setSessionMaterialUpload(null);
    setSessionModalError(null);
    setSessionMaterialLocalError('');
    setSessionModalOpen(true);
  };

  const openEditSessionModal = (session) => {
    setEditingSession(session);
    setSessionDateInput(
      session.session_date ? String(session.session_date).slice(0, 10) : todayDateInput()
    );
    setSessionTopicInput(session.topic ?? '');
    setSessionMaterialMode(session.material?.type ?? 'none');
    setSessionMaterialUrlInput(session.material?.type === 'link' ? session.material.url : '');
    setSessionMaterialFileInput(null);
    setSessionMaterialUpload(null);
    setSessionModalError(null);
    setSessionMaterialLocalError('');
    setSessionModalOpen(true);
  };

  const handleSaveSession = async (e) => {
    e.preventDefault();
    const uploadValidationError = sessionMaterialMode === 'file' && sessionMaterialFileInput
      ? validateSessionMaterialFile(sessionMaterialFileInput)
      : null;
    const hasExistingFile = editingSession?.material?.type === 'file';
    if (uploadValidationError) {
      setSessionMaterialLocalError(uploadValidationError);
      return;
    }
    if (sessionMaterialMode === 'link' && !sessionMaterialUrlInput.trim()) {
      setSessionMaterialLocalError('Tautan materi wajib diisi.');
      return;
    }
    if (sessionMaterialMode === 'file' && !sessionMaterialFileInput && !hasExistingFile) {
      setSessionMaterialLocalError('Pilih berkas materi terlebih dahulu.');
      return;
    }

    setSavingSession(true);
    setSessionModalError(null);
    setSessionMaterialLocalError('');
    setSessionSuccess('');
    let retrySession = editingSession;
    try {
      const body = {
        session_date: sessionDateInput,
        topic: sessionTopicInput.trim(),
      };
      if (sessionMaterialMode === 'link') body.material_url = sessionMaterialUrlInput.trim();
      if (sessionMaterialMode === 'none' && editingSession?.material) body.remove_material = true;

      let savedSession;
      if (editingSession) {
        const response = await api.put(`/lecturer/sessions/${editingSession.id}`, body);
        savedSession = extractPayload(response);
      } else {
        const response = await api.post(`/lecturer/classes/${classId}/sessions`, body);
        savedSession = extractPayload(response);
        retrySession = savedSession;
        setEditingSession(savedSession);
      }

      if (sessionMaterialMode === 'file' && sessionMaterialFileInput) {
        setSessionMaterialUpload({ name: sessionMaterialFileInput.name, phase: 'preparing', percent: 0 });
        savedSession = await uploadSessionMaterial(savedSession.id, sessionMaterialFileInput, (phase, percent = 0) => {
          setSessionMaterialUpload({ name: sessionMaterialFileInput.name, phase, percent });
        });
      }

      setSessionSuccess(editingSession
        ? `Pertemuan ${editingSession.session_number} berhasil diperbarui.`
        : `Pertemuan ${savedSession.session_number} berhasil dibuat.`);
      setSessionMaterialUpload(null);
      setSessionModalOpen(false);
      await fetchSessions({ silent: true });
    } catch (err) {
      if (retrySession && !editingSession) setEditingSession(retrySession);
      setSessionModalError(err);
    } finally {
      setSavingSession(false);
      setSessionMaterialUpload(null);
    }
  };

  const handlePreviewLocalMaterial = (file) => {
    const mime = file.type || '';
    if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(mime)) {
      setMaterialPreview({ name: file.name, mime, unsupported: true });
      return;
    }
    setMaterialPreview({ name: file.name, mime, url: URL.createObjectURL(file), local: true });
  };

  const handleOpenSessionMaterial = async (session) => {
    const material = session.material;
    const canPreview = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(material?.mime_type);
    if (!canPreview) {
      setOpeningMaterialSessionId(session.id);
      try {
        await openLecturerSessionMaterial(session.id, true);
      } catch (err) {
        setSessionActionError(err);
      } finally {
        setOpeningMaterialSessionId(null);
      }
      return;
    }

    setMaterialPreview({ id: session.id, name: material.name, mime: material.mime_type, loading: true });
    try {
      const url = await getLecturerSessionMaterialPreviewUrl(session.id, material);
      setMaterialPreview((current) => current?.id === session.id ? { ...current, loading: false, url } : current);
    } catch (err) {
      setSessionActionError(err);
      setMaterialPreview(null);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!deleteTarget) return;
    setDeletingSession(true);
    setDeleteModalError(null);
    setSessionSuccess('');
    try {
      await api.delete(`/lecturer/sessions/${deleteTarget.id}`);
      setSessionSuccess(
        `Pertemuan ${deleteTarget.session_number} berhasil dihapus.`
      );
      setDeleteTarget(null);
      await fetchSessions({ silent: true });
    } catch (err) {
      setDeleteModalError(err);
    } finally {
      setDeletingSession(false);
    }
  };

  const handleChangeAttendanceStatus = async (sessionId, nextStatus) => {
    setStatusBusyId(sessionId);
    setSessionActionError(null);
    setSessionSuccess('');
    try {
      await api.patch(`/lecturer/sessions/${sessionId}/attendance-status`, {
        attendance_status: nextStatus,
      });
      setSessionSuccess(
        nextStatus === 'open'
          ? 'Presensi pertemuan berhasil dibuka.'
          : 'Presensi pertemuan berhasil ditutup.'
      );
      await fetchSessions({ silent: true });
    } catch (err) {
      setSessionActionError(err);
    } finally {
      setStatusBusyId(null);
    }
  };

  const handleReopenSubmit = async (e) => {
    e.preventDefault();
    if (!reopenTarget) return;
    setReopeningSession(true);
    setReopenModalError(null);
    setSessionSuccess('');
    try {
      await api.patch(
        `/lecturer/sessions/${reopenTarget.id}/attendance-status`,
        {
          attendance_status: 'open',
          reason: reopenReason.trim(),
        }
      );
      setSessionSuccess(
        `Presensi Pertemuan ${reopenTarget.session_number} berhasil dibuka ulang.`
      );
      setReopenTarget(null);
      setReopenReason('');
      await fetchSessions({ silent: true });
    } catch (err) {
      setReopenModalError(err);
    } finally {
      setReopeningSession(false);
    }
  };

  const loadSessionRecap = async (session) => {
    const reqId = ++recapReqRef.current;
    setRecapSession(session);
    setLoadingRecap(true);
    setRecapError(null);
    setRecapSuccess('');
    try {
      const res = await api.get(`/lecturer/sessions/${session.id}/attendances`);
      if (reqId !== recapReqRef.current) return;
      setRecapData(extractPayload(res));
    } catch (err) {
      if (reqId !== recapReqRef.current) return;
      setRecapError(err);
      setRecapData(null);
    } finally {
      if (reqId === recapReqRef.current) {
        setLoadingRecap(false);
      }
    }
  };

  const handleRecapStatusChange = async (studentId, nextStatus) => {
    if (!recapSession || !nextStatus) return;
    setUpdatingStudentId(studentId);
    setRecapError(null);
    setRecapSuccess('');
    try {
      await api.put(
        `/lecturer/sessions/${recapSession.id}/attendances/${studentId}`,
        { status: nextStatus }
      );
      const res = await api.get(
        `/lecturer/sessions/${recapSession.id}/attendances`
      );
      setRecapData(extractPayload(res));
      setRecapSuccess('Status kehadiran mahasiswa diperbarui.');
    } catch (err) {
      setRecapError(err);
    } finally {
      setUpdatingStudentId(null);
    }
  };

  const sessionModalFieldErrors = useMemo(
    () => (sessionModalError ? parseApiError(sessionModalError).fieldErrors : {}),
    [sessionModalError]
  );

  const reopenModalFieldErrors = useMemo(
    () => (reopenModalError ? parseApiError(reopenModalError).fieldErrors : {}),
    [reopenModalError]
  );

  const courseCode = classInfo?.course?.course_code ?? classInfo?.course_code ?? '—';
  const courseName =
    classInfo?.course?.course_name ?? classInfo?.course_name ?? 'Detail Kelas';
  const classCode = classInfo?.class_code ?? '';
  const semesterName = classInfo?.semester?.name ?? classInfo?.semester_name ?? '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backDestination.to}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-[#1E293B] transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke {backDestination.label}
        </Link>
      </div>

      {loadingClassInfo && !classInfo ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <Card>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 font-mono text-[13px] font-medium text-[#1E293B]">
                  {courseCode}
                </span>
                {classCode && (
                  <span className="rounded-lg bg-[#EEF2FF] px-2.5 py-0.5 font-mono text-[13px] font-semibold text-[#4338CA]">
                    Kelas {classCode}
                  </span>
                )}
                {semesterName && (
                  <StatusBadge tone="slate" label={semesterName} />
                )}
              </div>
              <h1 className="mt-2 font-heading text-2xl font-bold text-[#1E293B]">
                {courseName} {classCode}
              </h1>
            </div>

            {classInfo && isActiveSemester && (
              <div className="flex flex-wrap items-center gap-4 text-sm text-[#64748B]">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4 text-[#4F46E5]" />
                  {formatDayName(classInfo.day_of_week)}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[13px] text-[#1E293B]">
                  <Clock className="h-4 w-4 text-[#4F46E5]" />
                  {formatTimeRange(classInfo.start_time, classInfo.end_time)}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[13px] text-[#1E293B]">
                  <MapPin className="h-4 w-4 text-[#4F46E5]" />
                  {classInfo.room || '—'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[13px] text-[#1E293B]">
                  <Users className="h-4 w-4 text-[#4F46E5]" />
                  {classInfo.enrolled_count ?? participants.length}/
                  {classInfo.quota ?? '—'}
                </span>
              </div>
            )}
          </div>
        </Card>
      )}

      {activeView === 'participants' && (
        <div className="space-y-4">
          {participantsError && <AlertBanner error={participantsError} />}

          {loadingParticipants ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Card
              title="Daftar Peserta Kelas"
              subtitle={`Total ${participants.length} mahasiswa terkonfirmasi`}
              padding="p-0"
            >
              {participants.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Users}
                    title="Belum ada peserta"
                    description="Belum ada mahasiswa dengan KST terkonfirmasi di kelas ini."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-[#64748B]">
                      <tr>
                        <th className="px-5 py-3.5 font-semibold">No</th>
                        <th className="px-5 py-3.5 font-semibold">NIM</th>
                        <th className="px-5 py-3.5 font-semibold">Nama Mahasiswa</th>
                        <th className="px-5 py-3.5 font-semibold">Program Studi</th>
                        <th className="px-5 py-3.5 font-semibold">Status KST</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {participants.map((p, idx) => (
                        <tr
                          key={p.student_id ?? p.student_number ?? idx}
                          className="transition-colors hover:bg-slate-50/60"
                        >
                          <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[13px] text-[#64748B]">
                            {idx + 1}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[13px] font-medium text-[#1E293B]">
                            {p.student_number}
                          </td>
                          <td className="px-5 py-3.5 font-medium text-[#1E293B]">
                            {p.name}
                          </td>
                          <td className="px-5 py-3.5 text-[#64748B]">
                            {p.study_program || '—'}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3.5">
                            <StatusBadge
                              type="studyPlan"
                              value={p.study_plan_status ?? 'confirmed'}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {activeView !== 'participants' && !loadingClassInfo && classInfo && !isActiveSemester && (
        <Card>
          <div className="space-y-3">
            <div>
              <h2 className="font-heading text-lg font-semibold text-[#1E293B]">Kelas Arsip</h2>
              <p className="mt-1 text-sm text-[#64748B]">Kelas semester sebelumnya hanya tersedia untuk melihat anggota.</p>
            </div>
            <Link
              to={`/lecturer/classes/${classId}`}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-[#334155] transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
            >
              <Users className="h-4 w-4" />
              Lihat Anggota
            </Link>
          </div>
        </Card>
      )}

      {activeView === 'attendance' && isActiveSemester && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-heading text-lg font-semibold text-[#1E293B]">
                Pertemuan & Kontrol Presensi
              </h2>
              <p className="text-sm text-[#64748B]">
                Buat sesi pertemuan, buka/tutup presensi, dan kelola rekap kehadiran mahasiswa.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <LoadingButton
                variant="secondary"
                icon={RefreshCw}
                loading={loadingSessions}
                disabled={loadingSessions}
                onClick={() => fetchSessions()}
              >
                Muat Ulang
              </LoadingButton>
              <LoadingButton
                variant="primary"
                icon={Plus}
                onClick={openCreateSessionModal}
              >
                Buat Pertemuan
              </LoadingButton>
            </div>
          </div>

          {sessionsError && <AlertBanner error={sessionsError} />}
          {sessionActionError && (
            <AlertBanner
              error={sessionActionError}
              onDismiss={() => setSessionActionError(null)}
            />
          )}
          {sessionSuccess && (
            <AlertBanner
              variant="success"
              message={sessionSuccess}
              onDismiss={() => setSessionSuccess('')}
            />
          )}

          {loadingSessions ? (
            <Skeleton className="h-64 w-full" />
          ) : sessions.length === 0 ? (
            <Card>
              <EmptyState
                icon={CalendarDays}
                title="Belum ada pertemuan"
                description="Klik tombol Buat Pertemuan untuk menambahkan sesi kuliah pertama."
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {sessions.map((session) => {
                const status = session.attendance_status;
                const isStatusBusy = statusBusyId === session.id;
                return (
                  <Card key={session.id}>
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="rounded-lg bg-[#EEF2FF] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#4338CA]">
                            Pertemuan {session.session_number}
                          </span>
                          <StatusBadge type="session" value={status} />
                          <span className="text-xs text-[#64748B]">
                            {formatDateId(session.session_date)}
                          </span>
                        </div>
                        <h3 className="font-heading text-base font-semibold text-[#1E293B]">
                          {session.topic || 'Tanpa topik'}
                        </h3>
                        {session.material?.type === 'link' && (
                          <a href={session.material.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4338CA] hover:underline">
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                            Buka tautan materi
                          </a>
                        )}
                        {session.material?.type === 'file' && (
                          <LoadingButton
                            variant="soft"
                            size="sm"
                            icon={session.material.mime_type?.startsWith('image/') ? ImageIcon : session.material.mime_type === 'video/mp4' ? Video : FileText}
                            loading={openingMaterialSessionId === session.id}
                            onClick={() => handleOpenSessionMaterial(session)}
                          >
                            {['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(session.material.mime_type) ? 'Lihat materi' : 'Unduh materi'}
                          </LoadingButton>
                        )}
                        {(session.opened_at || session.closed_at) && (
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#64748B]">
                            {session.opened_at && (
                              <span>
                                Dibuka: {formatWibDateTime(session.opened_at)}
                              </span>
                            )}
                            {session.closed_at && (
                              <span>
                                Ditutup: {formatWibDateTime(session.closed_at)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {status === 'not_opened' && (
                          <>
                            <LoadingButton
                              variant="primary"
                              size="sm"
                              icon={LockOpen}
                              loading={isStatusBusy}
                              disabled={isStatusBusy}
                              onClick={() =>
                                handleChangeAttendanceStatus(session.id, 'open')
                              }
                            >
                              Buka Presensi
                            </LoadingButton>
                            <LoadingButton
                              variant="secondary"
                              size="sm"
                              icon={Edit3}
                              onClick={() => openEditSessionModal(session)}
                            >
                              Ubah
                            </LoadingButton>
                            <LoadingButton
                              variant="danger"
                              size="sm"
                              icon={Trash2}
                              onClick={() => {
                                setDeleteModalError(null);
                                setDeleteTarget(session);
                              }}
                            >
                              Hapus
                            </LoadingButton>
                          </>
                        )}

                        {status === 'open' && (
                          <>
                            <LoadingButton
                              variant="secondary"
                              size="sm"
                              icon={XCircle}
                              loading={isStatusBusy}
                              disabled={isStatusBusy}
                              onClick={() =>
                                handleChangeAttendanceStatus(session.id, 'closed')
                              }
                            >
                              Tutup Presensi
                            </LoadingButton>
                            <LoadingButton
                              variant="secondary"
                              size="sm"
                              icon={Edit3}
                              onClick={() => openEditSessionModal(session)}
                            >
                              Ubah
                            </LoadingButton>
                          </>
                        )}

                        {status === 'closed' && (
                          <>
                            <LoadingButton
                              variant="soft"
                              size="sm"
                              icon={RotateCcw}
                              onClick={() => {
                                setReopenTarget(session);
                                setReopenReason('');
                                setReopenModalError(null);
                              }}
                            >
                              Buka Ulang Presensi
                            </LoadingButton>
                            <LoadingButton
                              variant="secondary"
                              size="sm"
                              icon={Edit3}
                              onClick={() => openEditSessionModal(session)}
                            >
                              Ubah
                            </LoadingButton>
                          </>
                        )}

                        <LoadingButton
                          variant="soft"
                          size="sm"
                          icon={ClipboardList}
                          onClick={() => loadSessionRecap(session)}
                        >
                          Rekap Presensi
                        </LoadingButton>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeView === 'grades' && isActiveSemester && <ClassGradebook classId={classId} />}

      {/* MODAL: CREATE / EDIT SESSION */}
      <Modal
        isOpen={sessionModalOpen}
        onClose={() => !savingSession && setSessionModalOpen(false)}
        dismissible={!savingSession}
        title={
          editingSession
            ? `Ubah Pertemuan ${editingSession.session_number}`
            : 'Buat Pertemuan Baru'
        }
        footer={
          <>
            <LoadingButton
              variant="secondary"
              disabled={savingSession}
              onClick={() => setSessionModalOpen(false)}
            >
              Batal
            </LoadingButton>
            <LoadingButton
              type="submit"
              form="session-form"
              variant="primary"
              loading={savingSession}
            >
              Simpan
            </LoadingButton>
          </>
        }
      >
        <form id="session-form" onSubmit={handleSaveSession} className="space-y-4">
          {sessionModalError && <AlertBanner error={sessionModalError} />}
          {sessionMaterialLocalError && <AlertBanner message={sessionMaterialLocalError} variant="error" />}

          {!editingSession && (
            <AlertBanner
              variant="info"
              message="Nomor pertemuan diberikan otomatis secara berurutan oleh sistem."
            />
          )}

          <div>
            <label
              htmlFor="session-date-input"
              className="mb-1.5 block text-sm font-medium text-[#1E293B]"
            >
              Tanggal Pertemuan
            </label>
            <input
              id="session-date-input"
              type="date"
              required
              value={sessionDateInput}
              onChange={(e) => setSessionDateInput(e.target.value)}
              className={`h-10 w-full rounded-xl border bg-white px-3 text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 ${
                sessionModalFieldErrors.session_date
                  ? 'border-[#FECDD3]'
                  : 'border-slate-200 focus:border-[#4F46E5]'
              }`}
            />
            {sessionModalFieldErrors.session_date?.[0] && (
              <p className="mt-1 text-xs text-[#BE123C]">
                {sessionModalFieldErrors.session_date[0]}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="session-topic-input"
              className="mb-1.5 block text-sm font-medium text-[#1E293B]"
            >
              Topik Perkuliahan
            </label>
            <input
              id="session-topic-input"
              type="text"
              required
              maxLength={255}
              placeholder="Contoh: Normalisasi Basis Data & ERD"
              value={sessionTopicInput}
              onChange={(e) => setSessionTopicInput(e.target.value)}
              className={`h-10 w-full rounded-xl border bg-white px-3 text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 ${
                sessionModalFieldErrors.topic
                  ? 'border-[#FECDD3]'
                  : 'border-slate-200 focus:border-[#4F46E5]'
              }`}
            />
            {sessionModalFieldErrors.topic?.[0] && (
              <p className="mt-1 text-xs text-[#BE123C]">
                {sessionModalFieldErrors.topic[0]}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="session-material-mode" className="block text-sm font-medium text-[#1E293B]">
              Materi pertemuan (opsional)
            </label>
            <select
              id="session-material-mode"
              value={sessionMaterialMode}
              onChange={(event) => {
                const mode = event.target.value;
                setSessionMaterialMode(mode);
                setSessionMaterialFileInput(null);
                setSessionMaterialLocalError('');
                if (mode !== 'link') setSessionMaterialUrlInput('');
              }}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#1E293B] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30"
            >
              <option value="none">Tidak ada</option>
              <option value="file">Upload berkas</option>
              <option value="link">Tautan</option>
            </select>

            {sessionMaterialMode === 'link' && (
              <div>
                <label htmlFor="session-material-url" className="mb-1.5 block text-sm font-medium text-[#1E293B]">
                  Tautan materi
                </label>
                <input
                  id="session-material-url"
                  type="url"
                  required
                  maxLength={2048}
                  value={sessionMaterialUrlInput}
                  onChange={(event) => setSessionMaterialUrlInput(event.target.value)}
                  className={`h-10 w-full rounded-xl border bg-white px-3 text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 ${sessionModalFieldErrors.material_url ? 'border-[#FECDD3]' : 'border-slate-200 focus:border-[#4F46E5]'}`}
                />
                {sessionModalFieldErrors.material_url?.[0] && (
                  <p className="mt-1 text-xs text-[#BE123C]">{sessionModalFieldErrors.material_url[0]}</p>
                )}
              </div>
            )}

            {sessionMaterialMode === 'file' && (
              <div className="space-y-2">
                {editingSession?.material?.type === 'file' && !sessionMaterialFileInput && (
                  <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                    <button type="button" onClick={() => handleOpenSessionMaterial(editingSession)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left hover:bg-slate-50">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-red-50 text-red-700"><FileText size={22} aria-hidden="true" /></span>
                      <span className="min-w-0"><span className="block truncate text-sm font-semibold">{editingSession.material.name}</span><span className="text-xs text-slate-500">Tersimpan · klik untuk melihat</span></span>
                    </button>
                  </div>
                )}
                {sessionMaterialFileInput ? (
                  <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                    <button type="button" onClick={() => handlePreviewLocalMaterial(sessionMaterialFileInput)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left hover:bg-slate-50">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-red-50 text-red-700"><FileText size={22} aria-hidden="true" /></span>
                      <span className="min-w-0"><span className="block truncate text-sm font-semibold">{sessionMaterialFileInput.name}</span><span className="text-xs text-slate-500">{Math.max(1, Math.ceil(sessionMaterialFileInput.size / 1024)).toLocaleString('id-ID')} KB · klik untuk pratinjau</span></span>
                    </button>
                    <button type="button" aria-label="Hapus pilihan berkas" onClick={() => setSessionMaterialFileInput(null)} className="mr-1 rounded-md p-2 text-slate-500 hover:bg-slate-100"><XCircle size={17} /></button>
                  </div>
                ) : (
                  <label htmlFor="session-material-file" className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-indigo-300 p-3 text-sm font-medium text-indigo-700 hover:bg-indigo-50 focus-within:ring-2">
                    <Paperclip className="h-4 w-4" aria-hidden="true" /> Pilih berkas materi
                  </label>
                )}
                <input
                  id="session-material-file"
                  type="file"
                  className="sr-only"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.mp4"
                  onChange={(event) => {
                    setSessionMaterialFileInput(event.target.files?.[0] ?? null);
                    event.target.value = '';
                  }}
                />
                <p className="text-xs text-[#64748B]">PDF/Word/PowerPoint 50 MB · Gambar 20 MB · MP4 500 MB</p>
                {sessionMaterialUpload && (
                  <div className="flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3">
                    <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-indigo-600" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{sessionMaterialUpload.name}</p>
                      <div className="mt-1 flex justify-between text-xs text-slate-600">
                        <span role="status">{sessionMaterialUpload.phase === 'preparing' ? 'Menyiapkan unggahan…' : sessionMaterialUpload.phase === 'processing' ? 'Memproses berkas…' : 'Mengunggah…'}</span>
                        {sessionMaterialUpload.phase === 'uploading' && <span>{sessionMaterialUpload.percent}%</span>}
                      </div>
                      {sessionMaterialUpload.phase === 'uploading' && (
                        <div role="progressbar" aria-label={`Mengunggah ${sessionMaterialUpload.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={sessionMaterialUpload.percent} className="mt-2 h-1 overflow-hidden rounded-full bg-indigo-100">
                          <div className="h-full origin-left rounded-full bg-indigo-600 transition-transform" style={{ transform: `scaleX(${sessionMaterialUpload.percent / 100})` }} />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(materialPreview)} onClose={() => setMaterialPreview(null)} variant="viewer" title={materialPreview?.name || 'Pratinjau materi'}>
        {materialPreview?.loading ? <div className="flex h-full items-center justify-center text-sm text-white/70">Memuat materi…</div>
          : materialPreview?.unsupported ? <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-white/80"><FileText size={36} /><p>Pratinjau tidak tersedia untuk format ini.</p></div>
            : materialPreview?.mime === 'application/pdf' ? <PdfViewer url={materialPreview.url} filename={materialPreview.name} />
              : materialPreview?.mime === 'video/mp4' ? <video controls playsInline src={materialPreview.url} className="h-full w-full object-contain" />
                : materialPreview?.url ? <img alt={materialPreview.name} src={materialPreview.url} className="h-full w-full object-contain" /> : null}
      </Modal>

      {/* MODAL: DELETE SESSION CONFIRM */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deletingSession && setDeleteTarget(null)}
        dismissible={!deletingSession}
        size="sm"
        title="Hapus Pertemuan?"
        footer={
          <>
            <LoadingButton
              variant="secondary"
              disabled={deletingSession}
              onClick={() => setDeleteTarget(null)}
            >
              Batal
            </LoadingButton>
            <LoadingButton
              variant="danger"
              icon={Trash2}
              loading={deletingSession}
              onClick={handleConfirmDeleteSession}
            >
              Ya, Hapus
            </LoadingButton>
          </>
        }
      >
        <div className="space-y-3">
          {deleteModalError && <AlertBanner error={deleteModalError} />}
          <p className="text-sm text-[#1E293B]">
            Pertemuan{' '}
            <span className="font-semibold">
              {deleteTarget?.session_number} ({deleteTarget?.topic})
            </span>{' '}
            akan dihapus dan pertemuan selanjutnya akan dinomori ulang.
          </p>
        </div>
      </Modal>

      {/* MODAL: RE-OPEN SESSION */}
      <Modal
        isOpen={Boolean(reopenTarget)}
        onClose={() => !reopeningSession && setReopenTarget(null)}
        dismissible={!reopeningSession}
        title={`Buka Ulang Presensi Pertemuan ${reopenTarget?.session_number ?? ''}`}
        footer={
          <>
            <LoadingButton
              variant="secondary"
              disabled={reopeningSession}
              onClick={() => setReopenTarget(null)}
            >
              Batal
            </LoadingButton>
            <LoadingButton
              type="submit"
              form="reopen-session-form"
              variant="primary"
              loading={reopeningSession}
              disabled={reopeningSession || reopenReason.trim().length < 5}
            >
              Buka Ulang
            </LoadingButton>
          </>
        }
      >
        <form
          id="reopen-session-form"
          onSubmit={handleReopenSubmit}
          className="space-y-4"
        >
          {reopenModalError && <AlertBanner error={reopenModalError} />}
          <AlertBanner
            variant="info"
            message="Data presensi yang sudah tercatat tetap dipertahankan. Aktivitas dicatat pada jejak audit."
          />

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="reopen-reason-input"
                className="text-sm font-medium text-[#1E293B]"
              >
                Alasan Pembukaan Ulang
              </label>
              <span className="font-mono text-xs text-[#64748B]">
                {reopenReason.trim().length}/5 min
              </span>
            </div>
            <textarea
              id="reopen-reason-input"
              rows={3}
              required
              placeholder="Minimal 5 karakter, misal: Mahasiswa mengalami kendala jaringan saat sesi berlangsung."
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              className={`w-full rounded-xl border bg-white p-3 text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 ${
                reopenModalFieldErrors.reason
                  ? 'border-[#FECDD3]'
                  : 'border-slate-200 focus:border-[#4F46E5]'
              }`}
            />
            {reopenModalFieldErrors.reason?.[0] && (
              <p className="mt-1 text-xs text-[#BE123C]">
                {reopenModalFieldErrors.reason[0]}
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* MODAL: REKAP PRESENSI */}
      <Modal
        isOpen={Boolean(recapSession)}
        onClose={() => !updatingStudentId && setRecapSession(null)}
        dismissible={!updatingStudentId}
        size="xl"
        title={
          recapSession
            ? `Rekap Presensi — Pertemuan ${recapSession.session_number}`
            : 'Rekap Presensi'
        }
        footer={
          <LoadingButton
            variant="secondary"
            onClick={() => setRecapSession(null)}
          >
            Tutup
          </LoadingButton>
        }
      >
        <div className="space-y-4">
          {recapError && (
            <AlertBanner
              error={recapError}
              onDismiss={() => setRecapError(null)}
            />
          )}
          {recapSuccess && (
            <AlertBanner
              variant="success"
              message={recapSuccess}
              onDismiss={() => setRecapSuccess('')}
            />
          )}

          {loadingRecap ? (
            <Skeleton className="h-56 w-full" />
          ) : recapData ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone="emerald"
                  label={`Hadir ${recapData.summary?.present ?? 0}`}
                />
                <StatusBadge
                  tone="amber"
                  label={`Izin ${recapData.summary?.excused ?? 0}`}
                />
                <StatusBadge
                  tone="amber"
                  label={`Sakit ${recapData.summary?.sick ?? 0}`}
                />
                <StatusBadge
                  tone="rose"
                  label={`Alpa ${recapData.summary?.absent ?? 0}`}
                />
                <StatusBadge
                  tone="slate"
                  label={`Belum mengisi ${recapData.summary?.unrecorded ?? 0}`}
                />
              </div>

              {Array.isArray(recapData.participants) &&
              recapData.participants.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-[#64748B]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">NIM</th>
                        <th className="px-4 py-3 font-semibold">Nama</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Waktu</th>
                        <th className="px-4 py-3 font-semibold">Ubah Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recapData.participants.map((p) => {
                        const isBusy = updatingStudentId === p.student_id;
                        return (
                          <tr
                            key={p.student_id}
                            className="transition-colors hover:bg-slate-50/60"
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-[#1E293B]">
                              {p.student_number}
                            </td>
                            <td className="px-4 py-3 font-medium text-[#1E293B]">
                              {p.name}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <StatusBadge type="attendance" value={p.status} />
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#64748B]">
                              {p.recorded_at
                                ? formatWibTime(p.recorded_at)
                                : '—'}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <select
                                aria-label={`Ubah status ${p.name}`}
                                value={p.status ?? ''}
                                disabled={isBusy}
                                onChange={(e) =>
                                  handleRecapStatusChange(
                                    p.student_id,
                                    e.target.value
                                  )
                                }
                                className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-[#1E293B] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30 disabled:bg-slate-100 disabled:text-[#64748B]"
                              >
                                <option value="" disabled>
                                  Pilih status...
                                </option>
                                <option value="present">Hadir</option>
                                <option value="excused">Izin</option>
                                <option value="sick">Sakit</option>
                                <option value="absent">Alpa</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  icon={Users}
                  title="Belum ada peserta"
                  description="Tidak ada peserta terkonfirmasi di kelas ini."
                />
              )}
            </>
          ) : null}
        </div>
      </Modal>

    </div>
  );
}

export default LecturerClassDetailPage;
