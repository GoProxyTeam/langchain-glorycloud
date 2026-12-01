/**
 * A research agent that searches Google through GloryCloud and writes a short report.
 *
 * Needs GLORYCLOUD_API_KEY and the API key of your model provider, for example
 * ANTHROPIC_API_KEY with the @langchain/anthropic package installed. Set MODEL to use another
 * model, such as "openai:<model name>" with @langchain/openai installed.
 *
 *   node research-agent.ts "Your question"
 */
import { createGloryCloudTools } from '@glorycloud/langchain';
import { createAgent } from 'langchain';

const question =
	process.argv[2] ??
	'Which coffee shops near Times Square in New York are rated best, and what has been in the news about coffee prices this week?';

const agent = createAgent({
	model: process.env.MODEL ?? 'anthropic:claude-opus-5-5',
	tools: createGloryCloudTools(),
	systemPrompt:
		'You are a research assistant. Search with the GloryCloud tools before you answer. ' +
		'Write a short report in Markdown and list the links you used.',
});

const { messages } = await agent.invoke({
	messages: [{ role: 'user', content: question }],
});

console.log(messages.at(-1)?.text);
