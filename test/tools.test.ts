import type { StructuredTool } from '@langchain/core/tools';
import { afterEach, describe, expect, it } from 'vitest';
import {
	type GloryCloudToolParams,
	GloryCloudError,
	GloryCloudImageSearch,
	GloryCloudMapsSearch,
	GloryCloudNewsSearch,
	GloryCloudShoppingSearch,
	GloryCloudWebSearch,
	createGloryCloudTools,
} from '../src/index';
import { DATA, json, useFakeGloryCloud } from './fake-glorycloud';

/** Lets one test table hold tools whose inputs differ. */
type ToolClass = new (params: GloryCloudToolParams) => StructuredTool;

const fake = useFakeGloryCloud();

afterEach(() => {
	delete process.env.GLORYCLOUD_API_KEY;
});

describe('request', () => {
	it('sends only the query when nothing else is filled in', async () => {
		await new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl }).invoke({
			query: 'coffee',
		});

		expect(fake.received).toEqual([
			{
				method: 'POST',
				path: '/api/serp/google_search',
				apiKey: 'test-key',
				contentType: 'application/json',
				body: { query: 'coffee' },
			},
		]);
	});

	it('puts location, domain and page under options', async () => {
		await new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl }).invoke({
			query: 'coffee',
			maxResults: 5,
			language: 'en',
			location: 'California,United States',
			domain: 'co.uk',
			page: 2,
		});

		expect(fake.received[0].body).toEqual({
			query: 'coffee',
			maxResults: 5,
			language: 'en',
			options: { location: 'California,United States', domain: 'co.uk', page: 2 },
		});
	});

	it.each<[string, ToolClass, string]>([
		['image', GloryCloudImageSearch, '/api/serp/google_image'],
		['shopping', GloryCloudShoppingSearch, '/api/serp/google_shopping'],
		['news', GloryCloudNewsSearch, '/api/serp/google_news'],
	])('sends the %s search to its own path', async (_name, Tool, path) => {
		await new Tool({ apiKey: 'test-key', baseUrl: fake.baseUrl }).invoke({ query: 'cat' });

		expect(fake.received[0]).toMatchObject({ path, body: { query: 'cat' } });
	});

	it('sends the news time range as an option', async () => {
		await new GloryCloudNewsSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl }).invoke({
			query: 'ai',
			timeRange: '7d',
		});

		expect(fake.received[0].body).toEqual({ query: 'ai', options: { timeRange: '7d' } });
	});

	it('sends the maps country at the top level and the other filters as options', async () => {
		await new GloryCloudMapsSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl }).invoke({
			query: 'cafe',
			maxResults: 20,
			language: 'en',
			country: 'us',
			latitude: 40.7128,
			longitude: -74.006,
			zoomLevel: 12,
			fetchLimit: 15,
			minRating: 4.5,
			openNow: true,
			includeDetails: false,
			pageToken: 'tok-1',
		});

		expect(fake.received[0]).toMatchObject({
			path: '/api/serp/google_maps',
			body: {
				query: 'cafe',
				maxResults: 20,
				language: 'en',
				country: 'us',
				options: {
					latitude: 40.7128,
					longitude: -74.006,
					zoomLevel: 12,
					fetchLimit: 15,
					minRating: 4.5,
					openNow: true,
					includeDetails: false,
					pageToken: 'tok-1',
				},
			},
		});
	});

	it('reads the API key from GLORYCLOUD_API_KEY when none is passed', async () => {
		process.env.GLORYCLOUD_API_KEY = 'env-key';

		await new GloryCloudWebSearch({ baseUrl: fake.baseUrl }).invoke({ query: 'coffee' });

		expect(fake.received[0].apiKey).toBe('env-key');
	});

	it('refuses to start without an API key', () => {
		expect(() => new GloryCloudWebSearch({ baseUrl: fake.baseUrl })).toThrow(/GLORYCLOUD_API_KEY/);
	});

	it('accepts a base URL with a trailing slash', async () => {
		await new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: `${fake.baseUrl}/` }).invoke({
			query: 'coffee',
		});

		expect(fake.received[0].path).toBe('/api/serp/google_search');
	});

	it.each<[string, ToolClass, Record<string, unknown>]>([
		['more than 100 web results', GloryCloudWebSearch, { query: 'x', maxResults: 101 }],
		['more than 40 places', GloryCloudMapsSearch, { query: 'x', maxResults: 41 }],
		['an unknown news time range', GloryCloudNewsSearch, { query: 'x', timeRange: '2d' }],
		['a blank query', GloryCloudWebSearch, { query: '' }],
	])('rejects %s without calling GloryCloud', async (_name, Tool, input) => {
		const tool = new Tool({ apiKey: 'test-key', baseUrl: fake.baseUrl });

		await expect(tool.invoke(input)).rejects.toThrow();
		expect(fake.received).toHaveLength(0);
	});
});

describe('response', () => {
	it('returns the data object as JSON text', async () => {
		const text = await new GloryCloudWebSearch({
			apiKey: 'test-key',
			baseUrl: fake.baseUrl,
		}).invoke({
			query: 'coffee',
		});

		expect(JSON.parse(text)).toEqual(DATA);
	});

	it('throws the GloryCloud code, message and request ID', async () => {
		fake.reply = json(403, {
			code: 1506,
			msg: 'quota exhausted',
			data: { requestId: '617582304539287554' },
		});

		const error = await new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl })
			.invoke({ query: 'coffee' })
			.catch((e: unknown) => e);

		expect(error).toBeInstanceOf(GloryCloudError);
		expect(error).toMatchObject({ code: 1506, requestId: '617582304539287554', status: 403 });
		expect((error as Error).message).toContain('1506');
		expect((error as Error).message).toContain('quota exhausted');
		expect((error as Error).message).toContain('617582304539287554');
	});

	it('warns that a timed-out search may still be charged', async () => {
		fake.reply = json(504, { code: 1517, msg: 'search timeout', data: { requestId: '7' } });

		await expect(
			new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl }).invoke({
				query: 'coffee',
			}),
		).rejects.toThrow(/charged/);
	});

	it('treats a non-zero code as an error even with HTTP 200', async () => {
		fake.reply = json(200, { code: 1590, msg: 'internal error', data: { requestId: '8' } });

		await expect(
			new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl }).invoke({
				query: 'coffee',
			}),
		).rejects.toMatchObject({ code: 1590, requestId: '8', status: 200 });
	});

	it('reports the HTTP status when the answer is not GloryCloud JSON', async () => {
		fake.reply = { status: 502, body: '<html>Bad gateway</html>' };

		const error = await new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl })
			.invoke({ query: 'coffee' })
			.catch((e: unknown) => e);

		expect(error).toBeInstanceOf(GloryCloudError);
		expect(error).toMatchObject({ code: undefined, status: 502 });
		expect((error as Error).message).toContain('HTTP 502');
	});

	it('stops waiting after the timeout and warns that the search may be charged', async () => {
		fake.reply = { ...json(200, { code: 0, msg: 'success', data: DATA }), delayMs: 2000 };
		const started = Date.now();

		await expect(
			new GloryCloudWebSearch({ apiKey: 'test-key', baseUrl: fake.baseUrl, timeout: 100 }).invoke({
				query: 'coffee',
			}),
		).rejects.toThrow(/charged/);
		expect(Date.now() - started).toBeLessThan(1500);
	});
});

describe('createGloryCloudTools', () => {
	it('returns the five searches sharing one API key', async () => {
		const tools = createGloryCloudTools({ apiKey: 'shared-key', baseUrl: fake.baseUrl });

		for (const tool of tools) await tool.invoke({ query: 'x' });

		expect(tools.map((tool) => tool.name)).toEqual([
			'glorycloud_web_search',
			'glorycloud_image_search',
			'glorycloud_shopping_search',
			'glorycloud_news_search',
			'glorycloud_maps_search',
		]);
		expect(fake.received.map((r) => [r.path, r.apiKey])).toEqual([
			['/api/serp/google_search', 'shared-key'],
			['/api/serp/google_image', 'shared-key'],
			['/api/serp/google_shopping', 'shared-key'],
			['/api/serp/google_news', 'shared-key'],
			['/api/serp/google_maps', 'shared-key'],
		]);
	});
});
