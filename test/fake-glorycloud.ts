import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach } from 'vitest';

/** What the local stand-in for the GloryCloud API answers with. */
export interface Reply {
	status: number;
	body: string;
	delayMs?: number;
}

/** One request the stand-in received. */
export interface Received {
	method?: string;
	path?: string;
	apiKey?: string | string[];
	contentType?: string;
	body: unknown;
}

/** The stand-in's address, what it received and what it answers next. */
export interface FakeGloryCloud {
	baseUrl: string;
	received: Received[];
	reply: Reply;
}

/** `data` of a successful search. */
export const DATA = {
	requestId: '617582304539287553',
	engine: 'google_search',
	resultCount: 1,
	result: { organic: [{ title: 'Coffee', link: 'https://example.com/coffee' }] },
};

/** Builds a JSON answer with the given HTTP status. */
export function json(status: number, body: unknown): Reply {
	return { status, body: JSON.stringify(body) };
}

/**
 * Runs a local HTTP server in place of the GloryCloud API for the tests in the calling file, so
 * the tools send real requests. Every test starts with an empty request list and a successful
 * answer.
 */
export function useFakeGloryCloud(): FakeGloryCloud {
	const fake: FakeGloryCloud = { baseUrl: '', received: [], reply: json(200, {}) };
	let server: Server;

	beforeAll(async () => {
		server = createServer(async (req, res) => {
			let raw = '';
			for await (const chunk of req) raw += chunk;
			fake.received.push({
				method: req.method,
				path: req.url,
				apiKey: req.headers['x-api-key'],
				contentType: req.headers['content-type'],
				body: JSON.parse(raw),
			});
			const { status, body, delayMs } = fake.reply;
			const send = () => res.writeHead(status, { 'Content-Type': 'application/json' }).end(body);
			if (delayMs) setTimeout(send, delayMs);
			else send();
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		fake.baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterAll(() => {
		server.closeAllConnections();
		server.close();
	});

	beforeEach(() => {
		fake.received.length = 0;
		fake.reply = json(200, { code: 0, msg: 'success', data: DATA });
	});

	return fake;
}
