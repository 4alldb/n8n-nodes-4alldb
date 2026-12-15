import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { int, Params } from '../query';
import { discard, download, serverInfo, upload, type Upload } from '../transport';
import {
	collection,
	collectionName,
	type Ctx,
	item,
	type Resource,
	summaryItem,
	text,
} from './common';

export const compressionProperty: INodeProperties = {
	displayName: 'Compression',
	name: 'compression',
	type: 'options',
	options: [
		{ name: 'Balanced', value: 'balanced' },
		{ name: 'Collection Default', value: '' },
		{ name: 'Fast', value: 'fast' },
		{ name: 'High', value: 'high' },
		{ name: 'None', value: 'none' },
		{ name: 'Ultra', value: 'ultra' },
	],
	default: '',
};

export const binaryProperty: INodeProperties = {
	displayName: 'Input Binary Field',
	name: 'binaryProperty',
	type: 'string',
	default: 'data',
	required: true,
	hint: 'Name of the binary property of the input item that holds the file',
};

const LEVELS = ['none', 'fast', 'balanced', 'high', 'ultra'];

const fileName = (name: string) =>
	// eslint-disable-next-line no-control-regex
	name.replace(/^.*[/\\]/, '').replace(/[\u0000-\u001f\u007f]/g, '') || 'file.bin';

/** Sends one binary property of an input item; the statement then refers to the upload. */
export async function uploadProperty(
	fn: IExecuteFunctions,
	i: number,
): Promise<{ upload: Upload; compression: string }> {
	const property = fn.getNodeParameter('binaryProperty', i) as string;
	const level = fn.getNodeParameter('compression', i, '') as string;
	const data = fn.helpers.assertBinaryData(i, property);
	let body: Buffer | NodeJS.ReadableStream;
	let size: number;
	if (data.id) {
		size = (await fn.helpers.getBinaryMetadata(data.id)).fileSize;
		body = await fn.helpers.getBinaryStream(data.id);
	} else {
		body = await fn.helpers.getBinaryDataBuffer(i, property);
		size = body.length;
	}
	// Refusing here avoids a broken pipe: the server answers before reading an oversized body.
	const { max_upload_bytes: max } = (await serverInfo(fn)).limits;
	if (size > max) {
		throw new NodeOperationError(
			fn.getNode(),
			`The file has ${size} bytes and the server accepts ${max} (http_max_upload_bytes)`,
			{ itemIndex: i },
		);
	}
	return {
		upload: await upload(fn, fileName(data.fileName ?? 'file.bin'), body, size, i),
		compression: LEVELS.includes(level) ? ` COMPRESSION ${level}` : '',
	};
}

const recordId = text('Record ID', 'recordId', 'e.g. 018f3c2e-7a41-7c3b-9d52-4e8a1b6f0c27');

async function fetchFile(ctx: Ctx) {
	const p = new Params();
	const name = collectionName(ctx);
	let statement = `FETCH BINARY FROM ${name} ID ${p.add(ctx.get('recordId'))}`;
	if (ctx.get<boolean>('partial', false)) {
		const start = int(ctx.get('start'), 'Start Byte');
		const end = int(ctx.get('end'), 'End Byte', start + 1);
		statement += ` RANGE ${start}..${end}`;
	}
	const { stream, headers } = await download(ctx.fn, p.statement(statement), ctx.i);
	const file = decodeURIComponent(String(headers['x-4alldb-name'] ?? '')) || 'file.bin';
	const property = ctx.get('outputProperty', 'data');
	const binary = await ctx.fn.helpers.prepareBinaryData(
		stream as never,
		file,
		String(headers['content-type']),
	);
	const warnings = headers['x-4alldb-warnings'];
	return [
		{
			...item(ctx, {
				fileName: file,
				hash: String(headers['x-4alldb-hash']),
				size: Number(headers['content-length']),
				...(warnings && { _warnings: String(warnings).split(',') }),
			}),
			binary: { [property]: binary },
		},
	];
}

export const binary: Resource = {
	name: 'Binary',
	value: 'binary',
	operations: [
		{
			name: 'Download',
			value: 'download',
			action: 'Download the file of a record',
			description: 'Stream the file stored in a record into a binary property',
			properties: [
				collection,
				recordId,
				{
					displayName: 'Put Output File in Field',
					name: 'outputProperty',
					type: 'string',
					default: 'data',
					required: true,
					hint: 'Name of the binary property that receives the file',
				},
				{
					displayName: 'Only a Byte Range',
					name: 'partial',
					type: 'boolean',
					default: false,
					description: 'Whether to download only part of the file',
				},
				{
					displayName: 'Start Byte',
					name: 'start',
					type: 'number',
					default: 0,
					displayOptions: { show: { partial: [true] } },
				},
				{
					displayName: 'End Byte (Excluded)',
					name: 'end',
					type: 'number',
					default: 1048576,
					displayOptions: { show: { partial: [true] } },
				},
			],
			run: fetchFile,
		},
		{
			name: 'Remove',
			value: 'remove',
			action: 'Remove the file of a record',
			description: 'Remove the stored file and its automatic metadata',
			properties: [collection, recordId],
			run: async (ctx) => {
				const p = new Params();
				const name = collectionName(ctx);
				return summaryItem(
					ctx,
					await ctx.send(p.statement(`UPDATE ${name} ID ${p.add(ctx.get('recordId'))} REMOVE BINARY`)),
				);
			},
		},
		{
			name: 'Set',
			value: 'set',
			action: 'Set the file of a record',
			description: 'Attach or replace the file of a record',
			properties: [collection, recordId, binaryProperty, compressionProperty],
			run: async (ctx) => {
				const name = collectionName(ctx);
				const sent = await uploadProperty(ctx.fn, ctx.i);
				try {
					const p = new Params();
					const id = p.add(ctx.get('recordId'));
					return summaryItem(
						ctx,
						await ctx.send(
							p.statement(
								`UPDATE ${name} ID ${id} BINARY STREAM ${p.add(sent.upload.reference)}${sent.compression}`,
							),
						),
					);
				} catch (error) {
					await discard(ctx.fn, sent.upload);
					throw new NodeOperationError(ctx.fn.getNode(), error as Error, { itemIndex: ctx.i });
				}
			},
		},
	],
};
