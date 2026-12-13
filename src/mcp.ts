// Preserve the tool restrictions of servers enabled before manual-only setup.
export const knownServers = [
  {
    id: 'population',
    label: 'KoreaPopulation',
    url: 'https://datawatongchal.com/mcp/population',
    tools: ['pop_stats', 'pop_rank', 'pop_trend', 'onto_describe', 'onto_resolve'],
  },
  {
    id: 'stores',
    label: 'KoreaStores',
    url: 'https://datawatongchal.com/mcp/store',
    tools: ['store_count', 'store_trend', 'store_brand', 'store_editions', 'onto_describe', 'onto_resolve'],
  },
  {
    id: 'learn',
    label: 'MicrosoftLearn',
    url: 'https://learn.microsoft.com/api/mcp',
    tools: ['microsoft_docs_search', 'microsoft_docs_fetch', 'microsoft_code_sample_search'],
  },
  {
    id: 'deepwiki',
    label: 'DeepWiki',
    url: 'https://mcp.deepwiki.com/mcp',
    tools: ['read_wiki_structure', 'read_wiki_contents', 'ask_wiki_question'],
  },
] as const

export const knownServer = (url: string) => knownServers.find((s) => s.url === url.replace(/\/$/, ''))
