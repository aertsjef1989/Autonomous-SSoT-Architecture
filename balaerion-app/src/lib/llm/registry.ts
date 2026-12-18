import type { Lane } from '../lane-guard';

export interface ProviderConfig {
  id: string;
  shortName?: string;
  displayName: string;
  lane: Lane;
  protocol: 'openai_compat' | 'cloudflare_workers_ai';
  endpointUrl: string;
  pinnedModelId: string;
  supportedModels?: readonly string[];
  apiKeyEnvVar: string | null;
  fallbackApiKeyEnvVar?: string;
  accountIdEnvVar?: string;
  allowAnonymousWhenKeyUnset?: boolean;
  requiresFreeModelSuffix?: boolean;
  zdrSafe?: boolean;
  enabledByDefault: boolean;
  enableFlagEnvVar?: string;
  weightMultiplier: number;
  maxRpm: number;
  maxRpd: number;
  timeoutMs: number;
}

/**
 * Hard Constraint 1.1: Permanently excluded paid-only provider domains and unpinned/paid model families.
 * Google AI Studio Free Tier (generativelanguage.googleapis.com) is card-free and admitted;
 * GCP Vertex AI (aiplatform.googleapis.com) and paid Pro/Anthropic/OpenAI endpoints remain hard-blocked.
 */
const FORBIDDEN_HOST_PATTERNS: RegExp[] = [
  /anthropic\.com/i,
  /aiplatform\.googleapis\.com/i, // GCP Vertex AI requires billing account
  /(^|\.)api\.openai\.com$/i,
  /chatgpt\.com/i,
  /claude\.ai/i,
  /models\.inference\.ai\.azure\.com/i, // Retired GitHub Models endpoint
  /router\.huggingface\.co/i, // Excluded: $0.00 Free tier credits
];

const FORBIDDEN_MODEL_PATTERNS: RegExp[] = [
  /^claude-/i,
  /^gemini-.*-pro/i, // Paid/Vertex Pro tier excluded; card-free Flash/Gemma models admitted
  /^gpt-4o/i,
  /^gpt-4\.1/i,
  /^o1-/i,
  /^o3-/i,
  /:latest$/i,
  /^auto$/i,
  /^default$/i,
];

export function assertModelPermitted(providerId: string, modelId: string, requiresFreeSuffix = false): void {
  if (!modelId || modelId.trim().length < 3) {
    throw new Error(`H7_UNPINNED_MODEL: Provider "${providerId}" is missing an explicit pinned model ID.`);
  }
  const clean = modelId.trim();
  for (const mPat of FORBIDDEN_MODEL_PATTERNS) {
    if (mPat.test(clean)) {
      throw new Error(
        `HARD_CONSTRAINT_1_1_OR_H7_BLOCK: Forbidden or unpinned model "${clean}" on "${providerId}".`
      );
    }
  }
  if (requiresFreeSuffix && !clean.endsWith(':free')) {
    throw new Error(
      `OPENROUTER_BILLING_GUARD: Provider "${providerId}" must pin a ":free" model slug, got "${clean}".`
    );
  }
}

export function assertProviderPermitted(cfg: ProviderConfig): void {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(cfg.endpointUrl);
  } catch {
    throw new Error(`PROVIDER_CONFIG_INVALID: Invalid URL on provider "${cfg.id}".`);
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== '127.0.0.1' && parsedUrl.hostname !== 'localhost') {
    throw new Error(`PROVIDER_CONFIG_INVALID: Non-HTTPS upstream forbidden on provider "${cfg.id}".`);
  }
  for (const pat of FORBIDDEN_HOST_PATTERNS) {
    if (pat.test(parsedUrl.hostname) || pat.test(cfg.endpointUrl)) {
      throw new Error(
        `HARD_CONSTRAINT_1_1_BLOCK: Provider "${cfg.id}" targets excluded host "${parsedUrl.hostname}".`
      );
    }
  }
  assertModelPermitted(cfg.id, cfg.pinnedModelId, Boolean(cfg.requiresFreeModelSuffix));
  if (cfg.supportedModels) {
    for (const altModel of cfg.supportedModels) {
      assertModelPermitted(cfg.id, altModel, Boolean(cfg.requiresFreeModelSuffix));
    }
  }
}

export function resolveProviderApiKey(cfg: ProviderConfig, env: NodeJS.ProcessEnv = process.env): string {
  const primary = cfg.apiKeyEnvVar ? env[cfg.apiKeyEnvVar] || '' : '';
  if (primary && primary.trim().length > 0) return primary.trim();
  const fallback = cfg.fallbackApiKeyEnvVar ? env[cfg.fallbackApiKeyEnvVar] || '' : '';
  if (fallback && fallback.trim().length > 0) return fallback.trim();
  return '';
}

/**
 * Config-driven Card-Free Multi-Bucket Provider Registry (Verified Dec-2026 Slugs).
 * Safe (eu) lane: mistral, codestral, ovhcloud-eu, scaleway-paris.
 * General lane: groq, cerebras, gemini, nvidia-nim, cohere, openrouter-free,
 * cloudflare-workers-ai, zai, orcarouter, siliconflow, nebius, kilo, fireworks, together, ollama.
 */
export const DEFAULT_PROVIDER_REGISTRY: readonly ProviderConfig[] = [
  // === EU / SOVEREIGN SAFE LANE ===
  {
    id: 'mistral',
    shortName: 'Mistral EU',
    displayName: 'Mistral AI Experiment Free (EU Sovereign)',
    lane: 'safe',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
    pinnedModelId: 'mistral-small-2603',
    supportedModels: ['mistral-small-2603', 'ministral-8b-2512'],
    apiKeyEnvVar: 'MISTRAL_API_KEY',
    fallbackApiKeyEnvVar: 'MISTRAL_FREE_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 10,
    maxRpd: 500,
    timeoutMs: 14000,
  },
  {
    id: 'codestral',
    shortName: 'Codestral EU',
    displayName: 'Mistral Codestral Endpoint (EU Code & SQL)',
    lane: 'safe',
    protocol: 'openai_compat',
    endpointUrl: 'https://codestral.mistral.ai/v1/chat/completions',
    pinnedModelId: 'codestral-2508',
    supportedModels: ['codestral-2508'],
    apiKeyEnvVar: 'CODESTRAL_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 500,
    timeoutMs: 14000,
  },
  {
    id: 'ovhcloud-eu',
    shortName: 'OVHcloud EU',
    displayName: 'OVHcloud AI Endpoints (EU Gravelines)',
    lane: 'safe',
    protocol: 'openai_compat',
    endpointUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
    pinnedModelId: 'Mistral-Small-3.2-24B-Instruct-2506',
    supportedModels: [
      'Mistral-Small-3.2-24B-Instruct-2506',
      'Meta-Llama-3_3-70B-Instruct',
      'Qwen3.8-27B',
      'DeepSeek-V4.1-Flash-1017',
      'gpt-oss-120b',
      'gemma-4-26b-a4b',
    ],
    apiKeyEnvVar: 'OVH_AI_ENDPOINTS_KEY',
    allowAnonymousWhenKeyUnset: true,
    zdrSafe: false,
    enabledByDefault: true,
    enableFlagEnvVar: 'OVH_ENABLE_LIVE',
    weightMultiplier: 1.0,
    maxRpm: 12,
    maxRpd: 400,
    timeoutMs: 14000,
  },
  {
    id: 'scaleway-paris',
    shortName: 'Scaleway EU',
    displayName: 'Scaleway Generative APIs (EU Paris)',
    lane: 'safe',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.scaleway.ai/v1/chat/completions',
    pinnedModelId: 'qwen3-235b-a22b-instruct',
    supportedModels: ['qwen3-235b-a22b-instruct', 'llama-3.3-70b-instruct'],
    apiKeyEnvVar: 'SCALEWAY_API_KEY',
    zdrSafe: true,
    enabledByDefault: false,
    enableFlagEnvVar: 'ENABLE_SCALEWAY_CARD_FREE_ORG',
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 500,
    timeoutMs: 14000,
  },

  // === GENERAL FAST / REASONING LANE (TIER A-D BUCKET FAN-OUT) ===
  {
    id: 'groq',
    shortName: 'Groq',
    displayName: 'GroqCloud (GPT-OSS 120B / Qwen 3.8 27B / GPT-OSS 20B)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
    pinnedModelId: 'openai/gpt-oss-120b',
    supportedModels: [
      'openai/gpt-oss-120b',
      'qwen/qwen3.8-27b',
      'openai/gpt-oss-20b',
    ],
    apiKeyEnvVar: 'GROQ_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 28,
    maxRpd: 950,
    timeoutMs: 14000,
  },
  {
    id: 'cerebras',
    shortName: 'Cerebras',
    displayName: 'Cerebras Inference (Qwen 3.8 27B / GPT-OSS 120B)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.cerebras.ai/v1/chat/completions',
    pinnedModelId: 'qwen-3.8-27b',
    supportedModels: ['qwen-3.8-27b', 'gpt-oss-120b', 'inkling-2-small'],
    apiKeyEnvVar: 'CEREBRAS_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 28,
    maxRpd: 950,
    timeoutMs: 14000,
  },
  {
    id: 'gemini',
    shortName: 'Gemini 3.5',
    displayName: 'Google AI Studio Free (Gemini 3.5 Flash Lite / Flash / Gemma 4)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    pinnedModelId: 'gemini-3.5-flash-lite',
    supportedModels: [
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3.1-flash-lite',
      'gemma-4-31b-it',
      'gemma-4-26b-a4b-it',
    ],
    apiKeyEnvVar: 'GEMINI_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 500,
    timeoutMs: 18000,
  },
  {
    id: 'nvidia-nim',
    shortName: 'NVIDIA NIM',
    displayName: 'NVIDIA NIM (Qwen 4 35B A3B / Kimi K3.1 Pro)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://integrate.api.nvidia.com/v1/chat/completions',
    pinnedModelId: 'qwen/qwen4-35b-a3b',
    supportedModels: ['qwen/qwen4-35b-a3b', 'moonshotai/kimi-k3.1-pro'],
    apiKeyEnvVar: 'NVIDIA_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 30,
    maxRpd: 1000,
    timeoutMs: 18000,
  },
  {
    id: 'cohere',
    shortName: 'Cohere',
    displayName: 'Cohere Trial Key (Command A / Command A Plus)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.cohere.ai/compatibility/v1/chat/completions',
    pinnedModelId: 'command-a-03-2025',
    supportedModels: [
      'command-a-03-2025',
      'command-a-plus-05-2026',
      'command-a-reasoning-08-2025',
      'command-r7b-12-2024',
    ],
    apiKeyEnvVar: 'COHERE_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 18,
    maxRpd: 300,
    timeoutMs: 15000,
  },
  {
    id: 'openrouter-free',
    shortName: 'OpenRouter :free',
    displayName: 'OpenRouter Auto-Fallback (:free Pool)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
    pinnedModelId: 'z-ai/glm-5.3:free',
    supportedModels: [
      'z-ai/glm-5.3:free',
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
      'recursive/flint-v1.1:free',
    ],
    apiKeyEnvVar: 'OPENROUTER_API_KEY',
    fallbackApiKeyEnvVar: 'OPENROUTER_FREE_API_KEY',
    requiresFreeModelSuffix: true,
    zdrSafe: false,
    enabledByDefault: true,
    weightMultiplier: 1.2,
    maxRpm: 10,
    maxRpd: 45,
    timeoutMs: 16000,
  },
  {
    id: 'cloudflare-workers-ai',
    shortName: 'Workers AI',
    displayName: 'Cloudflare Workers AI Free (10k Neurons/day, ZDR)',
    lane: 'general',
    protocol: 'cloudflare_workers_ai',
    endpointUrl: 'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/run/@cf/meta/llama-3.1-8b-instruct',
    pinnedModelId: '@cf/meta/llama-3.1-8b-instruct',
    supportedModels: ['@cf/meta/llama-3.1-8b-instruct', '@cf/qwen/qwen2.5-coder-32b-instruct'],
    apiKeyEnvVar: 'CLOUDFLARE_AI_API_TOKEN',
    accountIdEnvVar: 'CLOUDFLARE_ACCOUNT_ID',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 0.8,
    maxRpm: 20,
    maxRpd: 350,
    timeoutMs: 14000,
  },
  {
    id: 'zai',
    shortName: 'Z.AI',
    displayName: 'Z.AI Free Pool (GLM 4.7 Flash)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.z.ai/api/paas/v4/chat/completions',
    pinnedModelId: 'glm-4.7-flash',
    supportedModels: ['glm-4.7-flash'],
    apiKeyEnvVar: 'ZAI_API_KEY',
    zdrSafe: false,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 20,
    maxRpd: 500,
    timeoutMs: 14000,
  },
  {
    id: 'orcarouter',
    shortName: 'OrcaRouter',
    displayName: 'OrcaRouter Expansion Pool',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.orcarouter.ai/v1/chat/completions',
    pinnedModelId: 'qwen/qwen3-32b',
    supportedModels: ['qwen/qwen3-32b'],
    apiKeyEnvVar: 'ORCAROUTER_API_KEY',
    zdrSafe: false,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 300,
    timeoutMs: 14000,
  },
  {
    id: 'siliconflow',
    shortName: 'SiliconFlow',
    displayName: 'SiliconFlow Expansion Pool (Qwen 2.5 72B)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.siliconflow.com/v1/chat/completions',
    pinnedModelId: 'Qwen/Qwen2.5-72B-Instruct',
    supportedModels: ['Qwen/Qwen2.5-72B-Instruct'],
    apiKeyEnvVar: 'SILICONFLOW_API_KEY',
    zdrSafe: false,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 300,
    timeoutMs: 14000,
  },
  {
    id: 'nebius',
    shortName: 'Nebius',
    displayName: 'Nebius AI Studio (Qwen 3 235B)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.studio.nebius.ai/v1/chat/completions',
    pinnedModelId: 'Qwen/Qwen3-235B-A22B',
    supportedModels: ['Qwen/Qwen3-235B-A22B'],
    apiKeyEnvVar: 'NEBIUS_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 300,
    timeoutMs: 16000,
  },
  {
    id: 'kilo',
    shortName: 'Kilo',
    displayName: 'Kilo Code Expansion Pool',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.kilo.ai/api/gateway/chat/completions',
    pinnedModelId: 'qwen/qwen3-32b',
    supportedModels: ['qwen/qwen3-32b'],
    apiKeyEnvVar: 'KILO_API_KEY',
    zdrSafe: false,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 300,
    timeoutMs: 14000,
  },
  {
    id: 'fireworks',
    shortName: 'Fireworks',
    displayName: 'Fireworks AI Free Starter (DeepSeek V3)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.fireworks.ai/inference/v1/chat/completions',
    pinnedModelId: 'accounts/fireworks/models/deepseek-v3',
    supportedModels: [
      'accounts/fireworks/models/deepseek-v3',
      'accounts/fireworks/models/llama-v3p3-70b-instruct',
    ],
    apiKeyEnvVar: 'FIREWORKS_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 300,
    timeoutMs: 14000,
  },
  {
    id: 'together',
    shortName: 'Together Free',
    displayName: 'Together AI Free Tier (Llama 3.3 70B Free)',
    lane: 'general',
    protocol: 'openai_compat',
    endpointUrl: 'https://api.together.xyz/v1/chat/completions',
    pinnedModelId: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
    supportedModels: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
      'deepseek-ai/DeepSeek-R1-Distill-Llama-70B-free',
    ],
    apiKeyEnvVar: 'TOGETHER_API_KEY',
    zdrSafe: true,
    enabledByDefault: true,
    weightMultiplier: 1.0,
    maxRpm: 15,
    maxRpd: 300,
    timeoutMs: 14000,
  },
] as const;

export function buildEffectiveRegistry(
  base: readonly ProviderConfig[] = DEFAULT_PROVIDER_REGISTRY,
  env: NodeJS.ProcessEnv = process.env
): ProviderConfig[] {
  const list: ProviderConfig[] = [...base];
  const ollamaUrl = (env.OLLAMA_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const ollamaModel = (env.OLLAMA_MODEL ?? 'qwen3:32b').trim();
  if (ollamaUrl) {
    list.push({
      id: 'ollama',
      shortName: 'Ollama (Self-Hosted)',
      displayName: `Ollama Self-Hosted (${ollamaModel})`,
      lane: 'general',
      protocol: 'openai_compat',
      endpointUrl: `${ollamaUrl}/v1/chat/completions`,
      pinnedModelId: ollamaModel,
      supportedModels: [ollamaModel],
      apiKeyEnvVar: 'OLLAMA_API_KEY',
      allowAnonymousWhenKeyUnset: true,
      zdrSafe: true,
      enabledByDefault: true,
      weightMultiplier: 0.1,
      maxRpm: 120,
      maxRpd: 10000,
      timeoutMs: 25000,
    });
  }
  return list;
}

export function isProviderConfiguredAndEnabled(
  cfg: ProviderConfig,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  assertProviderPermitted(cfg);

  if (!cfg.enabledByDefault) {
    if (!cfg.enableFlagEnvVar || env[cfg.enableFlagEnvVar] !== '1') {
      return false;
    }
  }

  if (cfg.protocol === 'cloudflare_workers_ai') {
    const token = cfg.apiKeyEnvVar ? env[cfg.apiKeyEnvVar] : '';
    const acct = cfg.accountIdEnvVar ? env[cfg.accountIdEnvVar] : '';
    return Boolean(token && acct);
  }

  const keyVal = resolveProviderApiKey(cfg, env);
  if (keyVal.length > 0) {
    return true;
  }

  if (cfg.id === 'ollama' && (env.OLLAMA_BASE_URL ?? '').trim().length > 0) {
    return true;
  }

  if (cfg.allowAnonymousWhenKeyUnset && cfg.enableFlagEnvVar && env[cfg.enableFlagEnvVar] === '1') {
    return true;
  }

  return false;
}
