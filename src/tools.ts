import { StructuredTool, type ToolParams } from '@langchain/core/tools';
import { getEnvironmentVariable } from '@langchain/core/utils/env';
import * as z from 'zod';
import { search, type SearchClientConfig } from './client';

const DEFAULT_BASE_URL = 'https://serpapi.glorycloud.com';
/** Two minutes, leaving room for slow searches such as maps with place details. */
const DEFAULT_TIMEOUT_MS = 120_000;
/** Fields GloryCloud reads from the top of the request body; every other input goes into `options`. */
const TOP_LEVEL_FIELDS = new Set(['query', 'maxResults', 'language', 'country']);

/** Settings shared by all GloryCloud tools. */
export interface GloryCloudToolParams extends ToolParams {
	/** GloryCloud API key. Defaults to the `GLORYCLOUD_API_KEY` environment variable. */
	apiKey?: string;
	/** GloryCloud API address. Defaults to `https://serpapi.glorycloud.com`. */
	baseUrl?: string;
	/** Milliseconds to wait for a search. Defaults to 120000. */
	timeout?: number;
}

const language = z
	.string()
	.optional()
	.describe('Interface language code, such as "en" or "zh-CN".');

const genericFields = {
	query: z.string().min(1).describe('Search query, as you would type it into Google.'),
	maxResults: z
		.number()
		.int()
		.min(1)
		.max(100)
		.optional()
		.describe('Number of results to return, from 1 to 100. Leave it out to let GloryCloud decide.'),
	language,
	location: z
		.string()
		.optional()
		.describe('Place to search from, such as "California,United States".'),
	domain: z
		.string()
		.optional()
		.describe('Google domain to search, such as "com" or "co.uk". Defaults to "com".'),
	page: z.number().int().min(1).optional().describe('Result page to return, starting at 1.'),
};

const genericSchema = z.object(genericFields);

const newsSchema = z.object({
	...genericFields,
	timeRange: z
		.enum(['1h', '1d', '7d', '1m', '1y'])
		.optional()
		.describe(
			'Only return news from this recent period: 1h (past hour), 1d (past day), 7d (past week), 1m (past month) or 1y (past year).',
		),
});

const mapsSchema = z.object({
	query: z
		.string()
		.min(1)
		.describe('Place or business to look for, such as "coffee shops in Brooklyn".'),
	maxResults: z
		.number()
		.int()
		.min(1)
		.max(40)
		.optional()
		.describe('Number of places to return, from 1 to 40. Leave it out to let GloryCloud decide.'),
	language,
	country: z
		.string()
		.regex(/^[A-Za-z]{2}$/)
		.optional()
		.describe('Two-letter country or region code, such as "us".'),
	latitude: z
		.number()
		.min(-90)
		.max(90)
		.optional()
		.describe('Latitude of the map center. Give it together with longitude.'),
	longitude: z
		.number()
		.min(-180)
		.max(180)
		.optional()
		.describe('Longitude of the map center. Give it together with latitude.'),
	zoomLevel: z
		.number()
		.int()
		.min(0)
		.max(21)
		.optional()
		.describe('Map zoom level, from 0 (whole world) to 21 (single building). Defaults to 14.'),
	fetchLimit: z
		.number()
		.int()
		.min(1)
		.max(40)
		.optional()
		.describe('Number of map places to fetch, from 1 to 40. Defaults to 10.'),
	minRating: z
		.number()
		.min(0)
		.max(5)
		.optional()
		.describe('Only return places rated at least this, from 0 to 5.'),
	openNow: z.boolean().optional().describe('Only return places that are open now.'),
	includeDetails: z
		.boolean()
		.optional()
		.describe('Fetch place details. Defaults to true; set it to false for a faster search.'),
	pageToken: z
		.string()
		.optional()
		.describe('The nextPageToken from a previous maps search, to get the next page of places.'),
});

type SearchSchema = typeof genericSchema | typeof newsSchema | typeof mapsSchema;

/**
 * Splits the parsed tool input into GloryCloud's request body. Inputs the model left out are not
 * in the parsed object, so they are not sent and GloryCloud applies its own defaults; `options`
 * is only sent when it holds something, since an empty or null value is not needed.
 */
function toRequestBody(input: Record<string, unknown>): Record<string, unknown> {
	const body: Record<string, unknown> = {};
	const options: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(input)) {
		(TOP_LEVEL_FIELDS.has(key) ? body : options)[key] = value;
	}
	if (Object.keys(options).length > 0) body.options = options;
	return body;
}

/** One GloryCloud search engine exposed as a LangChain tool. */
abstract class GloryCloudSearchTool<T extends SearchSchema> extends StructuredTool<T, z.output<T>> {
	/** Engine segment of the `/api/serp/{engine}` path. */
	protected abstract readonly engine: string;

	private readonly config: SearchClientConfig;

	/**
	 * Resolves the API key once, so a missing key fails when the tool is created rather than
	 * in the middle of an agent run.
	 */
	constructor(params: GloryCloudToolParams = {}) {
		super(params);
		const apiKey = params.apiKey ?? getEnvironmentVariable('GLORYCLOUD_API_KEY');
		if (!apiKey) {
			throw new Error(
				'GloryCloud API key not found. Pass apiKey or set the GLORYCLOUD_API_KEY environment variable.',
			);
		}
		this.config = {
			apiKey,
			baseUrl: (params.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, ''),
			timeout: params.timeout ?? DEFAULT_TIMEOUT_MS,
		};
	}

	/** Runs the search and hands the model its `data` as JSON text. */
	protected async _call(input: z.infer<T>): Promise<string> {
		const data = await search(this.config, this.engine, toRequestBody(input));
		return JSON.stringify(data);
	}
}

/** Google web search through GloryCloud. */
export class GloryCloudWebSearch extends GloryCloudSearchTool<typeof genericSchema> {
	name = 'glorycloud_web_search';
	description =
		'Search Google web results through GloryCloud. Use it for general questions, facts, companies, products and anything that needs up-to-date information from the web. Returns JSON with the parsed results.';
	schema = genericSchema;
	protected readonly engine = 'google_search';
}

/** Google Images search through GloryCloud. */
export class GloryCloudImageSearch extends GloryCloudSearchTool<typeof genericSchema> {
	name = 'glorycloud_image_search';
	description =
		'Search Google Images through GloryCloud. Use it when the user wants pictures, photos, logos or other images. Returns JSON with the parsed image results.';
	schema = genericSchema;
	protected readonly engine = 'google_image';
}

/** Google Shopping search through GloryCloud. */
export class GloryCloudShoppingSearch extends GloryCloudSearchTool<typeof genericSchema> {
	name = 'glorycloud_shopping_search';
	description =
		'Search Google Shopping through GloryCloud. Use it to find products for sale, compare prices and see which stores sell them. Returns JSON with the parsed shopping results.';
	schema = genericSchema;
	protected readonly engine = 'google_shopping';
}

/** Google News search through GloryCloud. */
export class GloryCloudNewsSearch extends GloryCloudSearchTool<typeof newsSchema> {
	name = 'glorycloud_news_search';
	description =
		'Search Google News through GloryCloud. Use it for news, current events and recent announcements; set timeRange to limit how recent the articles are. Returns JSON with the parsed news results.';
	schema = newsSchema;
	protected readonly engine = 'google_news';
}

/** Google Maps place search through GloryCloud. */
export class GloryCloudMapsSearch extends GloryCloudSearchTool<typeof mapsSchema> {
	name = 'glorycloud_maps_search';
	description =
		'Search places on Google Maps through GloryCloud. Use it to find businesses, shops, restaurants and other places near a location. Returns JSON with the parsed places.';
	schema = mapsSchema;
	protected readonly engine = 'google_maps';
}

/** Creates all five GloryCloud search tools with the same settings, ready to give to an agent. */
export function createGloryCloudTools(params: GloryCloudToolParams = {}): StructuredTool[] {
	return [
		new GloryCloudWebSearch(params),
		new GloryCloudImageSearch(params),
		new GloryCloudShoppingSearch(params),
		new GloryCloudNewsSearch(params),
		new GloryCloudMapsSearch(params),
	];
}
