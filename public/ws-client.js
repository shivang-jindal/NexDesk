// ws-client.js — WebSocket client for real-time updates
class NexusWSClient {
  constructor() {
    this.ws = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.reconnectDelay = 1000;
    this.handlers = new Map(); // event type -> Set<callback>
    this.subscriptions = new Set(['all']);
    this.connected = false;
    this.userId = null;
  }

  connect(token = null) {
    if (this.ws?.readyState === WebSocket.OPEN) return Promise.resolve();
    
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws${token ? `?token=${token}` : ''}`;
      
      this.ws = new WebSocket(url);
      
      this.ws.onopen = () => {
        console.log('[WS] Connected');
        this.connected = true;
        this.reconnectAttempts = 0;
        this.emit('open');
        // Resubscribe to channels
        if (this.subscriptions.size > 0) {
          this.send({ type: 'subscribe', channels: Array.from(this.subscriptions) });
        }
        resolve();
      };
      
      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          this.handleMessage(msg);
        } catch (e) {
          console.error('[WS] Parse error:', e);
        }
      };
      
      this.ws.onclose = () => {
        console.log('[WS] Disconnected');
        this.connected = false;
        this.emit('close');
        this.scheduleReconnect(token);
      };
      
      this.ws.onerror = (err) => {
        console.error('[WS] Error:', err);
        this.emit('error', err);
        reject(err);
      };
    });
  }

  scheduleReconnect(token) {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.warn('[WS] Max reconnect attempts reached');
      this.emit('max-retries');
      return;
    }
    
    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(1.5, this.reconnectAttempts - 1);
    console.log(`[WS] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
    
    setTimeout(() => this.connect(token), delay);
  }

  handleMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        this.userId = msg.userId;
        this.emit('welcome', msg);
        break;
      case 'subscribed':
        this.emit('subscribed', msg);
        break;
      case 'pong':
        this.emit('pong', msg);
        break;
      case 'event':
        this.emit(msg.channel, msg.payload);
        this.emit('event', msg);
        break;
    }
  }

  send(data) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
      return true;
    }
    return false;
  }

  subscribe(channels) {
    const chans = Array.isArray(channels) ? channels : [channels];
    chans.forEach(c => this.subscriptions.add(c));
    this.send({ type: 'subscribe', channels: chans });
  }

  unsubscribe(channels) {
    const chans = Array.isArray(channels) ? channels : [channels];
    chans.forEach(c => this.subscriptions.delete(c));
    this.send({ type: 'unsubscribe', channels: chans });
  }

  on(event, callback) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(callback);
    return () => this.off(event, callback);
  }

  off(event, callback) {
    this.handlers.get(event)?.delete(callback);
  }

  emit(event, data) {
    this.handlers.get(event)?.forEach(cb => cb(data));
    // Also emit to wildcard
    this.handlers.get('*')?.forEach(cb => cb(event, data));
  }

  disconnect() {
    this.maxReconnectAttempts = 0;
    this.ws?.close();
  }
}

// Singleton instance
export const wsClient = new NexusWSClient();

// Auto-connect when session is available
export function initWSClient() {
  const sessionId = localStorage.getItem('nx_session');
  if (sessionId) {
    wsClient.connect(sessionId);
  }
  
  // Listen for session changes
  window.addEventListener('storage', (e) => {
    if (e.key === 'nx_session') {
      if (e.newValue) wsClient.connect(e.newValue);
      else wsClient.disconnect();
    }
  });
}