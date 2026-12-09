import layoutsOrchJson from "@herdr/layouts/orch.json" with { type: "text" };
import modsOrchDataJs from "@herdr/mods/orch/data.js" with { type: "text" };
import modsOrchIconsActivitySvg from "@herdr/mods/orch/icons/activity.svg" with { type: "text" };
import modsOrchIconsAlertSvg from "@herdr/mods/orch/icons/alert.svg" with { type: "text" };
import modsOrchIconsArrowLeftSvg from "@herdr/mods/orch/icons/arrow-left.svg" with { type: "text" };
import modsOrchIconsArrowRightSvg from "@herdr/mods/orch/icons/arrow-right.svg" with { type: "text" };
import modsOrchIconsAtSvg from "@herdr/mods/orch/icons/at.svg" with { type: "text" };
import modsOrchIconsBanSvg from "@herdr/mods/orch/icons/ban.svg" with { type: "text" };
import modsOrchIconsChatSvg from "@herdr/mods/orch/icons/chat.svg" with { type: "text" };
import modsOrchIconsCheckSvg from "@herdr/mods/orch/icons/check.svg" with { type: "text" };
import modsOrchIconsChevronDownSvg from "@herdr/mods/orch/icons/chevron-down.svg" with { type: "text" };
import modsOrchIconsChevronRightSvg from "@herdr/mods/orch/icons/chevron-right.svg" with { type: "text" };
import modsOrchIconsClockSvg from "@herdr/mods/orch/icons/clock.svg" with { type: "text" };
import modsOrchIconsCodeSvg from "@herdr/mods/orch/icons/code.svg" with { type: "text" };
import modsOrchIconsExpandSvg from "@herdr/mods/orch/icons/expand.svg" with { type: "text" };
import modsOrchIconsFlaskSvg from "@herdr/mods/orch/icons/flask.svg" with { type: "text" };
import modsOrchIconsGlobeSvg from "@herdr/mods/orch/icons/globe.svg" with { type: "text" };
import modsOrchIconsHandSvg from "@herdr/mods/orch/icons/hand.svg" with { type: "text" };
import modsOrchIconsHourglassSvg from "@herdr/mods/orch/icons/hourglass.svg" with { type: "text" };
import modsOrchIconsImageSvg from "@herdr/mods/orch/icons/image.svg" with { type: "text" };
import modsOrchIconsInboxSvg from "@herdr/mods/orch/icons/inbox.svg" with { type: "text" };
import modsOrchIconsInfoSvg from "@herdr/mods/orch/icons/info.svg" with { type: "text" };
import modsOrchIconsLayersSvg from "@herdr/mods/orch/icons/layers.svg" with { type: "text" };
import modsOrchIconsLinkSvg from "@herdr/mods/orch/icons/link.svg" with { type: "text" };
import modsOrchIconsLockSvg from "@herdr/mods/orch/icons/lock.svg" with { type: "text" };
import modsOrchIconsMessageSvg from "@herdr/mods/orch/icons/message.svg" with { type: "text" };
import modsOrchIconsMonitorSvg from "@herdr/mods/orch/icons/monitor.svg" with { type: "text" };
import modsOrchIconsPauseSvg from "@herdr/mods/orch/icons/pause.svg" with { type: "text" };
import modsOrchIconsPenSvg from "@herdr/mods/orch/icons/pen.svg" with { type: "text" };
import modsOrchIconsPlanSvg from "@herdr/mods/orch/icons/plan.svg" with { type: "text" };
import modsOrchIconsPlusSvg from "@herdr/mods/orch/icons/plus.svg" with { type: "text" };
import modsOrchIconsPrSvg from "@herdr/mods/orch/icons/pr.svg" with { type: "text" };
import modsOrchIconsQuestionSvg from "@herdr/mods/orch/icons/question.svg" with { type: "text" };
import modsOrchIconsResetSvg from "@herdr/mods/orch/icons/reset.svg" with { type: "text" };
import modsOrchIconsReviewSvg from "@herdr/mods/orch/icons/review.svg" with { type: "text" };
import modsOrchIconsRocketSvg from "@herdr/mods/orch/icons/rocket.svg" with { type: "text" };
import modsOrchIconsSendSvg from "@herdr/mods/orch/icons/send.svg" with { type: "text" };
import modsOrchIconsShieldSvg from "@herdr/mods/orch/icons/shield.svg" with { type: "text" };
import modsOrchIconsSnoozeSvg from "@herdr/mods/orch/icons/snooze.svg" with { type: "text" };
import modsOrchIconsSparkleSvg from "@herdr/mods/orch/icons/sparkle.svg" with { type: "text" };
import modsOrchIconsSpinnerSvg from "@herdr/mods/orch/icons/spinner.svg" with { type: "text" };
import modsOrchIconsTerminalSvg from "@herdr/mods/orch/icons/terminal.svg" with { type: "text" };
import modsOrchIconsThumbsUpSvg from "@herdr/mods/orch/icons/thumbs-up.svg" with { type: "text" };
import modsOrchIconsTickSvg from "@herdr/mods/orch/icons/tick.svg" with { type: "text" };
import modsOrchIconsXSvg from "@herdr/mods/orch/icons/x.svg" with { type: "text" };
import modsOrchIconsZapSvg from "@herdr/mods/orch/icons/zap.svg" with { type: "text" };
import modsOrchIconsZoomSvg from "@herdr/mods/orch/icons/zoom.svg" with { type: "text" };
import modsOrchMainJs from "@herdr/mods/orch/main.js" with { type: "text" };
import modsOrchModJson from "@herdr/mods/orch/mod.json" with { type: "text" };
import modsOrchPackageJson from "@herdr/mods/orch/package.json" with { type: "text" };
import modsOrchQueueJs from "@herdr/mods/orch/queue.js" with { type: "text" };
import modsOrchStoreJs from "@herdr/mods/orch/store.js" with { type: "text" };
import modsOrchTriageJs from "@herdr/mods/orch/triage.js" with { type: "text" };
import modsOrchUiJs from "@herdr/mods/orch/ui.js" with { type: "text" };

/** The orch mod and layout, embedded in the binary so `orch ui install` can copy them
 * from it. Each path is relative to the Herdr home; `herdr/` in the repo is the source. */
export const HERDR_FILES: readonly { readonly path: string; readonly text: string }[] = [
  // @ts-expect-error -- TypeScript types a JSON import as data; Bun's text import gives its text.
  { path: "layouts/orch.json", text: layoutsOrchJson },
  { path: "mods/orch/data.js", text: modsOrchDataJs },
  { path: "mods/orch/icons/activity.svg", text: modsOrchIconsActivitySvg },
  { path: "mods/orch/icons/alert.svg", text: modsOrchIconsAlertSvg },
  { path: "mods/orch/icons/arrow-left.svg", text: modsOrchIconsArrowLeftSvg },
  { path: "mods/orch/icons/arrow-right.svg", text: modsOrchIconsArrowRightSvg },
  { path: "mods/orch/icons/at.svg", text: modsOrchIconsAtSvg },
  { path: "mods/orch/icons/ban.svg", text: modsOrchIconsBanSvg },
  { path: "mods/orch/icons/chat.svg", text: modsOrchIconsChatSvg },
  { path: "mods/orch/icons/check.svg", text: modsOrchIconsCheckSvg },
  { path: "mods/orch/icons/chevron-down.svg", text: modsOrchIconsChevronDownSvg },
  { path: "mods/orch/icons/chevron-right.svg", text: modsOrchIconsChevronRightSvg },
  { path: "mods/orch/icons/clock.svg", text: modsOrchIconsClockSvg },
  { path: "mods/orch/icons/code.svg", text: modsOrchIconsCodeSvg },
  { path: "mods/orch/icons/expand.svg", text: modsOrchIconsExpandSvg },
  { path: "mods/orch/icons/flask.svg", text: modsOrchIconsFlaskSvg },
  { path: "mods/orch/icons/globe.svg", text: modsOrchIconsGlobeSvg },
  { path: "mods/orch/icons/hand.svg", text: modsOrchIconsHandSvg },
  { path: "mods/orch/icons/hourglass.svg", text: modsOrchIconsHourglassSvg },
  { path: "mods/orch/icons/image.svg", text: modsOrchIconsImageSvg },
  { path: "mods/orch/icons/inbox.svg", text: modsOrchIconsInboxSvg },
  { path: "mods/orch/icons/info.svg", text: modsOrchIconsInfoSvg },
  { path: "mods/orch/icons/layers.svg", text: modsOrchIconsLayersSvg },
  { path: "mods/orch/icons/link.svg", text: modsOrchIconsLinkSvg },
  { path: "mods/orch/icons/lock.svg", text: modsOrchIconsLockSvg },
  { path: "mods/orch/icons/message.svg", text: modsOrchIconsMessageSvg },
  { path: "mods/orch/icons/monitor.svg", text: modsOrchIconsMonitorSvg },
  { path: "mods/orch/icons/pause.svg", text: modsOrchIconsPauseSvg },
  { path: "mods/orch/icons/pen.svg", text: modsOrchIconsPenSvg },
  { path: "mods/orch/icons/plan.svg", text: modsOrchIconsPlanSvg },
  { path: "mods/orch/icons/plus.svg", text: modsOrchIconsPlusSvg },
  { path: "mods/orch/icons/pr.svg", text: modsOrchIconsPrSvg },
  { path: "mods/orch/icons/question.svg", text: modsOrchIconsQuestionSvg },
  { path: "mods/orch/icons/reset.svg", text: modsOrchIconsResetSvg },
  { path: "mods/orch/icons/review.svg", text: modsOrchIconsReviewSvg },
  { path: "mods/orch/icons/rocket.svg", text: modsOrchIconsRocketSvg },
  { path: "mods/orch/icons/send.svg", text: modsOrchIconsSendSvg },
  { path: "mods/orch/icons/shield.svg", text: modsOrchIconsShieldSvg },
  { path: "mods/orch/icons/snooze.svg", text: modsOrchIconsSnoozeSvg },
  { path: "mods/orch/icons/sparkle.svg", text: modsOrchIconsSparkleSvg },
  { path: "mods/orch/icons/spinner.svg", text: modsOrchIconsSpinnerSvg },
  { path: "mods/orch/icons/terminal.svg", text: modsOrchIconsTerminalSvg },
  { path: "mods/orch/icons/thumbs-up.svg", text: modsOrchIconsThumbsUpSvg },
  { path: "mods/orch/icons/tick.svg", text: modsOrchIconsTickSvg },
  { path: "mods/orch/icons/x.svg", text: modsOrchIconsXSvg },
  { path: "mods/orch/icons/zap.svg", text: modsOrchIconsZapSvg },
  { path: "mods/orch/icons/zoom.svg", text: modsOrchIconsZoomSvg },
  { path: "mods/orch/main.js", text: modsOrchMainJs },
  // @ts-expect-error -- TypeScript types a JSON import as data; Bun's text import gives its text.
  { path: "mods/orch/mod.json", text: modsOrchModJson },
  // @ts-expect-error -- TypeScript types a JSON import as data; Bun's text import gives its text.
  { path: "mods/orch/package.json", text: modsOrchPackageJson },
  { path: "mods/orch/queue.js", text: modsOrchQueueJs },
  { path: "mods/orch/store.js", text: modsOrchStoreJs },
  { path: "mods/orch/triage.js", text: modsOrchTriageJs },
  { path: "mods/orch/ui.js", text: modsOrchUiJs },
];
