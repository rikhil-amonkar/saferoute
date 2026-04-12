/**
 * Load env from the parent of the repo first (optional shared secrets),
 * then the repo root `.env` (single file for Crime API, FastAPI, Vite `VITE_*`).
 * Dotenv does not override existing keys, so the parent file wins when both define the same variable.
 */
const path = require('path');
const dotenv = require('dotenv');

const repoRoot = path.resolve(__dirname, '..', '..');
const parentRoot = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(parentRoot, '.env') });
dotenv.config({ path: path.join(repoRoot, '.env') });

module.exports = { repoRoot, parentRoot };
