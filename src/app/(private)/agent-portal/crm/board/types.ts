export type Pipeline = {
    id: string;
    name: string;
    pipeline_type: string;
};

export type Stage = {
    id: string;
    name: string;
    color: string;
    sort_order: number;
    probability: number;
    stage_type: string;
    active: boolean;
};

export type Opportunity = {
    id: string;
    contact_id: string;
    stage_id: string;
    title: string;
    status: string;
    estimated_value: number | string | null;
    expected_close_date: string | null;
    property_address: string | null;
    updated_at: string;
    contact_name: string;
    contact_status: string;
};

export type MoveResult = {
    ok: boolean;
    message: string;
};