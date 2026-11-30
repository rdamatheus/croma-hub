const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('migracao altera somente URL operacional do projeto croma-hub', () => {
  const sql=fs.readFileSync(path.join(__dirname,'..','supabase/migrations/20261130003000_croma_hub_canonical_domain.sql'),'utf8');
  assert.match(sql, /UPDATE public\.managed_projects/);
  assert.match(sql, /WHERE slug = 'croma-hub'/);
  assert.match(sql, /SET site_url = 'https:\/\/croma\.app\.br\/'/);
  assert.match(sql, /admin_url = 'https:\/\/croma\.app\.br\/interno\/'/);
  assert.doesNotMatch(sql, /(DELETE\s+FROM|TRUNCATE|DROP\s+TABLE|auth\.users|customer_profiles|erp_connections|UPDATE\s+public\.project_journal)/i);
});
