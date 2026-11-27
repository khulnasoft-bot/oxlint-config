# oxlint-config

Shared Oxlint rules for KhulnaSoft JavaScript and TypeScript projects.

## Usage

### Vite+

Vite+ projects use the bundled Oxlint and tsrs, so only this preset is needed:

```ts
// vite.config.ts
import khulnasoft from '@khulnasoft/oxlint-config/vite-plus';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  lint: {
    extends: [khulnasoft],
    options: { typeAware: true, typeCheck: true },
  },
});
```

### Standalone Oxlint

Projects running Oxlint directly keep the plain import:

```ts
// oxlint.config.ts
import khulnasoft from '@khulnasoft/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  ...khulnasoft,
  options: { typeAware: true, typeCheck: true },
});
```

Both entries export the same configuration. Install `oxlint` and `tsrs` for
standalone usage; Vite+ provides them itself.
