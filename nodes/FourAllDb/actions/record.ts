import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { coerce, fieldRef, int, Params, projection, scope } from '../query';
import { discard, query, type Upload } from '../transport';
import { binaryProperty, compressionProperty, uploadProperty } from './binary';
import {
	anyItems,
	collection,
	collectionName,
	conditionOf,
	conditionProperties,
	context,
	type Ctx,
	item,
	maxAffected,
	notice,
	recordItems,
	type Resource,
	text,
} from './common';

const MODEL_NOTICE = notice(
	'Every record has a Document (JSON), a Note (text that is searched by meaning) and a Graph (Cypher that mentions "self"; omitted, 4allDB 0.4 generates it from the record). The label "Record" is reserved.',
	'modelNotice',
);

const documentProperty: INodeProperties = {
	displayName: 'Document',
	name: 'document',
	type: 'json',
	default: '{}',
	required: true,
	placeholder: 'e.g. {"title": "Dune", "year": 1965}',
	description: 'JSON object. Top-level keys starting with "_" are reserved.',
};

const noteProperty = text('Note', 'note', 'e.g. A novel about ecology on a desert planet.', {
	typeOptions: { rows: 3 },
	description: 'Text searched by meaning and by words. Up to 1 MiB.',
});

const graphProperty = text('Graph', 'graph', 'e.g. SET self:Book (empty = generated graph)', {
	default: '',
	required: false,
	typeOptions: { rows: 3 },
	description:
		'Cypher that mentions "self". Empty stores the generated graph (4allDB 0.4+); with a Graph, the generated part only complements it.',
});

const recordId = text('Record ID', 'recordId', 'e.g. 018f3c2e-7a41-7c3b-9d52-4e8a1b6f0c27');

const outputProperties: INodeProperties[] = [
	{
		displayName: 'Output',
		name: 'output',
		type: 'options',
		options: [
			{ name: 'Raw Response', value: 'raw' },
			{ name: 'Selected Fields', value: 'selected' },
			{ name: 'Simplified', value: 'simplified' },
		],
		default: 'simplified',
	},
	{
		displayName: 'Fields',
		name: 'fields',
		type: 'string',
		default: 'ID, title',
		placeholder: 'e.g. ID, title, author.name, NOTE, BINARY.name',
		displayOptions: { show: { output: ['selected'] } },
	},
	{
		displayName: 'Include',
		name: 'include',
		type: 'multiOptions',
		options: [
			{ name: 'Binary Metadata', value: 'BINARY' },
			{ name: 'Graph', value: 'GRAPH' },
			{ name: 'Note', value: 'NOTE' },
		],
		default: [],
		displayOptions: { show: { output: ['simplified', 'raw'] } },
	},
];

function returnClause(ctx: Ctx, extra: string[] = []): string {
	if (ctx.get('output', 'simplified') === 'selected') {
		return ` RETURN ${projection(ctx.get('fields').split(','))}`;
	}
	const include = ctx.get<string[]>('include', []);
	return include.length || extra.length
		? ` RETURN ${projection(['ID', 'DOC', ...include, ...extra])}`
		: '';
}

const scopeProperty: INodeProperties = {
	displayName: 'Other Scope',
	name: 'otherScope',
	type: 'string',
	default: '',
	placeholder: "e.g. books, films  or  *  or  liv*",
	description: 'Overrides Collection to read several collections at once',
};

function target(ctx: Ctx, p: Params): string {
	const other = ctx.get('otherScope', '').trim();
	return other ? scope(other, p) : collectionName(ctx);
}

const paging: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { returnAll: [false] } },
	},
];

async function getMany(ctx: Ctx): Promise<INodeExecutionData[]> {
	const all = ctx.get<boolean>('returnAll');
	const skip = int(ctx.get('skip', 0), 'Skip');
	const sortBy = ctx.get('sortBy', '').trim();
	const direction = ctx.get('sortDirection', 'ASC') === 'DESC' ? 'DESC' : 'ASC';
	const order =
		sortBy && !/^id$/i.test(sortBy)
			? `${fieldRef(sortBy)} ${direction}, ID`
			: `ID ${sortBy ? direction : 'ASC'}`;
	const limit = all ? 1000 : int(ctx.get('limit'), 'Limit', 1);
	const out: INodeExecutionData[] = [];
	for (let offset = skip; ; offset += limit) {
		const p = new Params();
		const from = target(ctx, p);
		const filter = conditionOf(ctx, p);
		const r = await ctx.send(
			p.statement(
				`FIND IN ${from}${filter && ` WHERE ${filter}`}${returnClause(ctx)} ORDER BY ${order} SKIP ${offset} LIMIT ${limit}`,
			),
		);
		out.push(...recordItems(ctx, r));
		if (!all || r.rows.length < limit) return out;
	}
}

async function search(ctx: Ctx): Promise<INodeExecutionData[]> {
	const p = new Params();
	const from = target(ctx, p);
	const mode = ctx.get('searchMode', 'HYBRID');
	if (!['HYBRID', 'VECTOR', 'LEXICAL'].includes(mode)) throw ctx.fail(`Unknown mode "${mode}"`);
	const minScore = Number(ctx.get('minScore', 0));
	if (!(minScore >= 0 && minScore <= 1)) throw ctx.fail('Min Score must be between 0 and 1');
	const top = int(ctx.get('topK', 100), 'Top K', 1);
	const near = `NOTE NEAR ${p.add(ctx.get('searchText'))} USING ${mode} MIN SCORE ${minScore} TOP ${top}`;
	const pattern = ctx.get('graphMatch', '').trim();
	const withDerived = ctx.get<boolean>('withDerived', false);
	if (withDerived && !pattern) throw ctx.fail('Use Derived Graph needs a Graph Match pattern');
	const filter = conditionOf(ctx, p, [
		near,
		...(pattern ? [`GRAPH MATCH ${pattern}${withDerived ? ' WITH DERIVED' : ''}`] : []),
	]);
	const limit = int(ctx.get('limit', 10), 'Limit', 1);
	return recordItems(
		ctx,
		await ctx.send(
			p.statement(
				`FIND IN ${from} WHERE ${filter}${returnClause(ctx, ['SCORE'])} ORDER BY SCORE DESC LIMIT ${limit}`,
			),
		),
	);
}

/** UPDATE and DELETE by filter preview with FIND unless Dry Run is off. */
async function write(
	ctx: Ctx,
	build: (name: string, targetClause: string, p: Params) => string,
): Promise<INodeExecutionData[] | { counts: IDataObject; ids: string[] }> {
	const name = collectionName(ctx);
	const mode = ctx.get('selection', 'id');
	const p = new Params();
	if (mode === 'id') {
		const r = await ctx.send(p.statement(build(name, `ID ${p.add(ctx.get('recordId'))}`, p)));
		return r;
	}
	let clause = 'ALL';
	if (mode === 'filter') {
		const filter = conditionOf(ctx, p);
		if (!filter) throw ctx.fail('Add at least one filter, or choose "All Records"');
		clause = `WHERE ${filter}`;
	}
	if (ctx.get<boolean>('dryRun', true)) {
		const r = await ctx.send(
			p.statement(`FIND IN ${name}${clause === 'ALL' ? '' : ` ${clause}`} RETURN ID`),
		);
		return [
			item(ctx, {
				dryRun: true,
				wouldAffect: r.rows.length,
				ids: r.rows.map((row) => row.id),
			}),
		];
	}
	const max = int(ctx.get('maxAffected'), 'Max Affected', 1);
	return await ctx.send(p.statement(`${build(name, clause, p)} MAX ${max}`));
}

const selection = (verb: string): INodeProperties[] => [
	{
		displayName: `Records to ${verb}`,
		name: 'selection',
		type: 'options',
		options: [
			{ name: 'All Records of the Collection', value: 'all' },
			{ name: 'By ID', value: 'id' },
			{ name: 'Matching Filters', value: 'filter' },
		],
		default: 'id',
	},
	{ ...recordId, displayOptions: { show: { selection: ['id'] } } },
	...conditionProperties.map((property) => ({
		...property,
		displayOptions: { show: { selection: ['filter'] } },
	})),
	{
		displayName: 'Dry Run',
		name: 'dryRun',
		type: 'boolean',
		default: true,
		description: 'Whether to only report which records would be affected, without writing',
		displayOptions: { show: { selection: ['all', 'filter'] } },
	},
	{ ...maxAffected, displayOptions: { show: { selection: ['all', 'filter'], dryRun: [false] } } },
];

type Assignment = { field: string; type?: 'string'; value?: unknown };

async function update(ctx: Ctx): Promise<INodeExecutionData[]> {
	const result = await write(ctx, (name, clause, p) => {
		const actions: string[] = [];
		for (const a of ctx.get<{ field?: Assignment[] }>('set', {}).field ?? []) {
			actions.push(`SET ${fieldRef(a.field)} = ${p.add(coerce(a.value, a.type))}`);
		}
		for (const field of ctx.get('unset', '').split(',')) {
			if (field.trim()) actions.push(`UNSET ${fieldRef(field)}`);
		}
		const changes = ctx.get<IDataObject>('changes', {});
		if (changes.replaceDocument) {
			actions.push(`REPLACE DOC ${p.add(coerce(changes.replaceDocument, 'json'))}`);
		}
		if (changes.note) actions.push(`NOTE ${p.add(changes.note)}`);
		if (changes.graph) {
			let graph = `GRAPH ${p.add(changes.graph)}`;
			if (changes.graphRequireMatch) graph += ' REQUIRE MATCH';
			if (changes.graphNoAuto) graph += ' NO AUTO';
			actions.push(graph);
		}
		if (!actions.length) throw ctx.fail('Nothing to change: set a field, a note or a graph');
		const version = changes.ifVersion ? ` IF VERSION ${int(changes.ifVersion, 'If Version', 1)}` : '';
		// UPDATE takes "ID $x" / "WHERE ..." between the scope and IF VERSION; ALL is the same.
		return `UPDATE ${name} ${clause}${version} ${actions.join(', ')}`;
	});
	return Array.isArray(result) ? result : anyItems(ctx, result as never);
}

async function remove(ctx: Ctx): Promise<INodeExecutionData[]> {
	const result = await write(ctx, (name, clause) => `DELETE FROM ${name} ${clause}`);
	if (Array.isArray(result)) return result;
	const deleted = Number(result.counts.deleted ?? result.counts.affected ?? 0);
	return [item(ctx, { deleted: deleted > 0, count: deleted })];
}

/** INSERT for all input items, `batchSize` records per statement (each statement is atomic). */
async function create(fn: IExecuteFunctions): Promise<INodeExecutionData[]> {
	const items = fn.getInputData();
	const out: INodeExecutionData[] = [];
	const size = int(fn.getNodeParameter('batchSize', 0, 1), 'Records per Statement', 1);
	for (let start = 0; start < items.length; start += size) {
		const batch = items.slice(start, start + size).map((_, n) => start + n);
		const uploads: Upload[] = [];
		try {
			const p = new Params();
			const records: string[] = [];
			const name = collectionName(context(fn, batch[0], 'Create Record'));
			for (const i of batch) {
				const ctx = context(fn, i, 'Create Record');
				if (collectionName(ctx) !== name) {
					throw ctx.fail('Records of one statement must go to the same collection');
				}
				const document = coerce(ctx.get('document'), 'json');
				const graph = String(ctx.get('graph', '') ?? '').trim();
				const requireMatch = ctx.get<boolean>('requireMatch', false);
				const noAuto = ctx.get<boolean>('noAuto', false);
				if (!graph && (requireMatch || noAuto)) {
					throw ctx.fail('Require Graph Match and Disable Generated Graph need a Graph text');
				}
				let record = `DOC ${p.add(document)} NOTE ${p.add(ctx.get('note'))}`;
				if (graph) {
					record += ` GRAPH ${p.add(graph)}`;
					if (requireMatch) record += ' REQUIRE MATCH';
					if (noAuto) record += ' NO AUTO';
				}
				if (ctx.get<boolean>('attachBinary', false)) {
					const upload = await uploadProperty(fn, i);
					uploads.push(upload.upload);
					record += ` BINARY STREAM ${p.add(upload.upload.reference)}${upload.compression}`;
				}
				records.push(record);
			}
			const r = await query(fn, p.statement(`INSERT INTO ${name} ${records.join(', ')}`), {
				itemIndex: batch[0],
				operation: 'Create Record',
			});
			const warnings = r.warnings.map((w) => `${w.code}: ${w.message}`);
			batch.forEach((i, n) =>
				out.push({
					json: { id: r.ids[n], ...(warnings.length && { _warnings: warnings }) },
					pairedItem: { item: i },
				}),
			);
		} catch (error) {
			for (const upload of uploads) await discard(fn, upload);
			if (!fn.continueOnFail()) {
				throw new NodeOperationError(fn.getNode(), error as Error, { itemIndex: batch[0] });
			}
			for (const i of batch) {
				out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
			}
		}
	}
	return out;
}

export const record: Resource = {
	name: 'Record',
	value: 'record',
	operations: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a record',
			description: 'Insert documents with their note, graph and optional file',
			properties: [
				MODEL_NOTICE,
				collection,
				documentProperty,
				noteProperty,
				graphProperty,
				{
					displayName: 'Attach File',
					name: 'attachBinary',
					type: 'boolean',
					default: false,
					description: 'Whether to store a binary property of the input item with the record',
				},
				{ ...binaryProperty, displayOptions: { show: { attachBinary: [true] } } },
				{ ...compressionProperty, displayOptions: { show: { attachBinary: [true] } } },
				{
					displayName: 'Require Graph Match',
					name: 'requireMatch',
					type: 'boolean',
					default: false,
					description: 'Whether to fail if a MATCH in the graph finds nothing',
				},
				{
					displayName: 'Disable Generated Graph',
					name: 'noAuto',
					type: 'boolean',
					default: false,
					description: 'Whether to skip the generated graph that complements a written Graph',
				},
				{
					displayName: 'Records per Statement',
					name: 'batchSize',
					type: 'number',
					typeOptions: { minValue: 1, maxValue: 1000 },
					default: 1,
					description:
						'Input items inserted together, atomically. A statement holds 1 MiB of text and 8 MiB of parameters.',
				},
			],
			runAll: create,
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete records',
			description: 'Delete by ID or by filter (filters run as a dry run by default)',
			properties: [collection, ...selection('Delete')],
			run: remove,
		},
		{
			name: 'Get',
			value: 'get',
			action: 'Get a record',
			description: 'Get one record by ID',
			properties: [collection, recordId, ...outputProperties],
			run: async (ctx) => {
				const p = new Params();
				const r = await ctx.send(
					p.statement(
						`GET FROM ${collectionName(ctx)} ID ${p.add(ctx.get('recordId'))}${returnClause(ctx)}`,
					),
				);
				// A missing record is a warning for the server, not an error.
				if (!r.rows.length) throw ctx.fail(r.warnings[0]?.message ?? 'Record not found');
				return recordItems(ctx, r);
			},
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many records',
			description: 'List or filter records',
			properties: [
				collection,
				scopeProperty,
				...paging,
				...conditionProperties,
				{
					displayName: 'Sort By',
					name: 'sortBy',
					type: 'string',
					default: '',
					placeholder: 'e.g. year or META.updated',
				},
				{
					displayName: 'Sort Direction',
					name: 'sortDirection',
					type: 'options',
					options: [
						{ name: 'Ascending', value: 'ASC' },
						{ name: 'Descending', value: 'DESC' },
					],
					default: 'ASC',
				},
				{
					displayName: 'Skip',
					name: 'skip',
					type: 'number',
					typeOptions: { minValue: 0 },
					default: 0,
				},
				...outputProperties,
			],
			run: getMany,
		},
		{
			name: 'Search',
			value: 'search',
			action: 'Search records by meaning',
			description: 'Search the notes by meaning and words, with filters and graph patterns',
			properties: [
				collection,
				scopeProperty,
				text('Search Text', 'searchText', 'e.g. politics on a desert world'),
				{
					displayName: 'Mode',
					name: 'searchMode',
					type: 'options',
					options: [
						{ name: 'Hybrid (Meaning and Words)', value: 'HYBRID' },
						{ name: 'Lexical (Words Only)', value: 'LEXICAL' },
						{ name: 'Vector (Meaning Only)', value: 'VECTOR' },
					],
					default: 'HYBRID',
				},
				{
					displayName: 'Limit',
					name: 'limit',
					type: 'number',
					typeOptions: { minValue: 1 },
					default: 50,
					description: 'Max number of results to return',
				},
				{
					displayName: 'Min Score',
					name: 'minScore',
					type: 'number',
					typeOptions: { minValue: 0, maxValue: 1, numberPrecision: 3 },
					default: 0,
				},
				{
					displayName: 'Top K',
					name: 'topK',
					type: 'number',
					typeOptions: { minValue: 1 },
					default: 100,
					description: 'Candidates considered by the vector search',
				},
				{
					displayName: 'Graph Match',
					name: 'graphMatch',
					type: 'string',
					default: '',
					placeholder: "e.g. (self)-[:WRITTEN_BY]->(:Author {name: 'Frank Herbert'})",
					description:
						'Cypher pattern. It is part of the statement: do not build it from untrusted data.',
				},
				{
					displayName: 'Use Derived Graph',
					name: 'withDerived',
					type: 'boolean',
					default: false,
					description:
						'Whether Graph Match also sees the HAS_FIELD links implied by active discovery rules',
				},
				...conditionProperties,
				...outputProperties,
			],
			run: search,
		},
		{
			name: 'Update',
			value: 'update',
			action: 'Update records',
			description: 'Change fields, note or graph by ID or by filter',
			properties: [
				collection,
				...selection('Update'),
				{
					displayName: 'Fields to Set',
					name: 'set',
					type: 'fixedCollection',
					typeOptions: { multipleValues: true },
					default: {},
					placeholder: 'Add Field',
					options: [
						{
							displayName: 'Field',
							name: 'field',
							values: [
								{
									displayName: 'Field',
									name: 'field',
									type: 'string',
									default: '',
									placeholder: 'e.g. year or author.name',
								},
								{
									displayName: 'Value Type',
									name: 'type',
									type: 'options',
									options: [
										{ name: 'Boolean', value: 'boolean' },
										{ name: 'JSON', value: 'json' },
										{ name: 'Null', value: 'null' },
										{ name: 'Number', value: 'number' },
										{ name: 'String', value: 'string' },
									],
									default: 'string',
								},
								{ displayName: 'Value', name: 'value', type: 'string', default: '' },
							],
						},
					],
				},
				{
					displayName: 'Fields to Remove',
					name: 'unset',
					type: 'string',
					default: '',
					placeholder: 'e.g. draft, author.nickname',
				},
				{
					displayName: 'Other Changes',
					name: 'changes',
					type: 'collection',
					default: {},
					placeholder: 'Add Change',
					options: [
						{
							displayName: 'Disable Generated Graph',
							name: 'graphNoAuto',
							type: 'boolean',
							default: false,
							description: 'Whether to skip the generated graph that complements the new graph',
						},
						{
							displayName: 'Graph',
							name: 'graph',
							type: 'string',
							default: '',
							placeholder: 'e.g. SET self:Novel',
							description: 'Replaces the graph data the record owns',
						},
						{
							displayName: 'If Version',
							name: 'ifVersion',
							type: 'number',
							default: 1,
							description: 'Change nothing unless the record is at this version',
						},
						{
							displayName: 'Note',
							name: 'note',
							type: 'string',
							default: '',
							description: 'Replaces the note',
						},
						{
							displayName: 'Replace Document',
							name: 'replaceDocument',
							type: 'json',
							default: '{}',
						},
						{
							displayName: 'Require Graph Match',
							name: 'graphRequireMatch',
							type: 'boolean',
							default: false,
							description: 'Whether to fail if a MATCH in the new graph finds nothing',
						},
					],
				},
			],
			run: update,
		},
	],
};
