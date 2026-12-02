import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const WEBSITE_LINK = /https:\/\/www\.glorycloud\.com[^\s)"'<>\\]*/g;
// GloryCloud counts sign-ups and purchases from LangChain by this parameter on its website.
const TRACKED = /[?&]link=935fdf(#|$)/;

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

/** The README, the tool code and the examples: everything developers read or run. */
const files = [
	'README.md',
	...readdirSync(new URL('../src', import.meta.url)).map((name) => `src/${name}`),
	...readdirSync(new URL('../examples', import.meta.url)).map((name) => `examples/${name}`),
];

describe('GloryCloud website links', () => {
	it('all carry the LangChain tracking parameter', () => {
		const links = files.flatMap((file) =>
			(read(file).match(WEBSITE_LINK) ?? []).map((link) => ({ file, link })),
		);

		expect(links.length).toBeGreaterThan(0);
		for (const { file, link } of links) expect(`${file}: ${link}`).toMatch(TRACKED);
	});

	it('send readers of the README to the sign-up page', () => {
		expect(read('README.md')).toMatch(/https:\/\/www\.glorycloud\.com\/register\?link=935fdf\b/);
	});
});
