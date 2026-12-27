import {
  defineConfig,
  loadGraphQLHTTPSubgraph,
} from '@graphql-mesh/compose-cli';
import { loadOpenAPISubgraph } from '@omnigraph/openapi';
const endpoint = process.env.BOOKS_URL;
const authors = process.env.AUTHORS_URL;
if (!endpoint || !authors) throw Error('Set BOOKS_URL and AUTHORS_URL');
export const composeConfig = defineConfig({
  subgraphs: [
    process.env.BOOKS_MODE === 'authored'
      ? { name: 'Books', schema: './owned.graphql' }
      : {
          sourceHandler: loadOpenAPISubgraph('Books', {
            source: './books.json',
            endpoint,
          }),
        },
    {
      sourceHandler: loadGraphQLHTTPSubgraph('Authors', { endpoint: authors }),
    },
  ],
  additionalTypeDefs: './extensions.graphql',
});
