# bb-plugins

Personal plugins for [bb](https://github.com/get-bb/bb), one folder each under `plugins/`.

Most of these plugins were written inside the bb monorepo (branch `fork/plugins` of `thangkim/bb`).
Their `package.json` uses `"@get-bb/plugin-sdk": "workspace:*"` and their `tsconfig.json` points at
`../../packages/...`, so they typecheck and test only from a bb checkout. `agentation-draw` is
self-contained.

Install one from a local path:

```sh
bb plugin install path:/absolute/path/to/plugins/<name>
```
