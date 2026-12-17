// Discovery, derived rules and secret guard administration (4alldb 0.4.0).
import type { INodeProperties } from 'n8n-workflow';
import { ident, indexPath, int, Params } from '../query';
import {
	anyItems,
	collection,
	collectionName,
	evidenceItem,
	type Ctx,
	type Resource,
	text,
} from './common';

const KINDS = [
	'entity',
	'property',
	'identifier',
	'date',
	'reference',
	'text',
	'dependency',
	'cooccurrence',
	'anomaly',
	'burst',
	'community',
	'hotspot',
	'link',
	'bridge',
	'topic',
	'affinity',
	'duplicate',
];

const optionalCollection: INodeProperties = text(
	'Collection',
	'collectionName',
	'e.g. books (empty = all collections)',
	{ required: false },
);

const optionalName = (ctx: Ctx) => {
	const name = String(ctx.get('collectionName', '')).trim();
	return name ? ident(name, 'collection') : '';
};

const topClause = (ctx: Ctx) => {
	const raw = ctx.get('top', 0);
	const top = Number(raw);
	if (!top) return '';
	return ` TOP ${int(top, 'Top', 1)}`;
};

const topOption: INodeProperties = {
	displayName: 'Top',
	name: 'top',
	type: 'number',
	typeOptions: { minValue: 0 },
	default: 0,
	description: 'Max rows (0 = server default)',
};

const path = (name: string, displayName: string, placeholder: string): INodeProperties =>
	text(displayName, name, placeholder);

export const discoveryResource: Resource = {
	name: 'Discovery',
	value: 'discovery',
	operations: [
		{
			name: 'Discover',
			value: 'discover',
			action: 'Discover patterns in a collection',
			description:
				'Report entities, properties, dependencies, communities, topics, duplicates and other insights (statistics only)',
			properties: [
				optionalCollection,
				{
					displayName: 'Kind',
					name: 'kind',
					type: 'options',
					options: [
						{ name: 'All Kinds', value: 'all' },
						...KINDS.map((kind) => ({ name: kind[0].toUpperCase() + kind.slice(1), value: kind })),
					],
					default: 'all',
				},
				topOption,
			],
			run: async (ctx) => {
				const kind = String(ctx.get('kind', 'all'));
				if (kind !== 'all' && !KINDS.includes(kind)) throw ctx.fail(`Unknown kind "${kind}"`);
				const name = optionalName(ctx);
				const stmt = [
					'DISCOVER',
					name && `ON ${name}`,
					kind !== 'all' && `KIND ${ident(kind, 'kind')}`,
					topClause(ctx),
				]
					.filter(Boolean)
					.join(' ')
					.replace(/\s+/g, ' ');
				return anyItems(ctx, await ctx.send(new Params().statement(stmt)));
			},
		},
		{
			name: 'Related To',
			value: 'related',
			action: 'Find records related to a record',
			description: 'List the records that share entities with one record, rarest first',
			properties: [
				collection,
				text('Record ID', 'recordId', 'e.g. 018f3c2e-7a41-7c3b-9d52-4e8a1b6f0c27'),
				topOption,
			],
			run: async (ctx) => {
				const p = new Params();
				const stmt = `RELATED TO ${collectionName(ctx)} ID ${p.add(ctx.get('recordId'))}${topClause(ctx)}`;
				return anyItems(ctx, await ctx.send(p.statement(stmt)));
			},
		},
		{
			name: 'Prove Insight',
			value: 'proveInsight',
			action: 'Prove a discovered insight',
			description:
				'Commit an insight row to the evidence log (write role) and return its L2d bundle in extra.evidence',
			properties: [
				collection,
				text('Insight ID', 'insightId', 'ID of a row returned by Discover or Show Graph Rules'),
			],
			run: async (ctx) => {
				const p = new Params();
				const stmt = `PROVE INSIGHT ${p.add(ctx.get('insightId'))} ON ${collectionName(ctx)}`;
				return evidenceItem(ctx, await ctx.send(p.statement(stmt)));
			},
		},
		{
			name: 'Show Graph Rules',
			value: 'showRules',
			action: 'List the graph rules',
			description: 'List the entity, property and other rules the engine inferred',
			properties: [optionalCollection],
			run: async (ctx) => {
				const name = optionalName(ctx);
				return anyItems(
					ctx,
					await ctx.send(new Params().statement(`SHOW GRAPH RULES${name ? ` ON ${name}` : ''}`)),
				);
			},
		},
		{
			name: 'Derive Status',
			value: 'deriveStatus',
			action: 'Get the derived layer status',
			description: 'Mode, queued changes, processed changes and number of rules',
			properties: [],
			run: async (ctx) =>
				anyItems(ctx, await ctx.send(new Params().statement('DERIVE STATUS'))),
		},
		{
			name: 'Derive Rebuild',
			value: 'deriveRebuild',
			action: 'Rebuild the derived layer',
			description: 'Forget the unpinned history and evaluate the rules again (admin)',
			properties: [optionalCollection],
			run: async (ctx) => {
				const name = optionalName(ctx);
				return anyItems(
					ctx,
					await ctx.send(
						new Params().statement(`DERIVE REBUILD${name ? ` ${name}` : ''}`),
					),
				);
			},
		},
		{
			name: 'Pin Graph Rule',
			value: 'pinRule',
			action: 'Pin a graph rule',
			description: 'Keep a field as an active entity rule regardless of the statistics (admin)',
			properties: [collection, path('rulePath', 'Rule Path', 'e.g. author or author.name')],
			run: async (ctx) =>
				anyItems(
					ctx,
					await ctx.send(
						new Params().statement(
							`PIN GRAPH RULE ${indexPath(ctx.get('rulePath'))} ON ${collectionName(ctx)}`,
						),
					),
				),
		},
		{
			name: 'Drop Graph Rule',
			value: 'dropRule',
			action: 'Drop a graph rule',
			description: 'Retire a rule for good, whatever the statistics say (admin)',
			properties: [collection, path('rulePath', 'Rule Path', 'e.g. author or author.name')],
			run: async (ctx) =>
				anyItems(
					ctx,
					await ctx.send(
						new Params().statement(
							`DROP GRAPH RULE ${indexPath(ctx.get('rulePath'))} ON ${collectionName(ctx)}`,
						),
					),
				),
		},
		{
			name: 'Regenerate Graph',
			value: 'regenerateGraph',
			action: 'Regenerate the generated graph',
			description: 'Rewrite the generated graph of stored records with today\'s rules (admin)',
			properties: [optionalCollection],
			run: async (ctx) => {
				const name = optionalName(ctx);
				return anyItems(
					ctx,
					await ctx.send(
						new Params().statement(`REGENERATE GRAPH${name ? ` ON ${name}` : ''}`),
					),
				);
			},
		},
		{
			name: 'Mark Secret',
			value: 'markSecret',
			action: 'Mark a field as secret',
			description: 'Stop a field from reaching the generated graph, derived layer and insights (admin)',
			properties: [collection, path('secretPath', 'Field Path', 'e.g. password or author.token')],
			run: async (ctx) =>
				anyItems(
					ctx,
					await ctx.send(
						new Params().statement(
							`MARK SECRET ${collectionName(ctx)} (${indexPath(ctx.get('secretPath'))})`,
						),
					),
				),
		},
		{
			name: 'Unmark Secret',
			value: 'unmarkSecret',
			action: 'Unmark a field as secret',
			description: 'Allow a field to be read again by derived features (admin)',
			properties: [collection, path('secretPath', 'Field Path', 'e.g. password or author.token')],
			run: async (ctx) =>
				anyItems(
					ctx,
					await ctx.send(
						new Params().statement(
							`UNMARK SECRET ${collectionName(ctx)} (${indexPath(ctx.get('secretPath'))})`,
						),
					),
				),
		},
		{
			name: 'Show Secrets',
			value: 'showSecrets',
			action: 'List the secret fields',
			description: 'List the marked and detected secret paths (never their values)',
			properties: [optionalCollection],
			run: async (ctx) => {
				const name = optionalName(ctx);
				return anyItems(
					ctx,
					await ctx.send(new Params().statement(`SHOW SECRETS${name ? ` ON ${name}` : ''}`)),
				);
			},
		},
	],
};
