import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import Answer, { SourceList } from './Answer.jsx';

const STARTERS = ['How does authentication work?', 'What is the project structure?', 'Where is the database configured?', 'How do I run this project?'];

export default function ChatPanel({ repoId, conversationId, onConversation, onOpen }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ownId = useRef(null);
  const end = useRef(null);

  useEffect(() => {
    if (!conversationId) { ownId.current = null; setMessages([]); return; }
    if (conversationId === ownId.current) return; // we just created it, state is already current
    api(`/repos/${repoId}/conversations/${conversationId}`).then((c) => setMessages(c.messages)).catch((e) => setError(e.message));
  }, [conversationId, repoId]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  async function send(question) {
    const q = question.trim();
    if (!q || busy) return;
    setError(''); setText(''); setBusy(true);
    setMessages((m) => [...m, { role: 'user', content: q }]);
    try {
      const res = await api(`/repos/${repoId}/chat`, { method: 'POST', body: { question: q, conversationId } });
      ownId.current = res.conversationId;
      if (!conversationId) onConversation(res.conversationId);
      setMessages((m) => [...m, { role: 'assistant', content: res.answer, sources: res.sources }]);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <div className="chat panel">
      <div className="chat-scroll">
        {messages.length === 0 && (
          <div className="starters">
            <p className="muted">Ask anything about this repository. Answers cite the exact files and lines.</p>
            {STARTERS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'user' ? <p>{m.content}</p> : <><Answer text={m.content} onOpen={onOpen} /><SourceList sources={m.sources} onOpen={onOpen} /></>}
          </div>
        ))}
        {busy && <div className="msg assistant muted">Searching the code and writing an answer…</div>}
        <div ref={end} />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="composer">
        <textarea rows={2} value={text} placeholder="Ask about this codebase…" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }} />
        <button className="primary" disabled={busy || !text.trim()} onClick={() => send(text)}>Ask</button>
      </div>
    </div>
  );
}
