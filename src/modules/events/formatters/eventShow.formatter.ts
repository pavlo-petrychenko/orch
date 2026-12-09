import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import { BlocksSchema, type Block } from "@/modules/events/schemas/blocks.schema.ts";
import type {
  EventShowInput,
  EventShowOutput,
} from "@/modules/events/schemas/eventShow.schema.ts";
import type { EventView } from "@/modules/events/schemas/eventView.schema.ts";

const INDENT = "  ";

function cell(value: string, width: number): string {
  return value.padEnd(width);
}

function tableLines(block: Extract<Block, { type: "table" }>): readonly string[] {
  const widths = block.cols.map((column, index) =>
    Math.max(column.length, ...block.rows.map((row) => (row[index] ?? "").length)),
  );
  const line = (row: readonly string[]) =>
    `${INDENT}${widths.map((width, index) => cell(row[index] ?? "", width)).join("  ")}`.trimEnd();
  return [line(block.cols), ...block.rows.map(line)];
}

function blockLines(block: Block): readonly string[] {
  const title = "title" in block && block.title !== undefined ? [`${block.title}:`] : [];
  switch (block.type) {
    case "text":
      return [...title, ...(block.tone === "red" ? [`! ${block.text}`] : [block.text])];
    case "bullets":
      return [...title, ...block.items.map((item) => `- ${item}`)];
    case "image":
      return [`[image ${block.imageId}] ${block.caption}`];
    case "table":
      return [...title, ...tableLines(block)];
    case "code":
      return [
        ...title,
        ...block.text.split("\n").map((line) => `${INDENT}${INDENT}${line}`),
      ];
    case "diff_summary":
      return [
        ...title,
        block.total,
        ...block.files.map(
          (file) => `${INDENT}${file.path} +${file.added} -${file.removed}`,
        ),
      ];
    case "options":
      return block.items.map(
        (item) =>
          `${INDENT}${item.key}  ${item.label}${item.rec === true ? " (recommended)" : ""} - ${item.detail}`,
      );
    case "links":
      return block.items.map((item) => `${INDENT}${item.label}: ${item.url}`);
    case "pr_stack":
      return [
        ...title,
        `base ${block.base}`,
        ...block.prs.map(
          (pr) => `${INDENT}#${pr.number} ${pr.role}  ci ${pr.ci}  review ${pr.review}`,
        ),
        ...(block.note === undefined ? [] : [block.note]),
      ];
    case "timeline":
      return [
        ...title,
        ...block.steps.map(
          (step) =>
            `${INDENT}${step.at}  ${step.label} [${step.status}]${step.note === undefined ? "" : ` - ${step.note}`}`,
        ),
      ];
    case "compare":
      return [
        ...title,
        ...block.rows.map(
          (row) =>
            `${INDENT}${row.label}: ${row.value}${row.note === undefined ? "" : ` (${row.note})`}`,
        ),
      ];
  }
}

function answerLines(event: EventView): readonly string[] {
  const answer = event.answer;
  if (answer === null) return [];
  const detail = [answer.option, answer.text].filter((part) => part !== null).join(": ");
  const delivered =
    answer.deliveredAt === null
      ? "not delivered yet"
      : `delivered by ${answer.via ?? "?"}`;
  return [
    "",
    `Answer (${answer.by}): ${answer.action}${detail === "" ? "" : ` ${detail}`} - ${delivered}`,
  ];
}

function threadLines(event: EventView): readonly string[] {
  if (event.asks.length === 0) return [];
  return [
    "",
    "Ask thread:",
    ...event.asks.map((ask) => `${INDENT}${ask.from} > ${ask.to}: ${ask.text}`),
  ];
}

function endLines(event: EventView): readonly string[] {
  if (event.resolution === null) return [];
  return ["", `${event.state} by ${event.resolution.by}: ${event.resolution.reason}`];
}

function blockSection(block: Block): readonly string[] {
  return ["", ...blockLines(block)];
}

/** `orch show <event>`: the event as text, blocks included, so a person can read what
 * an agent put in front of them without the UI. `now` is the clock the ages count from;
 * `imagesDir` is where an image block's file is. */
export function formatEventShow(
  view: EventView,
  now: number,
  imagesDir: string,
  hint: string,
): readonly string[] {
  const parsed = BlocksSchema.safeParse(view.blocks);
  const blocks = parsed.success ? parsed.data : [];
  const from =
    view.agent === null ? view.orchestrator : `${view.orchestrator} / ${view.agent}`;
  const hasImage = blocks.some((block) => block.type === "image");
  return [
    `${view.id}  P${view.priority}  ${view.kind}  ${view.state}  ${from}  waiting ${formatDurationMs(now - view.createdAt)}`,
    view.title,
    ...(view.line === "" ? [] : [view.line]),
    ...blocks.flatMap(blockSection),
    ...(hasImage ? ["", `images are in ${imagesDir}`] : []),
    ...threadLines(view),
    ...answerLines(view),
    ...endLines(view),
    ...(hint === "" ? [] : ["", hint]),
  ];
}

/** `show <event>`. */
export function eventShowArgs(
  tokens: readonly string[],
): Result<EventShowInput, ArgsError> {
  const [id, extra] = tokens;
  if (id === undefined || extra !== undefined) {
    return { ok: false, error: { message: "usage: orch show <event>" } };
  }
  return { ok: true, value: { id } };
}

export function renderEventShow(output: EventShowOutput): readonly string[] {
  return formatEventShow(output.event, output.now, output.imagesDir, output.hint);
}
