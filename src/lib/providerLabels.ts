/** OpenRouter 模型 id 前缀（提供商 slug）→ 展示名 */
const LABELS: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  'meta-llama': 'Meta',
  mistralai: 'Mistral',
  mistral: 'Mistral',
  deepseek: 'DeepSeek',
  'x-ai': 'xAI',
  qwen: 'Qwen',
  cohere: 'Cohere',
  amazon: 'Amazon',
  perplexity: 'Perplexity',
  microsoft: 'Microsoft',
  nvidia: 'NVIDIA',
  nousresearch: 'Nous Research',
  '01-ai': '01.AI',
  'z-ai': 'Z.AI',
  thudm: 'THUDM',
  moonshotai: 'Moonshot',
  openrouter: 'OpenRouter',
  minimax: 'MiniMax',
  google_ai: 'Google AI',
  'google-ai-platform': 'Google',
}

/** 知名提供商优先展示顺序（与 OpenRouter 返回的 provider slug 对齐） */
export const PROVIDER_PRIORITY: string[] = [
  'openai',
  'anthropic',
  'google',
  'meta-llama',
  'mistralai',
  'deepseek',
  'x-ai',
  'qwen',
  'cohere',
  'amazon',
  'perplexity',
  'microsoft',
  'nvidia',
  'nousresearch',
  '01-ai',
  'z-ai',
  'thudm',
  'moonshotai',
  'minimax',
]

export function labelForProvider(slug: string): string {
  return LABELS[slug] ?? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function sortProviderSlugs(slugs: string[]): string[] {
  const set = new Set(slugs)
  const head = PROVIDER_PRIORITY.filter((s) => set.has(s))
  const tail = [...set]
    .filter((s) => !PROVIDER_PRIORITY.includes(s))
    .sort((a, b) => a.localeCompare(b))
  return [...head, ...tail]
}
