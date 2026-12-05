import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Edit3, Plus, Save, Send, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import { scoreToGrade } from '../../lib/grade';
import { preventInvalidNumericKey, preventInvalidNumericPaste } from '../../lib/numericInput';
import {
  AlertBanner,
  Card,
  EmptyState,
  LoadingButton,
  Modal,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

const LETTERS = ['A', 'AB', 'B', 'BC', 'C', 'D', 'E'];

function payloadOf(response) {
  return response?.data?.data ?? response?.data ?? {};
}

function scoreDraftsOf(rows) {
  return Object.fromEntries(rows.map((row) => [
    row.student_id,
    Object.fromEntries((row.assessment_scores || []).map((score) => [
      score.assessment_component_id,
      score.score === null || score.score === undefined ? '' : String(score.score),
    ])),
  ]));
}

export function ClassGradebook({ classId }) {
  const [gradebook, setGradebook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [success, setSuccess] = useState('');
  const [components, setComponents] = useState([]);
  const [gradingScale, setGradingScale] = useState([]);
  const [setupComponents, setSetupComponents] = useState([]);
  const [setupScale, setSetupScale] = useState([]);
  const [setupOpen, setSetupOpen] = useState(false);
  const [savingSetup, setSavingSetup] = useState(false);
  const [scoreDrafts, setScoreDrafts] = useState({});
  const [letterDrafts, setLetterDrafts] = useState({});
  const [overrideReasons, setOverrideReasons] = useState({});
  const [savingScores, setSavingScores] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [scoreEntryTarget, setScoreEntryTarget] = useState(null);
  const [revisionTarget, setRevisionTarget] = useState(null);
  const [revisionScores, setRevisionScores] = useState({});
  const [revisionLetter, setRevisionLetter] = useState('');
  const [revisionReason, setRevisionReason] = useState('');
  const [revisionError, setRevisionError] = useState(null);
  const [savingRevision, setSavingRevision] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get(`/lecturer/classes/${classId}/grades`);
      const data = payloadOf(response);
      const rows = Array.isArray(data.participants) ? data.participants : [];
      const nextComponents = data.assessment_components || [];
      const nextScale = data.grading_scale || [];
      setGradebook(data);
      setComponents(nextComponents);
      setGradingScale(nextScale);
      setSetupComponents(nextComponents.map(({ id, name, weight, assignment_id, assignment_title }) => ({
        id: id ?? null,
        name,
        weight: String(weight),
        assignment_id: assignment_id ?? null,
        assignment_title: assignment_title ?? null,
      })));
      setSetupScale(nextScale.map(({ grade_letter, min_score }) => ({ grade_letter, min_score: String(min_score) })));
      setScoreDrafts(scoreDraftsOf(rows));
      setLetterDrafts(Object.fromEntries(rows.map((row) => [
        row.student_id,
        row.grade?.recommended_grade_letter && row.grade.grade_letter !== row.grade.recommended_grade_letter
          ? row.grade.grade_letter
          : '',
      ])));
      setOverrideReasons(Object.fromEntries(rows.map((row) => [row.student_id, row.grade?.override_reason || ''])));
      setSetupOpen(!data.grading_setup_configured);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [classId]);

  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const result = {};
    for (const row of gradebook?.participants || []) {
      const values = scoreDrafts[row.student_id] || {};
      const scoreById = new Map((row.assessment_scores || []).map((score) => [
        String(score.assessment_component_id),
        score.score === null || score.score === undefined ? '' : String(score.score),
      ]));
      let total = 0;
      let complete = components.length > 0;
      let invalid = false;
      for (const component of components) {
        const raw = values[component.id] ?? '';
        if (raw.trim() === '') {
          complete = false;
          continue;
        }
        const numeric = Number(raw);
        if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
          invalid = true;
          complete = false;
          continue;
        }
        total += numeric * Number(component.weight) / 100;
      }
      const finalScore = complete && !invalid ? Math.round(total * 100) / 100 : null;
      const recommended = finalScore === null ? null : scoreToGrade(finalScore, gradingScale);
      const scoreChanges = components.some((component) => {
        const current = values[component.id] ?? '';
        const original = scoreById.get(String(component.id)) ?? '';
        return (current.trim() === '' ? '' : String(Number(current))) !== (original.trim() === '' ? '' : String(Number(original)));
      });
      result[row.student_id] = { score: finalScore, recommended, complete, invalid, scoreChanges };
    }
    return result;
  }, [gradebook, scoreDrafts, components, gradingScale]);

  const setupWeightTotal = useMemo(
    () => Math.round(setupComponents.reduce((sum, item) => sum + (Number(item.weight) || 0), 0) * 100) / 100,
    [setupComponents]
  );
  const invalidSetup = setupComponents.some((item) => {
    const weight = Number(item.weight);
    return !item.name.trim() || !Number.isFinite(weight) || weight <= 0 || weight > 100;
  }) || setupScale.some((range) => {
    const threshold = Number(range.min_score);
    return !Number.isFinite(threshold) || threshold < 0 || threshold > 100;
  });

  const handleSaveSetup = async () => {
    setSavingSetup(true);
    setActionError(null);
    setSuccess('');
    try {
      const response = await api.put(`/lecturer/classes/${classId}/grading-setup`, {
        assessment_components: setupComponents.map((item) => ({ id: item.id, name: item.name.trim(), weight: Number(item.weight) })),
        grading_scale: setupScale.map((item) => ({ grade_letter: item.grade_letter, min_score: Number(item.min_score) })),
      });
      setGradebook(payloadOf(response));
      setSuccess('Komponen dan skala nilai berhasil disimpan.');
      await load();
    } catch (err) {
      setActionError(err);
    } finally {
      setSavingSetup(false);
    }
  };

  const changedEntries = useMemo(() => {
    const entries = [];
    for (const row of gradebook?.participants || []) {
      if (row.grade?.is_published) continue;
      const values = scoreDrafts[row.student_id] || {};
      const originals = new Map((row.assessment_scores || []).map((item) => [String(item.assessment_component_id), item.score]));
      const changedScores = [];
      for (const component of components) {
        const raw = values[component.id] ?? '';
        const original = originals.get(String(component.id));
        const normalized = raw.trim() === '' ? null : Number(raw);
        const oldNormalized = original === null || original === undefined ? null : Number(original);
        if (normalized !== oldNormalized) {
          changedScores.push({ assessment_component_id: component.id, score: normalized });
        }
      }
      const calculated = totals[row.student_id];
      const selectedLetter = letterDrafts[row.student_id] || calculated?.recommended?.grade_letter || '';
      const letterChanged = selectedLetter && selectedLetter !== (row.grade?.grade_letter || row.recommended_grade_letter || '');
      if (changedScores.length || letterChanged) {
        entries.push({
          student_id: row.student_id,
          component_scores: changedScores,
          ...(selectedLetter ? { grade_letter: selectedLetter } : {}),
          ...(overrideReasons[row.student_id] ? { override_reason: overrideReasons[row.student_id] } : {}),
        });
      }
    }
    return entries;
  }, [gradebook, scoreDrafts, components, totals, letterDrafts, overrideReasons]);

  const openScoreEntry = (row) => {
    setScoreEntryTarget(row);
    setScoreDrafts((prev) => ({ ...prev, [row.student_id]: Object.fromEntries(
      (row.assessment_scores || []).map((item) => [
        item.assessment_component_id,
        item.score === null || item.score === undefined ? '' : String(item.score),
      ])
    ) }));
    setLetterDrafts((prev) => ({
      ...prev,
      [row.student_id]: row.grade?.recommended_grade_letter && row.grade.grade_letter !== row.grade.recommended_grade_letter
        ? row.grade.grade_letter
        : '',
    }));
    setOverrideReasons((prev) => ({ ...prev, [row.student_id]: row.grade?.override_reason || '' }));
  };

  const handleSaveScoreEntry = async () => {
    if (!scoreEntryTarget) return;
    const entry = changedEntries.find((item) => Number(item.student_id) === Number(scoreEntryTarget.student_id));
    const calculation = totals[scoreEntryTarget.student_id];
    const selectedLetter = letterDrafts[scoreEntryTarget.student_id] || calculation?.recommended?.grade_letter;
    const needsOverrideReason = calculation?.complete && selectedLetter !== calculation?.recommended?.grade_letter;
    if (
      !entry
      || calculation?.invalid
      || (needsOverrideReason && (overrideReasons[scoreEntryTarget.student_id] || '').trim().length < 10)
    ) return;
    setSavingScores(true);
    setActionError(null);
    setSuccess('');
    try {
      await api.put(`/lecturer/classes/${classId}/grades`, { grades: [entry] });
      setScoreEntryTarget(null);
      setSuccess(`Nilai ${scoreEntryTarget.name} berhasil disimpan.`);
      await load();
    } catch (err) {
      setActionError(err);
    } finally {
      setSavingScores(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    setActionError(null);
    try {
      await api.post(`/lecturer/classes/${classId}/grades/publish`);
      setPublishOpen(false);
      setSuccess('Nilai akhir dan rinciannya dipublikasikan ke KHS.');
      await load();
    } catch (err) {
      setActionError(err);
      setPublishOpen(false);
    } finally {
      setPublishing(false);
    }
  };

  const openRevision = (row) => {
    setRevisionTarget(row);
    setRevisionScores(Object.fromEntries((row.assessment_scores || []).map((item) => [
      item.assessment_component_id,
      item.score === null || item.score === undefined ? '' : String(item.score),
    ])));
    setRevisionLetter(
      row.grade?.recommended_grade_letter && row.grade.grade_letter !== row.grade.recommended_grade_letter
        ? row.grade.grade_letter
        : ''
    );
    setRevisionReason('');
    setRevisionError(null);
  };

  const revisionTotal = useMemo(() => {
    if (!revisionTarget || !components.length) return null;
    let total = 0;
    for (const component of components) {
      const value = revisionScores[component.id] ?? '';
      if (value.trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100) return null;
      total += Number(value) * Number(component.weight) / 100;
    }
    return Math.round(total * 100) / 100;
  }, [revisionTarget, revisionScores, components]);
  const revisionRecommendation = revisionTotal === null ? null : scoreToGrade(revisionTotal, gradingScale);

  const handleSaveRevision = async (event) => {
    event.preventDefault();
    if (!revisionTarget || revisionTotal === null || revisionReason.trim().length < 10) return;
    setSavingRevision(true);
    setRevisionError(null);
    try {
      await api.put(`/lecturer/classes/${classId}/grades`, {
        grades: [{
          student_id: revisionTarget.student_id,
          component_scores: components.map((component) => ({
            assessment_component_id: component.id,
            score: Number(revisionScores[component.id]),
          })),
          grade_letter: revisionLetter || revisionRecommendation.grade_letter,
          revision_reason: revisionReason.trim(),
          ...(revisionLetter && revisionLetter !== revisionRecommendation.grade_letter
            ? { override_reason: revisionReason.trim() }
            : {}),
        }],
      });
      setRevisionTarget(null);
      setSuccess(`Nilai ${revisionTarget.name} berhasil direvisi dan dicatat di jejak audit.`);
      await load();
    } catch (err) {
      setRevisionError(err);
    } finally {
      setSavingRevision(false);
    }
  };

  if (loading && !gradebook) return <Skeleton className="h-64 w-full" />;
  if (error && !gradebook) return <AlertBanner error={error} />;

  const rows = gradebook?.participants || [];
  const configured = Boolean(gradebook?.grading_setup_configured);
  const locked = Boolean(gradebook?.grading_setup_locked);
  const canPublish = rows.length > 0 && rows.every((row) => row.grade?.is_published || totals[row.student_id]?.complete);

  return (
    <div className="space-y-4">
      {error && <AlertBanner error={error} />}
      {actionError && <AlertBanner error={actionError} onDismiss={() => setActionError(null)} />}
      {success && <AlertBanner variant="success" message={success} onDismiss={() => setSuccess('')} />}
      {gradebook?.all_published && rows.length > 0 && (
        <AlertBanner variant="info" message="Nilai dan rincian komponen sudah dipublikasikan. Perubahan berikutnya tercatat di jejak audit." />
      )}

      <Card title="Komponen dan Skala Nilai" subtitle="Bobot komponen harus berjumlah 100%. Nilai huruf direkomendasikan dari ambang kelas ini.">
        {configured && !setupOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {components.map((component) => (
                <span key={component.id} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-[#334155]">
                  {component.name} <span className="font-mono font-semibold">{Number(component.weight)}%</span>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#64748B]">
                Ambang A <strong className="ml-1 font-mono text-[#1E293B]">{setupScale.find((range) => range.grade_letter === 'A')?.min_score}</strong>
              </span>
              <LoadingButton variant="secondary" disabled={locked} onClick={() => setSetupOpen(true)}>
                Ubah Skema
              </LoadingButton>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {locked && <AlertBanner variant="info" message="Skema terkunci karena dosen sudah mulai memasukkan nilai komponen." />}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#1E293B]">Komponen</h3>
                <span className={`text-xs font-mono ${setupWeightTotal === 100 ? 'text-[#047857]' : 'text-[#BE123C]'}`}>Total bobot {setupWeightTotal}%</span>
              </div>
              {setupComponents.map((component, index) => (
                <div key={component.id ?? `new-${index}`} className="grid grid-cols-[1fr_7rem_auto] items-center gap-2">
                  <div className="min-w-0 space-y-1">
                  <input
                    aria-label={`Nama komponen ${index + 1}`}
                    value={component.name}
                    disabled={locked}
                    onChange={(event) => setSetupComponents((prev) => prev.map((item, i) => i === index ? { ...item, name: event.target.value } : item))}
                    className="h-10 min-w-0 rounded-lg border border-slate-200 px-3 text-sm focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:bg-slate-50"
                  />
                    {component.assignment_id && <p className="text-xs text-[#64748B]">Terhubung ke tugas: {component.assignment_title}</p>}
                  </div>
                  <div className="relative">
                    <input
                      aria-label={`Bobot ${component.name || index + 1}`}
                      type="number" min="0.01" max="100" step="0.01"
                      value={component.weight}
                      disabled={locked}
                      onKeyDown={(event) => preventInvalidNumericKey(event, { allowDecimal: true })}
                      onPaste={(event) => preventInvalidNumericPaste(event, { allowDecimal: true })}
                      onChange={(event) => setSetupComponents((prev) => prev.map((item, i) => i === index ? { ...item, weight: event.target.value } : item))}
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 pr-7 font-mono text-sm focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:bg-slate-50"
                    />
                    <span className="pointer-events-none absolute right-2 top-2.5 text-xs text-[#64748B]">%</span>
                  </div>
                  <button type="button" aria-label={`Hapus ${component.name || 'komponen'}`} title={component.assignment_id ? 'Komponen ini masih terhubung ke tugas.' : undefined} disabled={locked || setupComponents.length <= 1 || Boolean(component.assignment_id)} onClick={() => setSetupComponents((prev) => prev.filter((_, i) => i !== index))} className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#64748B] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <LoadingButton variant="secondary" icon={Plus} disabled={locked || setupComponents.length >= 20} onClick={() => setSetupComponents((prev) => [...prev, { id: null, name: `Tugas ${prev.length + 1}`, weight: '1', assignment_id: null, assignment_title: null }])}>
                Tambah Komponen
              </LoadingButton>
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-semibold text-[#1E293B]">Ambang nilai huruf</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {setupScale.map((range, index) => (
                  <label key={range.grade_letter} className="space-y-1 text-xs font-medium text-[#64748B]">
                    <span>{range.grade_letter}{range.grade_letter === 'E' ? ' · dasar' : ' · mulai'}</span>
                    <input
                      aria-label={`Nilai minimum ${range.grade_letter}`}
                      type="number" min="0" max="100" step="0.01"
                      value={range.min_score}
                      disabled={locked || range.grade_letter === 'E'}
                      onKeyDown={(event) => preventInvalidNumericKey(event, { allowDecimal: true })}
                      onPaste={(event) => preventInvalidNumericPaste(event, { allowDecimal: true })}
                      onChange={(event) => setSetupScale((prev) => prev.map((item, i) => i === index ? { ...item, min_score: event.target.value } : item))}
                      className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-[#1E293B] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:bg-slate-50"
                    />
                  </label>
                ))}
              </div>
            </div>

            {!locked && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              {configured && <LoadingButton variant="secondary" onClick={() => setSetupOpen(false)}>Batal</LoadingButton>}
              <LoadingButton variant="primary" icon={Save} loading={savingSetup} disabled={savingSetup || invalidSetup || setupWeightTotal !== 100} onClick={handleSaveSetup}>
                Simpan Skema
              </LoadingButton>
            </div>}
          </div>
        )}
      </Card>

      {!configured ? (
        <Card><p className="text-sm text-[#64748B]">Simpan komponen dan skala nilai untuk mulai memasukkan nilai mahasiswa.</p></Card>
      ) : rows.length === 0 ? (
        <Card><EmptyState title="Belum ada peserta" description="Belum ada mahasiswa terkonfirmasi untuk dinilai di kelas ini." /></Card>
      ) : (
        <Card title="Nilai Mahasiswa" subtitle={components.some((component) => component.assignment_id)
          ? 'Nilai akhir dihitung dari bobot. Komponen bertaut tugas mengikuti nilai tugas; komponen lain tetap dapat diisi manual.'
          : 'Nilai akhir dihitung dari bobot setiap komponen.'} padding="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-[#64748B]">
                <tr>
                  <th className="px-4 py-3 font-semibold">NIM</th>
                  <th className="min-w-40 px-4 py-3 font-semibold">Nama Mahasiswa</th>
                  <th className="min-w-32 px-4 py-3 font-semibold">Nilai Komponen</th>
                  <th className="min-w-28 px-4 py-3 text-right font-semibold">Total</th>
                  <th className="min-w-36 px-4 py-3 font-semibold">Nilai Akhir</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const published = Boolean(row.grade?.is_published);
                  const calc = totals[row.student_id] || {};
                  const recommended = calc.recommended?.grade_letter || row.recommended_grade_letter || '';
                  const selectedLetter = letterDrafts[row.student_id] || (calc.complete ? recommended : row.grade?.grade_letter || recommended);
                  const overridden = Boolean(selectedLetter && recommended && selectedLetter !== recommended);
                  return (
                    <tr key={row.student_id} className="align-top hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-medium text-[#1E293B]">{row.student_number}</td>
                      <td className="px-4 py-4"><p className="font-medium text-[#1E293B]">{row.name}</p>{!calc.complete && !published && <p className="mt-1 text-xs text-[#64748B]">Belum lengkap</p>}</td>
                      <td className="px-4 py-4">
                        {published ? (
                          <LoadingButton variant="soft" size="sm" icon={Edit3} onClick={() => openRevision(row)}>Revisi</LoadingButton>
                        ) : (
                          <LoadingButton variant="secondary" size="sm" icon={Edit3} disabled={savingScores} onClick={() => openScoreEntry(row)}>
                            {row.assessment_complete ? 'Ubah Nilai' : 'Isi Nilai'}
                          </LoadingButton>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-right font-mono font-semibold text-[#1E293B]">{calc.score !== null ? calc.score.toFixed(2) : row.grade?.score !== null && row.grade?.score !== undefined ? Number(row.grade.score).toFixed(2) : '—'}</td>
                      <td className="px-4 py-4">
                        <p className="font-semibold text-[#1E293B]">{published ? row.grade?.grade_letter : selectedLetter || recommended || '—'}</p>
                        {recommended && <p className="mt-1 text-xs text-[#64748B]">Saran: {recommended}{overridden ? ' · dosen' : ''}</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4"><StatusBadge type="published" value={published} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#64748B]">Nilai mahasiswa baru terlihat di KHS setelah dipublikasikan.</p>
            <div className="flex flex-wrap gap-2">
              <LoadingButton variant="primary" icon={Send} disabled={!canPublish || gradebook?.all_published || changedEntries.length > 0 || savingScores} onClick={() => setPublishOpen(true)}>Publikasikan Nilai</LoadingButton>
            </div>
          </div>
        </Card>
      )}

      <Modal isOpen={publishOpen} onClose={() => !publishing && setPublishOpen(false)} dismissible={!publishing} size="sm" title="Publikasikan nilai kelas?" footer={<>
        <LoadingButton variant="secondary" disabled={publishing} onClick={() => setPublishOpen(false)}>Batal</LoadingButton>
        <LoadingButton variant="primary" icon={CheckCircle2} loading={publishing} onClick={handlePublish}>Publikasikan</LoadingButton>
      </>}>
        <p className="text-sm text-[#334155]">Nilai akhir, nilai huruf, dan rincian tiap komponen akan tampil di KHS mahasiswa.</p>
      </Modal>

      <Modal isOpen={Boolean(scoreEntryTarget)} onClose={() => !savingScores && setScoreEntryTarget(null)} dismissible={!savingScores} size="lg" title={`Nilai ${scoreEntryTarget?.name || 'mahasiswa'}`} footer={<>
        <LoadingButton variant="secondary" disabled={savingScores} onClick={() => setScoreEntryTarget(null)}>Batal</LoadingButton>
        <LoadingButton variant="primary" icon={Save} loading={savingScores} disabled={savingScores || !changedEntries.some((item) => Number(item.student_id) === Number(scoreEntryTarget?.student_id)) || totals[scoreEntryTarget?.student_id]?.invalid || (totals[scoreEntryTarget?.student_id]?.complete && (letterDrafts[scoreEntryTarget?.student_id] || totals[scoreEntryTarget?.student_id]?.recommended?.grade_letter) !== totals[scoreEntryTarget?.student_id]?.recommended?.grade_letter && (overrideReasons[scoreEntryTarget?.student_id] || '').trim().length < 10)} onClick={handleSaveScoreEntry}>Simpan Nilai</LoadingButton>
      </>}>
        <div className="space-y-4">
          <p className="text-sm text-[#64748B]">{scoreEntryTarget?.student_number} · {components.length} komponen</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {components.map((component) => {
              const value = scoreDrafts[scoreEntryTarget?.student_id]?.[component.id] ?? '';
              const componentScore = scoreEntryTarget?.assessment_scores?.find((item) => String(item.assessment_component_id) === String(component.id));
              const syncedFromAssignment = Boolean(componentScore?.synced_from_assignment);
              const invalid = value.trim() !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100);
              return <label key={component.id} className="space-y-1 text-sm font-medium text-[#334155]">
                <span>{component.name} <span className="font-mono text-xs text-[#64748B]">({component.weight}%)</span></span>
                <input type="number" min="0" max="100" step="0.01" disabled={syncedFromAssignment} aria-label={`${component.name}, ${scoreEntryTarget?.name}`} value={value} onKeyDown={(event) => preventInvalidNumericKey(event, { allowDecimal: true })} onPaste={(event) => preventInvalidNumericPaste(event, { allowDecimal: true })} onChange={(event) => setScoreDrafts((prev) => ({ ...prev, [scoreEntryTarget.student_id]: { ...prev[scoreEntryTarget.student_id], [component.id]: event.target.value } }))} className={`h-10 w-full rounded-lg border px-3 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:cursor-not-allowed disabled:bg-slate-50 ${invalid ? 'border-rose-400' : 'border-slate-200 focus:border-[#4F46E5]'}`} />
                {syncedFromAssignment && <span className="block text-xs font-normal text-[#64748B]">Nilai dari tugas “{componentScore.source_assignment_title}”. Ubah nilai dari menu Tugas.</span>}
                {invalid && <span className="block text-xs font-normal text-rose-700">Masukkan nilai 0–100.</span>}
              </label>;
            })}
          </div>
          {(() => {
            const calc = totals[scoreEntryTarget?.student_id];
            const suggested = calc?.recommended?.grade_letter || '';
            const selected = letterDrafts[scoreEntryTarget?.student_id] || suggested;
            const isOverride = Boolean(selected && suggested && selected !== suggested);
            return <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="text-[#64748B]">Total <strong className="font-mono text-[#1E293B]">{calc?.score === null || calc?.score === undefined ? '—' : calc.score.toFixed(2)}</strong></span>
                <span className="text-[#64748B]">Saran sistem <strong className="text-[#1E293B]">{suggested || '—'}</strong></span>
              </div>
              <label className="block max-w-xs space-y-1 text-sm font-medium text-[#334155]">Nilai akhir
                <select disabled={!calc?.complete} value={selected} onChange={(event) => setLetterDrafts((prev) => ({ ...prev, [scoreEntryTarget.student_id]: event.target.value }))} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 focus:border-[#4F46E5] focus:outline-none disabled:bg-slate-50">
                  {LETTERS.map((letter) => <option key={letter} value={letter}>{letter}{letter === suggested ? ' · saran' : ''}</option>)}
                </select>
              </label>
              {isOverride && <label className="block max-w-lg space-y-1 text-sm font-medium text-[#334155]">Alasan perubahan nilai huruf
                <input value={overrideReasons[scoreEntryTarget?.student_id] || ''} onChange={(event) => setOverrideReasons((prev) => ({ ...prev, [scoreEntryTarget.student_id]: event.target.value }))} placeholder="Minimal 10 karakter" className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#4F46E5] focus:outline-none" />
              </label>}
            </div>;
          })()}
        </div>
      </Modal>

      <Modal isOpen={Boolean(revisionTarget)} onClose={() => !savingRevision && setRevisionTarget(null)} dismissible={!savingRevision} size="lg" title="Revisi rincian nilai" footer={<>
        <LoadingButton variant="secondary" disabled={savingRevision} onClick={() => setRevisionTarget(null)}>Batal</LoadingButton>
        <LoadingButton type="submit" form="revision-form" variant="primary" loading={savingRevision} disabled={savingRevision || revisionTotal === null || revisionReason.trim().length < 10}>Simpan Revisi</LoadingButton>
      </>}>
        <form id="revision-form" onSubmit={handleSaveRevision} className="space-y-4">
          {revisionError && <AlertBanner error={revisionError} />}
          <p className="text-sm text-[#334155]">{revisionTarget?.student_number} · {revisionTarget?.name}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {components.map((component) => <label key={component.id} className="space-y-1 text-sm font-medium text-[#334155]">{component.name} ({component.weight}%)<input type="number" min="0" max="100" step="0.01" value={revisionScores[component.id] ?? ''} onKeyDown={(event) => preventInvalidNumericKey(event, { allowDecimal: true })} onPaste={(event) => preventInvalidNumericPaste(event, { allowDecimal: true })} onChange={(event) => setRevisionScores((prev) => ({ ...prev, [component.id]: event.target.value }))} className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono focus:border-[#4F46E5] focus:outline-none" /></label>)}
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            <span className="text-sm text-[#64748B]">Total {revisionTotal === null ? '—' : revisionTotal.toFixed(2)}</span>
            <span className="text-sm text-[#64748B]">Saran {revisionRecommendation?.grade_letter || '—'}</span>
            <label className="flex items-center gap-2 text-sm text-[#334155]">Nilai akhir<select value={revisionLetter || revisionRecommendation?.grade_letter || ''} onChange={(event) => setRevisionLetter(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2">{LETTERS.map((letter) => <option key={letter} value={letter}>{letter}</option>)}</select></label>
          </div>
          <label className="block space-y-1 text-sm font-medium text-[#334155]">Alasan revisi<input required minLength="10" value={revisionReason} onChange={(event) => setRevisionReason(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 px-3 focus:border-[#4F46E5] focus:outline-none" /></label>
        </form>
      </Modal>
    </div>
  );
}

export default ClassGradebook;
