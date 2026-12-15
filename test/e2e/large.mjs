// A large file through n8n itself (filesystem binary mode): read, store, download, and the memory
// of the n8n container meanwhile.
//
//   npm run build && BASE_URL=... PASSWORD=... [LARGE_MB=500] node test/e2e/large.mjs
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { byName, chain, fourAllDb, startN8n, suffix } from './n8n.mjs';

const mb = Number(process.env.LARGE_MB ?? 500);
const collection = `big_${suffix}`;
const idOf = "={{ $('create').first().json.id }}";

const nodes = [
	{ id: 'start', name: 'start', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} },
	fourAllDb('collection', 200, 'collection', 'create', { name: collection }),
	{
		id: 'read',
		name: 'read',
		position: [400, 0],
		type: 'n8n-nodes-base.readWriteFile',
		typeVersion: 1,
		parameters: { operation: 'read', fileSelector: '/home/node/.n8n-files/big.bin', options: {} },
	},
	fourAllDb('create', 600, 'record', 'create', {
		collection: byName(collection),
		document: '{}',
		note: 'large',
		graph: 'SET self:Big',
		attachBinary: true,
	}),
	fourAllDb('download', 800, 'binary', 'download', { collection: byName(collection), recordId: idOf }),
	fourAllDb('drop', 1000, 'collection', 'delete', { collection: byName(collection), confirm: collection }),
];

const content = Buffer.concat(Array.from({ length: mb }, () => randomBytes(1 << 20)));
const app = await startN8n(chain('e2elarge', nodes), { files: { 'big.bin': content } });
try {
	// Anonymous memory of the whole container (the page cache is not counted), sampled meanwhile.
	app.docker([
		'exec', '-d', app.container, 'node', '-e',
		`const fs = require('fs');
		setInterval(() => {
			const anon = /^anon (\\d+)/m.exec(fs.readFileSync('/sys/fs/cgroup/memory.stat', 'utf8'))[1];
			fs.appendFileSync('/tmp/anon', Date.now() + ' ' + anon + '\\n');
		}, 200);`,
	]);
	const samples = () =>
		app
			.docker(['exec', app.container, 'cat', '/tmp/anon'])
			.trim()
			.split('\n')
			.map((line) => line.split(' ').map(Number))
			.map(([at, bytes]) => ({ at, mb: Math.round(bytes / 2 ** 20) }));
	await new Promise((r) => setTimeout(r, 2000));
	const before = samples().at(-1).mb;
	const out = app.execute();
	assert.equal(out('download')[0].size, content.length);
	const { createHash } = await import('node:crypto');
	// The server reports the BLAKE3 hash; compare the bytes n8n stored instead.
	const found = app
		.docker(['exec', app.container, 'sh', '-c', `find /home/node/.n8n -type f -size +${(mb - 1) * 1024}k -exec sha256sum {} +`])
		.trim()
		.split('\n')
		.map((line) => line.split(' ')[0]);
	const expected = createHash('sha256').update(content).digest('hex');
	assert.ok(found.length >= 2 && found.every((h) => h === expected), found.join());
	console.log(`large ok: ${mb} MiB intact; anonymous memory ${before} -> peak ${Math.max(...samples().map((x) => x.mb))} MiB`);
	const all = samples();
	for (const [name, [run]] of Object.entries(out.runData)) {
		const during = all.filter((x) => x.at >= run.startTime && x.at <= run.startTime + run.executionTime);
		console.log(`ran ${name}: ${run.executionTime} ms, peak ${Math.max(0, ...during.map((x) => x.mb))} MiB`);
	}
} finally {
	app.stop();
}
