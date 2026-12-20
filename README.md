# Remix of Remix of Remix of Remix of Remix of Figma Design Importer

Import Figma Design: url + token = import = generate figma-design.js

Use the attached App.tsx, FigmaImportPanel.tsx and index.css as the UI. The attached figma-design.js is an example of the output the import should generate (raw Figma node data for the given file key and node ID, with the header comments: Figma Node name, File Key, Node ID, Imported timestamp).

Example Figma URL to test with: https://www.figma.com/design/orn6QTb7yriiUdj5Jj2FMG/Untitled?node-id=1-44&t=XwjxuLeZKCVxByZ2-4

The Figma API token is entered by the user in the panel's token field at import time (Figma personal access token with file content read scopes). Do not hardcode, log or store any token value in the code.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d813f88c-5f72-4d34-b96c-8d91bd7c9ddb).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
