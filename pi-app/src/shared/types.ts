import type { Appearance, NightRow, PastNight, Recovery, SleepReport, UndoItem } from './night.js';
export type Language = 'zh' | 'en';
export type SleepScope = 'main' | 'nap' | 'segment';
export type FactValue = string | number | boolean | null;
export interface FactUncertainty { kind: 'approximate' | 'range' | 'uncertain'; original: string; lower?: number; upper?: number; unit?: string }
export interface Fact { id: string; topic: string; value: FactValue; status: 'known' | 'unknown'; scope: 'profile' | 'sleep'; uncertainty?: FactUncertainty; investigationId?: string; sleepEpisodeId?: string; revision: number; updatedAt: string }
export interface FactInput { topic: string; value: FactValue; status?: Fact['status']; scope: Fact['scope']; uncertainty?: FactUncertainty }
export interface Question { id: string; topic: string; text: string; reason?: string; options?: string[]; multi?: boolean; ai?: boolean; scope: 'profile' | 'sleep' }
export interface InvestigationPlanStep { id: string; kind: 'clarify' | 'query' | 'report'; description: string; status: 'pending' | 'done' | 'blocked'; reason?: string }
/** revision is the fact/target revision this plan was prepared against. */
export interface InvestigationPlanInput { objective: string; steps: InvestigationPlanStep[]; revision: number }
export interface InvestigationPlan extends InvestigationPlanInput { updatedAt: string }
export interface Investigation { night?: string; omittedCandidate?: string; step?: 'record' | 'questions' | 'result'; answered?: string[]; aiFailure?: 'AI_FAILED' | 'AUTH_FAILED'; id: string; goal: string; language: Language; scope: SleepScope; createdAt: string; revision: number; sleepEpisodeId?: string; start?: string; end?: string; source?: string; pendingQuestion?: Question; pausedQuestion?: Question; plan?: InvestigationPlan; status: 'collecting' | 'ready' | 'reported' }
export interface HealthRecord { id: string; type: 'sleep' | 'heartRate' | 'hrv' | 'respiratoryRate' | 'oxygenSaturation'; value: string | number; unit?: string; source: string; start: string; end: string; startOffset: string; endOffset: string }
export interface ImportSummary { id: string; name: string; importedAt: string; recordCount: number; duplicateCount: number; sources: string[]; start?: string; end?: string; warnings: string[] }
export interface SleepCandidate { row?: NightRow; id: string; start: string; end: string; source: string; asleepMinutes: number }
export interface Metric { key: string; value: number | null; unit: string; source: 'device' | 'self-report' | 'derived'; note?: string }
export interface Analysis { start?: string; end?: string; source?: string; metrics: Metric[]; stages: Record<string, number>; warnings: string[]; recordCount: number; inBedBoundaryClipped: boolean }
export interface Report { nightRow?: NightRow; id: string; investigationId: string; sleepEpisodeId?: string; revision: number; factRevision: number; language: Language; createdAt: string; title: string; summary: string; metrics: Metric[]; dimensions: Array<{ key: string; text: string; score: number | null }>; score: number | null; scoreVersion: string; limitations: string[]; action: string; aiInterpretation?: string; status: 'complete' | 'stale'; markdown: string; reportedFacts?: Fact[]; basis?: { start?: string; end?: string; source?: string; scope: SleepScope }; timeline?: Array<{ start: string; end: string; stage: string }> }
export interface Feedback { reportId: string; choice: 'helped' | 'accepted' | 'cannot' | 'unhelpful' | 'later'; note?: string; createdAt: string }
/** Completion covers fixed basic questions only; unknown includes skipped or uncertain answers. */
export interface CollectionProgress { total: number; completed: number; known: number; skipped: number; remaining: number; phase: 'basics' | 'followup' | 'ready' | 'paused' | 'reported' }
export interface DomainSnapshot { plannedActions?: import('./night').PlannedAction[]; past?: PastNight[]; sleepReports?: SleepReport[]; investigations: Investigation[]; active?: Investigation; facts: Fact[]; imports: ImportSummary[]; candidates: SleepCandidate[]; reports: Report[]; feedback: Feedback[]; question?: Question; canResume?: boolean; collectionProgress?: CollectionProgress }
export interface ModelConfig { provider: string; model: string; baseUrl?: string; apiKey?: string; authMode?: 'api-key' | 'chatgpt'; protocol?: 'openai-completions' | 'anthropic-messages' }
export interface ChatMessage { failed?: boolean; id: string; role: 'user' | 'assistant'; text: string }
export interface AppNotice { kind: 'report-local' | 'report-saved' | 'followup-failed'; code: string }
export interface SubscriptionState { status: 'signed-out' | 'signing-in' | 'signed-in' | 'expired'; models: Array<{ id: string; name: string }>; canOpenBrowser?: boolean; prompt?: { message: string; placeholder?: string }; progress?: string }
export interface AppTask { kind: 'configure' | 'import' | 'model' | 'auth'; cancellable: boolean }
export interface AppSnapshot extends DomainSnapshot { appearance?: Appearance; languagePreference?: Language | 'system'; recovery?: Recovery; undo?: UndoItem; openReportId?: string; reportMessages?: ChatMessage[]; language: Language; model?: Omit<ModelConfig, 'apiKey'>; configured: boolean; messages: ChatMessage[]; busy: boolean; notice?: AppNotice; localCollection?: boolean; task?: AppTask; subscription?: SubscriptionState }
export type AppEvent = { type: 'state'; state: AppSnapshot } | { type: 'delta'; text: string } | { type: 'progress'; message: string } | { type: 'error'; code: string; message: string };
export interface DesktopBridge { request(method: string, params?: Record<string, unknown>): Promise<unknown>; onEvent(callback: (event: AppEvent) => void): () => void; chooseFile(): Promise<string | null>; filePath?(file: File): string; exportReport?(id: string, preview?: 'pdf' | 'md'): Promise<import('../export.js').ExportStatus> }
declare global { interface Window { sleepclaw: DesktopBridge } }
