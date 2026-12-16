// workflows.js — App-wired workflow engine (see workflow-core.js for the engine)
import db from './db.js';
import tools from './tools.js';
import { createRhode } from './rhode.js';
import { createWorkflowEngine } from './workflow-core.js';

export * from './workflow-core.js';

const workflows = createWorkflowEngine({
  database: db,
  toolRegistry: tools,
  createChat: (providerId) => createRhode(providerId),
  notify: (notification) => {
    try {
      globalThis.NexusWS?.broadcast({ type: 'notification', ...notification }, 'notifications');
    } catch {
      // The workflow still completes when no WebSocket server is attached.
    }
  },
});

export default workflows;
