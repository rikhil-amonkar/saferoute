/**
 * Load env from the CodeFest parent folder first (e.g. Hackathons/.env with DATABASE_URL),
 * then the repo root .env for local overrides. Dotenv does not override existing keys,
 * so values set by the parent file win when both define the same variable.
 */
const path = require('path');
const dotenv = require('dotenv');

const repoRoot = path.resolve(__dirname, '..', '..');
const parentRoot = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(parentRoot, '.env') });
dotenv.config({ path: path.join(repoRoot, '.env') });

module.exports = { repoRoot, parentRoot };
