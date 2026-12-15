// data-portability.js — App-wired data portability service (see data-portability-core.js)
import db from './db.js';
import { createDataPortability } from './data-portability-core.js';

const dataPortability = createDataPortability({ database: db });
export default dataPortability;
