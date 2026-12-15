import type {
	IAuthenticate,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class FourAllDbApi implements ICredentialType {
	name = 'fourAllDbApi';

	displayName = '4allDB API';

	icon: Icon = {
		light: 'file:../nodes/FourAllDb/4alldb.svg',
		dark: 'file:../nodes/FourAllDb/4alldb.dark.svg',
	};

	documentationUrl = 'https://github.com/4alldb/n8n-nodes-4alldb#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Server URL',
			name: 'url',
			type: 'string',
			default: 'https://localhost:16181',
			placeholder: 'e.g. https://db.example.com:16181',
			required: true,
			description:
				'Address of the 4allDB HTTP API. The server needs "http_port" set (suggested 16181); it is off by default. n8n Cloud needs a public HTTPS address.',
		},
		{
			displayName: 'Authentication',
			name: 'authentication',
			type: 'options',
			options: [
				{ name: 'Access Token', value: 'token' },
				{ name: 'Username and Password', value: 'password' },
			],
			default: 'token',
		},
		{
			displayName: 'Create a token with: 4alldb -c "CREATE TOKEN FOR admin". The secret is shown only once.',
			name: 'howToNotice',
			type: 'notice',
			default: '',
			displayOptions: { show: { authentication: ['token'] } },
		},
		{
			displayName: 'Access Token',
			name: 'token',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			displayOptions: { show: { authentication: ['token'] } },
		},
		{
			displayName: 'Username',
			name: 'user',
			type: 'string',
			default: 'admin',
			displayOptions: { show: { authentication: ['password'] } },
		},
		{
			displayName: 'Password',
			name: 'password',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			displayOptions: { show: { authentication: ['password'] } },
		},
		{
			displayName: 'Database',
			name: 'database',
			type: 'string',
			default: 'default',
			description: 'Any value other than "default" requires 4allDB Enterprise',
		},
		{
			displayName: 'Message Language',
			name: 'language',
			type: 'options',
			options: [
				{ name: 'English (en-US)', value: 'en-US' },
				{ name: 'Português (pt-BR)', value: 'pt-BR' },
			],
			default: 'en-US',
			description: 'Language of the error messages and hints sent by the server',
		},
		{
			displayName: 'Ignore SSL Issues (Insecure)',
			name: 'ignoreSslIssues',
			type: 'boolean',
			default: false,
			description:
				'Whether to accept any certificate. For your own certificate authority prefer setting NODE_EXTRA_CA_CERTS on the n8n server.',
		},
	];

	authenticate: IAuthenticate = async (credentials, requestOptions) => {
		const authorization =
			credentials.authentication === 'password'
				? `Basic ${Buffer.from(`${credentials.user}:${credentials.password}`).toString('base64')}`
				: `Bearer ${String(credentials.token).trim()}`;
		requestOptions.headers = { ...requestOptions.headers, Authorization: authorization };
		return requestOptions;
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.url.replace(/\\/+$/, "")}}',
			url: '/v1/server',
			skipSslCertificateValidation: '={{$credentials.ignoreSslIssues}}',
		},
	};
}
