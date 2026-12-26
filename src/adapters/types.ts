import { LogicalDiagram, VisualDiagram } from '../types';

export type FilterOperator = '=' | '!=' | '>' | '<' | '>=' | '<=' | 'contains' | 'not_contains' | 'in' | 'not_in';

export interface FilterRule {
  id: string;
  field: string;
  operator: FilterOperator;
  value: string | number | boolean | (string | number | boolean)[];
}

export interface FilterAST {
  logicalOperator: 'AND' | 'OR';
  rules: FilterRule[];
}

export interface NodeTypeMappingRule {
  id: string;
  attribute: string;
  operator: FilterOperator;
  value: string | number | boolean;
  nodeType: string;
}

export interface ImportFilter {
  types?: string[]; // Legacy basic filter
  ast?: FilterAST;  // Advanced AST filter
  nodeTypeMappings?: NodeTypeMappingRule[];
  simulationMultiplier?: number;
  traceId?: string;
  apiOnly?: boolean;
  hideStatic?: boolean;
  hideAnalytics?: boolean;
  failedOnly?: boolean;
  groupByHost?: boolean;
  detail?: 'services' | 'infrastructure' | 'detailed';
  context?: boolean;
  timing?: 'measured' | 'presentation';
  choices?: Record<string, number>;
  route?: string[];
  direction?: 'LR' | 'RL' | 'TB' | 'BT';
  display?: import('../types').NodeDisplayMode;
  language?: 'tr' | 'en';
}

export interface AttributeMetadata {
  key: string;
  type: 'string' | 'number' | 'boolean';
  values?: (string | number | boolean)[];
}

export interface TraceMetadata {
  attributes: AttributeMetadata[];
  traces?: TraceSummary[];
}

export interface ImportDiagnostic {
  code: 'unsupportedStatement' | 'approximatePlayback' | 'activationMismatch';
  line: number;
  source?: string;
}
export interface DiagramImportResult {
  logicalData: LogicalDiagram;
  visualData: VisualDiagram;
  diagnostics?: ImportDiagnostic[];
  warnings?: string[];
  choices?: ScenarioChoice[];
  summary?: { duration: number; errors: number; missing: number; matched: number };
}

export interface DiagramAdapter {
  id: string;
  name: string;
  description: string;
  supportedFormats: string[]; // e.g., ['.json']
  importMethod?: 'file-picker' | 'text-modal';
  parse: (rawInput: string, filters?: ImportFilter) => Promise<DiagramImportResult>;
  extractMetadata?: (rawInput: string) => Promise<TraceMetadata>;
}

export interface TraceSummary {
  id: string;
  name: string;
  count: number;
  duration: number;
  errors: number;
}
export interface ScenarioChoice {
  id: string;
  kind: 'alt' | 'opt' | 'loop';
  label: string;
  options: string[];
}
