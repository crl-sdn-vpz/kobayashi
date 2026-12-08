/**
 * Technical terms the brief offers as topics when a job post mentions them. A plain word list, not
 * a model: the page never calls one. Claude still reads the whole post when it plans.
 */
const TERMS = [
  "JavaScript",
  "TypeScript",
  "React",
  "Next.js",
  "Vue",
  "Angular",
  "Svelte",
  "CSS",
  "HTML",
  "accessibility",
  "Node.js",
  "Express",
  "NestJS",
  "GraphQL",
  "REST",
  "gRPC",
  "Python",
  "FastAPI",
  "Django",
  "Flask",
  "Go",
  "Rust",
  "Java",
  "Spring",
  "Kotlin",
  "Swift",
  "C#",
  ".NET",
  "C++",
  "Ruby",
  "Rails",
  "PHP",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "Kafka",
  "RabbitMQ",
  "Elasticsearch",
  "AWS",
  "GCP",
  "Azure",
  "Docker",
  "Kubernetes",
  "Terraform",
  "CI/CD",
  "Linux",
  "microservices",
  "distributed systems",
  "system design",
  "caching",
  "concurrency",
  "idempotency",
  "observability",
  "security",
  "testing",
  "performance",
  "data structures",
  "algorithms",
  "machine learning",
  "LLM",
  "payments",
  "mobile",
] as const;

/** Names that are also everyday words ("let's go", "express interest"): matched in their own case. */
const EXACT_CASE = new Set(["Go", "REST", "Express", "Swift", "Spring", "Rust", "Ruby", "Rails"]);

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

const PATTERNS = TERMS.map((term) => ({
  term,
  // Word edges that also work for terms starting or ending in a symbol (C#, .NET, C++).
  pattern: new RegExp(
    `(^|[^A-Za-z0-9])${escapeRegExp(term)}(?=$|[^A-Za-z0-9])`,
    EXACT_CASE.has(term) ? "" : "i",
  ),
}));

/** The known terms a text mentions, in the list's order. */
export function findTopics(text: string): string[] {
  return PATTERNS.filter((p) => p.pattern.test(text)).map((p) => p.term);
}
