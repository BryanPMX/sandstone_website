import type {
  AnalyticsMetric,
  AnalyticsScope,
} from "./types";

export type AdvancedAnalytics = {
  scope: AnalyticsScope;
  start: string;
  end: string;

  leadSources: {
    label: string;
    total: number;
    converted: number;
    rate: number | null;
  }[];

  opportunityOutcomes: {
    won: number;
    lost: number;
    winRate: number | null;
  };

  pipelineOutcomes: {
    label: string;
    total: number;
    won: number;
    lost: number;
    rate: number | null;
  }[];

  activities: AnalyticsMetric[];

  owner?: {
    transactionStatuses: AnalyticsMetric[];

    transactionTrend: {
      label: string;
      closed: number;
      volume: number | null;
      commission: number | null;
    }[];

    agentPerformance: {
      label: string;
      active: boolean;
      contacts: number;
      leads: number;
      won: number;
      tasks: number;
      closed: number;
    }[];

    campaigns: AnalyticsMetric[];

    campaignAudience: {
      snapshots: number;
      matched: number;
      eligible: number;
    };

    audienceGrowth: AnalyticsMetric[];
  };
};