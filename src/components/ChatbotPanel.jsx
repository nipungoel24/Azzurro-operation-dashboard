'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';

const FORMAT_TIME = (ts) => {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const FORMAT_DATE = (ts) => {
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) return FORMAT_TIME(ts);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

export default function ChatbotPanel({ darkMode, onClose }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState('');
  const [toolStatus, setToolStatus] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [attachment, setAttachment] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [messagePersistenceAvailable, setMessagePersistenceAvailable] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const scrollRef = useRef(null);
  const abortRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, streamingMessage]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch('/api/chatbot/conversations');
      if (!res.ok) return;
      const data = await res.json();
      setConversations(data.conversations || []);
      setMessagePersistenceAvailable(!!data.messagePersistenceAvailable);
    } catch { /* */ }
  }, []);

  const initialLoadRef = useRef(false);
  useEffect(() => {
    if (!initialLoadRef.current) {
      initialLoadRef.current = true;
      const fetchConversations = async () => {
        try {
          const res = await fetch('/api/chatbot/conversations');
          if (!res.ok) return;
          const data = await res.json();
          setConversations(data.conversations || []);
          setMessagePersistenceAvailable(!!data.messagePersistenceAvailable);
        } catch { /* */ }
      };
      fetchConversations();
    }
  }, []);

  const switchConversation = async (conv) => {
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    setMessages([]);
    setPendingConfirmation(null);
    setStreamingMessage('');
    setToolStatus(null);
    setAttachment(null);
    setActiveConversationId(conv.id);
    setShowHistory(false);
    setLoading(false);

    if (messagePersistenceAvailable) {
      setLoadingHistory(true);
      try {
        const res = await fetch(`/api/chatbot/conversations?id=${conv.id}`);
        if (res.ok) {
          const data = await res.json();
          const msgs = data.conversation?.chatMessages || [];
          if (msgs.length > 0) {
            setMessages(msgs.map(m => ({
              id: m.id,
              role: m.role === 'user' ? 'user' : 'bot',
              text: m.content,
              timestamp: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
              rawJson: m.rawJson,
            })));
          }
        }
      } catch { /* */ }
      setLoadingHistory(false);
    }
  };

  const deleteConversation = async (convId, e) => {
    e.stopPropagation();
    try {
      await fetch(`/api/chatbot/conversations?id=${convId}`, { method: 'DELETE' });
      setConversations(prev => prev.filter(c => c.id !== convId));
      if (activeConversationId === convId) newChat();
    } catch { /* */ }
  };

  const renameConversation = async (convId, newTitle) => {
    if (!newTitle.trim()) return;
    try {
      const res = await fetch('/api/chatbot/conversations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: convId, title: newTitle.trim() }),
      });
      if (res.ok) {
        setConversations(prev => prev.map(c => c.id === convId ? { ...c, title: newTitle.trim() } : c));
      }
    } catch { /* */ }
  };

  const archiveConversation = async (convId, e) => {
    e.stopPropagation();
    try {
      const res = await fetch('/api/chatbot/conversations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: convId, archived: true }),
      });
      if (res.ok) {
        setConversations(prev => prev.filter(c => c.id !== convId));
        if (activeConversationId === convId) newChat();
      }
    } catch { /* */ }
  };

  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  const addMessage = useCallback((role, text, extra = {}) => {
    setMessages(prev => [...prev, { role, text, id: Date.now(), timestamp: Date.now(), ...extra }]);
  }, []);

  const newChat = () => {
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    setMessages([]);
    setPendingConfirmation(null);
    setStreamingMessage('');
    setToolStatus(null);
    setAttachment(null);
    setActiveConversationId(null);
    setLoading(false);
    setShowHistory(false);
    loadConversations();
  };

  const handleSend = async (overrideText) => {
    const text = (overrideText || input).trim();
    if (!text || loading) return;
    const userMsg = { role: 'user', text, id: Date.now(), timestamp: Date.now() };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput('');
    setLoading(true);
    setStreamingMessage('');
    setToolStatus(null);

    const abortController = new AbortController();
    abortRef.current = abortController;

    try {
      const history = updatedMessages.slice(-21, -1).map(m => ({ role: m.role, text: m.text }));
      const body = {
        message: text,
        history,
        stream: true,
        ...(activeConversationId ? { conversationId: activeConversationId } : {}),
        ...(attachment ? { attachmentId: attachment.id } : {}),
      };

      const res = await fetch('/api/chatbot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: abortController.signal,
      });

      if (res.headers.get('content-type')?.includes('text/event-stream')) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullContent = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.type === 'chunk') {
                  fullContent += data.content;
                  setStreamingMessage(fullContent);
                } else if (data.type === 'tool_call') {
                  setToolStatus({ name: data.tool, status: 'running' });
                } else if (data.type === 'tool_result') {
                  setToolStatus({ name: data.tool, status: 'done', result: data.result });
                } else if (data.type === 'done') {
                  if (data.requiresConfirmation) {
                    setPendingConfirmation(data.confirmation);
                    addMessage('bot', data.message || fullContent, { confirmable: true, confirmation: data.confirmation });
                  } else {
                    addMessage('bot', data.message || fullContent, {
                      result: data.result,
                      toolCall: data.toolCall,
                    });
                  }
                  if (data.conversationId) {
                    if (!activeConversationId) loadConversations();
                    setActiveConversationId(data.conversationId);
                  }
                } else if (data.type === 'error') {
                  addMessage('bot', typeof data.error === 'string' ? data.error : (data.message || 'An error occurred.'));
                }
              } catch { /* */ }
            }
          }
        }
      } else {
        const data = await res.json();
        if (data.requiresConfirmation) {
          setPendingConfirmation(data.confirmation || { action: data.action, params: data.params });
          addMessage('bot', data.message || 'This action requires confirmation.', { confirmable: true });
        } else if (data.error) {
          addMessage('bot', typeof data.error === 'string' ? data.error : (data.message || 'An error occurred.'));
        } else if (data.blocked) {
          addMessage('bot', data.message || 'This action is currently unavailable.');
        } else {
          addMessage('bot', data.message, { result: data.result, action: data.action });
        }
        if (data.conversationId) {
          if (!activeConversationId) loadConversations();
          setActiveConversationId(data.conversationId);
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        if (streamingMessage) addMessage('bot', streamingMessage, { truncated: true });
      } else {
        addMessage('bot', 'Unable to reach assistant. Try again.');
      }
    } finally {
      setLoading(false);
      setStreamingMessage('');
      setToolStatus(null);
      abortRef.current = null;
      if (activeConversationId) loadConversations();
    }
  };

  const handleStop = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  };

  const handleConfirm = async () => {
    if (!pendingConfirmation) return;
    setLoading(true);
    try {
      const res = await fetch('/api/chatbot/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pendingConfirmation.token, action: 'execute' }),
      });
      const data = await res.json();
      if (data.success) {
        addMessage('bot', data.message || 'Done.', { result: data.result });
      } else {
        addMessage('bot', data.error || 'Confirmation failed.');
      }
    } catch {
      addMessage('bot', 'Failed to confirm.');
    }
    setPendingConfirmation(null);
    setLoading(false);
  };

  const handleReject = async () => {
    if (!pendingConfirmation) return;
    try {
      await fetch('/api/chatbot/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pendingConfirmation.token, action: 'reject' }),
      });
    } catch { /* */ }
    setPendingConfirmation(null);
    addMessage('bot', 'Cancelled.');
  };

  const handleCopyMessage = async (text) => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    }
  };

  const handleRetry = () => {
    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
    if (lastUserMsg) {
      setMessages(prev => prev.slice(0, -1));
      handleSend(lastUserMsg.text);
    }
  };

  const handleEditResend = (msgId, currentText) => {
    const idx = messages.findIndex(m => m.id === msgId);
    if (idx === -1) return;
    const newMessages = messages.slice(0, idx);
    setMessages(newMessages);
    setInput(currentText);
    inputRef.current?.focus();
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('conversationId', activeConversationId || '');
      const res = await fetch('/api/chatbot/attachments', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.success) {
        setAttachment(data.attachment);
        addMessage('bot', `File "${data.attachment.originalName}" uploaded. Type: ${data.attachment.type}. Ready for analysis.`);
      } else {
        addMessage('bot', data.error || 'Upload failed.');
      }
    } catch {
      addMessage('bot', 'Upload failed.');
    }
    setLoading(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file') {
        e.preventDefault();
        handleFileUpload(item.getAsFile());
        break;
      }
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const chipCls = darkMode
    ? 'w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-slate-200 border border-white/[0.06] transition-all duration-150 cursor-pointer'
    : 'w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-800 border border-slate-100 transition-all duration-150 cursor-pointer';

  const containerCls = isFullscreen
    ? 'fixed inset-4 z-40 rounded-2xl border flex flex-col overflow-hidden transition-all duration-300 backdrop-blur-xl bg-[#0f1117]/90 shadow-2xl shadow-black/40'
    : `fixed bottom-20 right-6 rounded-2xl border flex flex-col z-40 overflow-hidden transition-all duration-300 max-w-[calc(100vw-3rem)] w-full sm:w-[420px] h-[min(560px,calc(100vh-10rem))] backdrop-blur-xl bg-[#0f1117]/90 shadow-2xl shadow-black/40`;

  return (
    <div className={`${containerCls} ${darkMode ? 'border-white/[0.06]' : 'border-slate-200/40 bg-white/85 backdrop-blur-xl'}`}
      onDragOver={e => e.preventDefault()} onDrop={handleDrop}>

      {/* Header */}
      <div className={`flex items-center justify-between px-5 py-4 border-b shrink-0 ${darkMode ? 'border-white/[0.04] bg-white/[0.02]' : 'border-slate-200/40 bg-white/40'}`}>
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${darkMode ? 'bg-indigo-500/20' : 'bg-indigo-50'}`}>
            <span className="material-symbols-outlined select-none text-lg text-indigo-400">smart_toy</span>
          </div>
          <div>
            <p className={`text-[13px] font-semibold leading-tight ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Assistant</p>
            <div className="flex items-center gap-2">
              <p className={`text-[10px] ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>DeepSeek</p>
              {activeConversationId && <span className={`w-1 h-1 rounded-full ${darkMode ? 'bg-emerald-500' : 'bg-emerald-400'}`} />}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => { setShowHistory(!showHistory); if (!showHistory) loadConversations(); }} className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${darkMode ? 'hover:bg-white/10 text-slate-500' : 'hover:bg-slate-100 text-slate-400'}`} title="Chat history">
            <span className="material-symbols-outlined select-none text-base">history</span>
          </button>
          {messages.length > 0 && (
            <button onClick={newChat} className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${darkMode ? 'hover:bg-white/10 text-slate-500' : 'hover:bg-slate-100 text-slate-400'}`} title="New chat">
              <span className="material-symbols-outlined select-none text-base">add_comment</span>
            </button>
          )}
          <button onClick={() => setIsFullscreen(!isFullscreen)} className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${darkMode ? 'hover:bg-white/10 text-slate-500' : 'hover:bg-slate-100 text-slate-400'}`} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
            <span className="material-symbols-outlined select-none text-base">{isFullscreen ? 'collapse_content' : 'open_in_full'}</span>
          </button>
          <button onClick={onClose} className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${darkMode ? 'hover:bg-white/10 text-slate-500' : 'hover:bg-slate-100 text-slate-400'}`}>
            <span className="material-symbols-outlined select-none text-base">close</span>
          </button>
        </div>
      </div>

      {/* History Panel */}
      {showHistory && (
        <div className={`border-b shrink-0 ${darkMode ? 'border-white/[0.06] bg-white/[0.02]' : 'border-slate-200/40 bg-white/40'}`}>
          <div className="px-4 py-3">
            <div className="flex items-center justify-between mb-2.5">
              <p className={`text-[11px] font-bold uppercase tracking-wide ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Chat History</p>
              <button onClick={() => setShowHistory(false)} className={`w-5 h-5 rounded flex items-center justify-center ${darkMode ? 'hover:bg-white/10 text-slate-500' : 'hover:bg-slate-100 text-slate-400'}`}>
                <span className="material-symbols-outlined select-none text-sm">close</span>
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className={`text-[11px] ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>No saved conversations yet.</p>
            ) : (
              <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-1">
                {conversations.map(conv => (
                  <div key={conv.id} onClick={() => switchConversation(conv)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition-all group ${
                      activeConversationId === conv.id
                        ? (darkMode ? 'bg-indigo-500/10 border border-indigo-500/20' : 'bg-indigo-50 border border-indigo-200')
                        : (darkMode ? 'hover:bg-white/[0.04] border border-transparent' : 'hover:bg-slate-100 border border-transparent')
                    }`}>
                    <div className="flex-1 min-w-0">
                      {renamingId === conv.id ? (
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={e => setRenameValue(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') { renameConversation(conv.id, renameValue); setRenamingId(null); }
                            if (e.key === 'Escape') { setRenamingId(null); }
                          }}
                          onBlur={() => setRenamingId(null)}
                          onClick={e => e.stopPropagation()}
                          className={`w-full text-[11px] font-medium px-2 py-1 rounded-lg outline-none ${darkMode ? 'bg-white/[0.08] text-slate-200 border border-white/[0.10]' : 'bg-white text-slate-700 border border-slate-200'}`}
                        />
                      ) : (
                        <p className={`text-[11px] font-medium truncate ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                          {conv.title || `Chat ${conv.id.slice(-6)}`}
                        </p>
                      )}
                      <p className={`text-[9px] ${darkMode ? 'text-slate-600' : 'text-slate-400'}`}>
                        {FORMAT_DATE(conv.updatedAt || conv.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={(e) => { e.stopPropagation(); setRenamingId(conv.id); setRenameValue(conv.title || ''); }}
                        className={`w-5 h-5 rounded flex items-center justify-center ${darkMode ? 'hover:bg-white/10 text-slate-600 hover:text-slate-400' : 'hover:bg-slate-200 text-slate-400 hover:text-slate-600'}`} title="Rename">
                        <span className="material-symbols-outlined select-none text-sm">edit</span>
                      </button>
                      <button onClick={(e) => archiveConversation(conv.id, e)}
                        className={`w-5 h-5 rounded flex items-center justify-center ${darkMode ? 'hover:bg-white/10 text-slate-600 hover:text-amber-400' : 'hover:bg-slate-200 text-slate-400 hover:text-amber-500'}`} title="Archive">
                        <span className="material-symbols-outlined select-none text-sm">archive</span>
                      </button>
                      <button onClick={(e) => deleteConversation(conv.id, e)}
                        className={`w-5 h-5 rounded flex items-center justify-center ${darkMode ? 'hover:bg-white/10 text-slate-600 hover:text-red-400' : 'hover:bg-slate-200 text-slate-400 hover:text-red-500'}`} title="Delete">
                        <span className="material-symbols-outlined select-none text-sm">delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-1.5 mt-2">
              <button onClick={newChat} className={`flex-2 rounded-lg py-1.5 text-[10px] font-semibold transition-all cursor-pointer ${darkMode ? 'bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 border border-indigo-500/10' : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100 border border-indigo-100'}`}>
                New chat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4 custom-scrollbar" onPaste={handlePaste}>
        {messages.length === 0 && !streamingMessage ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 ${darkMode ? 'bg-indigo-500/10' : 'bg-indigo-50'}`}>
              <span className="material-symbols-outlined select-none text-2xl text-indigo-400">psychology</span>
            </div>
            <p className={`text-sm font-semibold mb-1 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>How can I help?</p>
            <p className={`text-[11px] mb-5 ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>Ask about rooms, tasks, scheduling, facilities, or operations</p>
            <div className="space-y-2 w-full">
              <button onClick={() => { setInput('Show me empty rooms at Potts Point'); handleSend('Show me empty rooms at Potts Point'); }} className={chipCls}>Show empty rooms at Potts Point</button>
              <button onClick={() => { setInput('What tasks are overdue?'); handleSend('What tasks are overdue?'); }} className={chipCls}>What tasks are overdue?</button>
              <button onClick={() => { setInput('Give me a summary of all operations today'); handleSend('Give me a summary of all operations today'); }} className={chipCls}>Summary of all operations</button>
              <button onClick={() => { setInput('How many bathrooms and rooms do we have?'); handleSend('How many bathrooms and rooms do we have?'); }} className={chipCls}>How many bathrooms &amp; rooms?</button>
              <button onClick={() => { setInput('Schedule bathroom deep clean tomorrow'); handleSend('Schedule bathroom deep clean tomorrow'); }} className={chipCls}>Schedule bathroom deep clean</button>
              <button onClick={() => { setInput('Create vent cleaning for Monday'); handleSend('Create vent cleaning for Monday'); }} className={chipCls}>Create vent cleaning for Monday</button>
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isLast = idx === messages.length - 1;
            return (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'bot' && (
                  <div className={`w-6 h-6 rounded-lg flex-shrink-0 flex items-center justify-center mr-2 mt-1.5 ${darkMode ? 'bg-indigo-500/15' : 'bg-indigo-100'}`}>
                    <span className="material-symbols-outlined select-none text-xs text-indigo-400">smart_toy</span>
                  </div>
                )}
                <div className="max-w-[85%]">
                  <div className={`rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed ${
                    msg.role === 'user'
                      ? (darkMode ? 'bg-indigo-600/80 text-white rounded-br-lg backdrop-blur-sm' : 'bg-indigo-50 text-indigo-900 rounded-br-lg')
                      : (darkMode ? 'bg-white/[0.06] text-slate-200 border border-white/[0.06] rounded-bl-lg backdrop-blur-sm' : 'bg-slate-100/60 text-slate-700 border border-slate-200/40 rounded-bl-lg')
                  } ${msg.truncated ? 'opacity-80' : ''}`}>
                    {msg.role === 'bot' ? <BotMessage msg={msg} darkMode={darkMode} /> : <p className="whitespace-pre-wrap">{msg.text}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 px-1">
                    <span className={`text-[9px] ${darkMode ? 'text-slate-600' : 'text-slate-400'}`}>{FORMAT_TIME(msg.timestamp)}</span>
                    {msg.role === 'bot' && msg.text && (
                      <button onClick={() => handleCopyMessage(msg.text)} className={`text-[9px] px-1.5 py-0.5 rounded-md transition-colors ${darkMode ? 'text-slate-600 hover:text-slate-400 hover:bg-white/[0.04]' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'}`} title="Copy response">
                        <span className="material-symbols-outlined select-none text-[10px]">content_copy</span>
                      </button>
                    )}
                    {msg.role === 'user' && (
                      <button onClick={() => handleEditResend(msg.id, msg.text)} className={`text-[9px] px-1.5 py-0.5 rounded-md transition-colors ${darkMode ? 'text-slate-600 hover:text-slate-400 hover:bg-white/[0.04]' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'}`} title="Edit and resend">
                        <span className="material-symbols-outlined select-none text-[10px]">edit</span>
                      </button>
                    )}
                    {isLast && msg.role === 'bot' && !loading && (
                      <button onClick={handleRetry} className={`text-[9px] px-1.5 py-0.5 rounded-md transition-colors ${darkMode ? 'text-slate-600 hover:text-slate-400 hover:bg-white/[0.04]' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'}`} title="Retry">
                        <span className="material-symbols-outlined select-none text-[10px]">refresh</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {streamingMessage && (
          <div className="flex justify-start">
            <div className={`w-6 h-6 rounded-lg flex-shrink-0 flex items-center justify-center mr-2 mt-1.5 ${darkMode ? 'bg-indigo-500/15' : 'bg-indigo-100'}`}>
              <span className="material-symbols-outlined select-none text-xs text-indigo-400">smart_toy</span>
            </div>
            <div className={`max-w-[85%] rounded-2xl rounded-bl-lg px-4 py-2.5 ${darkMode ? 'bg-white/[0.06] text-slate-200 border border-white/[0.06] backdrop-blur-sm' : 'bg-slate-100/60 text-slate-700 border border-slate-200/40'}`}>
              <MarkdownRenderer text={streamingMessage} darkMode={darkMode} />
            </div>
          </div>
        )}

        {toolStatus && (
          <div className="flex justify-start">
            <div className={`max-w-[85%] rounded-2xl rounded-bl-lg px-4 py-2.5 flex items-center gap-2 ${darkMode ? 'bg-amber-500/[0.06] border border-amber-500/20' : 'bg-amber-50 border border-amber-200'}`}>
              <span className={`animate-spin text-xs ${darkMode ? 'text-amber-400' : 'text-amber-600'}`}>
                <span className="material-symbols-outlined select-none text-xs">progress_activity</span>
              </span>
              <span className={`text-[11px] font-medium ${darkMode ? 'text-amber-400' : 'text-amber-600'}`}>
                {toolStatus.status === 'running' ? `Running: ${toolStatus.name}` : `Completed: ${toolStatus.name}`}
              </span>
            </div>
          </div>
        )}

        {loading && !streamingMessage && !toolStatus && (
          <div className="flex justify-start">
            <div className={`w-6 h-6 rounded-lg flex-shrink-0 flex items-center justify-center mr-2 mt-1.5 ${darkMode ? 'bg-indigo-500/15' : 'bg-indigo-100'}`}>
              <span className="material-symbols-outlined select-none text-xs text-indigo-400">smart_toy</span>
            </div>
            <div className={`rounded-2xl rounded-bl-lg px-4 py-2.5 ${darkMode ? 'bg-white/[0.06] border border-white/[0.06] backdrop-blur-sm' : 'bg-slate-100/60 border border-slate-200/40'}`}>
              <div className="flex gap-1">
                <span className={`w-1.5 h-1.5 rounded-full ${darkMode ? 'bg-slate-600' : 'bg-slate-300'}`} />
                <span className={`w-1.5 h-1.5 rounded-full ${darkMode ? 'bg-slate-600' : 'bg-slate-300'}`} />
                <span className={`w-1.5 h-1.5 rounded-full ${darkMode ? 'bg-slate-600' : 'bg-slate-300'}`} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Attachment chip */}
      {attachment && (
        <div className={`px-4 py-2 border-t shrink-0 flex items-center gap-2 ${darkMode ? 'border-white/[0.06]' : 'border-slate-100'}`}>
          <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${darkMode ? 'bg-indigo-500/10' : 'bg-indigo-50'}`}>
            <span className="material-symbols-outlined select-none text-sm text-indigo-400">attach_file</span>
          </span>
          <span className={`flex-1 truncate text-[11px] font-medium ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>{attachment.originalName || attachment.fileName}</span>
          <span className={`text-[9px] px-1.5 py-0.5 rounded-md ${darkMode ? 'bg-white/[0.04] text-slate-500' : 'bg-slate-100 text-slate-400'}`}>{attachment.type || attachment.mimeType?.split('/')[1]}</span>
          <button onClick={() => setAttachment(null)} className={`w-5 h-5 rounded flex items-center justify-center ${darkMode ? 'hover:bg-white/10 text-slate-500' : 'hover:bg-slate-100 text-slate-400'}`}>
            <span className="material-symbols-outlined select-none text-sm">close</span>
          </button>
        </div>
      )}

      {/* Confirmation card */}
      {pendingConfirmation && (
        <div className={`px-4 py-3 border-t shrink-0 ${darkMode ? 'border-white/[0.06] bg-amber-500/[0.04]' : 'border-slate-100 bg-amber-50'}`}>
          <div className={`rounded-xl border p-3 ${darkMode ? 'border-amber-500/20' : 'border-amber-200'}`}>
            <div className="flex items-center gap-2 mb-2">
              <span className={`material-symbols-outlined select-none text-sm ${darkMode ? 'text-amber-400' : 'text-amber-600'}`}>warning</span>
              <p className={`text-[11px] font-bold ${darkMode ? 'text-amber-400' : 'text-amber-700'}`}>Action Requires Confirmation</p>
            </div>
            <p className={`text-[11px] mb-3 ${darkMode ? 'text-amber-300/80' : 'text-amber-600'}`}>
              {pendingConfirmation.summary || `Execute ${pendingConfirmation.action}?`}
            </p>
            <div className="flex gap-2">
              <button onClick={handleReject} className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-semibold border transition-all ${darkMode ? 'border-white/[0.08] text-slate-400 hover:bg-white/[0.05]' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}>Cancel</button>
              <button onClick={handleConfirm} className="flex-1 rounded-lg px-3 py-2 text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-500 transition-all active:scale-[0.97]">Confirm</button>
            </div>
          </div>
        </div>
      )}

      {/* Input */}
      <div className={`p-4 border-t shrink-0 ${darkMode ? 'border-white/[0.04] bg-white/[0.01]' : 'border-slate-200/40 bg-white/40'}`}>
        <div className="flex gap-2 items-end">
          <button onClick={() => fileInputRef.current?.click()} className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 ${darkMode ? 'bg-white/[0.06] text-slate-500 hover:bg-white/[0.10] hover:text-slate-300 border border-white/[0.06]' : 'bg-slate-100/60 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 border border-slate-200/60'}`} title="Attach file">
            <span className="material-symbols-outlined select-none text-lg">attach_file</span>
          </button>
          <input ref={fileInputRef} type="file" className="hidden" accept=".csv,.xls,.xlsx,.docx,.txt,.pdf" onChange={e => { if (e.target.files[0]) handleFileUpload(e.target.files[0]); e.target.value = ''; }} />
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={loading ? 'Waiting for response...' : 'Message...'}
            className={`flex-1 rounded-xl px-4 py-2.5 text-[13px] outline-none transition-all duration-150 ${
              darkMode
                ? 'bg-white/[0.06] text-slate-200 placeholder:text-slate-600 border border-white/[0.08] focus:border-indigo-500/40'
                : 'bg-slate-100/60 text-slate-800 placeholder:text-slate-400 border border-slate-200/60 focus:border-indigo-300'
            }`}
            disabled={loading}
          />
          {loading ? (
            <button onClick={handleStop} className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 active:scale-[0.95] bg-rose-500 text-white hover:bg-rose-400" title="Stop">
              <span className="material-symbols-outlined select-none text-lg">stop</span>
            </button>
          ) : (
            <button onClick={() => handleSend()} disabled={!input.trim()} className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 active:scale-[0.95] ${
              !input.trim()
                ? (darkMode ? 'bg-white/[0.04] text-slate-700 cursor-not-allowed border border-white/[0.04]' : 'bg-slate-100 text-slate-300 cursor-not-allowed border border-slate-100')
                : 'bg-indigo-600 text-white hover:bg-indigo-500 shadow-sm shadow-indigo-500/20'
            }`} title="Send">
              <span className="material-symbols-outlined select-none text-lg">send</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function BotMessage({ msg, darkMode }) {
  const r = msg.result;
  const d = msg.data || r;
  const line = darkMode ? 'border-white/[0.06]' : 'border-slate-100';
  const row = darkMode ? 'bg-white/[0.03]' : 'bg-white/80';

  return (
    <div>
      {msg.text && <MarkdownRenderer text={msg.text} darkMode={darkMode} />}

      {d?.tasks && d.tasks.length > 0 && (
        <div className={`mt-2.5 space-y-0.5 ${msg.text ? `border-t pt-2.5 ${line}` : ''}`}>
          {d.tasks.slice(0, 10).map((t, i) => (
            <div key={i} className={`flex items-center gap-2.5 text-[11px] px-2.5 py-1.5 rounded-lg ${row}`}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${t.status === 'completed' ? 'bg-emerald-400' : t.status === 'overdue' ? 'bg-red-400' : t.status === 'incomplete' ? 'bg-rose-400' : t.status === 'in_progress' ? 'bg-amber-400' : 'bg-slate-400'}`} />
              <span className="flex-1 truncate font-medium">{t.title}</span>
              {t.assigneeName && <span className="text-[10px] opacity-40 shrink-0">{t.assigneeName}</span>}
            </div>
          ))}
          {d.tasks.length > 10 && <p className="text-[10px] opacity-40 px-2.5 pt-1">+{d.tasks.length - 10} more</p>}
        </div>
      )}

      {d?.bathrooms && d.bathrooms.length > 0 && (
        <div className={`mt-2.5 space-y-0.5 ${msg.text ? `border-t pt-2.5 ${line}` : ''}`}>
          {d.bathrooms.slice(0, 8).map((b, i) => (
            <div key={i} className={`flex items-center gap-2.5 text-[11px] px-2.5 py-1.5 rounded-lg ${row}`}>
              <span className="material-symbols-outlined select-none text-xs opacity-40 shrink-0">shower</span>
              <span className="flex-1">{b.name}</span>
              <span className="text-[10px] opacity-40 shrink-0">{b.propertyCode || ''}</span>
            </div>
          ))}
        </div>
      )}

      {d?.rooms && d.rooms.length > 0 && (
        <div className={`mt-2.5 space-y-0.5 ${msg.text ? `border-t pt-2.5 ${line}` : ''}`}>
          {d.rooms.slice(0, 8).map((rm, i) => (
            <div key={i} className={`flex items-center gap-2.5 text-[11px] px-2.5 py-1.5 rounded-lg ${row}`}>
              <span className="material-symbols-outlined select-none text-xs opacity-40 shrink-0">door_front</span>
              <span className="flex-1">Room {rm.roomNumber}</span>
              <span className="text-[10px] opacity-40 shrink-0">{rm.roomType || ''}</span>
            </div>
          ))}
        </div>
      )}

      {d?.task && !d?.tasks && (
        <div className={`mt-2.5 border-t pt-2.5 flex items-center gap-2.5 text-[11px] ${line}`}>
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${d.task.status === 'completed' ? 'bg-emerald-400' : 'bg-blue-400'}`} />
          <span className="font-medium">{d.task.title}</span>
        </div>
      )}

      {d?.handoffs && d.handoffs.length > 0 && (
        <div className={`mt-2.5 space-y-0.5 ${msg.text ? `border-t pt-2.5 ${line}` : ''}`}>
          {d.handoffs.slice(0, 5).map((h, i) => (
            <div key={i} className={`flex items-center gap-2.5 text-[11px] px-2.5 py-1.5 rounded-lg ${row}`}>
              <span className="material-symbols-outlined select-none text-xs opacity-40 shrink-0">swap_horiz</span>
              <span className="flex-1">{h.shiftFrom || '?'} → {h.shiftTo || '?'}</span>
              <span className="text-[10px] opacity-40 shrink-0">{h.propertyName || ''}</span>
            </div>
          ))}
        </div>
      )}

      {d?.facilities && d.facilities.length > 0 && (
        <div className={`mt-2.5 space-y-0.5 ${msg.text ? `border-t pt-2.5 ${line}` : ''}`}>
          {d.facilities.slice(0, 8).map((f, i) => (
            <div key={i} className={`flex items-center gap-2.5 text-[11px] px-2.5 py-1.5 rounded-lg ${row}`}>
              <span className="material-symbols-outlined select-none text-xs opacity-40 shrink-0">construction</span>
              <span className="flex-1 truncate">{f.name}</span>
              <span className="text-[10px] opacity-40 shrink-0">{f.type || ''}</span>
            </div>
          ))}
        </div>
      )}

      {d?.toolCall && (
        <div className={`mt-2.5 border-t pt-2.5 flex items-center gap-2 text-[10px] ${line}`}>
          <span className={`px-1.5 py-0.5 rounded-md font-mono ${darkMode ? 'bg-indigo-500/10 text-indigo-400' : 'bg-indigo-50 text-indigo-600'}`}>{d.toolCall.tool}</span>
          <span className={darkMode ? 'text-slate-500' : 'text-slate-400'}>executed</span>
        </div>
      )}
    </div>
  );
}

function MarkdownRenderer({ text, darkMode }) {
  if (!text) return null;

  const lines = text.split('\n');
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) { i++; continue; }

    if (trimmed.startsWith('### ')) {
      elements.push(<h4 key={i} className="text-[13px] font-bold mt-2 mb-1 text-slate-800 dark:text-slate-200">{renderInline(trimmed.slice(4), darkMode)}</h4>);
      i++; continue;
    }
    if (trimmed.startsWith('## ')) {
      elements.push(<h3 key={i} className="text-sm font-bold mt-2.5 mb-1 text-slate-800 dark:text-slate-100">{renderInline(trimmed.slice(3), darkMode)}</h3>);
      i++; continue;
    }
    if (trimmed.startsWith('# ')) {
      elements.push(<h2 key={i} className="text-[15px] font-extrabold mt-3 mb-1.5 text-slate-900 dark:text-slate-100">{renderInline(trimmed.slice(2), darkMode)}</h2>);
      i++; continue;
    }

    if (/^\|.*\|$/.test(trimmed) && !trimmed.startsWith('|-') && !trimmed.startsWith('|:-')) {
      const tableRows = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { tableRows.push(lines[i].trim()); i++; }
      const dataRows = tableRows.filter(r => !/^\|[\s\-:]+\|$/.test(r));
      if (dataRows.length > 0) {
        const isHeader = !/^\|-/.test(tableRows[1] || '') && !/^\|:/.test(tableRows[1] || '') && dataRows.length >= 2;
        elements.push(
          <div key={i} className="mt-2 mb-2 overflow-x-auto"><table className="w-full text-[11px] border-collapse"><tbody>
            {dataRows.map((tr, ri) => {
              const cells = tr.split('|').filter(c => c !== '').map(c => c.trim());
              return <tr key={ri} className={ri === 0 && isHeader ? (darkMode ? 'bg-white/[0.03]' : 'bg-slate-50') : ''}>
                {cells.map((td, ci) => ri === 0 && isHeader
                  ? <td key={ci} className={`px-2 py-1.5 font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>{renderInline(td, darkMode)}</td>
                  : <td key={ci} className={`px-2 py-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>{renderInline(td, darkMode)}</td>
                )}</tr>;
            })}
          </tbody></table></div>
        );
      }
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) { codeLines.push(lines[i]); i++; }
      i++;
      elements.push(
        <pre key={i} className={`mt-1.5 mb-1.5 p-2.5 rounded-xl text-[10px] leading-relaxed overflow-x-auto ${darkMode ? 'bg-slate-800/80 text-slate-200 border border-white/[0.06]' : 'bg-slate-100 text-slate-700 border border-slate-200'}`}>
          <code>{codeLines.join('\n')}</code></pre>
      );
      continue;
    }

    if (/^\d+\.\s/.test(trimmed)) {
      const listItems = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) { listItems.push(lines[i].trim().replace(/^\d+\.\s/, '')); i++; }
      elements.push(<ol key={i} className="mt-1 mb-1 pl-4 list-decimal text-[12px] space-y-0.5" style={{ listStylePosition: 'outside' }}>{listItems.map((item, ix) => <li key={ix} className={darkMode ? 'text-slate-300' : 'text-slate-600'}>{renderInline(item, darkMode)}</li>)}</ol>);
      continue;
    }

    if (/^[-*+]\s/.test(trimmed)) {
      const listItems = [];
      while (i < lines.length && /^[-*+]\s/.test(lines[i].trim())) { listItems.push(lines[i].trim().replace(/^[-*+]\s/, '')); i++; }
      elements.push(<ul key={i} className="mt-1 mb-1 pl-4 list-disc text-[12px] space-y-0.5" style={{ listStylePosition: 'outside' }}>{listItems.map((item, ix) => <li key={ix} className={darkMode ? 'text-slate-300' : 'text-slate-600'}>{renderInline(item, darkMode)}</li>)}</ul>);
      continue;
    }

    if (trimmed.startsWith('> ')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) { quoteLines.push(lines[i].trim().slice(2)); i++; }
      elements.push(<blockquote key={i} className={`mt-1 mb-1 pl-3 border-l-2 text-[12px] ${darkMode ? 'border-slate-600 text-slate-400' : 'border-slate-300 text-slate-500'}`}>{quoteLines.map((ql, ix) => <p key={ix}>{renderInline(ql, darkMode)}</p>)}</blockquote>);
      continue;
    }

    if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
      elements.push(<hr key={i} className={`my-2 ${darkMode ? 'border-white/[0.06]' : 'border-slate-100'}`} />);
      i++; continue;
    }

    elements.push(<p key={i} className="text-[13px] leading-relaxed">{renderInline(trimmed, darkMode)}</p>);
    i++;
  }

  return <div className="whitespace-pre-line">{elements}</div>;
}

function renderInline(text, darkMode) {
  if (!text) return null;
  const codeCls = darkMode ? 'bg-slate-800/80 text-slate-200 px-1 py-0.5 rounded text-[11px] font-mono' : 'bg-slate-100 text-slate-700 px-1 py-0.5 rounded text-[11px] font-mono';
  const html = text
    .replace(/`([^`]+)`/g, `<code class="${codeCls}">$1</code>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\bhttps?:\/\/\S+/g, '<a href="$&" target="_blank" rel="noopener noreferrer" class="underline text-indigo-400">$&</a>');
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
