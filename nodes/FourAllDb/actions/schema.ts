// Collections, indexes, graph, system tables and the free-form 4QL operation.
import type { INodeProperties } from 'n8n-workflow';
import { coerce, ident, indexPath, int, Params, projection } from '../query';
import {
	anyItems,
	collection,
	collectionName,
	conditionOf,
	conditionProperties,
	type Ctx,
	locator,
	notice,
	rowItems,
	type Resource,
	summaryItem,
	text,
} from './common';

const run = async (ctx: Ctx, statement: string) =>
	anyItems(ctx, await ctx.send(new Params().statement(statement)));

const done = async (ctx: Ctx, statement: string) =>
	summaryItem(ctx, await ctx.send(new Params().statement(statement)));

const compression: INodeProperties = {
	displayName: 'Compression',
	name: 'level',
	type: 'options',
	options: [
		{ name: 'Balanced', value: 'balanced' },
		{ name: 'Fast', value: 'fast' },
		{ name: 'High', value: 'high' },
		{ name: 'None', value: 'none' },
		{ name: 'Ultra', value: 'ultra' },
	],
	default: 'balanced',
	description: 'Used for the files stored in the collection',
};

const level = (ctx: Ctx) => ident(ctx.get('level'), 'compression level');

const newName = (displayName: string, placeholder: string) =>
	text(displayName, 'name', placeholder);

export const collectionResource: Resource = {
	name: 'Collection',
	value: 'collection',
	operations: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a collection',
			description: 'Create a collection of records',
			properties: [
				newName('Name', 'e.g. books'),
				compression,
				{
					displayName: 'Ignore if It Exists',
					name: 'ifNotExists',
					type: 'boolean',
					default: false,
					description: 'Whether to succeed when the collection already exists',
				},
			],
			run: (ctx) =>
				done(
					ctx,
					`CREATE COLLECTION ${ctx.get('ifNotExists') ? 'IF NOT EXISTS ' : ''}${ident(ctx.get('name'), 'collection')} COMPRESSION ${level(ctx)}`,
				),
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete a collection',
			description: 'Delete a collection and all its records',
			properties: [collection, text('Type the Name to Confirm', 'confirm', 'e.g. books')],
			run: (ctx) => {
				const name = collectionName(ctx);
				if (ctx.get('confirm') !== name) {
					throw ctx.fail(`Type "${name}" in the confirmation field to delete the collection`);
				}
				return done(ctx, `DROP COLLECTION ${name}`);
			},
		},
		{
			name: 'Get',
			value: 'get',
			action: 'Get a collection',
			description: 'Fields, record count, indexes and a sample record',
			properties: [collection],
			run: (ctx) => run(ctx, `DESCRIBE ${collectionName(ctx)}`),
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many collections',
			description: 'List the collections',
			properties: [],
			run: async (ctx) =>
				rowItems(ctx, await ctx.send(new Params().statement('SHOW COLLECTIONS'))),
		},
		{
			name: 'Set Compression',
			value: 'setCompression',
			action: 'Set the compression of a collection',
			description: 'Change the compression used for files stored from now on',
			properties: [collection, compression],
			run: (ctx) =>
				done(ctx, `ALTER COLLECTION ${collectionName(ctx)} SET COMPRESSION ${level(ctx)}`),
		},
		{
			name: 'Set Strict Mode (Enterprise)',
			value: 'setStrict',
			action: 'Set the strict mode of a collection',
			description: 'Strict collections refuse fields no mask declares (Enterprise)',
			capability: 'masks',
			properties: [
				collection,
				{
					displayName: 'Strict',
					name: 'strict',
					type: 'boolean',
					default: true,
					description: 'Whether the collection only accepts fields declared by its masks',
				},
			],
			run: (ctx) =>
				done(
					ctx,
					`ALTER COLLECTION ${collectionName(ctx)} SET ${ctx.get('strict') ? '' : 'NOT '}STRICT`,
				),
		},
	],
};

const index = locator('Index', 'index', 'getIndexes', 'e.g. ix_year');

export const indexResource: Resource = {
	name: 'Index',
	value: 'index',
	operations: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create an index',
			description: 'Index a field to speed up equality and range filters',
			properties: [
				collection,
				text('Field', 'field', 'e.g. author.name'),
				{
					displayName: 'Index Name',
					name: 'name',
					type: 'string',
					default: '',
					placeholder: 'e.g. ix_year (default: ix_<field>)',
				},
				{
					displayName: 'Unique',
					name: 'unique',
					type: 'boolean',
					default: false,
					description: 'Whether two records may not share the same value',
				},
			],
			run: (ctx) => {
				const name = ctx.get('name', '').trim();
				return done(
					ctx,
					`CREATE ${ctx.get('unique') ? 'UNIQUE ' : ''}INDEX ${name ? `${ident(name, 'index')} ` : ''}ON ${collectionName(ctx)} (${indexPath(ctx.get('field'))})`,
				);
			},
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete an index',
			description: 'Delete an index',
			properties: [collection, index],
			run: (ctx) =>
				done(ctx, `DROP INDEX ${ident(ctx.get('index'), 'index')} ON ${collectionName(ctx)}`),
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many indexes',
			description: 'List the indexes of a collection',
			properties: [collection],
			run: async (ctx) =>
				rowItems(
					ctx,
					await ctx.send(new Params().statement(`SHOW INDEXES ON ${collectionName(ctx)}`)),
				),
		},
		{
			name: 'Rebuild',
			value: 'rebuild',
			action: 'Rebuild an index',
			description: 'Rebuild an index from the records',
			properties: [collection, index],
			run: (ctx) =>
				done(ctx, `REBUILD INDEX ${ident(ctx.get('index'), 'index')} ON ${collectionName(ctx)}`),
		},
	],
};

const cypher = (placeholder: string) =>
	text('Cypher', 'cypher', placeholder, {
		typeOptions: { rows: 4 },
		description: 'Cypher statement. Do not build it from untrusted data.',
	});

export const graphResource: Resource = {
	name: 'Graph',
	value: 'graph',
	operations: [
		{
			name: 'Query',
			value: 'query',
			action: 'Query the graph',
			description: 'Read the graph with Cypher (MATCH ... RETURN).',
			properties: [
				cypher('e.g. MATCH (b:Book)-[:WRITTEN_BY]->(a:Author) RETURN a.name, count(b)'),
				{
					displayName: 'Use Derived Graph',
					name: 'withDerived',
					type: 'boolean',
					default: false,
					description:
						'Whether the query also sees the HAS_FIELD links implied by active discovery rules',
				},
			],
			run: async (ctx) => {
				const p = new Params();
				const derived = ctx.get('withDerived') ? ' WITH DERIVED' : '';
				return rowItems(
					ctx,
					await ctx.send(p.statement(`CYPHER ${p.add(ctx.get('cypher'))}${derived}`)),
				);
			},
		},
		{
			name: 'Write',
			value: 'write',
			action: 'Write to the graph',
			description: 'Change nodes and relationships outside a record (dry run without Expect)',
			properties: [
				notice(
					'Without "Expected Changes" nothing is written: the output only reports what would change. Nodes owned by a record need "Force".',
					'graphNotice',
				),
				cypher("e.g. MATCH (a:Author {name: 'Frank Herbert'}) SET a.born = 1920"),
				{
					displayName: 'Expected Changes',
					name: 'expect',
					type: 'string',
					default: '',
					placeholder: 'e.g. 1 (empty = dry run)',
					description: 'The write is applied only if it changes exactly this many elements',
				},
				{
					displayName: 'Force',
					name: 'force',
					type: 'boolean',
					default: false,
					description: 'Whether to change elements owned by a record (needs the admin role)',
				},
			],
			run: async (ctx) => {
				const p = new Params();
				const expect = String(ctx.get('expect', '')).trim();
				const statement = `GRAPH WRITE ${p.add(ctx.get('cypher'))}${expect ? ` EXPECT ${int(expect, 'Expected Changes')}` : ''}${ctx.get('force') ? ' FORCE' : ''}`;
				return anyItems(ctx, await ctx.send(p.statement(statement)));
			},
		},
	],
};

const TABLES = [
	{ name: 'Binaries', value: 'BINARIES' },
	{ name: 'Chunks', value: 'CHUNKS' },
	{ name: 'Collections', value: 'COLLECTIONS' },
	{ name: 'Indexes', value: 'INDEXES' },
	{ name: 'Nodes', value: 'NODES' },
	{ name: 'Passages', value: 'PASSAGES' },
	{ name: 'Relationships', value: 'RELATIONSHIPS' },
];

export const systemResource: Resource = {
	name: 'System Table',
	value: 'systemTable',
	operations: [
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many system table rows',
			description: 'Read the internal tables: files, chunks, graph elements, passages',
			properties: [
				{
					displayName: 'Table',
					name: 'table',
					type: 'options',
					options: TABLES,
					default: 'COLLECTIONS',
				},
				...conditionProperties.map((property) =>
					property.name === 'rawCondition'
						? { ...property, placeholder: "e.g. media_type = 'image/jpeg'" }
						: property,
				),
				{
					displayName: 'Columns',
					name: 'columns',
					type: 'string',
					default: '',
					placeholder: 'e.g. hash, name, size (empty = all)',
				},
				{
					displayName: 'Limit',
					name: 'limit',
					type: 'number',
					typeOptions: { minValue: 1 },
					default: 50,
					description: 'Max number of results to return',
				},
			],
			run: async (ctx) => {
				const table = ctx.get('table');
				if (!TABLES.some((t) => t.value === table)) throw ctx.fail(`Unknown table "${table}"`);
				const p = new Params();
				// Columns of system tables are plain names, not DOC paths.
				const filter = conditionOf(ctx, p).replace(/\bDOC\./g, '');
				const columns = ctx
					.get('columns', '')
					.split(',')
					.filter((c) => c.trim())
					.map((c) => ident(c, 'column'))
					.join(', ');
				const limit = int(ctx.get('limit'), 'Limit', 1);
				return rowItems(
					ctx,
					await ctx.send(
						p.statement(
							`FIND ${table}${filter && ` WHERE ${filter}`}${columns && ` RETURN ${columns}`} LIMIT ${limit}`,
						),
					),
				);
			},
		},
	],
};

export const queryResource: Resource = {
	name: 'Query',
	value: 'query',
	operations: [
		{
			name: 'Execute 4QL',
			value: 'execute',
			action: 'Execute a 4QL statement',
			description: 'Run any 4QL statement with parameters',
			properties: [
				text('Statement', 'statement', 'e.g. FIND IN books WHERE DOC.year > $year', {
					typeOptions: { rows: 5 },
					description:
						'One statement. Send values as $parameters; do not build the text from untrusted data.',
				}),
				{
					displayName: 'Parameters',
					name: 'parameters',
					type: 'json',
					default: '{}',
					placeholder: 'e.g. {"year": 1965}',
				},
				{
					displayName: 'Verbosity',
					name: 'verbosity',
					type: 'options',
					options: [
						{ name: 'Brief', value: 'brief' },
						{ name: 'Debug', value: 'debug' },
						{ name: 'Full', value: 'full' },
						{ name: 'Quiet', value: 'quiet' },
					],
					default: 'brief',
				},
				{
					displayName: 'Output',
					name: 'output',
					type: 'options',
					options: [
						{ name: 'One Item per Row', value: 'rows' },
						{ name: 'Raw Response', value: 'raw' },
					],
					default: 'rows',
				},
			],
			run: async (ctx) => {
				const params = coerce(ctx.get('parameters', '{}'), 'json') as Record<string, unknown>;
				if (!params || typeof params !== 'object' || Array.isArray(params)) {
					throw ctx.fail('Parameters must be a JSON object');
				}
				const r = await ctx.send(
					{ text: ctx.get('statement'), params },
					{ verbosity: ctx.get('verbosity') },
				);
				return ctx.get('output') === 'raw'
					? [{ json: r as never, pairedItem: { item: ctx.i } }]
					: anyItems(ctx, r);
			},
		},
	],
};

export { projection };
