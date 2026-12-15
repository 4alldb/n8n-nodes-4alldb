// The published trigger, polling every minute (n8n's minimum) in the real n8n image: each event it reports is
// written to a second collection, which is then read back.
//
//   npm run build && BASE_URL=... PASSWORD=... node test/e2e/trigger.mjs
import assert from 'node:assert/strict';
import { byName, chain, credential, fourAllDb, PASSWORD, BASE_URL, startN8n, suffix } from './n8n.mjs';

const source = `trg_src_${suffix}`;
const sink = `trg_sink_${suffix}`;

async function query(text, params) {
	const res = await fetch(`${BASE_URL}/v1/query`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Basic ${Buffer.from(`admin:${PASSWORD}`).toString('base64')}`,
		},
		body: JSON.stringify({ text, params }),
	});
	const json = await res.json();
	assert.equal(res.status, 200, JSON.stringify(json));
	return json;
}

const insert = (title) =>
	query(`INSERT INTO ${source} DOC $d NOTE 'n' GRAPH 'SET self:T'`, { d: { title } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reported = async () =>
	(await query(`FIND IN ${sink}`)).rows.map((r) => r.doc.title).sort();

await query(`CREATE COLLECTION ${source}`);
await query(`CREATE COLLECTION ${sink}`);
await insert('before activation');

const trigger = {
	id: 'trigger',
	name: 'trigger',
	position: [0, 0],
	type: '@apolosan/n8n-nodes-4alldb.fourAllDbTrigger',
	typeVersion: 1,
	parameters: {
		collection: byName(source),
		event: 'both',
		pollTimes: { item: [{ mode: 'everyMinute' }] },
	},
	credentials: { fourAllDbApi: { id: credential.id, name: credential.name } },
};
const store = fourAllDb('store', 200, 'record', 'create', {
	collection: byName(sink),
	document: '={{ JSON.stringify({ title: $json.title }) }}',
	note: 'seen by the trigger',
	graph: 'SET self:Seen',
});

const app = await startN8n(chain('e2etrigger', [trigger, store]));
try {
	await app.publish();
	await sleep(75_000);
	assert.deepEqual(await reported(), [], 'records older than the activation were reported');
	const { ids } = await insert('one');
	await insert('two');
	await sleep(75_000);
	assert.deepEqual(await reported(), ['one', 'two']);
	await query(`UPDATE ${source} ID $id SET DOC.title = $t`, { id: ids[0], t: 'one changed' });
	await sleep(75_000);
	assert.deepEqual(await reported(), ['one', 'one changed', 'two']);
	console.log('trigger ok: nothing old, new and updated reported once each');
} catch (error) {
	console.error(app.docker(['logs', '--tail', '30', app.container]));
	throw error;
} finally {
	app.stop();
	await query(`DROP COLLECTION ${source}`);
	await query(`DROP COLLECTION ${sink}`);
}
