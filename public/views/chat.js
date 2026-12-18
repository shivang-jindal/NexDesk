// views/chat.js
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

// Views are re-rendered into the same document, so a listener added on every
// visit would run once per visit. The current chat's handler is kept here and
// replaced, never stacked.
let voiceShortcutHandler = null;

export async function renderChat(container) {
  try {
    const [sessions, providers] = await Promise.all([
      api.getSessions(),
      api.getProviders(),
    ]);

    container.innerHTML = `
      <div class="h-full flex flex-col" id="chat-root">
        <div class="flex flex-col lg:flex-row h-full">
          <!-- Sessions Sidebar -->
          <aside class="lg:w-80 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 flex flex-col hidden lg:flex">
            <div class="p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 class="font-semibold text-slate-900 dark:text-white">Conversations</h3>
              <button id="new-chat-btn" class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="New chat">
                <svg class="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              </button>
            </div>
            <div class="flex-1 overflow-y-auto p-2 space-y-1" id="sessions-list">
              ${sessions.length ? sessions.map(s => sessionItem(s)).join('') : '<div class="p-4 text-center text-slate-500 dark:text-slate-400 text-sm">No conversations yet</div>'}
            </div>
          </aside>

          <!-- Chat Area -->
          <div class="flex-1 flex flex-col min-w-0">
            <div class="p-4 border-b border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-800/50 backdrop-blur">
              <div class="flex items-center justify-between">
                <div>
                  <h2 class="font-semibold text-slate-900 dark:text-white" id="chat-title">${sessions[0]?.title || 'New Conversation'}</h2>
                  <p class="text-sm text-slate-500 dark:text-slate-400" id="chat-model">Rhode • ${providers.find(p => p.isDefault)?.name || 'Default'}</p>
                </div>
                <div class="flex items-center gap-2">
                  <select id="chat-provider" class="px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
                    ${providers.map(p => `<option value="${p.id}" ${p.isDefault ? 'selected' : ''}>${p.name} (${p.model})</option>`).join('')}
                  </select>
                  <button id="clear-chat" class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Clear chat">
                    <svg class="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                  </button>
                </div>
              </div>
            </div>

            <div class="flex-1 overflow-y-auto p-4 space-y-4" id="messages-container">
              ${sessions[0] ? '<div class="flex justify-center text-slate-500 dark:text-slate-400 py-8">Select a conversation or start a new one</div>' : welcomeMessage()}
            </div>

            <div class="p-4 border-t border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-800/50 backdrop-blur">
              <form id="chat-form" class="flex gap-2">
                <div class="flex-1 relative">
                  <textarea id="chat-input" name="message" rows="1" class="flex-1 px-4 py-3 pr-12 border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none resize-none max-h-32" placeholder="Ask Rhode anything... (Shift+Enter for new line)" autocomplete="off"></textarea>
                  <button type="button" id="voice-btn" class="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition text-slate-500" aria-label="Voice input" title="Voice input (Ctrl+Shift+Space)">
                    <svg id="voice-icon" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h10m-4 0a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
                  </button>
                  <svg id="voice-listening" class="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-red-500 animate-pulse hidden" fill="currentColor" viewBox="0 0 24 24"><path d="M12 14a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/><path fill-rule="evenodd" d="M18.123 13.432A9.047 9.047 0 0112 21c-2.475 0-4.762-.775-6.59-2.22A9.047 9.047 0 003 12c0-1.13.254-2.207.718-3.177A6.987 6.987 0 0112 4.137a6.987 6.987 0 016.282 2.562 9.063 9.063 0 003.123 6.733z"/></svg>
                </div>
                <button type="submit" id="send-btn" class="p-3 bg-primary-600 hover:bg-primary-700 text-white rounded-xl disabled:opacity-50 disabled:cursor-not-allowed" aria-label="Send">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>
                </button>
              </form>
              <p class="text-xs text-slate-500 dark:text-slate-400 text-center mt-2">Press Enter to send • Shift+Enter for new line • Ctrl+Shift+Space for voice • Rhode can use tools to manage your workspace</p>
            </div>
          </div>
        </div>
      </div>
    `;

    bindEvents(sessions, providers);

  } catch (err) {
    console.error('Chat error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load chat</h3>
        <p class="error-detail"></p>
        <button id="chat-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#chat-retry')?.addEventListener('click', () => renderChat(container));
  }
}

function sessionItem(s) {
  const date = new Date(s.updated_at * 1000);
  const isToday = date.toDateString() === new Date().toDateString();
  return `
    <button class="session-item w-full text-left p-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition flex items-start gap-3" data-id="${s.id}">
      <div class="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
        <svg class="w-4 h-4 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
      </div>
      <div class="flex-1 min-w-0">
        <p class="font-medium text-slate-900 dark:text-white truncate">${s.title || 'Untitled'}</p>
        <p class="text-xs text-slate-500 dark:text-slate-400">${isToday ? 'Today' : date.toLocaleDateString()}</p>
      </div>
      <button class="delete-session p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-600 text-red-500" data-id="${s.id}" aria-label="Delete">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
      </button>
    </button>
  `;
}

function welcomeMessage() {
  return `
    <div class="flex flex-col items-center justify-center h-full text-center px-8">
      <div class="w-16 h-16 rounded-2xl bg-primary-600 flex items-center justify-center mb-6">
        <svg class="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
      </div>
      <h3 class="text-2xl font-semibold text-slate-900 dark:text-white mb-2">Welcome to Rhode</h3>
      <p class="text-slate-500 dark:text-slate-400 mb-6 max-w-md">Your AI assistant for NexDesk. Ask me to create tasks, search notes, explain code, summarize text, plan projects, and more.</p>
      <div class="grid gap-3 sm:grid-cols-2 max-w-md">
        ${['Create a task for my project', 'Summarize my recent notes', 'Explain this code snippet', 'Plan a study schedule', 'Search for "budget"'].map(p => `
          <button class="prompt-chip p-3 text-left bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:border-primary-300 dark:hover:border-primary-700 transition text-sm">
            <svg class="w-4 h-4 text-slate-400 inline-block mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8"/></svg>
            ${p}
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function bindEvents(sessions, providers) {
  const messagesContainer = document.getElementById('messages-container');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const sendBtn = document.getElementById('send-btn');
  const newChatBtn = document.getElementById('new-chat-btn');
  const clearChatBtn = document.getElementById('clear-chat');
  const providerSelect = document.getElementById('chat-provider');
  const chatTitle = document.getElementById('chat-title');
  const sessionsList = document.getElementById('sessions-list');

  let currentSessionId = sessions[0]?.id || null;
  let isStreaming = false;

  // Auto-resize textarea
  chatInput?.addEventListener('input', () => {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 128) + 'px';
  });

  // Voice input (Web Speech API)
  let recognition = null;
  let isListening = false;

  function initVoiceRecognition() {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      console.warn('[Voice] Speech Recognition not supported');
      document.getElementById('voice-btn')?.classList.add('hidden');
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = navigator.language || 'en-US';
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isListening = true;
      document.getElementById('voice-icon')?.classList.add('hidden');
      document.getElementById('voice-listening')?.classList.remove('hidden');
      document.getElementById('voice-btn')?.classList.add('bg-red-100', 'dark:bg-red-900/30');
      chatInput.placeholder = 'Listening...';
    };

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map(r => r[0].transcript)
        .join('');
      chatInput.value = transcript;
      chatInput.style.height = 'auto';
      chatInput.style.height = Math.min(chatInput.scrollHeight, 128) + 'px';
    };

    recognition.onerror = (event) => {
      console.error('[Voice] Error:', event.error);
      if (event.error !== 'no-speech') {
        toast.error(`Voice error: ${event.error}`);
      }
      stopListening();
    };

    recognition.onend = () => {
      stopListening();
    };
  }

  function startListening() {
    if (!recognition || isListening) return;
    try {
      recognition.start();
    } catch (e) {
      console.error('[Voice] Start error:', e);
    }
  }

  function stopListening() {
    isListening = false;
    document.getElementById('voice-icon')?.classList.remove('hidden');
    document.getElementById('voice-listening')?.classList.add('hidden');
    document.getElementById('voice-btn')?.classList.remove('bg-red-100', 'dark:bg-red-900/30');
    chatInput.placeholder = 'Ask Rhode anything... (Shift+Enter for new line)';
  }

  function toggleListening() {
    if (isListening) {
      recognition?.stop();
    } else {
      startListening();
    }
  }

  // Initialize voice recognition
  initVoiceRecognition();

  // Voice button click
  document.getElementById('voice-btn')?.addEventListener('click', toggleListening);

  // Keyboard shortcut: Ctrl+Shift+Space
  if (voiceShortcutHandler) document.removeEventListener('keydown', voiceShortcutHandler);
  voiceShortcutHandler = (e) => {
    if (e.ctrlKey && e.shiftKey && e.code === 'Space') {
      e.preventDefault();
      toggleListening();
    }
  };
  document.addEventListener('keydown', voiceShortcutHandler);

  // Load session
  async function loadSession(sessionId) {
    currentSessionId = sessionId;
    isStreaming = false;
    sendBtn.disabled = false;
    sendBtn.innerHTML = '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>';
    try {
      const session = await api.getChatSession(sessionId);
      chatTitle.textContent = session.title || 'Untitled';
      renderMessages(session.messages || []);
      document.querySelectorAll('.session-item').forEach(el => el.classList.toggle('bg-primary-50 dark:bg-primary-900/30', el.dataset.id == sessionId));
    } catch (err) {
      toast.error(err.message);
    }
  }

  function renderMessages(messages) {
    messagesContainer.innerHTML = messages.map(m => messageBubble(m)).join('');
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  function messageBubble(m) {
    const isUser = m.role === 'user';
    const isTool = m.role === 'tool';
    if (isTool) {
      return `<div class="chat-bubble tool-result bg-slate-100 dark:bg-slate-700 rounded-lg p-3 text-sm font-mono text-slate-700 dark:text-slate-300 max-w-[85%]">${escapeHtml(m.content)}</div>`;
    }
    return `
      <div class="chat-bubble flex gap-3 ${isUser ? 'flex-row-reverse' : ''}">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isUser ? 'bg-primary-100 dark:bg-primary-900/30' : 'bg-slate-100 dark:bg-slate-700'}">
          ${isUser ? '<svg class="w-4 h-4 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>' : '<svg class="w-4 h-4 text-slate-600 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8"/></svg>'}
        </div>
        <div class="flex-1 min-w-0 ${isUser ? 'text-right' : ''}">
          <div class="prose prose-sm dark:prose-invert max-w-none ${isUser ? 'text-right' : ''}">${formatContent(m.content)}</div>
          ${m.tool_calls ? `<div class="mt-2 flex flex-wrap gap-1">${m.tool_calls.map(tc => `<span class="tool-badge bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300">${tc.function.name}</span>`).join('')}</div>` : ''}
        </div>
      </div>
    `;
  }

  function formatContent(content) {
    // Simple markdown-like formatting
    return escapeHtml(content)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code class="bg-slate-100 dark:bg-slate-700 px-1 rounded">$1</code>')
      .replace(/\n/g, '<br>');
  }

  function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  // Add user message to UI
  function addUserMessage(content) {
    const el = document.createElement('div');
    el.className = 'chat-bubble flex gap-3 flex-row-reverse';
    el.innerHTML = `
      <div class="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
        <svg class="w-4 h-4 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
      </div>
      <div class="flex-1 min-w-0 text-right">
        <div class="prose prose-sm dark:prose-invert max-w-none text-right">${formatContent(content)}</div>
      </div>
    `;
    messagesContainer.appendChild(el);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  // Add assistant message (streaming)
  function startAssistantMessage() {
    const el = document.createElement('div');
    el.className = 'chat-bubble flex gap-3';
    el.id = 'streaming-message';
    el.innerHTML = `
      <div class="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center flex-shrink-0">
        <svg class="w-4 h-4 text-slate-600 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8"/></svg>
      </div>
      <div class="flex-1 min-w-0" id="streaming-content"></div>
    `;
    messagesContainer.appendChild(el);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
    return el.querySelector('#streaming-content');
  }

  function appendToStreaming(text) {
    const contentEl = document.getElementById('streaming-content');
    if (contentEl) {
      contentEl.innerHTML = formatContent(contentEl.textContent + text);
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
  }

  function endStreaming() {
    const el = document.getElementById('streaming-message');
    if (el) el.id = '';
    isStreaming = false;
    sendBtn.disabled = false;
    sendBtn.innerHTML = '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>';
  }

  // Send message
  chatForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = chatInput.value.trim();
    if (!message || isStreaming) return;

    // Add user message
    addUserMessage(message);
    chatInput.value = '';
    chatInput.style.height = 'auto';

    // Show streaming indicator
    isStreaming = true;
    sendBtn.disabled = true;
    sendBtn.innerHTML = '<svg class="w-5 h-5 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>';
    const contentEl = startAssistantMessage();

    try {
      const providerId = providerSelect.value || undefined;
      const response = await api.chat(message, providerId, currentSessionId);
      // For now, simulate streaming by chunking the response
      const fullContent = response.content || '';
      const words = fullContent.split(' ');
      for (let i = 0; i < words.length; i++) {
        appendToStreaming(words[i] + (i < words.length - 1 ? ' ' : ''));
        await new Promise(r => setTimeout(r, 15));
      }
      endStreaming();
      // Reload session to get updated history
      if (response.sessionId) loadSession(response.sessionId);
    } catch (err) {
      endStreaming();
      toast.error(err.message);
      // Remove streaming message on error
      const streamingEl = document.getElementById('streaming-message');
      streamingEl?.remove();
    }
  });

  // New chat
  newChatBtn?.addEventListener('click', () => {
    currentSessionId = null;
    messagesContainer.innerHTML = welcomeMessage();
    chatTitle.textContent = 'New Conversation';
    document.querySelectorAll('.session-item').forEach(el => el.classList.remove('bg-primary-50 dark:bg-primary-900/30'));
    chatInput.focus();
  });

  async function deleteSession(id) {
    const ok = await Modal.confirm('Delete this conversation and all of its messages?', {
      title: 'Delete Conversation',
      variant: 'danger',
      confirmText: 'Delete',
    });
    if (!ok) return;
    try {
      await api.deleteSession(id);
      toast.success('Conversation deleted');
      renderChat(document.getElementById('view-container'));
    } catch (err) {
      toast.error(err.message);
    }
  }

  // Clear chat: deletes the conversation on the server, rather than hiding it
  // until the next reload. The delete API existed; the button used to say it
  // did not.
  clearChatBtn?.addEventListener('click', () => {
    if (currentSessionId) void deleteSession(currentSessionId);
    else newChatBtn.click();
  });

  // Session list
  sessionsList?.addEventListener('click', (e) => {
    const item = e.target.closest('.session-item');
    const delBtn = e.target.closest('.delete-session');
    if (delBtn) {
      e.stopPropagation();
      void deleteSession(+delBtn.dataset.id);
      return;
    }
    if (item) loadSession(+item.dataset.id);
  });

  // Prompt chips
  messagesContainer?.addEventListener('click', (e) => {
    const chip = e.target.closest('.prompt-chip');
    if (chip) {
      chatInput.value = chip.textContent.trim();
      chatInput.style.height = 'auto';
      chatForm.dispatchEvent(new Event('submit'));
    }
  });

  // Load first session
  if (sessions[0]) loadSession(sessions[0].id);
}