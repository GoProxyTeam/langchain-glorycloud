/** What the caller can do about the codes they can act on. */
const HINTS: Record<number, string> = {
	1501: 'Check the parameter named in the message.',
	1502: 'Check the apiKey option or the GLORYCLOUD_API_KEY environment variable.',
	1505: 'Buy a plan in your GloryCloud dashboard.',
	1506: 'Top up your balance or buy more requests in your GloryCloud dashboard.',
	1507: 'Too many searches per second. Send them more slowly.',
	1509: 'The result is larger than 16 MiB and the search was still charged. Ask for fewer results.',
	1517: 'The search may still finish and be charged. Wait a while before running it again.',
};

/** Details GloryCloud returned with a rejected search. */
export interface GloryCloudErrorDetails {
	/** HTTP status of the answer. Missing when GloryCloud did not answer in time. */
	status?: number;
	/** GloryCloud result code, such as 1506. Missing when the answer was not GloryCloud JSON. */
	code?: number;
	/** ID of the search, for GloryCloud support. */
	requestId?: string;
}

/** Thrown when GloryCloud rejects a search or does not answer in time. */
export class GloryCloudError extends Error {
	readonly status?: number;
	readonly code?: number;
	readonly requestId?: string;

	/**
	 * Keeps the HTTP status, GloryCloud code and request ID next to the message, so callers can
	 * branch on the code without parsing the text.
	 */
	constructor(message: string, details: GloryCloudErrorDetails = {}) {
		super(message);
		this.name = 'GloryCloudError';
		this.status = details.status;
		this.code = details.code;
		this.requestId = details.requestId;
	}
}

/** Where and how to send searches. */
export interface SearchClientConfig {
	apiKey: string;
	baseUrl: string;
	/** Milliseconds to wait for the whole answer. */
	timeout: number;
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/**
 * Builds the error for a rejected search. GloryCloud answers carry a code, a message and a
 * request ID; anything else (such as a gateway page) is reported by its HTTP status.
 */
function rejection(status: number, body: unknown): GloryCloudError {
	if (!isObject(body) || typeof body.code !== 'number') {
		return new GloryCloudError(
			`GloryCloud answered with HTTP ${status}. The answer was not a GloryCloud search result. Try again in a few minutes.`,
			{ status },
		);
	}
	const data = isObject(body.data) ? body.data : {};
	const requestId = typeof data.requestId === 'string' ? data.requestId : undefined;
	const reason = `GloryCloud returned code ${body.code}: ${String(body.msg ?? '')}`;
	const message = [
		requestId ? `${reason} (request ID ${requestId}).` : `${reason}.`,
		HINTS[body.code],
		requestId && 'Give the request ID to GloryCloud support if you need help.',
	]
		.filter(Boolean)
		.join(' ');
	return new GloryCloudError(message, { status, code: body.code, requestId });
}

/**
 * Sends one search to `/api/serp/{engine}` and returns its `data` (requestId, engine,
 * resultCount, result). Never retries: every search is charged, and a search that timed out may
 * still finish upstream.
 */
export async function search(
	config: SearchClientConfig,
	engine: string,
	body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
	let status: number;
	let text: string;
	try {
		const response = await fetch(`${config.baseUrl}/api/serp/${engine}`, {
			method: 'POST',
			headers: {
				'X-Api-Key': config.apiKey,
				'Content-Type': 'application/json',
				Accept: 'application/json',
			},
			body: JSON.stringify(body),
			// The timeout covers the whole answer, including reading the body.
			signal: AbortSignal.timeout(config.timeout),
		});
		status = response.status;
		text = await response.text();
	} catch (error) {
		if (error instanceof Error && error.name === 'TimeoutError') {
			throw new GloryCloudError(
				`GloryCloud did not answer within ${config.timeout / 1000} seconds. ${HINTS[1517]}`,
			);
		}
		throw error;
	}
	const answer = parseJson(text);
	const succeeded = status >= 200 && status < 300;
	if (succeeded && isObject(answer) && answer.code === 0 && isObject(answer.data)) {
		return answer.data;
	}
	throw rejection(status, answer);
}
