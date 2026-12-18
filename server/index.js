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

httpServer.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Set PORT to a free port and start again.`);
    process.exit(1);
  }
  throw err;
});

httpServer.listen(PORT, () => {
  console.log(`NexDesk listening on http://localhost:${PORT}`);
  console.log(`  data:    ${DB_PATH}`);
  console.log(`  plugins: ${path.join(__dirname, '..', 'plugins')}`);
  console.log(`  models:  ${path.join(__dirname, '..', 'models')}`);
  console.log(`  ws:      ws://localhost:${PORT}/ws`);
  console.log('');
  console.log('Press Ctrl+C to stop.');
});

// Initialize tools/plugins on startup
tools.loadAll().catch(console.error);

// Automatic backups according to the saved schedule (hourly check, no-op when disabled)
backups.startScheduler();

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down...');
  httpServer.close();
  process.exit(0);
});

export default app;