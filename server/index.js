// index.js — Main server entry point
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerRoutes } from './routes.js';
import tools from './tools.js';
import backups from './backups.js';
import { DB_PATH } from './db.js';
import { createWSServer } from './ws-server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PORT = process.env.PORT || 3456;

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// API routes
registerRoutes(app);

// Serve static frontend
app.use(express.static(PUBLIC_DIR));

// SPA fallback
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api') && !req.path.startsWith('/ws')) {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  }
});

// Create HTTP server (needed for WebSocket)
const httpServer = createServer(app);

// Initialize WebSocket server
const wsServer = createWSServer(httpServer);

// Make wsServer globally accessible for real-time events
global.NexusWS = wsServer;

httpServer.listen(PORT, () => {
  console.log(`\n🚀 NexDesk running at http://localhost:${PORT}`);
  console.log(`📁 Data: ${DB_PATH}`);
  console.log(`🔌 Plugins: ${path.join(__dirname, '..', 'plugins')}`);
  console.log(`🧠 Models: ${path.join(__dirname, '..', 'models')}`);
  console.log(`🔌 WebSocket: ws://localhost:${PORT}/ws`);
  console.log(`\nPress Ctrl+C to stop\n`);
});

// Initialize tools/plugins on startup
tools.loadAll().catch(console.error);

// Automatic backups according to the saved schedule (hourly check, no-op when disabled)
backups.startScheduler();

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down...');
  httpServer.close();
  process.exit(0);
});

export default app;