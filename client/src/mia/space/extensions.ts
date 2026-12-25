import type {MiaAccess,MiaActivityReference,MiaIntent,MiaInterpretation,MiaParameters} from "./contracts";

/** A future provider offers proposals, never capabilities, commands or writes.
 * The caller must validate its returned intent IDs against current access
 * and parameter schema before navigation. No provider is connected today. */
export interface MiaProviderRequest {
 readonly input:string;
 readonly permittedIntentIds:readonly string[];
 readonly recentActivities:readonly MiaActivityReference[];
 readonly signal:AbortSignal;
 readonly timeoutMs:number;
}
export type MiaProviderProposal =
 | {readonly kind:"candidate";readonly intentIds:readonly string[];readonly parameters:MiaParameters;readonly confidence:number}
 | {readonly kind:"clarify";readonly message:string}
 | {readonly kind:"unavailable";readonly reason:"timeout"|"cancelled"|"offline"|"provider-error"};
export interface MiaIntentProvider {propose(request:MiaProviderRequest):Promise<MiaProviderProposal>;}
export interface MiaResolver {
 interpret(input:string,access:MiaAccess,recentIntentId?:string):MiaInterpretation;
}
export interface MiaToolDescriptor {
 readonly intentId:string;readonly version:number;
 readonly parameters:readonly string[];
 readonly requiredCapabilities:readonly string[];
 readonly confirmation:"navigation"|"explicit";
 readonly effect:"navigation-only";
}
export const describeNavigationTool=(intent:MiaIntent):MiaToolDescriptor=>({
 intentId:intent.id,version:intent.version,parameters:intent.parameters??[],
 requiredCapabilities:intent.requiredCapabilities,confirmation:intent.confirmation,effect:"navigation-only",
});
/** Future automation contracts. Event references are opaque and scoped;
 * no executable program, personal data payload, scheduler or write adapter. */
export interface MiaAutomationEvent {readonly type:string;readonly eventId:string;readonly municipalityId:string;readonly occurredAt:string;readonly contractVersion:number;}
export interface MiaAutomationCondition {readonly attribute:string;readonly operator:"eq"|"neq"|"exists";readonly expected?:string|number|boolean;}
export interface MiaAutomationAction {
 readonly intentId:string;readonly intentVersion:number;readonly parameters:MiaParameters;
 readonly dependencies:readonly string[];readonly requiredCapabilities:readonly string[];
 readonly confirmation:"explicit";
}
export interface MiaAutomationDefinition {
 readonly id:string;readonly version:number;readonly municipalityId:string;readonly triggerType:string;
 readonly conditions:readonly MiaAutomationCondition[];readonly actions:readonly MiaAutomationAction[];
}
export interface MiaAutomationAuthorization {readonly actorId:string;readonly municipalityId:string;readonly capabilityIds:readonly string[];readonly confirmedAt?:string;}
export interface MiaAutomationResult {
 readonly executionId:string;readonly actionIntentId:string;readonly startedAt:string;
 readonly status:"awaiting-confirmation"|"denied"|"cancelled"|"failed"|"completed";
 readonly auditReference?:string;readonly backendResultReference?:string;
}
