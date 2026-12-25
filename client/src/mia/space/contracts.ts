// Stable, local, provider-independent capability contract. Every destination
// is navigation-only; the target's existing RPC must still authorize all reads
// and writes. Unknown grants never imply authorization.
export type MiaDestinationKind = "governance" | "territory" | "health-territory" | "health" | "acs" | "procurement" | "receiving" | "library" | "administration" | "culture" | "social" | "agriculture" | "economic" | "education" | "sports" | "obras" | "security" | "planning" | "health-obligations" | "health-questionnaires";
export type MiaDestination = Readonly<{ kind: MiaDestinationKind; screen?: string; journey?: string }>;
export type MiaParameterKey = "pedido" | "fornecedor" | "logradouro" | "numero";
export type MiaParameters = Partial<Record<MiaParameterKey,string>>;
export type MiaAvailability = "operational" | "partial" | "administrative" | "experimental" | "development" | "unavailable";
export interface MiaIntent {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly domain: string;
  readonly module: string;
  readonly journey?: string;
  readonly keywords: readonly string[];
  readonly synonyms: readonly string[];
  readonly examples: readonly string[];
  readonly requiredCapabilities: readonly string[];
  readonly context?: readonly string[];
  readonly parameters?: readonly MiaParameterKey[];
  readonly destination: MiaDestination;
  readonly availability: MiaAvailability;
  readonly offline: boolean;
  readonly confirmation: "navigation" | "explicit";
  readonly sensitivity: "ordinary" | "restricted";
  readonly version: number;
}
export interface MiaAccess {
  readonly capabilities: ReadonlySet<string>;
  readonly online: boolean;
}
export type MiaInterpretation =
  | { kind: "direct"; intent: MiaIntent; parameters: MiaParameters }
  | { kind: "options"; intents: readonly MiaIntent[]; parameters: MiaParameters }
  | { kind: "clarify"; message: string; intents?: readonly MiaIntent[] };
export interface MiaActivityReference {
  readonly intentId: string;
  readonly label: string;
  readonly visitedAt: number;
}
export interface MiaPendingItem {
  readonly id: string;
  readonly label: string;
  readonly detail?: string;
  readonly intentId?: string;
}
export interface MiaCapabilityInput {
  readonly context: unknown;
  readonly userId: string;
  readonly online: boolean;
}
