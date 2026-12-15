// Every file of examples/ imports into the real n8n image; those that need neither files, a
// schedule nor a chat model also run. 07 runs on Enterprise only (it needs a password typed in).
//
//   npm run build && BASE_URL=... PASSWORD=... node test/e2e/examples.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { credential, startN8n } from './n8n.mjs';

const folder = new URL('../../examples/', import.meta.url);
const load = (file) => {
	const workflow = JSON.parse(readFileSync(new URL(file, folder), 'utf8'));
	for (const node of workflow.nodes) {
		if (!node.type.startsWith('@apolosan/n8n-nodes-4alldb.')) continue;
		node.credentials = { fourAllDbApi: { id: credential.id, name: credential.name } };
		if (node.name === 'Create User') node.parameters.password = 'long-enough-password-1';
	}
	return { ...workflow, id: file.replace(/\W/g, ''), active: false };
};

const info = await fetch(`${process.env.BASE_URL}/v1/server`, {
	headers: {
		Authorization: `Basic ${Buffer.from(`admin:${process.env.PASSWORD}`).toString('base64')}`,
	},
}).then((r) => r.json());

const files = readdirSync(folder).sort();
const app = await startN8n(load(files[0]));
try {
	for (const file of files.slice(1)) app.importWorkflow(load(file));
	const run = ['01-crud.json', '03-semantic-search.json', '04-graph.json'];
	if (info.edition === 'Enterprise') run.push('07-enterprise.json');
	for (const file of run) {
		const workflow = load(file);
		const out = app.execute(workflow.id);
		for (const node of workflow.nodes) {
			if (node.type.startsWith('@apolosan/n8n-nodes-4alldb.')) assert.ok(out(node.name), `${file}: ${node.name}`);
		}
		console.log(`ran ${file}`);
	}
	console.log(`examples ok: ${files.length} imported, ${run.length} executed on ${info.edition}`);
} finally {
	app.stop();
}
