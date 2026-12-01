import type { StructuredTool } from '@langchain/core/tools';
import { describe, expect, it } from 'vitest';
import {
	GloryCloudImageSearch,
	GloryCloudMapsSearch,
	GloryCloudNewsSearch,
	GloryCloudShoppingSearch,
	GloryCloudWebSearch,
	type GloryCloudToolParams,
} from '../src/index';

/**
 * Real searches against GloryCloud. Every search is charged, so they only run when
 * GLORYCLOUD_API_KEY is set; GLORYCLOUD_BASE_URL points them at another environment.
 */
const apiKey = process.env.GLORYCLOUD_API_KEY;
const params: GloryCloudToolParams = { apiKey, baseUrl: process.env.GLORYCLOUD_BASE_URL };

type ToolClass = new (params: GloryCloudToolParams) => StructuredTool;

describe.skipIf(!apiKey)('GloryCloud API', () => {
	it.each<[string, ToolClass, Record<string, unknown>]>([
		['web', GloryCloudWebSearch, { query: 'coffee', maxResults: 5, language: 'en' }],
		['image', GloryCloudImageSearch, { query: 'cat', maxResults: 5 }],
		['shopping', GloryCloudShoppingSearch, { query: 'running shoes', maxResults: 5 }],
		['news', GloryCloudNewsSearch, { query: 'artificial intelligence', timeRange: '7d' }],
		['maps', GloryCloudMapsSearch, { query: 'coffee', country: 'us', includeDetails: false }],
	])(
		'%s search returns results with a request ID',
		async (_name, Tool, input) => {
			const data = JSON.parse(await new Tool(params).invoke(input));

			expect(data.requestId).toMatch(/^\d+$/);
			expect(data.result).toBeTypeOf('object');
		},
		130_000,
	);

	it('rejects a wrong API key with code 1502', async () => {
		const tool = new GloryCloudWebSearch({ ...params, apiKey: 'not-a-glorycloud-key' });

		await expect(tool.invoke({ query: 'coffee' })).rejects.toMatchObject({
			code: 1502,
			status: 401,
		});
	});
});
