// focus.js — App-wired focus manager (see focus-core.js for the engine)
import db from './db.js';
import { createFocusManager } from './focus-core.js';

export * from './focus-core.js';

const focusManager = createFocusManager({ database: db });
export default focusManager;
