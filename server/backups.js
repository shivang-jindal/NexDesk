// backups.js — App-wired backup service (see backup-core.js for the logic)
import db from './db.js';
import { createBackupService, DEFAULT_BACKUP_DIR } from './backup-core.js';

export * from './backup-core.js';

const backups = createBackupService({ database: db, dir: DEFAULT_BACKUP_DIR });
export default backups;
