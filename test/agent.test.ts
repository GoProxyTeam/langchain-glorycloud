import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { fakeModel } from '@langchain/core/testing';
import { createAgent } from 'langchain';
import { describe, expect, it } from 'vitest';
import { createGloryCloudTools } from '../src/index';
import { DATA, json, useFakeGloryCloud } from './fake-glorycloud';

const fake = useFakeGloryCloud();

/** Runs an agent whose model asks for one web search, and returns the tool's answer to it. */
async function searchThroughAgent(): Promise<ToolMessage> {
	const model = fakeModel()
		.respondWithTools([{ name: 'glorycloud_web_search', args: { query: 'coffee' } }])
		.respond(new AIMessage('Here is what I found.'));
	const agent = createAgent({
		model,
		tools: createGloryCloudTools({ apiKey: 'test-key', baseUrl: fake.baseUrl }),
	});
	const { messages } = await agent.invoke({
		messages: [{ role: 'user', content: 'Find coffee shops' }],
	});
	const toolMessages = messages.filter((message) => ToolMessage.isInstance(message));
	expect(toolMessages).toHaveLength(1);
	return toolMessages[0] as ToolMessage;
}

describe('in a LangChain agent', () => {
	it('passes the search result back to the model', async () => {
		const answer = await searchThroughAgent();

		expect(fake.received.map((r) => [r.path, r.body])).toEqual([
			['/api/serp/google_search', { query: 'coffee' }],
		]);
		expect(JSON.parse(answer.content as string)).toEqual(DATA);
	});

	it('shows the model the GloryCloud code and request ID of a rejected search', async () => {
		fake.reply = json(403, {
			code: 1506,
			msg: 'quota exhausted',
			data: { requestId: '617582304539287554' },
		});

		const answer = await searchThroughAgent();

		expect(answer.status).toBe('error');
		expect(answer.content).toContain('1506');
		expect(answer.content).toContain('617582304539287554');
	});
});
