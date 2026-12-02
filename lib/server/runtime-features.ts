import 'server-only';

import type { RuntimeFeatures } from '@/lib/config/runtime-features';

export function getRuntimeFeatures(): RuntimeFeatures {
  return {
    deploymentProvider: 'self-hosted',
    deploymentProviderLabel: '自托管',
    restrictedManagedDeployment: false,
    mediaProxyEnabled: true,
    iptvEnabled: true,
    restrictionSummary: null,
  };
}
