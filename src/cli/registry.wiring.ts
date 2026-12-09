import {
  AdoptOperation,
  CloseOperation,
  ExpectOperation,
  ReleaseOperation,
  ReassignEventsOperation,
  RenameOperation,
  ResumeOperation,
  SpawnOperation,
  StatusSetOperation,
} from "@/modules/agents/index.ts";
import { ConfigGetOperation } from "@/modules/config/index.ts";
import { ConfigSetOperation } from "@/modules/config/index.ts";
import { HelloOperation } from "@/modules/daemon/index.ts";
import { HookIngestOperation } from "@/modules/daemon/index.ts";
import { RunDaemonOperation } from "@/modules/daemon/index.ts";
import {
  EventAskReplyOperation,
  EventCreateOperation,
  EventListOperation,
  EventResolveOperation,
  EventShowOperation,
  EventUpdateOperation,
  EventWaitOperation,
} from "@/modules/events/index.ts";
import { AttachImageOperation, RenderDiagramOperation } from "@/modules/images/index.ts";
import { InstallOperation, UiInstallOperation } from "@/modules/install/index.ts";
import { AdminRebuildOperation } from "@/modules/journal/index.ts";
import {
  AgentMessageOperation,
  GrantRecordOperation,
  GrantsListOperation,
  LockAcquireOperation,
  LockReleaseOperation,
} from "@/modules/messaging/index.ts";
import { HelpOperation } from "@/modules/meta/index.ts";
import { PingOperation } from "@/modules/meta/index.ts";
import { VersionOperation } from "@/modules/meta/index.ts";
import {
  ArchiveOperation,
  CloseOrchestratorOperation,
  ListOperation,
  NewOperation,
  RegisterOperation,
  StatusOperation,
  UiCloseOperation,
} from "@/modules/orchestrators/index.ts";
import {
  PlanForwardOperation,
  PlansOperation,
  PlansSyncOperation,
} from "@/modules/planReview/index.ts";
import {
  AllowOperation,
  AnswerOperation,
  AskOperation,
  DenyOperation,
  KeepOperation,
  SnoozeOperation,
} from "@/modules/queue/index.ts";
import {
  NotificationHook,
  PermissionRequestHook,
  PostToolUseHook,
  PreToolUseHook,
  SessionEndHook,
  SessionStartHook,
  StopHook,
  SubagentStartHook,
  SubagentStopHook,
  UserPromptSubmitHook,
} from "@/modules/signals/index.ts";
import { NotifyTestOperation } from "@/modules/telegram/index.ts";
import { WakeMeOperation } from "@/modules/timers/index.ts";
import {
  UiAllowOperation,
  UiAnswerOperation,
  UiAskOperation,
  UiDenyOperation,
  UiKeepOperation,
  UiNewOrchestratorOperation,
  UiOpenAgentOperation,
  UiResolveOperation,
  UiSnoozeOperation,
  UiToggleOperation,
} from "@/modules/ui/index.ts";
import { WakeAckOperation } from "@/modules/wakes/index.ts";

/** The explicit operation registry: every operation class, never self-registered. An
 * operation that is not listed here does not exist, whatever its file says. */
export const operations = [
  HelloOperation,
  HookIngestOperation,
  RunDaemonOperation,
  PingOperation,
  VersionOperation,
  HelpOperation,
  WakeMeOperation,
  WakeAckOperation,
  ConfigGetOperation,
  ConfigSetOperation,
  NotifyTestOperation,
  AdminRebuildOperation,
  RegisterOperation,
  StatusOperation,
  ListOperation,
  NewOperation,
  ArchiveOperation,
  CloseOrchestratorOperation,
  AdoptOperation,
  ReleaseOperation,
  ReassignEventsOperation,
  RenameOperation,
  StatusSetOperation,
  ExpectOperation,
  SpawnOperation,
  ResumeOperation,
  CloseOperation,
  InstallOperation,
  UiInstallOperation,
  EventCreateOperation,
  EventUpdateOperation,
  EventResolveOperation,
  EventListOperation,
  EventShowOperation,
  EventWaitOperation,
  EventAskReplyOperation,
  RenderDiagramOperation,
  AttachImageOperation,
  AnswerOperation,
  AllowOperation,
  DenyOperation,
  KeepOperation,
  SnoozeOperation,
  AskOperation,
  UiAnswerOperation,
  UiAllowOperation,
  UiDenyOperation,
  UiKeepOperation,
  UiSnoozeOperation,
  UiAskOperation,
  UiResolveOperation,
  UiNewOrchestratorOperation,
  UiCloseOperation,
  UiOpenAgentOperation,
  UiToggleOperation,
  PlansOperation,
  PlanForwardOperation,
  PlansSyncOperation,
  AgentMessageOperation,
  GrantRecordOperation,
  GrantsListOperation,
  LockAcquireOperation,
  LockReleaseOperation,
];

/** The explicit hook registry: every hook class, one per Claude Code event. */
export const hooks = [
  SessionStartHook,
  SessionEndHook,
  UserPromptSubmitHook,
  PreToolUseHook,
  PostToolUseHook,
  NotificationHook,
  PermissionRequestHook,
  StopHook,
  SubagentStartHook,
  SubagentStopHook,
];
