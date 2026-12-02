# @glorycloud/langchain

LangChain.js tools for the [GloryCloud](https://www.glorycloud.com/?link=935fdf) SERP API. They let your agents search Google web pages, images, shopping results, news and maps, and use the results to answer questions or write reports.

## Installation

```bash
npm install @glorycloud/langchain @langchain/core
```

Node.js 20 or later is required.

## Get an API key

1. Sign up at [glorycloud.com](https://www.glorycloud.com/register?link=935fdf). New accounts get $1 of free credit, enough for about 1,000 searches.
2. In the GloryCloud dashboard, open **Settings** and copy your API key.
3. Set it as an environment variable, or pass it as `apiKey` when you create the tools:

```bash
export GLORYCLOUD_API_KEY="your-api-key"
```

## Quick start

`createGloryCloudTools()` returns all five search tools, ready to give to an agent:

```ts
import { createGloryCloudTools } from '@glorycloud/langchain';
import { createAgent } from 'langchain';

const agent = createAgent({
	model: 'anthropic:claude-opus-5-5',
	tools: createGloryCloudTools(),
});

const { messages } = await agent.invoke({
	messages: [{ role: 'user', content: 'What happened in AI news this week?' }],
});
console.log(messages.at(-1)?.text);
```

Any chat model that supports tool calling works. Install its LangChain package, such as `@langchain/anthropic` or `@langchain/openai`, and set its API key.

You can also use one tool on its own:

```ts
import { GloryCloudNewsSearch } from '@glorycloud/langchain';

const news = new GloryCloudNewsSearch();
const result = await news.invoke({ query: 'electric cars', timeRange: '1d' });
```

## Tools

| Class                      | Tool name                    | Inputs                                                                                                                                                         |
| -------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GloryCloudWebSearch`      | `glorycloud_web_search`      | `query`, `maxResults` (1–100), `language`, `location`, `domain`, `page`                                                                                        |
| `GloryCloudImageSearch`    | `glorycloud_image_search`    | Same as web search                                                                                                                                             |
| `GloryCloudShoppingSearch` | `glorycloud_shopping_search` | Same as web search                                                                                                                                             |
| `GloryCloudNewsSearch`     | `glorycloud_news_search`     | Same as web search, plus `timeRange` (`1h`, `1d`, `7d`, `1m` or `1y`)                                                                                          |
| `GloryCloudMapsSearch`     | `glorycloud_maps_search`     | `query`, `maxResults` (1–40), `language`, `country`, `latitude`, `longitude`, `zoomLevel`, `fetchLimit`, `minRating`, `openNow`, `includeDetails`, `pageToken` |

Only `query` is required. Inputs the model leaves out are not sent, so GloryCloud uses its defaults. The tools always ask for parsed JSON results, never the raw HTML page, to keep the model's context small. See the [SERP API reference](https://docs.glorycloud.com) for what each input does.

## Settings

Every tool class and `createGloryCloudTools()` take the same settings:

| Setting   | Default                                   | Description                                                                |
| --------- | ----------------------------------------- | -------------------------------------------------------------------------- |
| `apiKey`  | `GLORYCLOUD_API_KEY` environment variable | Your GloryCloud API key                                                    |
| `baseUrl` | `https://serpapi.glorycloud.com`          | GloryCloud API address. Change it only if GloryCloud gives you another one |
| `timeout` | `120000`                                  | How long to wait for a search, in milliseconds                             |

## Output

A tool returns the search as JSON text:

```json
{
	"requestId": "617582304539287553",
	"engine": "google_search",
	"resultCount": 10,
	"result": {}
}
```

`result` holds the parsed Google results. Its fields depend on the search type.

## Errors

When GloryCloud rejects a search, the tool throws a `GloryCloudError`. Its message gives the GloryCloud code, the reason, the request ID and what to do, for example:

```text
GloryCloud returned code 1506: quota exhausted (request ID 617582304539287554). Top up your balance or buy more requests in your GloryCloud dashboard. Give the request ID to GloryCloud support if you need help.
```

The error also has `code`, `requestId` and `status` (the HTTP status) properties. In an agent built with `createAgent`, LangChain passes the message back to the model, so the model can tell the user what went wrong.

Things to know:

- Every search is charged as one request, so the tools never retry a search by themselves.
- If a search takes longer than GloryCloud's wait time, it fails with code 1517, and if it takes longer than `timeout`, the tool stops waiting. In both cases the search may still finish and be charged, so wait before running it again.

All result codes are listed in the [SERP API error codes](https://docs.glorycloud.com/Troubleshooting/SERP_API_Error_Codes) reference.

## Example

[examples/research-agent.ts](examples/research-agent.ts) is an agent that searches with all five tools and writes a short report. To run it in your own project:

```bash
npm install @glorycloud/langchain @langchain/core langchain @langchain/anthropic
export GLORYCLOUD_API_KEY="your-glorycloud-key"
export ANTHROPIC_API_KEY="your-anthropic-key"
node research-agent.ts "Which coffee shops near Times Square are rated best?"
```

Node.js 22.18 or later runs TypeScript files directly. On older versions, use `npx tsx research-agent.ts`. Set `MODEL` to use another model, such as `openai:<model name>` with `@langchain/openai` installed.

## License

[MIT](LICENSE)
