import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const alice = '11111111-1111-4111-8111-111111111111'
const bob = '22222222-2222-4222-8222-222222222222'
const aliceTask = '33333333-3333-4333-8333-333333333333'
const bobTask = '44444444-4444-4444-8444-444444444444'
const replacementId = '55555555-5555-4555-8555-555555555555'
const db = new PGlite()

async function replaceTasks(rows) {
  await db.query('select public.replace_user_tasks($1::jsonb)', [JSON.stringify(rows)])
}

try {
  // Supply the roles and account claim normally provided by Supabase.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
  `)
  for (const migration of ['supabase_migration.sql', 'supabase_migrations/20260918_atomic_task_replace.sql']) {
    await db.exec(await readFile(new URL(`../${migration}`, import.meta.url), 'utf8'))
  }
  await db.exec('grant select, insert, update, delete on public.tasks to authenticated')
  await db.query('insert into auth.users (id) values ($1), ($2)', [alice, bob])
  await db.query('insert into public.tasks (id, user_id, title) values ($1, $2, $3), ($4, $5, $6)',
    [aliceTask, alice, 'Original task', bobTask, bob, 'Other account task'])

  await db.exec('set role anon')
  await assert.rejects(replaceTasks([]), { code: '42501' })
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [alice])

  const { rows: [original] } = await db.query('select * from public.tasks')
  assert.equal(original.id, aliceTask)
  const replacement = { ...original, id: replacementId, title: 'Imported task' }

  await assert.rejects(replaceTasks([{ ...replacement, user_id: bob }]), /must belong to the signed-in user/)
  await assert.rejects(replaceTasks([replacement, { ...original, title: null }]), { code: '23502' })
  assert.deepEqual((await db.query('select * from public.tasks')).rows, [original])

  await replaceTasks([replacement])
  assert.deepEqual((await db.query('select * from public.tasks')).rows, [replacement])
  await db.exec('reset role')
  assert.deepEqual((await db.query('select id, title from public.tasks order by id')).rows, [
    { id: bobTask, title: 'Other account task' },
    { id: replacementId, title: 'Imported task' },
  ])
  console.log('ok    Account task replacement rolls back a failed insert and preserves other accounts')
} finally {
  await db.close()
}
