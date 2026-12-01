export type BoardPipeline = {
    id: string;
    name: string;
    active: boolean;
};

export type BoardStage = {
    id: string;
    name: string;
    color: string;
    probability: number;
    stage_type: "open" | "won" | "lost";
    active: boolean;
    sort_order: number;
};

export type BoardOpportunity = {
    id: string;
    contact_id: string;
    stage_id: string;
    title: string;
    status: "open" | "won" | "lost";
    estimated_value: number | null;
    estimated_commission: number | null;
    expected_close_date: string | null;
    property_address: string | null;
    lost_reason: string | null;
    updated_at: string;
    contact_name: string;
    assigned_agent_id: string | null;
    agent_name: string;
};

export type MovementRequest = {
    opportunityId: string;
    version: string;
    stageId: string;
    operation: "move_stage" | "reopen";
    confirmed: boolean;
    reason: string;
};