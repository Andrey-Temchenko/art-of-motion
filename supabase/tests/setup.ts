import path from 'path';

import dotenv from 'dotenv';

dotenv.config({path: path.resolve(__dirname, '../../.env.test'), quiet: true});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const {hostname} = new URL(url);

if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
  throw new Error(`Database tests must run against a local Supabase stack, got "${hostname}".`);
}
