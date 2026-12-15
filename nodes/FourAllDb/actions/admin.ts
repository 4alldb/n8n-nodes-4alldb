// Tokens, administration and the enterprise resources.
import type { IDataObject, INodeProperties } from 'n8n-workflow';
import { ident, Params, type Statement } from '../query';
import { serverInfo } from '../transport';
import {
	anyItems,
	collection,
	collectionName,
	type Ctx,
	item,
	locator,
	notice,
	rowItems,
	type Operation,
	type Resource,
	summaryItem,
	text,
} from './common';

type Build = (ctx: Ctx, p: Params) => string;

const statement = (ctx: Ctx, build: Build): Statement => {
	const p = new Params();
	return p.statement(build(ctx, p));
};

const rows = (build: Build) => async (ctx: Ctx) =>
	rowItems(ctx, await ctx.send(statement(ctx, build)));

const done = (build: Build) => async (ctx: Ctx) =>
	summaryItem(ctx, await ctx.send(statement(ctx, build)));

const report = (build: Build) => async (ctx: Ctx) =>
	anyItems(ctx, await ctx.send(statement(ctx, build)));

const serverPath = (name: string, placeholder: string, displayName = 'Directory') =>
	text(displayName, name, placeholder, {
		description: 'Path on the 4allDB server, not on the n8n machine',
	});

const username = text('Username', 'username', 'e.g. ana');

const user = (ctx: Ctx) => ident(ctx.get('username'), 'username');

const password = text('Password', 'password', '', {
	typeOptions: { password: true },
	description: 'At least 12 characters. It is saved in the workflow unless it comes from a secret.',
});

const role: INodeProperties = {
	displayName: 'Role',
	name: 'role',
	type: 'options',
	options: [
		{ name: 'Admin', value: 'admin' },
		{ name: 'Read', value: 'read' },
		{ name: 'Write', value: 'write' },
	],
	default: 'read',
};

const roleOf = (ctx: Ctx) => ident(ctx.get('role'), 'role');

export const tokenResource: Resource = {
	name: 'Token',
	value: 'token',
	operations: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a token',
			description: 'Create an access token for a user',
			properties: [
				notice(
					'The secret is shown only once and stays in the execution data of this workflow.',
					'secretNotice',
				),
				{ ...username, default: 'admin' },
				{
					displayName: 'Expires At',
					name: 'expires',
					type: 'string',
					default: '',
					placeholder: 'e.g. 2027-01-01T00:00:00Z (empty = never)',
				},
			],
			run: rows((ctx, p) => {
				const expires = ctx.get('expires', '').trim();
				return `CREATE TOKEN FOR ${user(ctx)}${expires ? ` EXPIRES ${p.add(expires)}` : ''}`;
			}),
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many tokens',
			description: 'List tokens (never their secrets)',
			properties: [{ ...username, required: false, placeholder: 'e.g. ana (empty = all)' }],
			run: rows((ctx) => (ctx.get('username', '').trim() ? `SHOW TOKENS FOR ${user(ctx)}` : 'SHOW TOKENS')),
		},
		{
			name: 'Revoke',
			value: 'revoke',
			action: 'Revoke a token',
			description: 'Revoke a token by its ID',
			properties: [text('Token ID', 'tokenId', 'e.g. 018f3c2e-7a41-7c3b-9d52-4e8a1b6f0c27')],
			run: done((ctx, p) => `REVOKE TOKEN ${p.add(ctx.get('tokenId'))}`),
		},
	],
};

const simple = (
	name: string,
	value: string,
	action: string,
	text4ql: string,
	build = report,
): Operation => ({ name, value, action, description: action, properties: [], run: build(() => text4ql) });

export const adminResource: Resource = {
	name: 'Administration',
	value: 'administration',
	operations: [
		{
			name: 'Backup',
			value: 'backup',
			action: 'Back up the server',
			description: 'Write a consistent copy of the data to a directory of the server',
			properties: [serverPath('directory', 'e.g. /var/backups/4alldb/today')],
			run: report((ctx, p) => `BACKUP TO ${p.add(ctx.get('directory'))}`),
		},
		{
			name: 'Backup with Separate Binaries (Enterprise)',
			value: 'backupBinaries',
			action: 'Back up with separate binaries',
			description: 'Back up the database and the files to different places (Enterprise)',
			capability: 'external_binaries',
			properties: [
				serverPath('directory', 'e.g. /var/backups/4alldb/today'),
				serverPath('binaries', 'e.g. /mnt/files/backup', 'Binaries Directory or URL'),
			],
			run: report(
				(ctx, p) =>
					`BACKUP TO ${p.add(ctx.get('directory'))} BINARIES TO ${p.add(ctx.get('binaries'))}`,
			),
		},
		{
			name: 'Change Password',
			value: 'changePassword',
			action: 'Change a password',
			description: 'Change a password; changing your own breaks password credentials',
			properties: [{ ...username, default: 'admin' }, password],
			run: done((ctx, p) => `ALTER USER ${user(ctx)} SET PASSWORD ${p.add(ctx.get('password'))}`),
		},
		simple('Compact', 'compact', 'Free unused space', 'COMPACT'),
		{
			name: 'Export',
			value: 'export',
			action: 'Export records',
			description: 'Write records and files to a bundle directory of the server',
			properties: [
				serverPath('directory', 'e.g. /var/backups/export'),
				{
					displayName: 'Collections',
					name: 'collections',
					type: 'string',
					default: '',
					placeholder: 'e.g. books, films (empty = all)',
				},
			],
			run: report((ctx, p) => {
				const names = ctx
					.get('collections', '')
					.split(',')
					.filter((c) => c.trim())
					.map((c) => ident(c, 'collection'))
					.join(', ');
				return `EXPORT ${names && `${names} `}TO ${p.add(ctx.get('directory'))}`;
			}),
		},
		{
			name: 'Import',
			value: 'import',
			action: 'Import records',
			description: 'Load a bundle written by Export',
			properties: [
				serverPath('directory', 'e.g. /var/backups/export'),
				{
					displayName: 'Dry Run',
					name: 'dryRun',
					type: 'boolean',
					default: true,
					description: 'Whether to only check the bundle, without writing',
				},
			],
			run: report(
				(ctx, p) =>
					`IMPORT FROM ${p.add(ctx.get('directory'))}${ctx.get('dryRun') ? ' DRY RUN' : ''}`,
			),
		},
		{
			name: 'Reindex',
			value: 'reindex',
			action: 'Rebuild the vectors',
			description: 'Rebuild the vectors of the notes',
			properties: [
				{
					displayName: 'Collection',
					name: 'reindexCollection',
					type: 'string',
					default: '',
					placeholder: 'e.g. books (empty = all)',
				},
			],
			run: report((ctx) => {
				const name = ctx.get('reindexCollection', '').trim();
				return name ? `REINDEX ${ident(name, 'collection')}` : 'REINDEX';
			}),
		},
		{
			name: 'Server Help',
			value: 'help',
			action: 'Get the 4QL help of the server',
			description: 'Syntax and example of a statement',
			properties: [
				{
					displayName: 'Topic',
					name: 'topic',
					type: 'string',
					default: '',
					placeholder: 'e.g. FIND (empty = all topics)',
				},
			],
			run: report((ctx) => {
				const words = ctx.get('topic', '').split(/\s+/).filter(Boolean);
				return ['HELP', ...words.map((w) => ident(w, 'topic'))].join(' ');
			}),
		},
		{
			name: 'Server Info',
			value: 'serverInfo',
			action: 'Get server information',
			description: 'Version, edition, user, capabilities and limits',
			properties: [],
			run: async (ctx) => [item(ctx, (await serverInfo(ctx.fn)) as unknown as IDataObject)],
		},
		simple('Slow Statements', 'slow', 'Get the slow statements', 'SHOW SLOW'),
		simple('Stats', 'stats', 'Get server statistics', 'STATS'),
	],
};

const database = locator('Database', 'databaseName', 'getDatabases', 'e.g. sales');

const databaseName = (ctx: Ctx) => ident(ctx.get('databaseName'), 'database');

export const databaseResource: Resource = {
	name: 'Database (Enterprise)',
	value: 'database',
	operations: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a database',
			description: 'Create a database',
			capability: 'databases',
			properties: [text('Name', 'name', 'e.g. sales')],
			run: done((ctx) => `CREATE DATABASE ${ident(ctx.get('name'), 'database')}`),
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete a database',
			description: 'Delete a database and everything in it',
			capability: 'databases',
			properties: [database, text('Type the Name to Confirm', 'confirm', 'e.g. sales')],
			run: done((ctx) => {
				const name = databaseName(ctx);
				if (ctx.get('confirm') !== name) {
					throw ctx.fail(`Type "${name}" in the confirmation field to delete the database`);
				}
				return `DROP DATABASE ${name} CONFIRM '${name}'`;
			}),
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many databases',
			description: 'List the databases',
			capability: 'databases',
			properties: [],
			run: rows(() => 'SHOW DATABASES'),
		},
	],
};

export const userResource: Resource = {
	name: 'User (Enterprise)',
	value: 'user',
	operations: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a user',
			description: 'Create a user with a global role',
			capability: 'users',
			properties: [username, password, role],
			run: done(
				(ctx, p) =>
					`CREATE USER ${user(ctx)} PASSWORD ${p.add(ctx.get('password'))} ROLE ${roleOf(ctx)}`,
			),
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete a user',
			description: 'Delete a user',
			capability: 'users',
			properties: [username],
			run: done((ctx) => `DROP USER ${user(ctx)}`),
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many users',
			description: 'List the users',
			capability: 'users',
			properties: [],
			run: rows(() => 'SHOW USERS'),
		},
		{
			name: 'Grant',
			value: 'grant',
			action: 'Grant access to a database',
			description: 'Give a user a role on one database',
			capability: 'users',
			properties: [username, database, role],
			run: done(
				(ctx) => `GRANT ${roleOf(ctx)} ON DATABASE ${databaseName(ctx)} TO ${user(ctx)}`,
			),
		},
		{
			name: 'Revoke',
			value: 'revoke',
			action: 'Revoke access to a database',
			description: 'Remove the role a user has on one database',
			capability: 'users',
			properties: [username, database],
			run: done((ctx) => `REVOKE ON DATABASE ${databaseName(ctx)} FROM ${user(ctx)}`),
		},
		{
			name: 'Set Role',
			value: 'setRole',
			action: 'Set the role of a user',
			description: 'Change the global role of a user',
			capability: 'users',
			properties: [username, role],
			run: done((ctx) => `ALTER USER ${user(ctx)} SET ROLE ${roleOf(ctx)}`),
		},
	],
};

const maskName = text('Mask Name', 'maskName', 'e.g. order_rules');

export const maskResource: Resource = {
	name: 'Mask (Enterprise)',
	value: 'mask',
	operations: [
		{
			name: 'Check',
			value: 'check',
			action: 'Check the records against the masks',
			description: 'Report the records that break the masks',
			capability: 'masks',
			properties: [collection],
			run: report((ctx) => `CHECK MASK ON ${collectionName(ctx)}`),
		},
		{
			name: 'Create',
			value: 'create',
			action: 'Create a mask',
			description: 'Add rules the documents of a collection must follow',
			capability: 'masks',
			properties: [
				maskName,
				collection,
				text('Rules', 'rules', 'e.g. number integer REQUIRED, KEY (number), total decimal(12,2)', {
					typeOptions: { rows: 4 },
					description:
						'The rules between the parentheses of CREATE MASK. Do not build them from untrusted data.',
				}),
			],
			run: done(
				(ctx) =>
					`CREATE MASK ${ident(ctx.get('maskName'), 'mask')} ON ${collectionName(ctx)} (${ctx.get('rules')})`,
			),
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete a mask',
			description: 'Delete a mask',
			capability: 'masks',
			properties: [maskName, collection],
			run: done(
				(ctx) => `DROP MASK ${ident(ctx.get('maskName'), 'mask')} ON ${collectionName(ctx)}`,
			),
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many masks',
			description: 'List the masks of a collection',
			capability: 'masks',
			properties: [collection],
			run: rows((ctx) => `SHOW MASKS ON ${collectionName(ctx)}`),
		},
	],
};

export const dumpResource: Resource = {
	name: 'Dump (Enterprise)',
	value: 'dump',
	operations: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a dump',
			description: 'Write a .4ql dump with the files to a directory of the server',
			capability: 'dump',
			properties: [
				notice('A dump holds password and token hashes: treat it as a secret.', 'dumpNotice'),
				serverPath('directory', 'e.g. /var/backups/dump'),
				{
					displayName: 'Content',
					name: 'content',
					type: 'options',
					options: [
						{ name: 'All Databases', value: 'all' },
						{ name: 'Chosen Collections', value: 'collections' },
						{ name: 'Current Database', value: 'current' },
					],
					default: 'current',
				},
				{
					displayName: 'Collections',
					name: 'collections',
					type: 'string',
					default: '',
					placeholder: 'e.g. books, films',
					displayOptions: { show: { content: ['collections'] } },
				},
			],
			run: report((ctx, p) => {
				const content = ctx.get('content', 'current');
				let what = '';
				if (content === 'all') what = 'ALL DATABASES ';
				if (content === 'collections') {
					what = `${ctx
						.get('collections', '')
						.split(',')
						.map((c) => ident(c, 'collection'))
						.join(', ')} `;
				}
				return `DUMP ${what}TO ${p.add(ctx.get('directory'))}`;
			}),
		},
	],
};
