# MathKnow AI v2 — Upgrade Design (Non-destructive)

## Preservation policy
- This work lives on `feature/mathknow-agent-v2`; the original `main` branch is unchanged.
- Do not overwrite, rename, or delete existing application files, datasets, deployment configuration, or historical assets.
- Add new v2 code under `apps/mathknow-agent/` and new documentation under `docs/`.
- Reuse existing data only through read-only adapters initially. Any migration or schema change requires a separate reviewed step.
- Keep existing deployment target and branch independent until the v2 preview has been tested.

## Product
MathKnow AI is a research workspace for ancient Chinese mathematics. It combines grounded RAG answers, graph exploration, tool-using Agent workflows, and source evidence.

## Information architecture
1. AI Research Assistant — conversational research with citations.
2. People & Works — searchable mathematician biographies and books.
3. Knowledge Graph — interactive person/work/concept relationships and paths.
4. Research Reports — multi-step evidence-backed report generation.
5. Agent Runs — inspect plans, tool calls, results, and errors.

## Desktop workspace layout
- Left rail: MathKnow AI brand and five navigation destinations.
- Main center: user question, answer, key findings, citation chips, graph visualization, follow-up composer.
- Right evidence panel: retrieved source cards, work title, chapter/page metadata, relevance and open-source action.
- Agent execution panel: task steps, tool name (RAG / Neo4j / comparison / report), status, duration, and concise result.
- Responsive behavior: right panels become collapsible drawers on tablet/mobile; graph supports a compact list/path view on narrow screens.

## Visual system
- Dark navy foundation with restrained electric-blue and violet accents.
- High-contrast Chinese typography, readable body sizes, generous spacing.
- Use restrained glow only for active navigation, graph focus, and agent progress.
- Evidence and factual claims must remain visually distinct from model-generated interpretation.
- Do not use fabricated citations or imply example graph relationships are verified facts.

## Target architecture
- Frontend: preserve the existing frontend; add v2 UI as a separate app/route after inspecting the repository.
- API: FastAPI service for chat, retrieval, graph queries, and run events.
- Model: configurable DeepSeek-compatible API; API keys are supplied by the user and stored server-side only for the active session/environment.
- Agent: LangGraph state machine for classify → plan → retrieve/query tools → evidence check → answer.
- Retrieval: hybrid lexical + vector retrieval with metadata filters and reranking where available.
- Graph: read-only Neo4j query tools at first; parameterized Cypher only.
- Evaluation: retrieval Recall@K, citation precision, answer faithfulness, task completion, latency, and cost.

## Initial milestones
1. Repository audit and baseline snapshot.
2. Add isolated v2 UI shell and design tokens.
3. Add API contracts and mock-data preview.
4. Connect read-only RAG and Neo4j tools.
5. Add Agent workflow and inspectable run timeline.
6. Add evaluation tests and deployment preview.

## Acceptance criteria
- Original `main` branch and existing deployment remain unchanged.
- V2 can be built and tested independently.
- Every displayed source citation maps to a real stored document and location.
- Graph paths are returned by the graph database, not invented by the LLM.
- Tool execution is visible and errors are recoverable.
