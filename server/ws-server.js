// ws-server.js — WebSocket server for real-time updates
import { WebSocketServer } from 'ws';
import { createServer } from 'node:http';
import { parse } from 'node:url';

class NexusWS {
  constructor(server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.clients = new Map(); // ws -> { userId, subscriptions: Set }
    this.setup();
  }

  setup() {
    this.wss.on('connection', (ws, req) => {
      const url = parse(req.url, true);
      const token = url.query.token;
      
      // In production, validate token and get userId
      const userId = token ? this.validateToken(token) : 'anonymous';
      
      this.clients.set(ws, { userId, subscriptions: new Set(['all']) });
      console.log(`[WS] Client connected: ${userId} (${this.clients.size} total)`);

      ws.on('message', (data) => this.handleMessage(ws, data));
      ws.on('close', () => this.handleClose(ws));
      ws.on('error', (err) => console.error('[WS] Error:', err));

      // Send welcome
      ws.send(JSON.stringify({ type: 'welcome', userId, timestamp: Date.now() }));
    });

    // Heartbeat
    const heartbeat = setInterval(() => {
      this.wss.clients.forEach(ws => {
        if (ws.readyState === 1) ws.ping();
      });
    }, 30000);
    heartbeat.unref?.();
  }

  validateToken(token) {
    // Simplified - in production, verify JWT or session
    return token.slice(0, 8);
  }

  handleMessage(ws, data) {
    try {
      const msg = JSON.parse(data.toString());
      const client = this.clients.get(ws);
      
      switch (msg.type) {
        case 'subscribe':
          if (msg.channels) {
            msg.channels.forEach(c => client.subscriptions.add(c));
          }
          ws.send(JSON.stringify({ type: 'subscribed', channels: Array.from(client.subscriptions) }));
          break;
          
        case 'unsubscribe':
          if (msg.channels) {
            msg.channels.forEach(c => client.subscriptions.delete(c));
          }
          break;
          
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          break;
          
        case 'broadcast':
          // Admin only - broadcast to all
          if (client.userId === 'admin') {
            this.broadcast(msg.payload, msg.channel);
          }
          break;
      }
    } catch (e) {
      console.error('[WS] Message parse error:', e);
    }
  }

  handleClose(ws) {
    const client = this.clients.get(ws);
    if (client) {
      console.log(`[WS] Client disconnected: ${client.userId} (${this.clients.size - 1} remaining)`);
    }
    this.clients.delete(ws);
  }

  // Broadcast to all clients subscribed to channel
  broadcast(payload, channel = 'all') {
    const message = JSON.stringify({ type: 'event', channel, payload, timestamp: Date.now() });
    let sent = 0;
    
    this.wss.clients.forEach(ws => {
      if (ws.readyState === 1) {
        const client = this.clients.get(ws);
        if (client && (client.subscriptions.has(channel) || client.subscriptions.has('all'))) {
          ws.send(message);
          sent++;
        }
      }
    });
    
    return sent;
  }

  // Notify specific user
  notifyUser(userId, payload, channel = 'all') {
    let sent = 0;
    this.wss.clients.forEach(ws => {
      const client = this.clients.get(ws);
      if (client && client.userId === userId && ws.readyState === 1) {
        if (client.subscriptions.has(channel) || client.subscriptions.has('all')) {
          ws.send(JSON.stringify({ type: 'event', channel, payload, timestamp: Date.now() }));
          sent++;
        }
      }
    });
    return sent;
  }
}

export function createWSServer(httpServer) {
  return new NexusWS(httpServer);
}