// Evidence log: status, checkpoints, integrity checks and offline-verifiable proofs (4alldb 0.4.0).
import type { INodeProperties } from 'n8n-workflow';
import { Params, ident, int, projection } from '../query';
import {
	collection,
	collectionName,
	conditionOf,
	conditionProperties,
	evidenceItem,
	type Resource,
	text,
} from './common';

const optionalCollection: INodeProperties = text(
	'Collection',
	'collectionName',
	'e.g. books (empty = all collections)',
	{ required: false },
);

export const evidenceResource: Resource = {
	name: 'Evidence',
	value: 'evidence',
	operations: [
		{
			name: 'Get Status',
			value: 'status',
			action: 'Get the evidence log status',
			description:
				'Counters of the Merkle log plus extra.evidence with the public key, root and latest checkpoint',
			properties: [],
			run: async (ctx) => evidenceItem(ctx, await ctx.send(new Params().statement('EVIDENCE STATUS'))),
		},
		{
			name: 'Create Checkpoint',
			value: 'checkpoint',
			action: 'Sign an evidence checkpoint',
			description: 'Sign the current root with the ML-DSA-65 key (admin; reuses one at this size)',
			properties: [],
			run: async (ctx) =>
				evidenceItem(ctx, await ctx.send(new Params().statement('EVIDENCE CHECKPOINT'))),
		},
		{
			name: 'Check',
			value: 'check',
			action: 'Verify the evidence log',
			description: 'Recompute each record hash and the whole tree, reporting divergences (admin)',
			properties: [optionalCollection],
			run: async (ctx) => {
				const name = String(ctx.get('collectionName', '')).trim();
				const coll = name ? ident(name, 'collection') : '';
				return evidenceItem(
					ctx,
					await ctx.send(new Params().statement(`EVIDENCE CHECK${coll ? ` ${coll}` : ''}`)),
				);
			},
		},
		{
			name: 'Prove Record',
			value: 'proveRecord',
			action: 'Prove a record existed',
			description:
				'Return an inclusion bundle (extra.evidence) for the record; With Payload also proves its content',
			properties: [
				collection,
				text('Record ID', 'recordId', 'e.g. 018f3c2e-7a41-7c3b-9d52-4e8a1b6f0c27'),
				{
					displayName: 'With Payload',
					name: 'withPayload',
					type: 'boolean',
					default: false,
					description: 'Whether to include the content so the verifier recomputes the hash',
				},
			],
			run: async (ctx) => {
				const p = new Params();
				const stmt = `PROVE RECORD FROM ${collectionName(ctx)} ID ${p.add(ctx.get('recordId'))}${ctx.get('withPayload') ? ' WITH PAYLOAD' : ''}`;
				return evidenceItem(ctx, await ctx.send(p.statement(stmt)));
			},
		},
		{
			name: 'Prove Absence',
			value: 'proveAbsence',
			action: 'Prove a record was deleted',
			description: 'Return a tombstone bundle (extra.evidence) for a deleted record',
			properties: [collection, text('Record ID', 'recordId', 'e.g. 018f3c2e-7a41-7c3b-9d52-4e8a1b6f0c27')],
			run: async (ctx) => {
				const p = new Params();
				const stmt = `PROVE ABSENCE RECORD FROM ${collectionName(ctx)} ID ${p.add(ctx.get('recordId'))}`;
				return evidenceItem(ctx, await ctx.send(p.statement(stmt)));
			},
		},
		{
			name: 'Prove Find',
			value: 'proveFind',
			action: 'Prove the records of a query',
			description:
				'Run FIND and return its rows with one inclusion bundle (extra.evidence) per row, at most 100',
			properties: [
				collection,
				...conditionProperties,
				{
					displayName: 'Limit',
					name: 'limit',
					type: 'number',
					typeOptions: { minValue: 1 },
					default: 50,
					description: 'Max number of results to return',
				},
				text('Return Fields', 'fields', 'e.g. ID, DOC.title, NOTE (empty = server default)', {
					required: false,
				}),
				{
					displayName: 'With Payload',
					name: 'withPayload',
					type: 'boolean',
					default: false,
					description: 'Whether to include the content so the verifier recomputes the hashes',
				},
			],
			run: async (ctx) => {
				const p = new Params();
				const filter = conditionOf(ctx, p);
				const limit = int(ctx.get('limit', 50), 'Limit', 1);
				const fields = String(ctx.get('fields', '')).trim();
				const stmt =
					`PROVE FIND IN ${collectionName(ctx)}` +
					`${filter && ` WHERE ${filter}`}` +
					`${fields && ` RETURN ${projection(fields.split(','))}`}` +
					` LIMIT ${limit}` +
					`${ctx.get('withPayload') ? ' WITH PAYLOAD' : ''}`;
				return evidenceItem(ctx, await ctx.send(p.statement(stmt)));
			},
		},
	],
};
