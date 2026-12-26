export interface AgentSkillDefinition {
  name: string;
  description: string;
  type: 'skill-md';
  content: string;
}

export const AGENT_SKILLS: readonly AgentSkillDefinition[] = [
  {
    name: 'browse-catalog',
    description:
      'Search Huy Tutor English learning documents, categories, formats (Word, PDF, Flashcard), and VND pricing.',
    type: 'skill-md',
    content: `---
name: browse-catalog
description: Search Huy Tutor English learning documents, categories, formats (Word, PDF, Flashcard), and VND pricing.
---

# Browse Huy Tutor Document Catalog

Use this skill to discover and inspect public English learning materials offered by Huy Tutor (THPT, DGNL, IELTS, Vocabulary, Grammar, Flashcards, and Exam Prep).

## Discovery Endpoints

- API Catalog (RFC 9727): \`/.well-known/api-catalog\`
- OpenAPI 3.1 Specification: \`/openapi.json\`
- Human & Agent API Guide: \`/docs/api\`
- MCP Server Card: \`/mcp/server-card\`
- Streamable HTTP MCP Endpoint: \`/mcp\`

## Preferred Workflow

1. **Via MCP (\`/mcp\`)**:
   - Call \`list_categories\` to retrieve active document categories and slugs.
   - Call \`search_documents\` with \`query\`, optional \`category_slug\`, and \`limit\` (1-50) to find matching products.
   - Call \`get_document_details\` with \`slug\` to inspect specs, topics, features, active formats (\`Word\`, \`PDF\`, \`Flashcard\`, etc.), and pricing in \`VND\`.

2. **Via Public REST API**:
   - \`GET /api/catalog/init\` — active categories, combo rules, and featured products.
   - \`GET /api/catalog/products?category=<slug>&search=<keyword>\` — filter active documents.
   - \`GET /api/catalog/products/<slug>\` — full public metadata and format prices for one document.
   - \`GET /api/catalog/categories/<slug>\` — category metadata and active items.

3. **Via Markdown Negotiation**:
   - Send \`Accept: text/markdown\` to \`/\`, \`/combo-thpt\`, \`/flashcard\`, \`/category/<slug>\`, or \`/<category_slug>/<product_slug>\` to receive clean Markdown summaries.

## Boundaries

- All catalog tools and endpoints are strictly **read-only** and expose public metadata only.
- Protected account, checkout, order, and download routes (\`/admin\`, \`/my-library\`, \`/api/orders\`) are outside public discovery.
`,
  },
  {
    name: 'read-blog',
    description:
      'Discover and read Huy Tutor English learning articles, vocabulary guides, and free study resources.',
    type: 'skill-md',
    content: `---
name: read-blog
description: Discover and read Huy Tutor English learning articles, vocabulary guides, and free study resources.
---

# Read Huy Tutor Study Blog

Use this skill to browse published English study guides, grammar notes, vocabulary lists, and exam preparation tips from Huy Tutor.

## Discovery & Endpoints

- MCP Server Endpoint: \`/mcp\` (tool: \`list_blog_posts\`)
- OpenAPI Specification: \`/openapi.json\`
- Sitemap Index: \`/sitemap.xml\`

## Preferred Workflow

1. **List Recent or Matching Posts**:
   - Via MCP: call \`list_blog_posts\` with optional \`search\`, \`category\`, and \`limit\` (clamped to \`1..50\`).
   - Via REST: \`GET /api/blog?category=<slug>&search=<keyword>&page=1&limit=20\`.
   - List blog categories: \`GET /api/blog/categories\`.

2. **Read Full Article Content**:
   - Request Markdown directly via content negotiation: \`GET /blog/<slug>\` with header \`Accept: text/markdown\`.
   - Or fetch structured JSON metadata and content via \`GET /api/blog/<slug>\`.

## Boundaries

- Only published articles are returned.
- Responses are strictly read-only public educational content.
`,
  },
];

export function getAgentSkillByName(name: string): AgentSkillDefinition | undefined {
  const normalized = name.trim();
  if (!normalized) return undefined;
  return AGENT_SKILLS.find((skill) => skill.name === normalized);
}
