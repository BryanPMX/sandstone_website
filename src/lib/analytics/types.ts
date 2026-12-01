export type AnalyticsScope = "owner" | "agent";

export type AnalyticsPeriod = {
  start: string;
  end: string;
};

export type AnalyticsMetric = {
  label: string;
  value: number;
};

export type CommunicationMetric = AnalyticsMetric & {
  sent: number;
  delivered: number;
};

export type AnalyticsOverview = {
  scope: AnalyticsScope;
  start: string;
  end: string;
  generatedAt: string;
  contacts: {
    total: number;
    new: number;
    linkedClients: number;
  };
  leads: {
    total: number;
    new: number;
    followUpsDue: number;
    statuses: AnalyticsMetric[];
    sources: AnalyticsMetric[];
  };
  opportunities: {
    total: number;
    new: number;
    statuses: AnalyticsMetric[];
    pipeline: AnalyticsMetric[];
  };
  tasks: {
    created: number;
    completed: number;
    cohortCompletionRate: number | null;
    statuses: AnalyticsMetric[];
  };
  communications: {
    channels: CommunicationMetric[];
    statuses: AnalyticsMetric[];
  };
  contactGrowth: AnalyticsMetric[];
  financial?: {
    closedTransactions: number;
    reportedSalePrices: number;
    transactionVolume: number | null;
    reportedCommissions: number;
    grossCommission: number | null;
  };
  automation?: {
    enrollments: number;
    completed: number;
    completionRate: number | null;
  };
};