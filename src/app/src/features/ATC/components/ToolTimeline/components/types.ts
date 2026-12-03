export interface ToolChange {
    index: number;
    toolNumber: number;
    color: string;
    label?: string;
    startLine?: number;
    endLine?: number;
    comment?: string;
}

export interface ToolTimelineProps {
    tools: ToolChange[];
    activeToolIndex: number;
    progress: number;
    onToggle?: () => void;
    isCollapsed?: boolean;
    mode?: 'tools' | 'queue';
}

export type ToolStatus = 'probed' | 'unprobed' | 'current' | 'error';

export interface Tool {
    number: number;
    status: ToolStatus;
}

export type ToolMapping = Map<number, number>;
