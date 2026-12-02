export type DeploymentProvider = 'self-hosted';

export interface RuntimeFeatures {
  deploymentProvider: DeploymentProvider;
  deploymentProviderLabel: string;
  restrictedManagedDeployment: boolean;
  mediaProxyEnabled: boolean;
  iptvEnabled: boolean;
  restrictionSummary: string | null;
}

