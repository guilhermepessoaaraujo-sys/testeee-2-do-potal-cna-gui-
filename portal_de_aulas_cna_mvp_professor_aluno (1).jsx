import React, { useMemo, useState, useEffect } from "react";

// Portal de Aulas CNA — Versão "usável agora"
// - Login individual (professor e alunos)
// - Agenda com aulas realizadas x futuras, avisos automáticos (HW/WL) e prazos
// - Planejamento por aula/unidade + controle de frequência
// - Envios/Devoluções de arquivos (HW e Web Lesson) com status, nota e feedback
// - Comunicados pré-aula e resumos pós-aula (com anexos)
// - Lembretes avulsos
// - Provas Midterm (Escrita e Oral) com notas e feedback
// - Administração de Alunos (criar/editar/remover, redefinir senha)
// - Backup/Restore de dados (JSON) + Logout
// - Persistência em localStorage

/**************************** Utilidades ****************************/ 
const uid = () => Math.random().toString(36).slice(2);
const todayStr = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => new Date(d).toISOString().slice(0,10);
const parse = (s) => new Date(s);

const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };

function addDays(date, days) { const d = new Date(date); d.setDate(d.getDate() + days); return d; }
function between(date, a, b) { const x = parse(date).getTime(); return x >= parse(a).getTime() && x <= parse(b).getTime(); }
function isPast(date) { return parse(date).getTime() < new Date().setHours(0,0,0,0); }

/**************************** Sementes ****************************/ 
const DEMO_USERS = [
  { id: "t1", role: "teacher", name: "Prof. Guilherme", email: "teacher@cna.com", password: "123" },
  { id: "s1", role: "student", name: "Ana Souza", email: "ana@cna.com", password: "123" },
  { id: "s2", role: "student", name: "Bruno Lima", email: "bruno@cna.com", password: "123" },
  { id: "s3", role: "student", name: "Carla Ribeiro", email: "carla@cna.com", password: "123" },
];

const START_DATE = new Date();
START_DATE.setDate(START_DATE.getDate() - 7);

const seedUnits = () => {
  const units = [1,2,3,4].map((u, idx) => {
    const isReview = u === 4;
    const lessons = Array.from({length: 3}, (_,i) => ({
      id: uid(),
      date: fmtDate(addDays(START_DATE, idx*14 + i*2)),
      title: isReview ? `Unit ${u} — Revisão ${i+1}` : `Unit ${u} — Aula ${i+1}`,
      plan: isReview ? `Revisão de Units 1-3.` : `Vocabulário, Gramática e Prática da Unit ${u}.`,
    }));
    return {
      id: `U${u}`,
      number: u,
      name: isReview ? `Unit ${u} (Revisão)` : `Unit ${u}`,
      lessons,
      homeworkDeadlineDays: 7,
      hasWebLesson: true,
      notes: isReview ? "Preparação para Midterm." : "Conteúdos de vocabulário, gramática e produção.",
    };
  });
  return units;
};

function lastLesson(un) { return un.lessons[un.lessons.length-1]; }
function deadlinesFor(un) {
  const end = lastLesson(un).date;
  const start = end; // começa no término da unidade
  const endDeadline = fmtDate(addDays(parse(end), un.homeworkDeadlineDays));
  return { hwStart: start, hwEnd: endDeadline, wlStart: start, wlEnd: endDeadline };
}

function buildAutoAlerts(units) {
  const alerts = [];
  for (const unit of units) {
    const L = unit.lessons;
    const last = L[L.length - 1];
    const before2 = L[L.length - 3] || L[0];
    const after = addDays(parse(last.date), 2);
    const base = (kind) => ({ id: uid(), unit: unit.number, kind, audience: "all" });
    alerts.push({ ...base("pre"), date: before2.date, text: `Em breve: Homework e Web Lesson da Unit ${unit.number}.` });
    alerts.push({ ...base("start"), date: last.date, text: `Unit ${unit.number} concluída. Início da Homework/Web Lesson hoje. Prazo: ${unit.homeworkDeadlineDays} dias.` });
    alerts.push({ ...base("deadline"), date: fmtDate(after), text: `Lembrete: prazo final da Homework/Web Lesson da Unit ${unit.number}.` });
  }
  return alerts.sort((a,b)=>a.date.localeCompare(b.date));
}

const seedData = () => {
  if (load("portal_seeded", false)) return;
  save("users", DEMO_USERS);
  const units = seedUnits();
  save("units", units);

  const planning = {};
  const attendance = {}; // lessonId -> { studentId: true/false }
  for (const u of units) {
    for (const l of u.lessons) {
      planning[l.id] = { vocabulary: "Lista alvo + prática.", grammar: "Apresentação + exercícios.", activities: "Dinâmica em pares, role-plays." };
      attendance[l.id] = {};
    }
  }
  save("planning", planning);
  save("attendance", attendance);
  save("autoAlerts", buildAutoAlerts(units));

  const submissions = {};
  const students = DEMO_USERS.filter(u=>u.role==='student');
  for (const u of units) {
    for (const s of students) {
      submissions[`${s.id}|U${u.number}|HW`] = { status: "Pendente", files: [], returned: [], grade: null, feedback: "" };
      submissions[`${s.id}|U${u.number}|WL`] = { status: "Pendente", files: [], returned: [], grade: null, feedback: "" };
    }
  }
  save("submissions", submissions);

  // Midterms por aluno (escrita/oral)
  const midterms = {};
  for (const s of DEMO_USERS.filter(u=>u.role==='student')) {
    midterms[s.id] = {
      written: { grade: null, feedback: "", files: [], returned: [] },
      oral: { grade: null, feedback: "", files: [], returned: [] },
    };
  }
  save("midterms", midterms);

  save("preClass", []);
  save("postClass", []);
  save("miscNotes", []);
  save("portal_seeded", true);
};
seedData();

/**************************** Store ****************************/ 
function useStore() {
  const [users, setUsers] = useState(load("users", DEMO_USERS));
  const [units, setUnits] = useState(load("units", []));
  const [planning, setPlanning] = useState(load("planning", {}));
  const [attendance, setAttendance] = useState(load("attendance", {}));
  const [autoAlerts, setAutoAlerts] = useState(load("autoAlerts", []));
  const [submissions, setSubmissions] = useState(load("submissions", {}));
  const [midterms, setMidterms] = useState(load("midterms", {}));
  const [preClass, setPreClass] = useState(load("preClass", []));
  const [postClass, setPostClass] = useState(load("postClass", []));
  const [miscNotes, setMiscNotes] = useState(load("miscNotes", []));

  useEffect(()=>save("users", users), [users]);
  useEffect(()=>save("units", units), [units]);
  useEffect(()=>save("planning", planning), [planning]);
  useEffect(()=>save("attendance", attendance), [attendance]);
  useEffect(()=>save("autoAlerts", autoAlerts), [autoAlerts]);
  useEffect(()=>save("submissions", submissions), [submissions]);
  useEffect(()=>save("midterms", midterms), [midterms]);
  useEffect(()=>save("preClass", preClass), [preClass]);
  useEffect(()=>save("postClass", postClass), [postClass]);
  useEffect(()=>save("miscNotes", miscNotes), [miscNotes]);

  return { users, setUsers, units, setUnits, planning, setPlanning, attendance, setAttendance, autoAlerts, setAutoAlerts, submissions, setSubmissions, midterms, setMidterms, preClass, setPreClass, postClass, setPostClass, miscNotes, setMiscNotes };
}

/**************************** UI Básicos ****************************/ 
const Chip = ({children, tone="neutral"}) => {
  const tones = { neutral: "bg-gray-100 text-gray-700", good: "bg-green-100 text-green-700", warn: "bg-yellow-100 text-yellow-700", bad: "bg-red-100 text-red-700", info: "bg-blue-100 text-blue-700", violet: "bg-violet-100 text-violet-700" };
  return <span className={`px-2 py-0.5 rounded-full text-xs ${tones[tone]}`}>{children}</span>;
};
const Card = ({title, children, right}) => (
  <div className="bg-white rounded-2xl shadow p-4 border border-gray-100">
    <div className="flex items-center justify-between mb-3">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div>{right}</div>
    </div>
    <div>{children}</div>
  </div>
);
const SectionTitle = ({children}) => (<h2 className="text-xl font-bold mb-3">{children}</h2>);

/**************************** Login ****************************/ 
function Login({onLogin}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const users = load("users", DEMO_USERS);
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6 border border-indigo-100">
        <h1 className="text-2xl font-bold mb-1">Portal de Aulas — CNA</h1>
        <p className="text-sm text-gray-600 mb-6">Entre como <b>professor</b> ou <b>aluno</b>.</p>
        <div className="space-y-3">
          <input className="w-full border rounded-xl p-3" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} />
          <input className="w-full border rounded-xl p-3" placeholder="Senha" type="password" value={password} onChange={e=>setPassword(e.target.value)} />
          {err && <div className="text-sm text-red-600">{err}</div>}
          <button className="w-full rounded-xl bg-indigo-600 text-white py-3 font-semibold hover:bg-indigo-700" onClick={()=>{
            const u = users.find(x=>x.email===email && x.password===password);
            if(!u){ setErr("Credenciais inválidas"); return; }
            onLogin(u);
          }}>Entrar</button>
          <div className="text-xs text-gray-500 pt-2">
            Demos: professor <code className="bg-gray-100 px-1 rounded">teacher@cna.com / 123</code><br/>
            aluno <code className="bg-gray-100 px-1 rounded">ana@cna.com / 123</code> (ou bruno/carla)
          </div>
        </div>
      </div>
    </div>
  );
}

/**************************** Agenda ****************************/ 
function Agenda({units, autoAlerts, user, submissions}) {
  const isStudent = user.role === 'student';
  const items = useMemo(()=>{
    const arr = [];
    for (const u of units) for (const l of u.lessons) arr.push({ date:l.date, type:'class', unit:u.number, title:l.title });
    for (const a of autoAlerts) arr.push({ date:a.date, type:`alert-${a.kind}`, unit:a.unit, title:a.text });
    return arr.sort((a,b)=>a.date.localeCompare(b.date));
  }, [units, autoAlerts]);

  const statusChip = (ev) => {
    if (!isStudent || !ev.type.startsWith('alert-')) return null;
    const keyHW = `${user.id}|U${ev.unit}|HW`;
    const keyWL = `${user.id}|U${ev.unit}|WL`;
    const sHW = submissions[keyHW]?.status || '—';
    const sWL = submissions[keyWL]?.status || '—';
    const tone = (s) => s.startsWith('Devolvida') ? 'good' : (s==='Entregue' ? 'info' : 'bad');
    return (
      <div className="flex gap-2 mt-2">
        <Chip tone={tone(sHW)}>HW: {sHW}</Chip>
        <Chip tone={tone(sWL)}>WL: {sWL}</Chip>
      </div>
    );
  };

  const colorByType = (t)=> t.startsWith("alert-") ? "border-yellow-300 bg-yellow-50" : "border-indigo-200 bg-indigo-50";

  return (
    <div className="grid md:grid-cols-2 gap-4">
      {items.map((ev, idx)=> (
        <div key={idx} className={`rounded-2xl p-4 border ${colorByType(ev.type)}`}>
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-500">{ev.date}</div>
            <Chip tone={ev.type.startsWith("alert-")?"warn":"info"}>{ev.type.startsWith("alert-")?"Aviso":"Aula"}</Chip>
          </div>
          <div className="mt-1 font-semibold">Unit {ev.unit}</div>
          <div className="text-gray-800">{ev.title}</div>
          {statusChip(ev)}
        </div>
      ))}
    </div>
  );
}

/**************************** Planejamento + Frequência ****************************/ 
function Planejamento({units, planning, onEdit, attendance, setAttendance, users, viewer}) {
  const students = users.filter(u=>u.role==='student');
  const isTeacher = viewer.role==='teacher';
  return (
    <div className="space-y-4">
      {units.map(u=> (
        <Card key={u.id} title={`Unit ${u.number} — ${u.name}`}>
          <div className="grid md:grid-cols-3 gap-3">
            {u.lessons.map(l => (
              <div key={l.id} className="border rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-medium text-gray-800">{l.title}</div>
                  <Chip>{l.date}</Chip>
                </div>
                <div className="text-sm text-gray-600">{l.plan}</div>
                <div className="text-sm">
                  <div><b>Vocabulário:</b> {planning[l.id]?.vocabulary}</div>
                  <div><b>Gramática:</b> {planning[l.id]?.grammar}</div>
                  <div><b>Atividades:</b> {planning[l.id]?.activities}</div>
                </div>
                {isTeacher && (
                  <div className="flex flex-wrap gap-2">
                    <button className="text-xs rounded-lg bg-gray-900 text-white px-2 py-1" onClick={()=>{
                      const v = prompt("Vocabulário:", planning[l.id]?.vocabulary||"");
                      const g = prompt("Gramática:", planning[l.id]?.grammar||"");
                      const a = prompt("Atividades:", planning[l.id]?.activities||"");
                      onEdit(l.id, { vocabulary: v, grammar: g, activities: a });
                    }}>Editar planejamento</button>
                  </div>
                )}
                <div className="pt-2 border-t">
                  <div className="text-sm font-semibold mb-1">Frequência</div>
                  {isTeacher ? (
                    <div className="space-y-1">
                      {students.map(s=> (
                        <label key={s.id} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={!!attendance[l.id]?.[s.id]} onChange={e=>{
                            const next = { ...attendance[l.id], [s.id]: e.target.checked };
                            setAttendance({ ...attendance, [l.id]: next });
                          }}/>
                          <span>{s.name}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm">{attendance[l.id]?.[viewer.id] ? <Chip tone="good">Presente</Chip> : <Chip tone="bad">Ausente</Chip>}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

/**************************** Envios/Devoluções ****************************/ 
function FileRow({files}){
  return (
    <ul className="list-disc ml-5">
      {files.map(f => (<li key={f.id}><a className="underline" href={f.url} target="_blank" rel="noreferrer">{f.name}</a></li>))}
      {files.length===0 && <li className="text-gray-500">— nenhum —</li>}
    </ul>
  );
}

function SubmissionBlock({label, code, unit, user, submissions, setSubmissions, teacher}) {
  const key = `${user.id}|U${unit.number}|${code}`;
  const data = submissions[key];
  if (!data) return null;

  const pickFiles = async (e, field) => {
    const files = Array.from(e.target.files || []);
    const items = await Promise.all(files.map(async (f)=>({ id: uid(), name: f.name, url: URL.createObjectURL(f) })));
    const next = field === 'files' ? { ...data, files: [...data.files, ...items], status: "Entregue" } : { ...data, returned: [...data.returned, ...items], status: "Devolvida/Corrigida" };
    setSubmissions({ ...submissions, [key]: next });
  };

  return (
    <div className="border rounded-xl p-3">
      <div className="flex items-center justify-between">
        <div className="font-medium">{label} — Unit {unit.number}</div>
        <Chip tone={data.status==="Pendente"?"bad":data.status.startsWith("Devolvida")?"good":"info"}>{data.status}</Chip>
      </div>
      <div className="mt-2 text-sm"><div className="font-semibold">Arquivos enviados:</div><FileRow files={data.files}/></div>
      <div className="mt-2 text-sm"><div className="font-semibold">Arquivos devolvidos/corrigidos:</div><FileRow files={data.returned}/></div>
      <div className="mt-2 text-sm grid md:grid-cols-3 gap-2 items-end">
        <div>
          <label className="text-xs text-gray-500">Nota (0-10)</label>
          <input type="number" step="0.1" min="0" max="10" value={data.grade??""} className="w-full border rounded-lg p-2" onChange={e=>{
            const next = { ...data, grade: e.target.value===''?null:parseFloat(e.target.value) };
            setSubmissions({ ...submissions, [key]: next });
          }} disabled={!teacher}/>
        </div>
        <div className="md:col-span-2">
          <label className="text-xs text-gray-500">Feedback</label>
          <textarea value={data.feedback} className="w-full border rounded-lg p-2" onChange={e=>{
            const next = { ...data, feedback: e.target.value };
            setSubmissions({ ...submissions, [key]: next });
          }} disabled={!teacher} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {!teacher && (<label className="cursor-pointer inline-block"><span className="rounded-lg bg-indigo-600 text-white text-sm px-3 py-2">Enviar arquivo</span><input type="file" className="hidden" multiple onChange={(e)=>pickFiles(e,'files')} /></label>)}
        {teacher && (<label className="cursor-pointer inline-block"><span className="rounded-lg bg-green-600 text-white text-sm px-3 py-2">Devolver corrigido</span><input type="file" className="hidden" multiple onChange={(e)=>pickFiles(e,'returned')} /></label>)}
      </div>
    </div>
  );
}

function EnviosDevolucoes({user, units, submissions, setSubmissions, users}) {
  const teacher = user.role === "teacher";
  const students = users.filter(u=>u.role==='student');
  const [selectedStudent, setSelectedStudent] = useState(teacher ? students[0]?.id : user.id);

  return (
    <div className="space-y-4">
      {teacher && (
        <Card title="Selecione o aluno">
          <select className="border rounded-xl p-2" value={selectedStudent} onChange={e=>setSelectedStudent(e.target.value)}>
            {students.map(s=> <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Card>
      )}
      {units.map(u=> (
        <Card key={u.id} title={`Unit ${u.number}`}>
          <div className="grid md:grid-cols-2 gap-3">
            <SubmissionBlock label="Homework" code="HW" unit={u} user={{id:selectedStudent}} submissions={submissions} setSubmissions={setSubmissions} teacher={teacher} />
            <SubmissionBlock label="Web Lesson" code="WL" unit={u} user={{id:selectedStudent}} submissions={submissions} setSubmissions={setSubmissions} teacher={teacher} />
          </div>
          {/* Prazos visuais */}
          <div className="mt-3 text-xs text-gray-600">
            {(() => { const d = deadlinesFor(u); return (<div>Prazo Unit {u.number}: HW/WL <b>{d.hwStart}</b> até <b>{d.hwEnd}</b>.</div>); })()}
          </div>
        </Card>
      ))}
    </div>
  );
}

/**************************** Comunicados ****************************/ 
function PreClassPost({preClass, setPreClass, units}) {
  const [form, setForm] = useState({ date: todayStr(), unit: units[0]?.number || 1, message: "" });
  return (
    <div className="space-y-4">
      <Card title="Enviar lembrete PRÉ-AULA (o que veremos hoje)">
        <div className="grid md:grid-cols-3 gap-3">
          <div><label className="text-xs text-gray-500">Data</label><input type="date" className="w-full border rounded-lg p-2" value={form.date} onChange={e=>setForm({...form, date:e.target.value})} /></div>
          <div><label className="text-xs text-gray-500">Unit</label><select className="w-full border rounded-lg p-2" value={form.unit} onChange={e=>setForm({...form, unit:parseInt(e.target.value)})}>{units.map(u=> <option key={u.id} value={u.number}>Unit {u.number}</option>)}</select></div>
          <div className="md:col-span-3"><label className="text-xs text-gray-500">Mensagem</label><textarea className="w-full border rounded-lg p-2" value={form.message} onChange={e=>setForm({...form, message:e.target.value})} placeholder="Ex.: Hoje veremos vocabulário de viagens e prática de speaking." /></div>
          <div className="md:col-span-3"><button className="rounded-xl bg-indigo-600 text-white px-4 py-2" onClick={()=>{ const next = [...preClass, { id: uid(), ...form }]; setPreClass(next); }}>Publicar lembrete</button></div>
        </div>
      </Card>
      <Card title="Lembretes publicados">
        <div className="space-y-3">
          {preClass.length===0 && <div className="text-gray-500">— nenhum lembrete —</div>}
          {preClass.sort((a,b)=>b.date.localeCompare(a.date)).map(p=> (
            <div key={p.id} className="border rounded-xl p-3"><div className="flex items-center justify-between"><div className="text-sm text-gray-500">{p.date}</div><Chip>Unit {p.unit}</Chip></div><div className="mt-1">{p.message}</div></div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function PostClassSummary({postClass, setPostClass, units}) {
  const [form, setForm] = useState({ date: todayStr(), unit: units[0]?.number || 1, summary: "", reminders: "" });
  const [attachments, setAttachments] = useState([]);
  const handleFiles = async (e) => { const files = Array.from(e.target.files || []); const items = await Promise.all(files.map(async (f)=>({ id: uid(), name: f.name, url: URL.createObjectURL(f) }))); setAttachments(prev => [...prev, ...items]); };
  return (
    <div className="space-y-4">
      <Card title="Resumo PÓS-AULA (slides, materiais, lembretes)">
        <div className="grid md:grid-cols-3 gap-3">
          <div><label className="text-xs text-gray-500">Data</label><input type="date" className="w-full border rounded-lg p-2" value={form.date} onChange={e=>setForm({...form, date:e.target.value})} /></div>
          <div><label className="text-xs text-gray-500">Unit</label><select className="w-full border rounded-lg p-2" value={form.unit} onChange={e=>setForm({...form, unit:parseInt(e.target.value)})}>{units.map(u=> <option key={u.id} value={u.number}>Unit {u.number}</option>)}</select></div>
          <div className="md:col-span-3"><label className="text-xs text-gray-500">Resumo geral</label><textarea className="w-full border rounded-lg p-2" value={form.summary} onChange={e=>setForm({...form, summary:e.target.value})} placeholder="Mensagem geral, tópicos chave, orientações." /></div>
          <div className="md:col-span-3"><label className="text-xs text-gray-500">Lembretes p/ próximas aulas</label><textarea className="w-full border rounded-lg p-2" value={form.reminders} onChange={e=>setForm({...form, reminders:e.target.value})} placeholder="Ex.: Trazer livro, revisar página X, preparar minipitch." /></div>
          <div className="md:col-span-3"><label className="cursor-pointer inline-block"><span className="rounded-lg bg-gray-900 text-white text-sm px-3 py-2">Anexar slides/materiais</span><input type="file" className="hidden" multiple onChange={handleFiles} /></label></div>
          <div className="md:col-span-3"><button className="rounded-xl bg-indigo-600 text-white px-4 py-2" onClick={()=>{ const next = [...postClass, { id: uid(), ...form, attachments }]; setPostClass(next); setAttachments([]); setForm({ date: todayStr(), unit: units[0]?.number || 1, summary: "", reminders: "" }); }}>Publicar resumo</button></div>
        </div>
      </Card>
      <Card title="Resumos publicados">
        <div className="space-y-3">
          {postClass.length===0 && <div className="text-gray-500">— nenhum resumo —</div>}
          {postClass.sort((a,b)=>b.date.localeCompare(a.date)).map(p=> (
            <div key={p.id} className="border rounded-xl p-3">
              <div className="flex items-center justify-between"><div className="text-sm text-gray-500">{p.date}</div><Chip>Unit {p.unit}</Chip></div>
              <div className="mt-1 whitespace-pre-wrap">{p.summary}</div>
              {p.reminders && <div className="mt-2 text-sm text-gray-700"><b>Lembretes:</b> {p.reminders}</div>}
              {p.attachments?.length>0 && (<div className="mt-2 text-sm"><div className="font-semibold">Anexos:</div><ul className="list-disc ml-5">{p.attachments.map(f => (<li key={f.id}><a className="underline" href={f.url} target="_blank" rel="noreferrer">{f.name}</a></li>))}</ul></div>)}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/**************************** Lembretes Avulsos ****************************/ 
function LembretesAvulsos({miscNotes, setMiscNotes}) {
  const [txt, setTxt] = useState("");
  return (
    <div className="space-y-4">
      <Card title="Novo lembrete avulso">
        <div className="grid md:grid-cols-4 gap-3 items-end">
          <div className="md:col-span-3"><label className="text-xs text-gray-500">Mensagem</label><input className="w-full border rounded-lg p-2" value={txt} onChange={e=>setTxt(e.target.value)} placeholder="Ex.: Tragam o livro físico amanhã."/></div>
          <button className="rounded-xl bg-indigo-600 text-white px-4 py-2" onClick={()=>{ if(!txt.trim()) return; setMiscNotes([{ id: uid(), date: todayStr(), text: txt }, ...miscNotes]); setTxt(""); }}>Publicar</button>
        </div>
      </Card>
      <Card title="Lembretes">
        <div className="space-y-2">
          {miscNotes.length===0 && <div className="text-gray-500">— nenhum lembrete —</div>}
          {miscNotes.map(n=> (
            <div key={n.id} className="border rounded-xl p-3 flex items-center justify-between">
              <div><div className="text-sm text-gray-500">{n.date}</div><div>{n.text}</div></div>
              <button className="text-xs text-red-600" onClick={()=>setMiscNotes(miscNotes.filter(x=>x.id!==n.id))}>remover</button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/**************************** Midterm Tests ****************************/ 
function Midterm({midterms, setMidterms, users, viewer}){
  const students = users.filter(u=>u.role==='student');
  const teacher = viewer.role==='teacher';

  const filePick = async (files) => Promise.all(Array.from(files||[]).map(async f => ({ id: uid(), name: f.name, url: URL.createObjectURL(f) })));

  const update = (sid, part, data) => setMidterms({ ...midterms, [sid]: { ...midterms[sid], [part]: { ...midterms[sid]?.[part], ...data } } });

  return (
    <div className="space-y-4">
      {students.map(s => (
        <Card key={s.id} title={`Midterm — ${s.name}`}>
          {['written','oral'].map(part => (
            <div key={part} className="border rounded-xl p-3 mb-3">
              <div className="flex items-center justify-between mb-2">
                <div className="font-medium">{part==='written'?'Prova Escrita':'Prova Oral'}</div>
                <Chip tone={midterms[s.id]?.[part]?.grade!=null? 'good':'warn'}>{midterms[s.id]?.[part]?.grade!=null? `Nota: ${midterms[s.id][part].grade}`: 'Sem nota'}</Chip>
              </div>
              <div className="grid md:grid-cols-3 gap-2 items-end text-sm">
                <div>
                  <label className="text-xs text-gray-500">Nota (0-10)</label>
                  <input type="number" step="0.1" min="0" max="10" value={midterms[s.id]?.[part]?.grade ?? ''} className="w-full border rounded-lg p-2" onChange={e=>update(s.id, part, { grade: e.target.value===''?null:parseFloat(e.target.value) })} disabled={!teacher} />
                </div>
                <div className="md:col-span-2">
                  <label className="text-xs text-gray-500">Feedback</label>
                  <textarea className="w-full border rounded-lg p-2" value={midterms[s.id]?.[part]?.feedback || ''} onChange={e=>update(s.id, part, { feedback: e.target.value })} disabled={!teacher} />
                </div>
              </div>
              <div className="mt-2 text-sm">
                <div className="font-semibold">Arquivos enviados pelo aluno:</div>
                <FileRow files={midterms[s.id]?.[part]?.files || []} />
                <div className="font-semibold mt-2">Arquivos devolvidos/corrigidos:</div>
                <FileRow files={midterms[s.id]?.[part]?.returned || []} />
              </div>
              <div className="mt-2 flex gap-2">
                {(!teacher || true) && (
                  <label className="cursor-pointer inline-block"><span className="rounded-lg bg-indigo-600 text-white text-sm px-3 py-2">Enviar arquivo</span><input type="file" className="hidden" multiple onChange={async (e)=>{ const files = await filePick(e.target.files); update(s.id, part, { files: [...(midterms[s.id]?.[part]?.files||[]), ...files] }); }} /></label>
                )}
                {teacher && (
                  <label className="cursor-pointer inline-block"><span className="rounded-lg bg-green-600 text-white text-sm px-3 py-2">Devolver corrigido</span><input type="file" className="hidden" multiple onChange={async (e)=>{ const files = await filePick(e.target.files); update(s.id, part, { returned: [...(midterms[s.id]?.[part]?.returned||[]), ...files] }); }} /></label>
                )}
              </div>
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}

/**************************** Administração ****************************/ 
function AdminAlunos({users, setUsers}){
  const students = users.filter(u=>u.role==='student');
  const [form, setForm] = useState({ name:"", email:"", password:"123" });
  const existsEmail = (email) => users.some(u=>u.email===email);
  return (
    <div className="space-y-4">
      <Card title="Adicionar aluno">
        <div className="grid md:grid-cols-3 gap-3 items-end">
          <div><label className="text-xs text-gray-500">Nome</label><input className="w-full border rounded-lg p-2" value={form.name} onChange={e=>setForm({...form, name:e.target.value})}/></div>
          <div><label className="text-xs text-gray-500">Email</label><input className="w-full border rounded-lg p-2" value={form.email} onChange={e=>setForm({...form, email:e.target.value})}/></div>
          <div><label className="text-xs text-gray-500">Senha</label><input className="w-full border rounded-lg p-2" value={form.password} onChange={e=>setForm({...form, password:e.target.value})}/></div>
          <button className="rounded-xl bg-indigo-600 text-white px-4 py-2" onClick={()=>{
            if(!form.name.trim()||!form.email.trim()) return alert('Preencha nome e email');
            if(existsEmail(form.email)) return alert('Email já cadastrado');
            const nu = { id: uid(), role:'student', ...form };
            setUsers([...users, nu]);
            setForm({ name:"", email:"", password:"123" });
          }}>Adicionar</button>
        </div>
      </Card>
      <Card title="Alunos cadastrados">
        <div className="space-y-2">
          {students.map(s=> (
            <div key={s.id} className="border rounded-xl p-3 flex items-center justify-between">
              <div>
                <div className="font-medium">{s.name}</div>
                <div className="text-xs text-gray-500">{s.email}</div>
              </div>
              <div className="flex gap-2">
                <button className="text-xs bg-gray-900 text-white rounded-lg px-2 py-1" onClick={()=>{
                  const p = prompt('Nova senha para '+s.name, '123');
                  if(p==null) return; setUsers(users.map(u=>u.id===s.id?{...u,password:p}:u));
                }}>Redefinir senha</button>
                <button className="text-xs text-red-600" onClick={()=>{
                  if(!confirm('Remover '+s.name+'?')) return; setUsers(users.filter(u=>u.id!==s.id));
                }}>Remover</button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Configuracoes({units, setUnits}){
  return (
    <div className="space-y-4">
      <Card title="Prazos por unidade (dias de HW/WL)">
        <div className="grid md:grid-cols-2 gap-3">
          {units.map(u=> (
            <div key={u.id} className="border rounded-xl p-3 flex items-center justify-between">
              <div><div className="font-semibold">Unit {u.number}</div><div className="text-xs text-gray-500">{u.name}</div></div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Dias:</span>
                <input type="number" min="1" className="border rounded-lg p-1 w-20" value={u.homeworkDeadlineDays} onChange={e=>{
                  const v = Math.max(1, parseInt(e.target.value||'7'));
                  setUnits(units.map(x=>x.id===u.id?{...x, homeworkDeadlineDays:v}:x));
                }}/>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/**************************** Backup/Restore ****************************/ 
function BackupRestore({store}){
  const data = { users: store.users, units: store.units, planning: store.planning, attendance: store.attendance, autoAlerts: store.autoAlerts, submissions: store.submissions, midterms: store.midterms, preClass: store.preClass, postClass: store.postClass, miscNotes: store.miscNotes };
  const download = () => {
    const blob = new Blob([JSON.stringify(data,null,2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `portal-cna-backup-${todayStr()}.json`; a.click(); URL.revokeObjectURL(url);
  };
  const upload = (e) => {
    const file = e.target.files?.[0]; if(!file) return;
    const reader = new FileReader();
    reader.onload = () => { try { const json = JSON.parse(reader.result); for (const [k,v] of Object.entries(json)) save(k, v); alert('Backup restaurado! Recarregue a página.'); } catch { alert('Arquivo inválido'); }};
    reader.readAsText(file);
  };
  return (
    <Card title="Backup & Restore">
      <div className="flex flex-wrap gap-2">
        <button className="rounded-xl bg-gray-900 text-white px-4 py-2" onClick={download}>Baixar backup (.json)</button>
        <label className="cursor-pointer inline-block"><span className="rounded-xl bg-indigo-600 text-white px-4 py-2">Restaurar backup</span><input type="file" className="hidden" accept="application/json" onChange={upload} /></label>
      </div>
    </Card>
  );
}

/**************************** Header + Dashboard ****************************/ 
const NavBtn = ({id, tab, setTab, children}) => (
  <button onClick={()=>setTab(id)} className={`px-3 py-1.5 rounded-xl text-sm ${tab===id? 'bg-indigo-600 text-white' : 'hover:bg-gray-100'}`}>{children}</button>
);
const UserBadge = ({user, onLogout}) => (
  <div className="flex items-center gap-3">
    <div className="text-right hidden sm:block">
      <div className="text-sm font-semibold">{user.name}</div>
      <div className="text-xs text-gray-500">{user.email}</div>
    </div>
    <button className="text-xs rounded-xl bg-red-50 text-red-700 px-2 py-1 border" onClick={onLogout}>Sair</button>
  </div>
);

function Dashboard({user, setUser}) {
  const store = useStore();
  const { users, setUsers, units, setUnits, planning, setPlanning, attendance, setAttendance, autoAlerts, submissions, setSubmissions, midterms, setMidterms, preClass, setPreClass, postClass, setPostClass, miscNotes, setMiscNotes } = store;
  const [tab, setTab] = useState("agenda");

  // Painel de avisos do dia (prazos próximos)
  const today = todayStr();
  const alertsHoje = useMemo(()=>{
    const list = [];
    for (const u of units) {
      const d = deadlinesFor(u);
      if (between(today, d.hwStart, d.hwEnd)) list.push({ unit:u.number, type:'Prazo HW/WL em andamento', until:d.hwEnd });
      if (fmtDate(addDays(parse(d.hwEnd), -1))===today) list.push({ unit:u.number, type:'Prazo termina amanhã', until:d.hwEnd });
      if (d.hwEnd===today) list.push({ unit:u.number, type:'Prazo termina hoje', until:d.hwEnd });
    }
    return list;
  }, [units]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-2xl bg-indigo-600"/>
            <div>
              <div className="font-bold">Portal CNA</div>
              <div className="text-xs text-gray-500">{user.role === 'teacher' ? 'Visão do Professor' : 'Visão do Aluno'}</div>
            </div>
          </div>
          <div className="hidden md:flex items-center gap-2 text-sm">
            <NavBtn id="agenda" tab={tab} setTab={setTab}>Agenda</NavBtn>
            <NavBtn id="planejamento" tab={tab} setTab={setTab}>Planejamento & Frequência</NavBtn>
            <NavBtn id="envios" tab={tab} setTab={setTab}>Envios/Devoluções</NavBtn>
            <NavBtn id="comunicados" tab={tab} setTab={setTab}>Comunicados & Resumos</NavBtn>
            <NavBtn id="midterm" tab={tab} setTab={setTab}>Midterm Tests</NavBtn>
            {user.role==='teacher' && <NavBtn id="admin" tab={tab} setTab={setTab}>Alunos</NavBtn>}
            {user.role==='teacher' && <NavBtn id="config" tab={tab} setTab={setTab}>Config</NavBtn>}
            {user.role==='teacher' && <NavBtn id="backup" tab={tab} setTab={setTab}>Backup</NavBtn>}
            <NavBtn id="lembretes" tab={tab} setTab={setTab}>Lembretes</NavBtn>
          </div>
          <UserBadge user={user} onLogout={()=>setUser(null)} />
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {alertsHoje.length>0 && (
          <Card title="Avisos rápidos">
            <div className="flex flex-wrap gap-2">
              {alertsHoje.map((a,i)=>(<Chip key={i} tone={a.type.includes('termina hoje')?'bad':a.type.includes('amanhã')?'warn':'info'}>Unit {a.unit}: {a.type} (até {a.until})</Chip>))}
            </div>
          </Card>
        )}

        {tab==="agenda" && (<>
          <SectionTitle>Agenda de Aulas, Avisos de Homework & Web Lesson</SectionTitle>
          <Agenda units={units} autoAlerts={autoAlerts} user={user} submissions={submissions} />
        </>)}

        {tab==="planejamento" && (<>
          <SectionTitle>Planejamento por Aula + Frequência</SectionTitle>
          <Planejamento units={units} planning={planning} onEdit={user.role==='teacher' ? (id, up)=> setPlanning({ ...planning, [id]: up }) : undefined} attendance={attendance} setAttendance={setAttendance} users={users} viewer={user} />
        </>)}

        {tab==="envios" && (<>
          <SectionTitle>Homeworks e Web Lessons — Envios & Correções</SectionTitle>
          <EnviosDevolucoes user={user} units={units} submissions={submissions} setSubmissions={setSubmissions} users={users} />
        </>)}

        {tab==="comunicados" && (<>
          <SectionTitle>Comunicados Pré-Aula & Resumos Pós-Aula</SectionTitle>
          {user.role==='teacher' ? (
            <div className="grid md:grid-cols-2 gap-4">
              <PreClassPost preClass={preClass} setPreClass={setPreClass} units={units} />
              <PostClassSummary postClass={postClass} setPostClass={setPostClass} units={units} />
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              <Card title="Lembretes Pré-Aula">
                <div className="space-y-2">{preClass.length===0 && <div className="text-gray-500">— nada por aqui —</div>}{preClass.sort((a,b)=>b.date.localeCompare(a.date)).map(p=> (<div key={p.id} className="border rounded-xl p-3"><div className="flex items-center justify-between"><div className="text-sm text-gray-500">{p.date}</div><Chip>Unit {p.unit}</Chip></div><div className="mt-1">{p.message}</div></div>))}</div>
              </Card>
              <Card title="Resumos Pós-Aula">
                <div className="space-y-2">{postClass.length===0 && <div className="text-gray-500">— nada por aqui —</div>}{postClass.sort((a,b)=>b.date.localeCompare(a.date)).map(p=> (<div key={p.id} className="border rounded-xl p-3"><div className="flex items-center justify-between"><div className="text-sm text-gray-500">{p.date}</div><Chip>Unit {p.unit}</Chip></div><div className="mt-1 whitespace-pre-wrap">{p.summary}</div>{p.reminders && <div className="mt-2 text-sm text-gray-700"><b>Lembretes:</b> {p.reminders}</div>}{p.attachments?.length>0 && (<div className="mt-2 text-sm"><div className="font-semibold">Anexos:</div><ul className="list-disc ml-5">{p.attachments.map(f => (<li key={f.id}><a className="underline" href={f.url} target="_blank" rel="noreferrer">{f.name}</a></li>))}</ul></div>)}</div>))}</div>
              </Card>
            </div>
          )}
        </>)}

        {tab==="midterm" && (<>
          <SectionTitle>Midterm Tests — Escrita & Oral</SectionTitle>
          <Midterm midterms={midterms} setMidterms={setMidterms} users={users} viewer={user} />
        </>)}

        {tab==="admin" && user.role==='teacher' && (<>
          <SectionTitle>Administração de Alunos</SectionTitle>
          <AdminAlunos users={users} setUsers={setUsers} />
        </>)}

        {tab==="config" && user.role==='teacher' && (<>
          <SectionTitle>Configurações</SectionTitle>
          <Configuracoes units={units} setUnits={setUnits} />
        </>)}

        {tab==="backup" && user.role==='teacher' && (<>
          <SectionTitle>Backup & Restore</SectionTitle>
          <BackupRestore store={store} />
        </>)}

        {tab==="lembretes" && (<>
          <SectionTitle>Lembretes Avulsos</SectionTitle>
          {user.role==='teacher' ? (<LembretesAvulsos miscNotes={miscNotes} setMiscNotes={setMiscNotes} />) : (
            <Card title="Lembretes"><div className="space-y-2">{miscNotes.length===0 && <div className="text-gray-500">— nenhum lembrete —</div>}{miscNotes.map(n=> (<div key={n.id} className="border rounded-xl p-3"><div className="text-sm text-gray-500">{n.date}</div><div>{n.text}</div></div>))}</div></Card>
          )}
        </>) }
      </main>

      <footer className="py-6 text-center text-xs text-gray-500">Portal de Aulas CNA • Dados salvos neste navegador (localStorage). Use "Backup" para exportar e compartilhar entre dispositivos.</footer>
    </div>
  );
}

export default function App() { const [user, setUser] = useState(null); return user ? <Dashboard user={user} setUser={setUser} /> : <Login onLogin={setUser} />; }
