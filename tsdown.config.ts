import { defineConfig } from 'tsdown';

export default defineConfig({
	entry: ['src/index.ts'],
	format: ['esm', 'cjs'],
	// ESM files end in .js and CommonJS in .cjs, matching "exports" in package.json.
	fixedExtension: false,
	dts: true,
	platform: 'node',
	target: 'node20',
});
